import { NextResponse } from "next/server";
import { getStt } from "@/lib/providers/stt";
import { ProviderError } from "@/lib/providers/types";
import { computeSignals } from "@/lib/signals";
import { appConfig } from "@/config/app.config";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const audio = form.get("audio");

    if (!(audio instanceof Blob) || audio.size === 0) {
      return NextResponse.json({ error: "No audio was uploaded." }, { status: 400 });
    }
    if (audio.size > 20 * 1024 * 1024) {
      return NextResponse.json(
        { error: "That recording is too long. Keep answers under two minutes." },
        { status: 413 }
      );
    }

    const result = await getStt().transcribe(audio, { language: "en" });
    const signals = computeSignals(result);

    if (signals.durationSec < appConfig.recording.minSec || signals.wordCount === 0) {
      return NextResponse.json(
        {
          error:
            "We could not hear an answer. Check the microphone and give it another go.",
          transcript: result.text,
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      transcript: result.text,
      signals,
      segments: result.segments,
    });
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : 500;
    const message =
      err instanceof ProviderError
        ? err.message
        : "Transcription failed. Try recording again.";
    console.error("[transcribe]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
