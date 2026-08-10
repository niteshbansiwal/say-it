import { NextResponse } from "next/server";
import { evaluateAnswer } from "@/lib/evaluate";
import { ProviderError } from "@/lib/providers/types";
import { findQuestion } from "@/lib/questions";
import { appConfig } from "@/config/app.config";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { setId, questionId, transcript, signals } = body ?? {};

    if (typeof transcript !== "string" || !transcript.trim()) {
      return NextResponse.json({ error: "No transcript to score." }, { status: 400 });
    }

    // The question text comes from the server, not the client, so a stale
    // browser tab cannot score an answer against the wrong prompt.
    const found = findQuestion(String(setId), String(questionId));
    if (!found) {
      return NextResponse.json({ error: "Unknown question." }, { status: 404 });
    }

    const evaluation = await evaluateAnswer({
      question: found.question.text,
      transcript,
      signals,
      promptFile: found.set.prompt ?? appConfig.defaultPromptFile,
    });

    return NextResponse.json({ evaluation });
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : 500;
    const message =
      err instanceof ProviderError ? err.message : "Scoring failed. Try again.";
    console.error("[evaluate]", err);
    return NextResponse.json({ error: message }, { status });
  }
}
