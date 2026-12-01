package com.chaman.nap;

/**
 * 1.56000.0 (voice V3, barge-in): decides when the person speaks OVER Chaman's own voice. Pure Java (no Android classes), tested on a normal JVM.
 * Input: 16 kHz mono PCM frames of 20 ms from the mic. The mic also hears Chaman through the speaker (echo), so a fixed loudness limit is not enough:
 *  - env follows the echo level (fast up, slow down) while nobody speaks over it;
 *  - speech over it = frame loudness above max(minAbs, env * factor) for needFrames frames in a row;
 *  - grace(): at the start of every spoken piece the echo level jumps, so for a short time only env is updated and nothing can trigger.
 * sens 1 = low (hard to trigger), 2 = normal, 3 = high (easy to trigger).
 */
final class BargeVad {
    static final int FRAME = 320;           // samples per 20 ms at 16 kHz
    static final double DECAY = 0.995;      // env half-life about 2.8 s
    static final int GRACE_FRAMES = 15;     // 300 ms after every piece start
    static final int START_FRAMES = 30;     // 600 ms to learn the echo level when the monitor starts

    private final double factor;
    private final int minAbs, needFrames;
    private double env = 0;
    private int run = 0;
    private volatile int grace = START_FRAMES;
    private volatile boolean hit = false;
    private volatile int level = 0;

    BargeVad(int sens) {
        if (sens <= 1) { factor = 2.2; minAbs = 2500; needFrames = 18; }
        else if (sens == 2) { factor = 1.8; minAbs = 1500; needFrames = 14; }
        else { factor = 1.4; minAbs = 900; needFrames = 10; }
    }

    /** A new spoken piece starts: the echo level is about to change. Safe to call from another thread. */
    void grace() {
        grace = GRACE_FRAMES;
    }

    boolean hit() {
        return hit;
    }

    int level() {
        return level;
    }

    int env() {
        return (int) env;
    }

    void frame(short[] pcm, int n) {
        if (n <= 0 || hit) return;
        double sum = 0;
        for (int i = 0; i < n; i++) sum += (double) pcm[i] * pcm[i];
        double rms = Math.sqrt(sum / n);
        level = (int) rms;
        int g = grace;
        if (g > 0) {
            grace = g - 1;
            run = 0;
            env = Math.max(rms, env * DECAY);
            return;
        }
        boolean loud = rms > Math.max(minAbs, env * factor);
        if (loud) {
            env *= DECAY;   // speech must not pull the echo level up
            if (++run >= needFrames) hit = true;
        } else {
            run = 0;
            env = Math.max(rms, env * DECAY);
        }
    }
}
