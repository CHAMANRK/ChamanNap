package com.chaman.nap

import android.content.Context
import android.net.ConnectivityManager
import android.os.StatFs
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.ai.edge.litertlm.Backend
import com.google.ai.edge.litertlm.ConversationConfig
import com.google.ai.edge.litertlm.Contents
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import com.google.ai.edge.litertlm.Message
import com.google.ai.edge.litertlm.MessageCallback
import com.google.ai.edge.litertlm.SamplerConfig
import org.json.JSONArray
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.CountDownLatch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * 1.61000.0 L1: local Gemma 4 E4B (LiteRT-LM) inside Chaman. JS side: local.js.
 *  status   -> {ready, bytes, name, downloading, loaded, backend, dl:{state,done,total,err}}
 *  download {url?, allowMobile?} -> starts / resumes the model download in the app's own storage (resolves at once; watch `status`)
 *  dlCancel -> stops the download (the .part file stays, so the next download resumes)
 *  remove   -> deletes the model + .part
 *  unload   -> frees the engine (RAM)
 *  generate {messages:"[{role,content}...]", system, gpu, temperature} -> {id}   (stateless: a fresh Conversation per call, history goes in as initial messages)
 *  poll     {id, wait} -> {text:new text since last poll, done, err}
 *  stop     {id}
 * No key / token anywhere: the model repo is public (Apache 2.0).
 */
@CapacitorPlugin(name = "LocalLlm")
class LocalLlmPlugin : Plugin() {

    companion object {
        const val MODEL_NAME = "gemma-4-E4B-it.litertlm"
        const val DEFAULT_URL =
            "https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm/resolve/main/gemma-4-E4B-it.litertlm"
    }

    private class Sess {
        val lock = Object()
        val buf = StringBuilder()
        var acc = ""
        var done = false
        var err: String? = null
        @Volatile var stopped = false
        @Volatile var conv: Any? = null
    }

    private val pool: ExecutorService = Executors.newCachedThreadPool()
    private val gen: ExecutorService = Executors.newSingleThreadExecutor()
    private val sessions = java.util.concurrent.ConcurrentHashMap<String, Sess>()
    private var uid = 0

    // ---- model file + download state ----
    private fun dir(): File = File(context.filesDir, "llm").apply { mkdirs() }
    private fun model() = File(dir(), MODEL_NAME)
    private fun part() = File(dir(), "$MODEL_NAME.part")

    @Volatile private var dlState = "idle" // idle | run | done | err
    @Volatile private var dlDone = 0L
    @Volatile private var dlTotal = 0L
    @Volatile private var dlErr = ""
    @Volatile private var dlCancel = false

    // ---- engine ----
    private var engine: Engine? = null
    private var engineBackend = ""

    @PluginMethod
    fun status(call: PluginCall) {
        val r = JSObject()
        val m = model()
        r.put("ready", m.exists() && m.length() > 0)
        r.put("bytes", if (m.exists()) m.length() else 0L)
        r.put("name", MODEL_NAME)
        r.put("downloading", dlState == "run")
        r.put("loaded", engine != null)
        r.put("backend", engineBackend)
        val d = JSObject()
        d.put("state", dlState)
        d.put("done", dlDone)
        d.put("total", dlTotal)
        d.put("err", dlErr)
        r.put("dl", d)
        call.resolve(r)
    }

    @PluginMethod
    fun download(call: PluginCall) {
        if (dlState == "run") {
            call.resolve(JSObject().put("started", false))
            return
        }
        if (model().exists() && model().length() > 0) {
            call.resolve(JSObject().put("started", false).put("ready", true))
            return
        }
        val allowMobile = call.getBoolean("allowMobile", false) ?: false
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        if (!allowMobile && cm.isActiveNetworkMetered) {
            call.reject("Mobile data par hai. Wi-Fi se download karo (ya Settings me mobile data allow karo).", "METERED")
            return
        }
        val url = (call.getString("url", "") ?: "").ifBlank { DEFAULT_URL }
        dlCancel = false
        dlErr = ""
        dlState = "run"
        pool.execute { runDownload(url) }
        call.resolve(JSObject().put("started", true))
    }

    private fun runDownload(url: String) {
        try {
            val part = part()
            var done = if (part.exists()) part.length() else 0L
            val conn = URL(url).openConnection() as HttpURLConnection
            conn.connectTimeout = 20000
            conn.readTimeout = 30000
            conn.instanceFollowRedirects = true
            conn.setRequestProperty("User-Agent", "ChamanNap")
            if (done > 0) conn.setRequestProperty("Range", "bytes=$done-")
            conn.connect()
            val code = conn.responseCode
            val total: Long
            val append: Boolean
            if (code == 206) {
                val cr = conn.getHeaderField("Content-Range") ?: ""
                total = cr.substringAfterLast('/').toLongOrNull() ?: (done + conn.contentLengthLong)
                append = true
            } else if (code == 200) {
                done = 0L // server ignored Range: start again from zero
                total = conn.contentLengthLong
                append = false
            } else {
                throw IOException("HTTP $code")
            }
            if (total <= 0L) throw IOException("file ka size pata nahi chala")
            dlTotal = total
            dlDone = done
            val free = StatFs(dir().path).availableBytes
            if (free < (total - done) + 200L * 1024 * 1024) {
                throw IOException("jagah kam hai: ${(total - done) / 1048576} MB chahiye, ${free / 1048576} MB khaali")
            }
            conn.inputStream.use { ins ->
                FileOutputStream(part, append).use { out ->
                    val buf = ByteArray(256 * 1024)
                    while (true) {
                        if (dlCancel) {
                            dlState = "idle"
                            return
                        }
                        val n = ins.read(buf)
                        if (n < 0) break
                        out.write(buf, 0, n)
                        done += n
                        dlDone = done
                    }
                }
            }
            if (part.length() != total) throw IOException("download adhura raha (${part.length()} / $total bytes)")
            if (!part.renameTo(model())) throw IOException("file rename nahi hui")
            dlState = "done"
        } catch (e: Exception) {
            dlErr = (e.message ?: e.javaClass.simpleName)
            dlState = "err"
        }
    }

    @PluginMethod
    fun dlCancel(call: PluginCall) {
        dlCancel = true
        call.resolve()
    }

    @PluginMethod
    fun remove(call: PluginCall) {
        if (dlState == "run") {
            call.reject("Download chal raha hai, pehle roko.", "BUSY")
            return
        }
        gen.execute {
            try {
                closeEngine()
                model().delete()
                part().delete()
                dlState = "idle"
                dlDone = 0L
                dlTotal = 0L
                dlErr = ""
                call.resolve()
            } catch (e: Exception) {
                call.reject(e.message ?: "remove fail")
            }
        }
    }

    @PluginMethod
    fun unload(call: PluginCall) {
        gen.execute {
            closeEngine()
            call.resolve()
        }
    }

    private fun closeEngine() {
        try {
            engine?.close()
        } catch (e: Exception) {
        }
        engine = null
        engineBackend = ""
    }

    private fun ensureEngine(gpu: Boolean): Engine {
        val want = if (gpu) "gpu" else "cpu"
        val cur = engine
        if (cur != null && engineBackend == want) return cur
        closeEngine()
        val cfg = EngineConfig(
            modelPath = model().absolutePath,
            backend = if (gpu) Backend.GPU() else Backend.CPU(),
            cacheDir = context.cacheDir.path,
        )
        val e = Engine(cfg)
        e.initialize() // can take ~10 s the first time; we are on the generate thread
        engine = e
        engineBackend = want
        return e
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        if (!(model().exists() && model().length() > 0)) {
            call.reject("Model download nahi hua. Settings > Local Gemma me download karo.", "NO_MODEL")
            return
        }
        val msgs = call.getString("messages", "[]") ?: "[]"
        val system = call.getString("system", "") ?: ""
        val gpu = call.getBoolean("gpu", false) ?: false
        val temp = call.getDouble("temperature", 0.7) ?: 0.7
        val id: String
        synchronized(this) { id = "g" + (++uid) }
        val s = Sess()
        sessions[id] = s
        gen.execute { runGenerate(s, msgs, system, gpu, temp) }
        call.resolve(JSObject().put("id", id))
    }

    private fun finish(s: Sess, err: String?) {
        synchronized(s.lock) {
            if (err != null && s.err == null) s.err = err
            s.done = true
            s.lock.notifyAll()
        }
    }

    private fun push(s: Sess, chunk: String) {
        if (s.stopped || chunk.isEmpty()) return
        synchronized(s.lock) {
            // normally a chunk is only the new piece; if it ever comes as the whole text so far, cut the part we already have
            val d = if (s.acc.isNotEmpty() && chunk.length > s.acc.length && chunk.startsWith(s.acc)) chunk.substring(s.acc.length) else chunk
            s.acc += d
            s.buf.append(d)
            s.lock.notifyAll()
        }
    }

    private fun runGenerate(s: Sess, msgsJson: String, system: String, gpu: Boolean, temp: Double) {
        var conv: com.google.ai.edge.litertlm.Conversation? = null
        try {
            if (s.stopped) {
                finish(s, null)
                return
            }
            val e = ensureEngine(gpu)
            // history -> alternating user/model messages (system/tool messages dropped, same role merged); the last one must be the user's
            val arr = JSONArray(msgsJson)
            val roles = ArrayList<String>()
            val texts = ArrayList<String>()
            for (i in 0 until arr.length()) {
                val o = arr.getJSONObject(i)
                val r = if (o.optString("role") == "assistant") "model" else if (o.optString("role") == "user") "user" else continue
                val t = o.optString("content", "")
                if (t.isBlank()) continue
                if (roles.isNotEmpty() && roles.last() == r) texts[texts.size - 1] = texts.last() + "\n" + t
                else {
                    roles.add(r)
                    texts.add(t)
                }
            }
            while (roles.isNotEmpty() && roles.first() != "user") {
                roles.removeAt(0)
                texts.removeAt(0)
            }
            if (roles.isEmpty() || roles.last() != "user") throw IOException("user ka message nahi mila")
            val init = ArrayList<Message>()
            for (i in 0 until roles.size - 1) init.add(if (roles[i] == "user") Message.user(texts[i]) else Message.model(texts[i]))
            val last = texts.last()
            val cfg = ConversationConfig(
                systemInstruction = Contents.of(if (system.isBlank()) "You are a helpful assistant." else system),
                initialMessages = init,
                samplerConfig = SamplerConfig(topK = 40, topP = 0.95, temperature = temp),
            )
            conv = e.createConversation(cfg)
            s.conv = conv
            val latch = CountDownLatch(1)
            conv.sendMessageAsync(last, object : MessageCallback {
                override fun onMessage(message: Message) {
                    push(s, message.toString())
                }

                override fun onDone() {
                    latch.countDown()
                }

                override fun onError(throwable: Throwable) {
                    synchronized(s.lock) { if (s.err == null) s.err = throwable.message ?: throwable.javaClass.simpleName }
                    latch.countDown()
                }
            })
            if (!latch.await(10, TimeUnit.MINUTES)) {
                finish(s, "local model ne 10 minute me jawab nahi diya")
                return
            }
            finish(s, null)
        } catch (e: Throwable) {
            // an engine that failed to start (e.g. GPU) is dropped so the next call starts clean
            if (engine == null) engineBackend = ""
            finish(s, e.message ?: e.javaClass.simpleName)
        } finally {
            try {
                conv?.close()
            } catch (x: Throwable) {
            }
            s.conv = null
        }
    }

    @PluginMethod
    fun poll(call: PluginCall) {
        val id = call.getString("id", "") ?: ""
        val wait = (call.getInt("wait", 250) ?: 250).toLong()
        val s = sessions[id]
        if (s == null) {
            call.reject("local session nahi mila", "NO_SESSION")
            return
        }
        pool.execute {
            var text: String
            var done: Boolean
            var err: String?
            synchronized(s.lock) {
                if (s.buf.isEmpty() && !s.done) {
                    try {
                        s.lock.wait(wait)
                    } catch (e: InterruptedException) {
                    }
                }
                text = s.buf.toString()
                s.buf.setLength(0)
                done = s.done && !s.stopped
                err = s.err
            }
            if (s.stopped) done = true
            if (done) sessions.remove(id)
            val r = JSObject()
            r.put("text", text)
            r.put("done", done)
            if (err != null) r.put("err", err)
            call.resolve(r)
        }
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        val s = sessions[call.getString("id", "") ?: ""]
        if (s != null) {
            s.stopped = true
            // best effort: ask the engine to stop generating (method name not in the docs, so look it up; ignore if it is not there)
            try {
                val c = s.conv
                if (c != null) c.javaClass.methods.firstOrNull { it.name == "cancelProcess" && it.parameterCount == 0 }?.invoke(c)
            } catch (e: Throwable) {
            }
            synchronized(s.lock) { s.lock.notifyAll() }
        }
        call.resolve()
    }
}
