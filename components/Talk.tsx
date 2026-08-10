"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Recorder from "./Recorder";
import ScoreEntry from "./ScoreEntry";
import { speak, stopSpeaking, unlockSpeech } from "@/lib/tts";
import { newSession, type SessionState, type TurnResponse } from "@/lib/session";
import type { ClientRubric, DeliverySignals, Evaluation } from "@/lib/types";

type Phase =
  | "idle"       // the Speak button, nothing has happened yet
  | "speaking"   // we are talking, they are listening
  | "listening"  // their turn, recording
  | "thinking"   // transcribing or scoring
  | "feedback";  // marks on screen

type Feedback = {
  evaluation: Evaluation;
  transcript: string;
  signals: DeliverySignals;
};

export default function Talk() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [state, setState] = useState<SessionState | null>(null);
  const [caption, setCaption] = useState<string[]>([]);
  const [question, setQuestion] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [rubric, setRubric] = useState<ClientRubric | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const feedbackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then((d) => setRubric(d.rubric))
      .catch(() => {});
    return stopSpeaking;
  }, []);

  /** Speaks each line in turn, showing it as a caption as it goes. */
  const say = useCallback(async (lines: string[]) => {
    setPhase("speaking");
    setCaption([]);
    for (const line of lines) {
      setCaption((prev) => [...prev, line]);
      await speak(line);
    }
  }, []);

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
        await say(data.say);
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
    await turn({ state: fresh });
  }

  const handleRecording = useCallback(
    async (blob: Blob) => {
      if (!state) return;
      setPhase("thinking");
      setStatus("Listening back");

      try {
        const form = new FormData();
        form.append("audio", blob, "answer.webm");
        const res = await fetch("/api/transcribe", { method: "POST", body: form });
        const data = await res.json();

        if (!res.ok) {
          setError(data.error ?? "Could not hear that.");
          setPhase("listening");
          return;
        }

        setStatus(state.stage === "answer" ? "Marking your answer" : "One moment");
        await turn({ state, transcript: data.transcript, signals: data.signals });
      } catch {
        setError("Could not send the recording. Try again.");
        setPhase("listening");
      } finally {
        setStatus("");
      }
    },
    [state, turn]
  );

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
        {error ? <p className="notice">{error}</p> : null}
      </div>
    );
  }

  /* ── The conversation ────────────────────────────────────────────── */

  return (
    <div className="stack-l">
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
        <Recorder onFinished={handleRecording} />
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
