import fs from "node:fs";
import path from "node:path";

/**
 * Who used the app and how they did.
 *
 * Rows are appended to a JSON file and turned into a spreadsheet on demand at
 * /api/export. Appending to an .xlsx on every turn would mean rewriting the
 * whole workbook each time, which is slow and loses data if two writes
 * overlap. A flat log plus an export step gives the same spreadsheet without
 * either problem.
 *
 * ── Before you deploy ────────────────────────────────────────────────────
 * Vercel's filesystem is read-only apart from /tmp, and /tmp is wiped between
 * invocations. This driver therefore keeps nothing in production. When you
 * are ready, implement UserLog against Postgres, Vercel Blob, or the Google
 * Sheets API and return it from getUserLog(). Nothing else changes: the API
 * routes and the export both talk to the interface.
 */

export type UserRow = {
  sessionId: string;
  name: string;
  firstSeen: number;
  lastSeen: number;
  answers: number;
};

export type AnswerRow = {
  sessionId: string;
  name: string;
  at: number;
  mode: "open" | "guided";
  topic: string;
  question: string;
  transcript: string;
  total: number;
  level: string;
  scores: Record<string, number>;
  wordsPerMinute: number;
  fillerCount: number;
  durationSec: number;
};

export interface UserLog {
  upsertUser(row: Pick<UserRow, "sessionId" | "name">): Promise<void>;
  addAnswer(row: AnswerRow): Promise<void>;
  users(): Promise<UserRow[]>;
  answers(): Promise<AnswerRow[]>;
}

const DATA_DIR = path.join(process.cwd(), "data");
const USERS_FILE = path.join(DATA_DIR, "users.json");
const ANSWERS_FILE = path.join(DATA_DIR, "answers.json");

class JsonFileLog implements UserLog {
  private writable = true;

  private read<T>(file: string): T[] {
    try {
      return JSON.parse(fs.readFileSync(file, "utf8")) as T[];
    } catch {
      return [];
    }
  }

  private write<T>(file: string, rows: T[]) {
    if (!this.writable) return;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(rows, null, 2));
    } catch (err) {
      // Read-only filesystem, i.e. deployed. Warn once, then stop trying, so
      // a logging failure never breaks a learner's session.
      this.writable = false;
      console.warn(
        "[users] Cannot write to ./data — records are not being kept. " +
          "This is expected on Vercel; swap in a database driver in lib/users.ts."
      );
    }
  }

  async upsertUser({ sessionId, name }: Pick<UserRow, "sessionId" | "name">) {
    const rows = this.read<UserRow>(USERS_FILE);
    const now = Date.now();
    const existing = rows.find((r) => r.sessionId === sessionId);
    if (existing) {
      existing.name = name;
      existing.lastSeen = now;
    } else {
      rows.push({ sessionId, name, firstSeen: now, lastSeen: now, answers: 0 });
    }
    this.write(USERS_FILE, rows);
  }

  async addAnswer(row: AnswerRow) {
    const answers = this.read<AnswerRow>(ANSWERS_FILE);
    answers.push(row);
    this.write(ANSWERS_FILE, answers);

    const users = this.read<UserRow>(USERS_FILE);
    const user = users.find((u) => u.sessionId === row.sessionId);
    if (user) {
      user.answers += 1;
      user.lastSeen = row.at;
      this.write(USERS_FILE, users);
    }
  }

  async users() {
    return this.read<UserRow>(USERS_FILE);
  }

  async answers() {
    return this.read<AnswerRow>(ANSWERS_FILE);
  }
}

let log: UserLog | null = null;

export function getUserLog(): UserLog {
  if (!log) log = new JsonFileLog();
  return log;
}
