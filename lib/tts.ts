"use client";

import { appConfig } from "@/config/app.config";

/**
 * Two-layer speech. Fixed questions get pre-generated audio files (see
 * scripts/generate-question-audio.mjs) which cost nothing at runtime and
 * play instantly on mobile. Anything dynamic falls back to the browser's
 * own voice.
 */

let unlocked = false;

/** iOS refuses to speak unless the first call came from a real tap. */
export function unlockSpeech() {
  if (unlocked || typeof window === "undefined") return;
  try {
    const u = new SpeechSynthesisUtterance("");
    u.volume = 0;
    window.speechSynthesis.speak(u);
    unlocked = true;
  } catch {
    /* speech unavailable; captions still carry the question */
  }
}

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices?.() ?? [];
  if (!voices.length) return null;
  for (const name of appConfig.speech.preferredVoices) {
    const hit = voices.find((v) => v.name === name);
    if (hit) return hit;
  }
  return voices.find((v) => v.lang?.startsWith("en")) ?? null;
}

export function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      resolve();
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = appConfig.speech.rate;
    u.lang = "en-GB";
    const voice = pickVoice();
    if (voice) u.voice = voice;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
    // Safari sometimes never fires onend.
    setTimeout(resolve, Math.min(20000, 900 + text.length * 70));
  });
}

export function playQuestion(text: string, audioSrc?: string): Promise<void> {
  if (appConfig.speech.preferStaticAudio && audioSrc) {
    return new Promise((resolve) => {
      const el = new Audio(audioSrc);
      el.onended = () => resolve();
      el.onerror = () => speak(text).then(resolve);
      el.play().catch(() => speak(text).then(resolve));
    });
  }
  return speak(text);
}

export function stopSpeaking() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}
