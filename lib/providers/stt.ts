import { SttProvider, TranscriptionResult, ProviderError } from "./types";

/**
 * Whisper over an OpenAI-compatible /audio/transcriptions endpoint.
 * Groq serves this free; the same code works against OpenAI, Deepgram's
 * compatibility layer, or a self-hosted faster-whisper behind that path.
 */
class WhisperStt implements SttProvider {
  readonly id = "whisper";

  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,
    private readonly model: string
  ) {}

  async transcribe(audio: Blob, opts?: { language?: string }): Promise<TranscriptionResult> {
    const form = new FormData();
    form.append("file", audio, "answer.webm");
    form.append("model", this.model);
    form.append("response_format", "verbose_json");
    form.append("language", opts?.language ?? "en");
    // Nudges Whisper away from silently tidying up learner speech.
    form.append(
      "prompt",
      "Transcribe exactly what is said, including hesitations such as um and uh. Do not correct grammar."
    );

    const res = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
    });

    if (res.status === 429) {
      throw new ProviderError("Transcription is busy. Try again in a few seconds.", 429, true);
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new ProviderError(`Transcription failed (${res.status}). ${detail.slice(0, 300)}`);
    }

    const data = await res.json();
    const segments: TranscriptionResult["segments"] = Array.isArray(data.segments)
      ? data.segments.map((s: any) => ({
          start: Number(s.start) || 0,
          end: Number(s.end) || 0,
          text: String(s.text ?? "").trim(),
        }))
      : [];

    return {
      text: String(data.text ?? "").trim(),
      durationSec: Number(data.duration) || segments.at(-1)?.end || 0,
      segments,
    };
  }
}

let cached: SttProvider | null = null;

export function getStt(): SttProvider {
  if (cached) return cached;

  const baseUrl = process.env.STT_BASE_URL || "https://api.groq.com/openai/v1";
  const apiKey = process.env.STT_API_KEY || process.env.GROQ_API_KEY;
  const model = process.env.STT_MODEL || "whisper-large-v3-turbo";

  if (!apiKey) {
    throw new ProviderError(
      "No speech-to-text key configured. Set STT_API_KEY in your environment.",
      500
    );
  }

  cached = new WhisperStt(baseUrl.replace(/\/$/, ""), apiKey, model);
  return cached;
}
