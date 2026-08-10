import { NextResponse } from "next/server";
import { loadQuestionSets } from "@/lib/questions";
import { loadPromptFile, rubricForClient } from "@/lib/prompt-file";
import { appConfig } from "@/config/app.config";

export const runtime = "nodejs";

/**
 * The browser asks for the rubric rather than shipping a copy of it, so the
 * score card renders whatever criteria the prompt file currently declares.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("set");

  try {
    const sets = loadQuestionSets();
    const set = sets.find((s) => s.id === setId);
    const promptName = set?.prompt ?? appConfig.defaultPromptFile;
    const rubric = rubricForClient(loadPromptFile(promptName));

    return NextResponse.json({
      rubric,
      sets: sets.map(({ id, title, description, level, questions }) => ({
        id,
        title,
        description,
        level,
        count: questions.length,
      })),
      set: set ?? null,
    });
  } catch (err) {
    console.error("[config]", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Configuration failed to load." },
      { status: 500 }
    );
  }
}
