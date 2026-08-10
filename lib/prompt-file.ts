import fs from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";

/**
 * Loads a prompt file (YAML frontmatter + markdown body) and turns its
 * frontmatter into three things:
 *
 *   1. a JSON output contract appended to the prompt sent to the model
 *   2. a validator for whatever the model sends back
 *   3. a rubric description handed to the browser so the UI can render
 *      criteria it has never seen before
 *
 * Nothing downstream hardcodes criterion names. Edit the .md file, and the
 * prompt, the contract, the validation and the score card all follow.
 */

export type Criterion = {
  key: string;
  label: string;
  weight?: number;
  hint?: string;
};

export type FieldSpec = {
  key: string;
  label?: string;
  type: "string" | "string[]" | "number";
  max?: number;
  hint?: string;
};

export type OverallSpec = {
  key: string;
  label: string;
  type: "enum" | "number";
  values?: string[];
  hint?: string;
};

export type PromptFile = {
  id: string;
  version: number;
  label: string;
  model?: string;
  temperature?: number;
  scale: { min: number; max: number };
  criteria: Criterion[];
  overall?: OverallSpec;
  fields: FieldSpec[];
  body: string;
};

/** The shape the rest of the app passes around. Keys are dynamic. */
export type Evaluation = {
  promptId: string;
  promptVersion: number;
  scores: Record<string, number>;
  notes: Record<string, string>;
  overall?: { key: string; value: string | number };
  fields: Record<string, string | string[] | number>;
  total: number; // weighted 0-100
};

const PROMPT_DIR = path.join(process.cwd(), "config", "prompts");
const cache = new Map<string, PromptFile>();
const shouldCache = process.env.NODE_ENV === "production";

class PromptFileError extends Error {}

function splitFrontmatter(raw: string): { data: string; body: string } {
  const normalised = raw.replace(/\r\n/g, "\n");
  if (!normalised.startsWith("---\n")) {
    throw new PromptFileError("Prompt file must open with a --- frontmatter block.");
  }
  const end = normalised.indexOf("\n---", 3);
  if (end === -1) {
    throw new PromptFileError("Prompt file frontmatter is never closed with ---.");
  }
  return {
    data: normalised.slice(4, end),
    body: normalised.slice(end + 4).trim(),
  };
}

const KEY_PATTERN = /^[a-z][a-z0-9_]*$/;

function assertKey(key: unknown, where: string): string {
  if (typeof key !== "string" || !KEY_PATTERN.test(key)) {
    throw new PromptFileError(
      `${where}: key must be lowercase letters, digits or underscores. Got ${JSON.stringify(key)}.`
    );
  }
  return key;
}

export function loadPromptFile(name = "evaluation"): PromptFile {
  const cached = cache.get(name);
  if (cached && shouldCache) return cached;

  const file = path.join(PROMPT_DIR, `${name}.md`);
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    throw new PromptFileError(`No prompt file at config/prompts/${name}.md`);
  }

  const { data, body } = splitFrontmatter(raw);
  const fm = parseYaml(data) as Record<string, unknown>;

  const criteria = (fm.criteria as Criterion[] | undefined) ?? [];
  if (!criteria.length) {
    throw new PromptFileError(`config/prompts/${name}.md declares no criteria.`);
  }

  const seen = new Set<string>();
  for (const c of criteria) {
    assertKey(c.key, "criteria");
    if (seen.has(c.key)) throw new PromptFileError(`Duplicate criterion key "${c.key}".`);
    seen.add(c.key);
    if (!c.label) throw new PromptFileError(`Criterion "${c.key}" has no label.`);
  }

  const fields = (fm.fields as FieldSpec[] | undefined) ?? [];
  for (const f of fields) assertKey(f.key, "fields");

  const overall = fm.overall as OverallSpec | undefined;
  if (overall) assertKey(overall.key, "overall");

  const parsed: PromptFile = {
    id: (fm.id as string) ?? name,
    version: Number(fm.version ?? 1),
    label: (fm.label as string) ?? name,
    model: fm.model as string | undefined,
    temperature: fm.temperature === undefined ? undefined : Number(fm.temperature),
    scale: (fm.scale as { min: number; max: number }) ?? { min: 0, max: 5 },
    criteria,
    overall,
    fields,
    body,
  };

  cache.set(name, parsed);
  return parsed;
}

/**
 * Builds the JSON contract from the frontmatter. Whoever edits the prompt
 * file never has to write this by hand, which is what keeps the file safe to
 * edit — a malformed contract is the main way this kind of setup breaks.
 */
export function buildOutputContract(pf: PromptFile): string {
  const { min, max } = pf.scale;
  const lines: string[] = [];

  lines.push("## Required output");
  lines.push("");
  lines.push("Reply with a single JSON object and nothing else. No prose before or");
  lines.push("after it, no markdown fences. It must have exactly these keys:");
  lines.push("");
  lines.push("```json");
  lines.push("{");
  lines.push(`  "scores": {`);
  lines.push(
    pf.criteria.map((c) => `    "${c.key}": <number ${min}-${max}>`).join(",\n")
  );
  lines.push("  },");
  lines.push(`  "notes": {`);
  lines.push(
    pf.criteria
      .map((c) => `    "${c.key}": "<one sentence justifying that score>"`)
      .join(",\n")
  );
  lines.push("  }" + (pf.overall || pf.fields.length ? "," : ""));

  if (pf.overall) {
    const spec =
      pf.overall.type === "enum"
        ? `<one of: ${(pf.overall.values ?? []).join(" | ")}>`
        : `<number ${min}-${max}>`;
    lines.push(
      `  "${pf.overall.key}": "${spec}"` + (pf.fields.length ? "," : "")
    );
  }

  pf.fields.forEach((f, i) => {
    const last = i === pf.fields.length - 1;
    const shape =
      f.type === "string[]"
        ? `[<string>${f.max ? `, ... max ${f.max} items` : ""}]`
        : f.type === "number"
        ? "<number>"
        : "<string>";
    lines.push(`  "${f.key}": ${shape}` + (last ? "" : ","));
  });

  lines.push("}");
  lines.push("```");
  lines.push("");
  lines.push("### What each key means");
  lines.push("");
  for (const c of pf.criteria) {
    lines.push(`- **scores.${c.key}** (${c.label}) — ${clean(c.hint)}`);
  }
  if (pf.overall) {
    lines.push(`- **${pf.overall.key}** (${pf.overall.label}) — ${clean(pf.overall.hint)}`);
  }
  for (const f of pf.fields) {
    lines.push(`- **${f.key}** (${f.label ?? f.key}) — ${clean(f.hint)}`);
  }

  return lines.join("\n");
}

function clean(s?: string): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

/** Replaces {{placeholders}} in the body. Unknown placeholders are left alone. */
export function renderPrompt(pf: PromptFile, vars: Record<string, string>): string {
  const body = pf.body.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) =>
    key in vars ? vars[key] : match
  );
  return `${body}\n\n${buildOutputContract(pf)}`;
}

/**
 * Validates and normalises the model's reply. Coerces rather than rejecting
 * wherever it safely can, because a rubric change should not surface to the
 * learner as an error screen.
 */
export function validateEvaluation(pf: PromptFile, raw: unknown): Evaluation {
  if (!raw || typeof raw !== "object") {
    throw new PromptFileError("Model did not return a JSON object.");
  }
  const obj = raw as Record<string, any>;
  const { min, max } = pf.scale;

  const scores: Record<string, number> = {};
  const notes: Record<string, string> = {};
  let weighted = 0;
  let weightTotal = 0;

  for (const c of pf.criteria) {
    const rawScore = Number(obj.scores?.[c.key]);
    if (!Number.isFinite(rawScore)) {
      throw new PromptFileError(`Model omitted a score for "${c.key}".`);
    }
    const score = Math.min(max, Math.max(min, rawScore));
    scores[c.key] = score;
    notes[c.key] = String(obj.notes?.[c.key] ?? "");

    const weight = c.weight ?? 1;
    weighted += ((score - min) / (max - min)) * weight;
    weightTotal += weight;
  }

  let overall: Evaluation["overall"];
  if (pf.overall) {
    const value = obj[pf.overall.key];
    if (pf.overall.type === "enum") {
      const allowed = pf.overall.values ?? [];
      const match = allowed.find(
        (v) => String(value).trim().toUpperCase() === v.toUpperCase()
      );
      overall = { key: pf.overall.key, value: match ?? allowed[0] ?? String(value) };
    } else {
      overall = { key: pf.overall.key, value: Number(value) || min };
    }
  }

  const fields: Evaluation["fields"] = {};
  for (const f of pf.fields) {
    const value = obj[f.key];
    if (f.type === "string[]") {
      const arr = Array.isArray(value) ? value.map(String) : value ? [String(value)] : [];
      fields[f.key] = f.max ? arr.slice(0, f.max) : arr;
    } else if (f.type === "number") {
      fields[f.key] = Number(value) || 0;
    } else {
      fields[f.key] = value == null ? "" : String(value);
    }
  }

  return {
    promptId: pf.id,
    promptVersion: pf.version,
    scores,
    notes,
    overall,
    fields,
    total: weightTotal ? Math.round((weighted / weightTotal) * 100) : 0,
  };
}

/** The subset of the rubric the browser needs in order to draw the score card. */
export function rubricForClient(pf: PromptFile) {
  return {
    id: pf.id,
    version: pf.version,
    label: pf.label,
    scale: pf.scale,
    criteria: pf.criteria.map(({ key, label, hint }) => ({
      key,
      label,
      hint: clean(hint),
    })),
    overall: pf.overall
      ? { key: pf.overall.key, label: pf.overall.label, values: pf.overall.values ?? [] }
      : null,
    fields: pf.fields.map(({ key, label, type }) => ({
      key,
      label: label ?? key,
      type,
    })),
  };
}

export type ClientRubric = ReturnType<typeof rubricForClient>;

/* ── Non-rubric prompt files ──────────────────────────────────────────── */

export type SimplePrompt = {
  id: string;
  version: number;
  model?: string;
  temperature?: number;
  meta: Record<string, any>;
  body: string;
};

const simpleCache = new Map<string, SimplePrompt>();

/**
 * For prompt files that are not rubrics — the conversation script, the topic
 * question generator. Same frontmatter format, no criteria required.
 */
export function loadSimplePrompt(name: string): SimplePrompt {
  const cached = simpleCache.get(name);
  if (cached && shouldCache) return cached;

  const file = path.join(PROMPT_DIR, `${name}.md`);
  let raw: string;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    throw new PromptFileError(`No prompt file at config/prompts/${name}.md`);
  }

  const { data, body } = splitFrontmatter(raw);
  const fm = (parseYaml(data) ?? {}) as Record<string, any>;

  const parsed: SimplePrompt = {
    id: fm.id ?? name,
    version: Number(fm.version ?? 1),
    model: fm.model,
    temperature: fm.temperature === undefined ? undefined : Number(fm.temperature),
    meta: fm,
    body,
  };

  simpleCache.set(name, parsed);
  return parsed;
}

/** Replaces {{placeholders}} in any string. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k: string) =>
    k in vars ? vars[k] : m
  );
}
