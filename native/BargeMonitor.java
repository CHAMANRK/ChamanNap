package com.chaman.nap;

import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.NoiseSuppressor;

/**
 * 1.56000.0 (voice V3, barge-in): listens to the mic while Chaman speaks and latches hit when the person talks over it (BargeVad decides).
 * Source VOICE_COMMUNICATION (the platform echo canceller works on it on most phones) + AcousticEchoCanceler / NoiseSuppressor when the phone has them.
 * Nothing is recorded to disk, no audio leaves this class: only a loudness number is kept. stop() releases the mic (the speech recognizer needs it next).
 */
final class BargeMonitor {
    static final int RATE = 16000;

    private final BargeVad vad;
    private volatile boolean running = false;
    private Thread th;
    private AudioRecord rec;
    private AcousticEchoCanceler aec;
    private NoiseSuppressor ns;
    boolean aecOn = false, nsOn = false;

    BargeMonitor(int sens) {
        vad = new BargeVad(sens);
    }

    /** null = running, otherwise the error text. */
    String start() {
        try {
            int min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
            if (min <= 0) return "mic buffer nahi mila";
            int buf = Math.max(min, BargeVad.FRAME * 2 * 8);
            rec = new AudioRecord(MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, buf);
            if (rec.getState() != AudioRecord.STATE_INITIALIZED) {
                release();
                return "mic nahi khula (doosra app use kar raha ho sakta hai)";
            }
            try {
                if (AcousticEchoCanceler.isAvailable()) {
                    aec = AcousticEchoCanceler.create(rec.getAudioSessionId());
                    if (aec != null) { aec.setEnabled(true); aecOn = true; }
                }
            } catch (Exception e) { /* optional */ }
            try {
                if (NoiseSuppressor.isAvailable()) {
                    ns = NoiseSuppressor.create(rec.getAudioSessionId());
                    if (ns != null) { ns.setEnabled(true); nsOn = true; }
                }
            } catch (Exception e) { /* optional */ }
            rec.startRecording();
            if (rec.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) {
                release();
                return "mic start nahi hua";
            }
            running = true;
            th = new Thread(new Runnable() {
                @Override
                public void run() {
                    pump();
                }
            }, "barge-mic");
            th.setDaemon(true);
            th.start();
            return null;
        } catch (SecurityException e) {
            release();
            return "mic permission nahi hai";
        } catch (Exception e) {
            release();
            return "barge-in mic fail: " + e.getClass().getSimpleName();
        }
    }

    private void pump() {
        short[] f = new short[BargeVad.FRAME];
        AudioRecord r = rec;
        while (running && r != null) {
            int n = r.read(f, 0, f.length);
            if (n < 0) break;
            vad.frame(f, n);
        }
    }

    void grace() {
        vad.grace();
    }

    boolean hit() {
        return vad.hit();
    }

    int level() {
        return vad.level();
    }

    int env() {
        return vad.env();
    }

    boolean running() {
        return running;
    }

    void stop() {
        running = false;
        Thread t = th;
        th = null;
        if (t != null) {
            try { t.join(300); } catch (InterruptedException e) { /* ignore */ }
        }
        release();
    }

    private void release() {
        running = false;
        try { if (aec != null) aec.release(); } catch (Exception e) { /* ignore */ }
        try { if (ns != null) ns.release(); } catch (Exception e) { /* ignore */ }
        aec = null;
        ns = null;
        AudioRecord r = rec;
        rec = null;
        if (r != null) {
            try { r.stop(); } catch (Exception e) { /* ignore */ }
            try { r.release(); } catch (Exception e) { /* ignore */ }
        }
    }
}
