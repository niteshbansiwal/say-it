import { questionForTopic } from "./conversation";
import { loadQuestionSets } from "./questions";
import type { SessionState, TurnResponse } from "./session";

/** Pulls from config/questions/*.json, skipping anything already asked. */
export function pickGuidedQuestion(state: SessionState): string {
  const pool = loadQuestionSets().flatMap((set) => set.questions.map((q) => q.text));
  const unseen = pool.filter((q) => !state.asked.includes(q));
  const from = unseen.length ? unseen : pool;
  return from[Math.floor(Math.random() * from.length)] ?? "Tell me about your day.";
}

/** Serves another question in whichever mode the learner is already in. */
export async function nextQuestion(state: SessionState): Promise<TurnResponse> {
  const question =
    state.mode === "open" && state.topic
      ? await questionForTopic(state.topic, state.asked)
      : pickGuidedQuestion(state);

  return {
    state: {
      ...state,
      stage: "answer",
      currentQuestion: question,
      asked: [...state.asked, question],
    },
    say: [question],
    question,
  };
}
