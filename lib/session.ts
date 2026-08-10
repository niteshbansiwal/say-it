/**
 * The conversation is a small state machine. The client carries the state and
 * sends it back with every turn, so the server stays stateless — which is what
 * serverless hosting wants, and what makes the flow easy to reason about.
 *
 * Adding a stage means adding it here and handling it in app/api/turn/route.ts.
 */

export type Stage =
  | "greeting"        // we speak, they say their name
  | "orientation"     // we speak, they choose open or guided
  | "topic"           // they name a topic
  | "answer"          // they answer a question, and we score it
  | "done";

export type Mode = "open" | "guided";

export type SessionState = {
  sessionId: string;
  stage: Stage;
  name?: string;
  mode?: Mode;
  topic?: string;
  /** Questions asked so far, so we never repeat one. */
  asked: string[];
  currentQuestion?: string;
  answered: number;
};

export function newSession(): SessionState {
  return {
    sessionId:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `s_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    stage: "greeting",
    asked: [],
    answered: 0,
  };
}

/** What the server sends back after each turn. */
export type TurnResponse = {
  state: SessionState;
  /** Lines to speak, in order. Also shown as captions. */
  say: string[];
  /** Set when the learner should now record an answer to be scored. */
  question?: string;
  /** Set only after a graded answer. */
  evaluation?: import("./prompt-file").Evaluation;
  transcript?: string;
  signals?: import("./signals").DeliverySignals;
};

/** Guards against a tampered or stale state arriving from the browser. */
export function sanitiseState(raw: unknown): SessionState {
  const s = (raw ?? {}) as Partial<SessionState>;
  const stages: Stage[] = ["greeting", "orientation", "topic", "answer", "done"];
  return {
    sessionId: String(s.sessionId ?? "").slice(0, 64) || newSession().sessionId,
    stage: stages.includes(s.stage as Stage) ? (s.stage as Stage) : "greeting",
    name: s.name ? String(s.name).slice(0, 60) : undefined,
    mode: s.mode === "open" || s.mode === "guided" ? s.mode : undefined,
    topic: s.topic ? String(s.topic).slice(0, 120) : undefined,
    asked: Array.isArray(s.asked) ? s.asked.slice(-20).map(String) : [],
    currentQuestion: s.currentQuestion ? String(s.currentQuestion).slice(0, 400) : undefined,
    answered: Number.isFinite(s.answered) ? Math.max(0, Number(s.answered)) : 0,
  };
}
