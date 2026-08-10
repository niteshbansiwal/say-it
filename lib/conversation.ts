import { getLlm } from "./providers/llm";
import { ProviderError } from "./providers/types";
import { fill, loadSimplePrompt } from "./prompt-file";

/** Reads a block of script lines and fills in {{name}} / {{topic}}. */
export function scriptLines(key: string, vars: Record<string, string> = {}): string[] {
  const pf = loadSimplePrompt("conversation");
  const raw = pf.meta?.script?.[key];
  const lines: string[] = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  return lines.map((line) => fill(line, vars)).filter(Boolean);
}

type Intent = {
  name: string | null;
  choice: "open" | "guided" | null;
  topic: string | null;
};

const TASKS = {
  name: `Their name. Return it in "name". Leave "choice" and "topic" null.`,
  choice: `Whether they want to pick their own topic or be given questions. Return "open" or "guided" in "choice". If they named a subject in the same breath, also return it in "topic". Leave "name" null.`,
  topic: `The topic they want to talk about. Return it in "topic". Leave "name" and "choice" null.`,
} as const;

/**
 * Works out what a spoken reply meant. Returns nulls rather than guessing —
 * asking again is cheaper than sending the conversation somewhere the learner
 * never asked to go.
 */
export async function readIntent(
  what: keyof typeof TASKS,
  transcript: string
): Promise<Intent> {
  const pf = loadSimplePrompt("conversation");
  const prompt = `${fill(pf.body, { task: TASKS[what], transcript })}

## Required output

Reply with a single JSON object and nothing else:

\`\`\`json
{
  "name": "<their name, or null>",
  "choice": "<open | guided | null>",
  "topic": "<short noun phrase, or null>"
}
\`\`\``;

  try {
    const raw = await getLlm().complete({
      model: pf.model ?? "llama-3.3-70b-versatile",
      user: prompt,
      temperature: pf.temperature ?? 0.3,
      maxTokens: 200,
      json: true,
    });
    const parsed = JSON.parse(stripFences(raw));
    return {
      name: clean(parsed.name),
      choice:
        parsed.choice === "open" || parsed.choice === "guided" ? parsed.choice : null,
      topic: clean(parsed.topic),
    };
  } catch (err) {
    if (err instanceof ProviderError) throw err;
    return { name: null, choice: null, topic: null };
  }
}

/** Writes a fresh question about whatever the learner chose to talk about. */
export async function questionForTopic(topic: string, asked: string[]): Promise<string> {
  const pf = loadSimplePrompt("topic-question");
  const raw = await getLlm().complete({
    model: pf.model ?? "llama-3.3-70b-versatile",
    user: fill(pf.body, {
      topic,
      asked: asked.length ? asked.map((q) => `- ${q}`).join("\n") : "(none yet)",
    }),
    temperature: pf.temperature ?? 0.8,
    maxTokens: 120,
  });

  const question = raw.trim().replace(/^["']|["']$/g, "").split("\n")[0].trim();
  return question || `Tell me about ${topic}.`;
}

function stripFences(text: string): string {
  const t = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  return start !== -1 && end > start ? t.slice(start, end + 1) : t;
}

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/[.,!?]+$/, "");
  if (!v || /^(null|none|unknown|n\/a)$/i.test(v)) return null;
  return v.slice(0, 120);
}
