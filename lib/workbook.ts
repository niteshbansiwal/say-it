import ExcelJS from "exceljs";
import { getUserLog } from "./users";
import { loadPromptFile } from "./prompt-file";
import { appConfig } from "@/config/app.config";

/**
 * Builds the spreadsheet on demand from the log. The criteria columns are
 * generated from whatever the rubric currently declares, so adding a criterion
 * to config/prompts/evaluation.md adds a column here too.
 */
export async function buildWorkbook(): Promise<Buffer> {
  const log = getUserLog();
  const [users, answers] = await Promise.all([log.users(), log.answers()]);
  const rubric = loadPromptFile(appConfig.defaultPromptFile);

  const wb = new ExcelJS.Workbook();
  wb.creator = appConfig.name;
  wb.created = new Date();

  const header = (sheet: ExcelJS.Worksheet) => {
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(1).alignment = { vertical: "middle" };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  };

  // ── Users ──────────────────────────────────────────────────────────────
  const u = wb.addWorksheet("Users");
  u.columns = [
    { header: "Name", key: "name", width: 22 },
    { header: "First seen", key: "firstSeen", width: 20 },
    { header: "Last seen", key: "lastSeen", width: 20 },
    { header: "Answers given", key: "answers", width: 15 },
    { header: "Session ID", key: "sessionId", width: 38 },
  ];
  for (const row of users) {
    u.addRow({
      name: row.name,
      firstSeen: new Date(row.firstSeen),
      lastSeen: new Date(row.lastSeen),
      answers: row.answers,
      sessionId: row.sessionId,
    });
  }
  u.getColumn("firstSeen").numFmt = "yyyy-mm-dd hh:mm";
  u.getColumn("lastSeen").numFmt = "yyyy-mm-dd hh:mm";
  header(u);

  // ── Answers ────────────────────────────────────────────────────────────
  const a = wb.addWorksheet("Answers");
  a.columns = [
    { header: "Name", key: "name", width: 18 },
    { header: "When", key: "at", width: 20 },
    { header: "Mode", key: "mode", width: 10 },
    { header: "Topic", key: "topic", width: 20 },
    { header: "Question", key: "question", width: 46 },
    { header: "What they said", key: "transcript", width: 60 },
    { header: "Level", key: "level", width: 8 },
    { header: "Total", key: "total", width: 8 },
    ...rubric.criteria.map((c) => ({ header: c.label, key: `c_${c.key}`, width: 12 })),
    { header: "Words/min", key: "wpm", width: 11 },
    { header: "Fillers", key: "fillers", width: 9 },
    { header: "Seconds", key: "duration", width: 9 },
  ];

  for (const row of answers) {
    const scoreCells: Record<string, number | string> = {};
    for (const c of rubric.criteria) {
      scoreCells[`c_${c.key}`] = row.scores?.[c.key] ?? "";
    }
    a.addRow({
      name: row.name,
      at: new Date(row.at),
      mode: row.mode,
      topic: row.topic,
      question: row.question,
      transcript: row.transcript,
      level: row.level,
      total: row.total,
      ...scoreCells,
      wpm: row.wordsPerMinute,
      fillers: row.fillerCount,
      duration: row.durationSec,
    });
  }
  a.getColumn("at").numFmt = "yyyy-mm-dd hh:mm";
  a.getColumn("transcript").alignment = { wrapText: true, vertical: "top" };
  a.getColumn("question").alignment = { wrapText: true, vertical: "top" };
  header(a);

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
