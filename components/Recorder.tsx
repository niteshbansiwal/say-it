"use client";

import { useRecorder } from "@/lib/useRecorder";
import { appConfig } from "@/config/app.config";

export default function Recorder({
  disabled,
  onFinished,
}: {
  disabled?: boolean;
  onFinished: (blob: Blob) => void;
}) {
  const { state, elapsed, level, error, start, stop } = useRecorder();
  const recording = state === "recording";

  async function toggle() {
    if (recording) {
      const blob = await stop();
      if (blob) onFinished(blob);
    } else {
      await start();
    }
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
          disabled={disabled || state === "requesting"}
          onClick={toggle}
          aria-label={recording ? "Stop recording" : "Start recording"}
        >
          <span className="mic-glyph">
            {state === "requesting" ? "…" : recording ? "Stop" : "Speak"}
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
