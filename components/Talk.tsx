"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Recorder from "./Recorder";
import ScoreEntry from "./ScoreEntry";
import { speak, stopSpeaking, unlockSpeech } from "@/lib/tts";
import { useRecorder } from "@/lib/useRecorder";
import { newSession, type SessionState, type TurnResponse } from "@/lib/session";
import { appConfig } from "@/config/app.config";
import type { ClientRubric, DeliverySignals, Evaluation } from "@/lib/types";

type Phase =
  | "idle"       // the Speak button, nothing has happened yet
  | "speaking"   // we are talking, they are listening
  | "listening"  // their turn, recording
  | "thinking"   // transcribing or scoring
  | "feedback";  // marks on screen

type Mode = "handsFree" | "manual";

type Feedback = {
  evaluation: Evaluation;
  transcript: string;
  signals: DeliverySignals;
};

const MODE_KEY = "sayit.mode.v1";

export default function Talk({ thinkingLines }: { thinkingLines: string[] }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [mode, setMode] = useState<Mode>(appConfig.conversation.handsFree ? "handsFree" : "manual");
  const [state, setState] = useState<SessionState | null>(null);
  const [caption, setCaption] = useState<string[]>([]);
  const [question, setQuestion] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [rubric, setRubric] = useState<ClientRubric | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const emptyStreakRef = useRef(0);

  const recorder = useRecorder();

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => setRubric(d.rubric))
      .catch(() => {});
    try {
      const saved = localStorage.getItem(MODE_KEY);
      if (saved === "handsFree" || saved === "manual") setMode(saved);
    } catch {
      /* localStorage unavailable; default mode stands */
    }
    return stopSpeaking;
  }, []);

  function setModePersisted(next: Mode) {
    setMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      /* best effort */
    }
  }

  const fallbackToManual = useCallback((message: string) => {
    setModePersisted("manual");
    setError(message);
    void speak(message);
    setPhase("listening");
  }, []);

  /** Speaks each line in turn, showing it as a caption as it goes. Barge-in cuts it short in hands-free mode. */
  const say = useCallback(
    async (lines: string[], opts?: { allowBargeIn?: boolean }) => {
      setPhase("speaking");
      setCaption([]);
      for (const line of lines) {
        setCaption((prev) => [...prev, line]);
        if (mode === "handsFree" && opts?.allowBargeIn) {
          const interrupted = await new Promise<boolean>((resolve) => {
            const disarm = recorder.armBargeIn(() => {
              stopSpeaking();
              disarm();
              resolve(true);
            });
            speak(line).then(() => {
              disarm();
              resolve(false);
            });
          });
          if (interrupted) return;
        } else {
          await speak(line);
        }
      }
    },
    [mode, recorder.armBargeIn]
  );

  const turn = useCallback(
    async (payload: Record<string, unknown>) => {
      setError(null);
      try {
        const res = await fetch("/api/turn", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as TurnResponse & { error?: string };
        if (!res.ok) {
          setError(data.error ?? "Something went wrong.");
          setPhase(feedback ? "feedback" : "idle");
          return null;
        }
        setState(data.state);
        setQuestion(data.question ?? null);
        if (data.evaluation) {
          setFeedback({
            evaluation: data.evaluation,
            transcript: data.transcript ?? "",
            signals: data.signals as DeliverySignals,
          });
        }
        const allowBargeIn = !data.evaluation && data.state.stage !== "done";
        await say(data.say, { allowBargeIn });
        setPhase(data.evaluation ? "feedback" : "listening");
        return data;
      } catch {
        setError("Could not reach the server. Check your connection.");
        setPhase("idle");
        return null;
      }
    },
    [say, feedback]
  );

  /** The one button on the page. */
  async function begin() {
    unlockSpeech();
    const fresh = newSession();
    setState(fresh);
    setFeedback(null);
    if (mode === "handsFree") {
      const ok = await recorder.prepare();
      if (!ok) fallbackToManual("I couldn't reach your microphone, so I've switched to tap-to-speak.");
    }
    await turn({ state: fresh });
  }

  const handleRecording = useCallback(
    async (blob: Blob, opts?: { auto?: boolean }) => {
      if (!state) return;
      setPhase("thinking");
      setStatus("Listening back");

      try {
        const form = new FormData();
        form.append("audio", blob, "answer.webm");
        const res = await fetch("/api/transcribe", { method: "POST", body: form });
        const data = await res.json();

        if (!res.ok) {
          if (opts?.auto) {
            emptyStreakRef.current += 1;
            if (emptyStreakRef.current >= 2) {
              emptyStreakRef.current = 0;
              fallbackToManual(
                "I'm having trouble hearing you, so I've switched to tap-to-speak. Tap the mic when you're ready."
              );
              return;
            }
            setPhase("listening"); // silent re-arm, no error shown
            return;
          }
          setError(data.error ?? "Could not hear that.");
          setPhase("listening");
          return;
        }

        emptyStreakRef.current = 0;
        if (state.stage === "answer" && thinkingLines.length) {
          const line = thinkingLines[Math.floor(Math.random() * thinkingLines.length)];
          void speak(line);
        }
        setStatus(state.stage === "answer" ? "Marking your answer" : "One moment");
        await turn({ state, transcript: data.transcript, signals: data.signals });
      } catch {
        if (opts?.auto) {
          emptyStreakRef.current += 1;
          if (emptyStreakRef.current >= 2) {
            emptyStreakRef.current = 0;
            fallbackToManual("I'm having trouble reaching the server, so I've switched to tap-to-speak.");
            return;
          }
          setPhase("listening");
          return;
        }
        setError("Could not send the recording. Try again.");
        setPhase("listening");
      } finally {
        setStatus("");
      }
    },
    [state, turn, thinkingLines, fallbackToManual]
  );

  /** Hands-free: as soon as we're waiting on the learner, arm the mic on its own. */
  useEffect(() => {
    if (phase !== "listening" || mode !== "handsFree" || !state) return;
    let active = true;
    (async () => {
      const blob = await recorder.listen({
        leadInMs: appConfig.conversation.leadInMs,
        silenceHoldMs: appConfig.conversation.silenceHoldMs,
        minSpeechMs: appConfig.conversation.minSpeechMs,
        noiseFloorMs: appConfig.conversation.noiseFloorMs,
        ambientThresholdMultiplier: appConfig.conversation.ambientThresholdMultiplier,
        minThreshold: appConfig.conversation.minThreshold,
        maxRecordMs: appConfig.recording.maxSec * 1000,
      });
      if (!active) return;
      if (!blob) {
        fallbackToManual("I couldn't reach your microphone, so I've switched to tap-to-speak.");
        return;
      }
      await handleRecording(blob, { auto: true });
    })();
    return () => {
      active = false;
      void recorder.stop();
    };
  }, [phase, mode, state, recorder.listen, recorder.stop, handleRecording, fallbackToManual]);

  useEffect(() => {
    if (phase === "feedback") {
      feedbackRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [phase]);

  async function keepGoing() {
    if (!state) return;
    setFeedback(null);
    setPhase("thinking");
    setStatus("Finding your next question");
    await turn({ state, action: "next" });
    setStatus("");
  }

  async function onManualToggle() {
    if (recorder.state === "recording") {
      const blob = await recorder.stop();
      if (blob) await handleRecording(blob);
    } else {
      await recorder.start();
    }
  }

  async function onFinishListening() {
    const blob = await recorder.finishListening();
    if (blob) await handleRecording(blob);
  }

  function toggleMode() {
    setModePersisted(mode === "handsFree" ? "manual" : "handsFree");
  }

  const modeToggle = (
    <button type="button" className="btn btn-quiet mode-switch" onClick={toggleMode}>
      {mode === "handsFree" ? "Switch to tap-to-speak" : "Switch to hands-free"}
    </button>
  );

  /* ── Opening screen ──────────────────────────────────────────────── */

  if (phase === "idle" && !state) {
    return (
      <div className="opening">
        <span className="ipa">/ˈseɪ ɪt/</span>
        <h1 className="hero-word">Talk to me in English.</h1>
        <p className="lede">
          I'll ask, you answer out loud, and I'll tell you how it went.
        </p>
        <button type="button" className="start" onClick={begin}>
          Speak
        </button>
        <p className="hint">Works best with headphones. You'll need to allow the microphone.</p>
        {modeToggle}
        {error ? <p className="notice">{error}</p> : null}
      </div>
    );
  }

  /* ── The conversation ────────────────────────────────────────────── */

  return (
    <div className="stack-l">
      <div className="btn-row" style={{ justifyContent: "flex-end" }}>
        {modeToggle}
      </div>

      <div className="plate stack-s">
        <span className="label">
          {phase === "speaking" ? "Listen" : question ? "Your question" : "Say it"}
        </span>
        {caption.map((line, i) => (
          <p key={i} className={i === caption.length - 1 && question ? "question-text" : "said"}>
            {line}
          </p>
        ))}
      </div>

      {phase === "listening" ? (
        <Recorder
          mode={mode}
          recorderState={recorder.state}
          elapsed={recorder.elapsed}
          level={recorder.level}
          error={recorder.error}
          silenceRemainingMs={recorder.silenceRemainingMs}
          onManualToggle={onManualToggle}
          onFinishListening={onFinishListening}
        />
      ) : null}

      {phase === "thinking" ? (
        <div className="working">
          <span className="pulse" /> {status || "Thinking"}
        </div>
      ) : null}

      {phase === "speaking" ? (
        <div className="working">
          <span className="pulse" /> Speaking
        </div>
      ) : null}

      {error ? <p className="notice">{error}</p> : null}

      {phase === "feedback" && feedback && rubric ? (
        <div ref={feedbackRef} className="stack-l">
          <div className="stack-s">
            <span className="label">What we heard</span>
            <p className="transcript">{feedback.transcript}</p>
          </div>

          <div className="signal-grid">
            <Signal label="Words" value={String(feedback.signals.wordCount)} />
            <Signal label="Per minute" value={String(feedback.signals.wordsPerMinute)} />
            <Signal label="Fillers" value={String(feedback.signals.fillerCount)} />
            <Signal label="Seconds" value={String(feedback.signals.durationSec)} />
          </div>

          <ScoreEntry rubric={rubric} evaluation={feedback.evaluation} />

          <button type="button" className="btn" onClick={keepGoing}>
            Another question
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Signal({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="signal-val">{value}</div>
      <span className="label">{label}</span>
    </div>
  );
}
