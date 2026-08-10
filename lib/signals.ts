import type { TranscriptionResult } from "./providers/types";

/**
 * Objective delivery measurements derived from Whisper's segment timings.
 * These go into the prompt so fluency is not scored from text alone — an
 * LLM reading a transcript has no idea how long the learner took to say it.
 */

const FILLERS = [
  "um", "uh", "er", "erm", "ah", "hmm", "mmm",
  "like", "you know", "i mean", "actually", "basically", "sort of", "kind of",
];

export type DeliverySignals = {
  durationSec: number;
  wordCount: number;
  wordsPerMinute: number;
  fillerCount: number;
  longestPauseSec: number;
  pauseCount: number;
  repeatedWordCount: number;
};

export function computeSignals(t: TranscriptionResult): DeliverySignals {
  const words = t.text.toLowerCase().match(/[a-z']+/g) ?? [];
  const lower = ` ${t.text.toLowerCase()} `;

  let fillerCount = 0;
  for (const f of FILLERS) {
    const matches = lower.match(new RegExp(`(?<![a-z])${f}(?![a-z])`, "g"));
    fillerCount += matches?.length ?? 0;
  }

  let repeatedWordCount = 0;
  for (let i = 1; i < words.length; i++) {
    if (words[i] === words[i - 1] && words[i].length > 1) repeatedWordCount++;
  }

  let longestPauseSec = 0;
  let pauseCount = 0;
  for (let i = 1; i < t.segments.length; i++) {
    const gap = t.segments[i].start - t.segments[i - 1].end;
    if (gap > 0.7) {
      pauseCount++;
      longestPauseSec = Math.max(longestPauseSec, gap);
    }
  }

  const durationSec = Math.max(t.durationSec, 0.1);

  return {
    durationSec: round(durationSec),
    wordCount: words.length,
    wordsPerMinute: Math.round((words.length / durationSec) * 60),
    fillerCount,
    longestPauseSec: round(longestPauseSec),
    pauseCount,
    repeatedWordCount,
  };
}

/** Rendered into the {{signals}} placeholder. Plain language, not JSON. */
export function formatSignals(s: DeliverySignals): string {
  return [
    `- Spoke for ${s.durationSec} seconds`,
    `- ${s.wordCount} words, about ${s.wordsPerMinute} words per minute (unhurried conversational English is roughly 120-150)`,
    `- ${s.fillerCount} filler words`,
    `- ${s.pauseCount} pauses over 0.7s, longest ${s.longestPauseSec}s`,
    `- ${s.repeatedWordCount} immediate word repetitions (stammers or restarts)`,
  ].join("\n");
}

function round(n: number) {
  return Math.round(n * 10) / 10;
}
