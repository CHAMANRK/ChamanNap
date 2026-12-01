package com.chaman.nap;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Map;
import java.util.LinkedList;
import java.util.List;

/**
 * 1.55000.0 (voice V2 + chat streaming): one streaming POST (Server-Sent Events, OpenAI style) read line by line.
 * Pure Java on purpose (no Android classes) so it is tested against a local HTTP server. The reader thread puts every "data:" payload
 * into a queue; poll() hands the queued lines to JS (long poll, so tokens arrive as soon as they exist).
 * Keys only travel in the request header. They are never logged and never put into an error text.
 */
final class SseSession {
    static boolean allowHttp = false; // tests only: lets a local http:// server be used

    static final class Poll {
        List<String> lines = new ArrayList<>();
        boolean done;
        String err = "";
    }

    int status;
    String errBody = "";

    private HttpURLConnection conn;
    private final Object lock = new Object();
    private final LinkedList<String> queue = new LinkedList<>();
    private boolean done = false;
    private String err = "";
    private volatile boolean closed = false;

    /** Connects, sends the body and reads the status line. status != 200: errBody holds the first part of the answer, nothing streams. */
    static SseSession open(String url, Map<String, String> headers, String body, int connectMs, int readMs) throws IOException {
        if (!(url.startsWith("https://") || (allowHttp && url.startsWith("http://")))) throw new IOException("sirf https URL chalta hai");
        final SseSession s = new SseSession();
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(Math.max(3000, Math.min(60000, connectMs)));
        c.setReadTimeout(Math.max(5000, Math.min(300000, readMs)));
        c.setRequestMethod("POST");
        c.setDoOutput(true);
        c.setRequestProperty("Accept", "text/event-stream");
        c.setRequestProperty("Accept-Encoding", "identity"); // a gzip proxy would hold the tokens back
        if (headers != null) {
            for (Map.Entry<String, String> e : headers.entrySet()) c.setRequestProperty(e.getKey(), e.getValue());
        }
        byte[] b = body.getBytes(StandardCharsets.UTF_8);
        c.setFixedLengthStreamingMode(b.length);
        OutputStream os = c.getOutputStream();
        os.write(b);
        os.flush();
        os.close();
        s.conn = c;
        s.status = c.getResponseCode();
        if (s.status != 200) {
            InputStream es = c.getErrorStream();
            if (es != null) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[512];
                int n, tot = 0;
                try {
                    while (tot < 800 && (n = es.read(buf)) > 0) {
                        bo.write(buf, 0, n);
                        tot += n;
                    }
                } catch (IOException e) {
                    // the first part is enough
                }
                s.errBody = new String(bo.toByteArray(), StandardCharsets.UTF_8);
            }
            s.done = true;
            c.disconnect();
            return s;
        }
        final InputStream in = c.getInputStream();
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                s.pump(in);
            }
        }, "sse-reader");
        t.setDaemon(true);
        t.start();
        return s;
    }

    private void pump(InputStream in) {
        try {
            BufferedReader br = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            String line;
            while (!closed && (line = br.readLine()) != null) {
                if (!line.startsWith("data:")) continue; // comments (keep-alive), event:, id: and blank lines
                String d = line.substring(5);
                if (d.startsWith(" ")) d = d.substring(1);
                push(d);
                if ("[DONE]".equals(d)) break;
            }
        } catch (SocketTimeoutException e) {
            if (!closed) fail("timeout");
        } catch (Exception e) {
            if (!closed) fail(e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage()));
        } finally {
            finish();
            try {
                in.close();
            } catch (Exception e) {
                // ignore
            }
            if (conn != null) conn.disconnect();
        }
    }

    private void push(String d) {
        synchronized (lock) {
            queue.add(d);
            lock.notifyAll();
        }
    }

    private void fail(String m) {
        synchronized (lock) {
            err = m.length() > 160 ? m.substring(0, 160) : m;
        }
    }

    private void finish() {
        synchronized (lock) {
            done = true;
            lock.notifyAll();
        }
    }

    /** Waits up to waitMs for a line (or the end), then returns everything queued. When done is true all lines have been handed over. */
    Poll poll(long waitMs) {
        Poll p = new Poll();
        synchronized (lock) {
            long end = System.currentTimeMillis() + Math.max(0, waitMs);
            while (queue.isEmpty() && !done) {
                long left = end - System.currentTimeMillis();
                if (left <= 0) break;
                try {
                    lock.wait(left);
                } catch (InterruptedException e) {
                    break;
                }
            }
            p.lines.addAll(queue);
            queue.clear();
            p.done = done;
            p.err = err;
        }
        return p;
    }

    void close() {
        closed = true;
        finish();
        HttpURLConnection c = conn;
        if (c != null) {
            try {
                c.disconnect();
            } catch (Exception e) {
                // ignore
            }
        }
    }
}
