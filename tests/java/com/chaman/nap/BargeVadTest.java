package com.chaman.nap;

// 1.56000.0: tests BargeVad (native/BargeVad.java) on a normal JVM, no Android needed. Not part of the app.
// Run: javac -d out native/BargeVad.java tests/java/com/chaman/nap/BargeVadTest.java && java -cp out com.chaman.nap.BargeVadTest
public class BargeVadTest {
    static int fails = 0, passes = 0;

    static void ok(boolean c, String m) {
        if (c) { passes++; System.out.println("PASS " + m); } else { fails++; System.out.println("FAIL " + m); }
    }

    // frames of 20 ms with loudness (rms) = amp
    static void feed(BargeVad v, int amp, int ms) {
        short[] f = new short[BargeVad.FRAME];
        for (int i = 0; i < f.length; i++) f[i] = (short) ((i & 1) == 0 ? amp : -amp);
        for (int t = 0; t < ms; t += 20) v.frame(f, f.length);
    }

    public static void main(String[] a) {
        BargeVad v = new BargeVad(2);
        feed(v, 100, 3000);
        ok(!v.hit(), "quiet room, 3 s: no hit");

        v = new BargeVad(2);
        feed(v, 3000, 5000);
        ok(!v.hit() && v.env() > 2500, "steady echo (rms 3000) for 5 s: no hit, echo level learned (" + v.env() + ")");

        v = new BargeVad(2);
        feed(v, 3000, 2000);
        feed(v, 9000, 300);
        ok(v.hit(), "speech 9000 over echo 3000 for 300 ms: hit (normal)");

        v = new BargeVad(2);
        feed(v, 3000, 2000);
        feed(v, 9000, 200);
        feed(v, 3000, 500);
        feed(v, 9000, 200);
        ok(!v.hit(), "two short bursts (200 ms each, normal): no hit");

        v = new BargeVad(3);
        feed(v, 3000, 2000);
        feed(v, 9000, 200);
        ok(v.hit(), "same 200 ms burst: hit with high sensitivity");

        v = new BargeVad(1);
        feed(v, 3000, 2000);
        feed(v, 9000, 300);
        ok(!v.hit(), "low sensitivity: 300 ms is not enough");
        feed(v, 9000, 100);
        ok(v.hit(), "low sensitivity: 400 ms hits");

        // a louder piece starts: echo jumps 3000 -> 7000
        v = new BargeVad(2);
        feed(v, 3000, 2000);
        feed(v, 7000, 600);
        ok(v.hit(), "echo jump without grace(): false hit (this is why grace() exists)");
        v = new BargeVad(2);
        feed(v, 3000, 2000);
        v.grace();
        feed(v, 7000, 600);
        ok(!v.hit(), "echo jump after grace(): no hit");
        feed(v, 7000, 3000);
        ok(!v.hit(), "and the new echo level is learned (" + v.env() + ")");

        // quiet room: person talks
        v = new BargeVad(2);
        feed(v, 150, 1500);
        feed(v, 2000, 400);
        ok(v.hit(), "quiet room, speech rms 2000 for 400 ms: hit");
        v = new BargeVad(2);
        feed(v, 150, 1500);
        feed(v, 1000, 2000);
        ok(!v.hit(), "rms 1000 (below the minimum) never hits");

        // speech must not raise the echo level: after a missed burst the next one still counts
        v = new BargeVad(2);
        feed(v, 3000, 2000);
        feed(v, 9000, 260);
        int e1 = v.env();
        ok(!v.hit() && e1 < 3300, "speech frames do not pull the echo level up (" + e1 + ")");

        // click: 40 ms
        v = new BargeVad(3);
        feed(v, 3000, 2000);
        feed(v, 12000, 40);
        ok(!v.hit(), "40 ms click: no hit even on high");

        // hit stays latched
        v = new BargeVad(3);
        feed(v, 3000, 2000);
        feed(v, 9000, 300);
        feed(v, 100, 1000);
        ok(v.hit(), "hit stays latched until the monitor is stopped");

        System.out.println("\n" + passes + " pass, " + fails + " fail");
        System.exit(fails == 0 ? 0 : 1);
    }
}
