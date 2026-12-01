package com.chaman.nap;

// 1.55000.0: tests SseSession (native/SseSession.java) against a local HTTP server on a normal JVM (pure JDK, no org.json needed). Not part of the app.
// Run: javac -d out native/SseSession.java tests/java/com/chaman/nap/SseSessionTest.java && java -cp out com.chaman.nap.SseSessionTest
import com.sun.net.httpserver.HttpServer;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;

public class SseSessionTest {
    static int fails = 0, passes = 0;

    static void ok(boolean c, String m) {
        if (c) { passes++; System.out.println("PASS " + m); } else { fails++; System.out.println("FAIL " + m); }
    }

    static final List<String> seen = new ArrayList<>();
    static volatile CountDownLatch hold = new CountDownLatch(1);

    static List<String> drain(SseSession s, long maxMs) {
        List<String> all = new ArrayList<>();
        long end = System.currentTimeMillis() + maxMs;
        while (System.currentTimeMillis() < end) {
            SseSession.Poll p = s.poll(100);
            all.addAll(p.lines);
            if (p.done) { all.add("#done:" + p.err); break; }
        }
        return all;
    }

    public static void main(String[] a) throws Exception {
        HttpServer srv = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        srv.createContext("/ok", ex -> {
            byte[] req = ex.getRequestBody().readAllBytes();
            seen.add(ex.getRequestHeaders().getFirst("Authorization") + "|" + ex.getRequestHeaders().getFirst("Content-Type") + "|" + ex.getRequestHeaders().getFirst("Accept-Encoding") + "|" + ex.getRequestHeaders().getFirst("Accept") + "|" + new String(req, StandardCharsets.UTF_8));
            ex.getResponseHeaders().add("Content-Type", "text/event-stream");
            ex.sendResponseHeaders(200, 0);
            OutputStream o = ex.getResponseBody();
            o.write(": keep-alive\n\n".getBytes()); o.flush();
            o.write("data: {\"n\":1}\n\n".getBytes()); o.flush();
            try { Thread.sleep(300); } catch (Exception e) { }
            o.write("data:{\"n\":2}\n\n".getBytes()); o.flush();
            o.write("event: x\ndata: {\"t\":\"हिंदी ✓\"}\n\n".getBytes(StandardCharsets.UTF_8)); o.flush();
            o.write("data: [DONE]\n\n".getBytes()); o.flush();
            o.close();
        });
        srv.createContext("/429", ex -> {
            ex.getRequestBody().readAllBytes();
            byte[] b = "{\"error\":\"rate limit\"}".getBytes();
            ex.sendResponseHeaders(429, b.length);
            ex.getResponseBody().write(b); ex.close();
        });
        srv.createContext("/hold", ex -> {
            ex.getRequestBody().readAllBytes();
            ex.getResponseHeaders().add("Content-Type", "text/event-stream");
            ex.sendResponseHeaders(200, 0);
            OutputStream o = ex.getResponseBody();
            try { o.write("data: {\"n\":1}\n\n".getBytes()); o.flush(); hold.await(); } catch (Exception e) { }
            try { o.close(); } catch (Exception e) { }
        });
        srv.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        srv.start();
        String base = "http://127.0.0.1:" + srv.getAddress().getPort();
        SseSession.allowHttp = true;
        Map<String, String> h = new HashMap<>();
        h.put("Authorization", "Bearer KEY123"); h.put("Content-Type", "application/json");

        // 1) normal stream: lines in order, comment skipped, [DONE] delivered, utf-8 ok, first token arrives before the end
        long t0 = System.currentTimeMillis();
        SseSession s = SseSession.open(base + "/ok", h, "{\"stream\":true}", 5000, 5000);
        ok(s.status == 200, "status 200");
        SseSession.Poll first = s.poll(2000);
        long dt = System.currentTimeMillis() - t0;
        ok(first.lines.size() >= 1 && first.lines.get(0).equals("{\"n\":1}") && !first.done, "first token comes before the stream ends (" + dt + " ms)");
        List<String> rest = new ArrayList<>(first.lines); rest.remove(0);
        rest.addAll(drain(s, 3000));
        ok(rest.size() == 4 && rest.get(0).equals("{\"n\":2}") && rest.get(1).contains("हिंदी ✓") && rest.get(2).equals("[DONE]") && rest.get(3).startsWith("#done:"), "rest in order incl. utf-8 and [DONE] (" + rest + ")");
        ok(rest.get(3).equals("#done:"), "no error at the end");
        ok(seen.size() == 1 && seen.get(0).equals("Bearer KEY123|application/json|identity|text/event-stream|{\"stream\":true}"), "headers + body sent (" + seen + ")");

        // 2) HTTP error: status + body, nothing streams
        SseSession e = SseSession.open(base + "/429", h, "{}", 5000, 5000);
        ok(e.status == 429 && e.errBody.contains("rate limit"), "429 gives status and body");
        SseSession.Poll ep = e.poll(50);
        ok(ep.done && ep.lines.isEmpty(), "error session is done at once");

        // 3) close() in the middle ends the stream without an error text
        SseSession c = SseSession.open(base + "/hold", h, "{}", 5000, 5000);
        SseSession.Poll p1 = c.poll(1500);
        ok(p1.lines.size() == 1 && !p1.done, "held stream: first line, not done");
        c.close();
        SseSession.Poll p2 = c.poll(1500);
        ok(p2.done && p2.err.isEmpty(), "close() ends it, no error");

        // 4) read timeout: idle stream ends with "timeout"
        SseSession w = SseSession.open(base + "/hold", h, "{}", 5000, 5000);
        // (readMs is clamped to >= 5000, so wait for it)
        List<String> got = drain(w, 9000);
        ok(got.size() == 2 && got.get(1).equals("#done:timeout"), "idle stream ends with timeout (" + got + ")");

        // 5) https only
        SseSession.allowHttp = false;
        boolean refused = false;
        try { SseSession.open(base + "/ok", h, "{}", 5000, 5000); } catch (Exception x) { refused = true; }
        ok(refused, "http:// refused when not in test mode");

        // 6) nothing listening: IOException (JS maps it to a normal network error)
        SseSession.allowHttp = true;
        boolean net = false;
        try { SseSession.open("http://127.0.0.1:1/x", h, "{}", 3000, 5000); } catch (Exception x) { net = true; }
        ok(net, "connection refused throws");

        hold.countDown();
        srv.stop(0);
        System.out.println("\n" + passes + " pass, " + fails + " fail");
        System.exit(fails == 0 ? 0 : 1);
    }
}
