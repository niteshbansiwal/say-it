"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { appConfig } from "@/config/app.config";

export type RecorderState =
  | "idle"
  | "requesting"
  | "monitoring"
  | "recording"
  | "stopped"
  | "denied";

export type VadOptions = {
  leadInMs: number;
  silenceHoldMs: number;
  minSpeechMs: number;
  noiseFloorMs: number;
  maxRecordMs: number;
  ambientThresholdMultiplier: number;
  minThreshold: number;
};

type Mode = "idle" | "manual" | "vad" | "monitor";

type VadState = {
  options: VadOptions;
  calibSamples: number[];
  calibDone: boolean;
  ambient: number;
  threshold: number;
  armed: boolean;
  lastVoiceAt: number;
  lastFrameAt: number;
  speechMs: number;
};

type BargeState = {
  startedAt: number;
  speechStartedAt: number | null;
  onTrigger: () => void;
};

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return appConfig.recording.mimeCandidates.find((t) => MediaRecorder.isTypeSupported(t));
}

/**
 * Owns one persistent mic stream + audio graph for the whole session, reused
 * across three uses: manual tap-to-record, hands-free listen-and-auto-stop,
 * and speaking-phase barge-in monitoring. A single rAF loop drives whichever
 * of those is currently active.
 */
export function useRecorder() {
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [silenceRemainingMs, setSilenceRemainingMs] = useState<number | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const bufferRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const ensureStreamPromiseRef = useRef<Promise<MediaStream> | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const resolveRef = useRef<((blob: Blob | null) => void) | null>(null);

  const modeRef = useRef<Mode>("idle");
  const startedAtRef = useRef(0);
  const ambientRef = useRef(0); // last calibrated ambient RMS, reused by barge-in
  const vadStateRef = useRef<VadState | null>(null);
  const bargeStateRef = useRef<BargeState | null>(null);

  const rafRef = useRef<number | null>(null);
  const loopRunningRef = useRef(false);

  const stopLoop = useCallback(() => {
    loopRunningRef.current = false;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  const stop = useCallback((): Promise<Blob | null> => {
    stopLoop();
    setSilenceRemainingMs(null);
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return Promise.resolve(null);
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      recorder.stop();
    });
  }, [stopLoop]);

  const tick = useCallback(() => {
    const analyser = analyserRef.current;
    const buffer = bufferRef.current;
    let rawRms = 0;
    if (analyser && buffer) {
      analyser.getByteTimeDomainData(buffer);
      let sum = 0;
      for (let i = 0; i < buffer.length; i++) {
        const v = (buffer[i] - 128) / 128;
        sum += v * v;
      }
      rawRms = Math.sqrt(sum / buffer.length);
      setLevel((prev) => prev * 0.7 + Math.min(1, rawRms * 4) * 0.3);
    }

    const now = Date.now();

    if (modeRef.current === "manual") {
      const elapsedMs = now - startedAtRef.current;
      setElapsed(elapsedMs / 1000);
      if (elapsedMs >= appConfig.recording.maxSec * 1000) {
        void stop();
        return;
      }
    } else if (modeRef.current === "vad") {
      const vs = vadStateRef.current;
      if (vs) {
        const elapsedMs = now - startedAtRef.current;
        setElapsed(elapsedMs / 1000);

        if (!vs.calibDone) {
          if (elapsedMs <= vs.options.noiseFloorMs) {
            vs.calibSamples.push(rawRms);
          } else {
            const mean = vs.calibSamples.length
              ? vs.calibSamples.reduce((a, b) => a + b, 0) / vs.calibSamples.length
              : 0;
            vs.ambient = mean;
            vs.threshold = Math.max(vs.options.minThreshold, mean * vs.options.ambientThresholdMultiplier);
            vs.calibDone = true;
            ambientRef.current = mean;
          }
        }

        const speaking = vs.calibDone && rawRms > vs.threshold;
        if (speaking) {
          if (vs.lastFrameAt) vs.speechMs += now - vs.lastFrameAt;
          vs.armed = true;
          vs.lastVoiceAt = now;
        }
        vs.lastFrameAt = now;

        setSilenceRemainingMs(
          vs.armed && !speaking ? Math.max(0, vs.options.silenceHoldMs - (now - vs.lastVoiceAt)) : null
        );

        const stopBySilence =
          vs.armed &&
          elapsedMs > vs.options.leadInMs &&
          now - vs.lastVoiceAt > vs.options.silenceHoldMs &&
          vs.speechMs > vs.options.minSpeechMs;
        const stopByMax = elapsedMs > vs.options.maxRecordMs;

        if (stopBySilence || stopByMax) {
          void stop();
          return;
        }
      }
    } else if (modeRef.current === "monitor") {
      const bs = bargeStateRef.current;
      if (bs) {
        const elapsedMs = now - bs.startedAt;
        const threshold = Math.max(
          appConfig.conversation.minThreshold,
          ambientRef.current * appConfig.conversation.bargeInAmbientMultiplier
        );
        const speaking = rawRms > threshold;

        if (elapsedMs > appConfig.conversation.bargeInGuardMs) {
          if (speaking) {
            if (!bs.speechStartedAt) bs.speechStartedAt = now;
            if (now - bs.speechStartedAt > appConfig.conversation.bargeInMs) {
              const onTrigger = bs.onTrigger;
              bargeStateRef.current = null;
              modeRef.current = "idle";
              setState("idle");
              stopLoop();
              onTrigger();
              return;
            }
          } else {
            bs.speechStartedAt = null;
          }
        }
      }
    }

    if (loopRunningRef.current) rafRef.current = requestAnimationFrame(tick);
  }, [stop, stopLoop]);

  const ensureLoopRunning = useCallback(() => {
    if (loopRunningRef.current) return;
    loopRunningRef.current = true;
    rafRef.current = requestAnimationFrame(tick);
  }, [tick]);

  const ensureStream = useCallback((): Promise<MediaStream> => {
    if (streamRef.current) return Promise.resolve(streamRef.current);
    if (ensureStreamPromiseRef.current) return ensureStreamPromiseRef.current;

    const p = (async () => {
      try {
        setError(null);
        setState("requesting");
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        streamRef.current = stream;

        const Ctx = window.AudioContext ?? (window as any).webkitAudioContext;
        const ctx: AudioContext = new Ctx();
        audioCtxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        analyserRef.current = analyser;
        bufferRef.current = new Uint8Array(analyser.frequencyBinCount);

        setState("idle");
        return stream;
      } catch (err) {
        ensureStreamPromiseRef.current = null;
        setState("denied");
        setError(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "Microphone access is blocked. Allow it in your browser settings, then reload."
            : "No microphone found. Check that one is connected and try again."
        );
        throw err;
      }
    })();

    ensureStreamPromiseRef.current = p;
    return p;
  }, []);

  const beginRecording = useCallback(
    (kind: "manual" | "vad") => {
      const stream = streamRef.current;
      if (!stream) return;
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType ?? "audio/webm" });
        modeRef.current = "idle";
        setState("stopped");
        resolveRef.current?.(blob);
        resolveRef.current = null;
      };

      recorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsed(0);
      setError(null);
      modeRef.current = kind;
      recorder.start();
      setState("recording");
      ensureLoopRunning();
    },
    [ensureLoopRunning]
  );

  /** Acquires the persistent mic + audio graph without recording. Safe to call early, e.g. on the opening tap. */
  const prepare = useCallback(async (): Promise<boolean> => {
    try {
      await ensureStream();
      return true;
    } catch {
      return false;
    }
  }, [ensureStream]);

  /** Manual tap-to-record. */
  const start = useCallback(async () => {
    try {
      await ensureStream();
    } catch {
      return;
    }
    beginRecording("manual");
  }, [ensureStream, beginRecording]);

  /** Hands-free: records immediately and auto-stops via voice activity detection. */
  const listen = useCallback(
    (vad: VadOptions): Promise<Blob | null> => {
      return (async () => {
        try {
          await ensureStream();
        } catch {
          return null;
        }
        if (typeof MediaRecorder === "undefined") {
          setState("denied");
          setError("Recording is not supported in this browser.");
          return null;
        }
        vadStateRef.current = {
          options: vad,
          calibSamples: [],
          calibDone: false,
          ambient: 0,
          threshold: Infinity,
          armed: false,
          lastVoiceAt: 0,
          lastFrameAt: 0,
          speechMs: 0,
        };
        return new Promise<Blob | null>((resolve) => {
          resolveRef.current = resolve;
          beginRecording("vad");
        });
      })();
    },
    [ensureStream, beginRecording]
  );

  /** Manual "I'm done" escape hatch while hands-free listening is in progress. */
  const finishListening = useCallback((): Promise<Blob | null> => {
    return stop();
  }, [stop]);

  /**
   * Monitor-only: watches for sustained speech while the app is talking, without
   * recording. Call fresh for each spoken line so the guard window resets.
   */
  const armBargeIn = useCallback(
    (onTrigger: () => void): (() => void) => {
      if (!analyserRef.current) return () => {};
      bargeStateRef.current = { startedAt: Date.now(), speechStartedAt: null, onTrigger };
      modeRef.current = "monitor";
      setState("monitoring");
      ensureLoopRunning();
      return () => {
        if (modeRef.current === "monitor") {
          modeRef.current = "idle";
          setState((s) => (s === "monitoring" ? "idle" : s));
          stopLoop();
        }
        bargeStateRef.current = null;
      };
    },
    [ensureLoopRunning, stopLoop]
  );

  const reset = useCallback(() => {
    setState("idle");
    setElapsed(0);
    setError(null);
    setSilenceRemainingMs(null);
  }, []);

  /** Full teardown: stops tracks, closes the audio context. Only for unmount/session end. */
  const release = useCallback(() => {
    stopLoop();
    recorderRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    analyserRef.current = null;
    bufferRef.current = null;
    ensureStreamPromiseRef.current = null;
    modeRef.current = "idle";
    setState("idle");
    setLevel(0);
    setElapsed(0);
    setSilenceRemainingMs(null);
  }, [stopLoop]);

  useEffect(() => release, [release]);

  return {
    state,
    elapsed,
    level,
    error,
    silenceRemainingMs,
    prepare,
    start,
    stop,
    listen,
    finishListening,
    armBargeIn,
    reset,
    release,
  };
}
