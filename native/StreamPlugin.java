package com.chaman.nap;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// 1.55000.0: streaming HTTP (SSE) for the AI providers. JS calls open() once, then poll() in a loop until done, or close().
// open  {url, headers:{}, body:string, connectMs, readMs} -> {status, id} (status 200) or {status, body} (any other status). Network failure: reject code NET.
// poll  {id, wait} -> {lines:[data payloads], done, err}
// close {id}
// The key is only in the request header; nothing here logs it or returns it.
@CapacitorPlugin(name = "Stream")
public class StreamPlugin extends Plugin {

    private final ExecutorService ex = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, SseSession> sess = new ConcurrentHashMap<>();
    private int uid = 0;

    @PluginMethod
    public void open(final PluginCall call) {
        final String url = call.getString("url", "");
        final String body = call.getString("body", "");
        final int connectMs = call.getInt("connectMs", 20000);
        final int readMs = call.getInt("readMs", 45000);
        final Map<String, String> headers = new HashMap<>();
        JSObject ho = call.getObject("headers");
        if (ho != null) {
            Iterator<String> it = ho.keys();
            while (it.hasNext()) {
                String k = it.next();
                headers.put(k, ho.optString(k, ""));
            }
        }
        ex.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    SseSession s = SseSession.open(url, headers, body, connectMs, readMs);
                    JSObject r = new JSObject();
                    r.put("status", s.status);
                    if (s.status == 200) {
                        String id;
                        synchronized (StreamPlugin.this) {
                            id = "s" + (++uid);
                        }
                        sess.put(id, s);
                        r.put("id", id);
                    } else {
                        r.put("body", s.errBody);
                    }
                    call.resolve(r);
                } catch (Exception e) {
                    String m = e.getMessage();
                    call.reject(m == null || m.isEmpty() ? e.getClass().getSimpleName() : m, "NET");
                }
            }
        });
    }

    @PluginMethod
    public void poll(final PluginCall call) {
        final String id = call.getString("id", "");
        final int wait = call.getInt("wait", 250);
        final SseSession s = sess.get(id);
        if (s == null) {
            call.reject("stream nahi mila", "NO_SESSION");
            return;
        }
        ex.execute(new Runnable() {
            @Override
            public void run() {
                SseSession.Poll p = s.poll(wait);
                JSArray arr = new JSArray();
                for (String l : p.lines) arr.put(l);
                JSObject r = new JSObject();
                r.put("lines", arr);
                r.put("done", p.done);
                r.put("err", p.err);
                if (p.done) sess.remove(id);
                call.resolve(r);
            }
        });
    }

    @PluginMethod
    public void close(PluginCall call) {
        SseSession s = sess.remove(call.getString("id", ""));
        if (s != null) s.close();
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        for (SseSession s : sess.values()) s.close();
        sess.clear();
        super.handleOnDestroy();
    }
}
