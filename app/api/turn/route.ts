import { NextResponse } from "next/server";
import { ProviderError } from "@/lib/providers/types";
import { evaluateAnswer } from "@/lib/evaluate";
import { questionForTopic, readIntent, scriptLines } from "@/lib/conversation";
import { nextQuestion, pickGuidedQuestion } from "@/lib/flow";
import { getUserLog } from "@/lib/users";
import { sanitiseState, type SessionState, type TurnResponse } from "@/lib/session";
import { appConfig } from "@/config/app.config";
import type { DeliverySignals } from "@/lib/signals";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * One endpoint, one turn of conversation. The browser sends the state it holds
 * plus whatever the learner just said; this decides what happens next.
 *
 * To add a stage: add it to Stage in lib/session.ts, add its lines to the
 * script in config/prompts/conversation.md, and add a case below.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const state = sanitiseState(body?.state);
    const transcript = typeof body?.transcript === "string" ? body.transcript.trim() : "";
    const signals = body?.signals as DeliverySignals | undefined;

    // Opening move: nothing said yet, we just greet.
    if (!transcript && state.stage === "greeting") {
      return ok({ state, say: scriptLines("greeting") });
    }

    // "Keep going" after feedback — no speech involved.
    if (body?.action === "next") {
      return ok(await nextQuestion(state));
    }

    switch (state.stage) {
      case "greeting":
        return ok(await handleName(state, transcript));
      case "orientation":
        return ok(await handleChoice(state, transcript));
      case "topic":
        return ok(await handleTopic(state, transcript));
      case "answer":
        return ok(await handleAnswer(state, transcript, signals));
      default:
        return ok({
          state: { ...state, stage: "done" },
          say: scriptLines("farewell", { name: state.name ?? "" }),
        });
    }
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : 500;
    const message =
      err instanceof ProviderError ? err.message : "Something went wrong. Try again.";
    console.error("[turn]", err);
    return NextResponse.json({ error: message }, { status });
  }
}

function ok(payload: TurnResponse) {
  return NextResponse.json(payload);
}

/* ── Stages ──────────────────────────────────────────────────────────── */

async function handleName(state: SessionState, transcript: string): Promise<TurnResponse> {
  const { name } = await readIntent("name", transcript);

  if (!name) {
    return { state, say: scriptLines("reprompt_name") };
  }

  await getUserLog().upsertUser({ sessionId: state.sessionId, name });

  const next: SessionState = { ...state, name, stage: "orientation" };
  return { state: next, say: scriptLines("orientation", { name }) };
}

async function handleChoice(
  state: SessionState,
  transcript: string
): Promise<TurnResponse> {
  const { choice, topic } = await readIntent("choice", transcript);

  if (!choice) {
    return { state, say: scriptLines("reprompt_choice") };
  }

  const name = state.name ?? "";

  if (choice === "guided") {
    const question = pickGuidedQuestion(state);
    return {
      state: {
        ...state,
        mode: "guided",
        stage: "answer",
        currentQuestion: question,
        asked: [...state.asked, question],
      },
      say: [...scriptLines("start_guided", { name }), question],
      question,
    };
  }

  // They chose their own direction. If they already named the topic in the
  // same breath, skip straight past asking for it.
  if (topic) {
    const question = await questionForTopic(topic, state.asked);
    return {
      state: {
        ...state,
        mode: "open",
        topic,
        stage: "answer",
        currentQuestion: question,
        asked: [...state.asked, question],
      },
      say: [...scriptLines("start_open", { name, topic }), question],
      question,
    };
  }

  return { state: { ...state, mode: "open", stage: "topic" }, say: scriptLines("ask_topic") };
}

async function handleTopic(state: SessionState, transcript: string): Promise<TurnResponse> {
  const { topic } = await readIntent("topic", transcript);

  if (!topic) {
    return { state, say: scriptLines("reprompt_topic") };
  }

  const question = await questionForTopic(topic, state.asked);
  return {
    state: {
      ...state,
      topic,
      stage: "answer",
      currentQuestion: question,
      asked: [...state.asked, question],
    },
    say: [...scriptLines("start_open", { name: state.name ?? "", topic }), question],
    question,
  };
}

async function handleAnswer(
  state: SessionState,
  transcript: string,
  signals?: DeliverySignals
): Promise<TurnResponse> {
  if (!state.currentQuestion || !signals) {
    throw new ProviderError("Lost track of the question. Start again.", 400);
  }

  const evaluation = await evaluateAnswer({
    question: state.currentQuestion,
    transcript,
    signals,
    promptFile: appConfig.defaultPromptFile,
  });

  await getUserLog().addAnswer({
    sessionId: state.sessionId,
    name: state.name ?? "unknown",
    at: Date.now(),
    mode: state.mode ?? "guided",
    topic: state.topic ?? "",
    question: state.currentQuestion,
    transcript,
    total: evaluation.total,
    level: String(evaluation.overall?.value ?? ""),
    scores: evaluation.scores,
    wordsPerMinute: signals.wordsPerMinute,
    fillerCount: signals.fillerCount,
    durationSec: signals.durationSec,
  });

  return {
    state: { ...state, answered: state.answered + 1, currentQuestion: undefined },
    say: scriptLines("after_feedback"),
    evaluation,
    transcript,
    signals,
  };
}
