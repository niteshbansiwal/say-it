"use client";

import type { RecorderState } from "@/lib/useRecorder";
import { appConfig } from "@/config/app.config";

export default function Recorder({
  mode,
  recorderState,
  elapsed,
  level,
  error,
  silenceRemainingMs,
  disabled,
  onManualToggle,
  onFinishListening,
}: {
  mode: "handsFree" | "manual";
  recorderState: RecorderState;
  elapsed: number;
  level: number;
  error: string | null;
  silenceRemainingMs: number | null;
  disabled?: boolean;
  onManualToggle: () => void;
  onFinishListening: () => void;
}) {
  const recording = recorderState === "recording";

  if (mode === "handsFree") {
    return (
      <div className="recorder">
        <div style={{ position: "relative" }}>
          <span
            className="mic-ring"
            style={{
              transform: `scale(${1 + level * 0.35})`,
              opacity: 0.25 + level * 0.6,
            }}
          />
          <div className="mic" data-recording={recording}>
            <span className="mic-glyph">
              {recorderState === "requesting" ? "…" : "Listening"}
            </span>
          </div>
        </div>

        <span className={silenceRemainingMs !== null ? "listening-label silence-hint" : "listening-label"}>
          {silenceRemainingMs !== null
            ? `Finishing in ${(silenceRemainingMs / 1000).toFixed(1)}s…`
            : "Listening — just start talking"}
        </span>

        <button type="button" className="btn btn-quiet" onClick={onFinishListening} disabled={disabled}>
          I'm done
        </button>

        {error ? <p className="notice">{error}</p> : null}
      </div>
    );
  }

  const tooShort = recording && elapsed < appConfig.recording.minSec;

  return (
    <div className="recorder">
      <div style={{ position: "relative" }}>
        {recording ? (
          <span
            className="mic-ring"
            style={{
              transform: `scale(${1 + level * 0.35})`,
              opacity: 0.25 + level * 0.6,
            }}
          />
        ) : null}
        <button
          type="button"
          className="mic"
          data-recording={recording}
          disabled={disabled || recorderState === "requesting"}
          onClick={onManualToggle}
          aria-label={recording ? "Stop recording" : "Start recording"}
        >
          <span className="mic-glyph">
            {recorderState === "requesting" ? "…" : recording ? "Stop" : "Speak"}
          </span>
        </button>
      </div>

      {recording ? (
        <span className="timer">
          {elapsed.toFixed(1)}s
          {tooShort ? " · keep going" : ""}
        </span>
      ) : (
        <span className="hint" style={{ textAlign: "center" }}>
          Tap to record. Tap again when you have finished.
        </span>
      )}

      {error ? <p className="notice">{error}</p> : null}
    </div>
  );
}
