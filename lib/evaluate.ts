import { getLlm } from "./providers/llm";
import { ProviderError } from "./providers/types";
import {
  loadPromptFile,
  renderPrompt,
  validateEvaluation,
  type Evaluation,
} from "./prompt-file";
import { formatSignals, type DeliverySignals } from "./signals";

export type EvaluateInput = {
  question: string;
  transcript: string;
  signals: DeliverySignals;
  /** Which file in config/prompts/. Defaults to "evaluation". */
  promptFile?: string;
};

/** Pulls the first JSON object out of a reply, fences or preamble included. */
function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start === -1 || end <= start) {
      throw new ProviderError("The scorer replied with something that was not JSON.");
    }
    return JSON.parse(trimmed.slice(start, end + 1));
  }
}

export async function evaluateAnswer(input: EvaluateInput): Promise<Evaluation> {
  const pf = loadPromptFile(input.promptFile ?? "evaluation");
  const llm = getLlm();

  const user = renderPrompt(pf, {
    question: input.question,
    transcript: input.transcript || "(the learner said nothing audible)",
    signals: formatSignals(input.signals),
  });

  const model = pf.model ?? process.env.LLM_MODEL ?? "llama-3.3-70b-versatile";

  // One retry: a stricter nudge usually fixes malformed JSON, and it costs
  // less than showing the learner an error after they have already spoken.
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const raw = await llm.complete({
        model,
        user:
          attempt === 0
            ? user
            : `${user}\n\nYour previous reply could not be parsed. Return only the JSON object.`,
        temperature: pf.temperature ?? 0.2,
        json: true,
      });
      return validateEvaluation(pf, extractJson(raw));
    } catch (err) {
      if (err instanceof ProviderError && !err.retryable && err.status !== 502) throw err;
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new ProviderError("Scoring failed. Try submitting again.");
}
