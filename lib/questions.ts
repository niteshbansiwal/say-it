import fs from "node:fs";
import path from "node:path";

/**
 * Question sets are plain JSON files. Drop a new file into
 * config/questions/ and it appears in the app — no registration needed.
 */

export type Question = {
  id: string;
  text: string;
  /** Optional context shown under the question. */
  hint?: string;
  /** Seconds. Falls back to the set default. */
  thinkSec?: number;
  minAnswerSec?: number;
  /** Pre-generated audio in /public/audio. Falls back to browser speech. */
  audio?: string;
};

export type QuestionSet = {
  id: string;
  title: string;
  description: string;
  level: string;
  /** Which file in config/prompts/ scores this set. Defaults to "evaluation". */
  prompt?: string;
  defaults?: { thinkSec?: number; minAnswerSec?: number };
  questions: Question[];
};

const DIR = path.join(process.cwd(), "config", "questions");
let cache: QuestionSet[] | null = null;
const shouldCache = process.env.NODE_ENV === "production";

export function loadQuestionSets(): QuestionSet[] {
  if (cache && shouldCache) return cache;

  const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".json"));
  const sets = files
    .map((f) => {
      const raw = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")) as QuestionSet;
      return { ...raw, id: raw.id || path.basename(f, ".json") };
    })
    .sort((a, b) => a.title.localeCompare(b.title));

  cache = sets;
  return sets;
}

export function getQuestionSet(id: string): QuestionSet | undefined {
  return loadQuestionSets().find((s) => s.id === id);
}

export function findQuestion(setId: string, questionId: string) {
  const set = getQuestionSet(setId);
  const question = set?.questions.find((q) => q.id === questionId);
  return question && set ? { set, question } : undefined;
}
