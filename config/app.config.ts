/**
 * Runtime settings that are not secrets. Everything here is safe to send to
 * the browser, so keep keys and endpoints in .env instead.
 */
export const appConfig = {
  name: "Say It",
  tagline: "Speaking practice that answers back",

  /** Which question set loads if none is chosen. */
  defaultSetId: "everyday",

  /** Which prompt file scores an answer when a set does not name one. */
  defaultPromptFile: "evaluation",

  recording: {
    maxSec: 120,
    /** Below this, we ask for another go rather than scoring silence. */
    minSec: 3,
    mimeCandidates: [
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/mp4",
      "audio/ogg;codecs=opus",
    ],
  },

  /** Voice-activity detection for hands-free listening and barge-in. */
  conversation: {
    /** Default mode on first visit; the learner can toggle it. */
    handsFree: true,
    /** Grace period after recording starts before silence can trigger a stop — covers think time. */
    leadInMs: 800,
    /** How long quiet must last before we decide the learner has finished. */
    silenceHoldMs: 1500,
    /** Must have heard this much speech, so silence alone never submits. */
    minSpeechMs: 1000,
    /** Calibration window at the start of each recording. */
    noiseFloorMs: 400,
    /** Sustained speech needed to interrupt the app while it's speaking. */
    bargeInMs: 300,
    /** No barge-in during the first stretch of each spoken line — avoids self-triggering. */
    bargeInGuardMs: 600,
    /** Barge-in threshold multiplier over ambient, higher than listening since the app is also making noise. */
    bargeInAmbientMultiplier: 4,
    /** Listening threshold multiplier over ambient. */
    ambientThresholdMultiplier: 2.5,
    /** Floor for the detection threshold, so a silent room doesn't arm on noise floor alone. */
    minThreshold: 0.015,
  },

  speech: {
    /** Prefer a pre-generated file in /public/audio, then browser speech. */
    preferStaticAudio: true,
    rate: 0.95,
    preferredVoices: ["Samantha", "Google UK English Female", "Microsoft Sonia"],
  },

  storage: {
    /** "local" today. Add "remote" when you want accounts and history. */
    driver: (process.env.NEXT_PUBLIC_STORAGE_DRIVER ?? "local") as "local" | "remote",
    key: "sayit.attempts.v1",
    maxAttempts: 200,
  },
} as const;

export type AppConfig = typeof appConfig;
