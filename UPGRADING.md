# What changed, and why

The old flow walked you through a fixed list of questions on `/practice`.
The new one is a single page holding a conversation. Same rubric, same
providers, same recorder, same score card — different shell around them.

## New files

| File | Job |
|---|---|
| `config/prompts/conversation.md` | Every line the app says out loud, plus the prompt that reads a spoken reply |
| `config/prompts/topic-question.md` | Writes a question about whatever topic the learner picks |
| `lib/session.ts` | The conversation state machine and its stages |
| `lib/conversation.ts` | Script lookup and intent extraction |
| `lib/flow.ts` | Choosing the next question |
| `lib/users.ts` | Who used it and how they did, behind an interface |
| `lib/workbook.ts` | Turns the log into an .xlsx |
| `app/api/turn/route.ts` | One endpoint, one turn of conversation |
| `app/api/export/route.ts` | Downloads the spreadsheet |
| `components/Talk.tsx` | The whole page |

## Removed

`app/practice`, `app/history`, `components/Session.tsx`, `lib/storage.ts`.
`config/questions/*.json` stays — it is now the pool the guided mode draws
from, rather than a set you step through in order.

## How a session runs

```
Speak
  → greeting          we ask their name
  → orientation       open topic, or our questions?
  → topic             (open only) what shall we talk about?
  → answer            they speak, we transcribe, score, log
  → Another question  loops back to answer
```

The browser holds the state and posts it back each turn, so the server keeps
nothing between requests. `sanitiseState` in `lib/session.ts` re-checks
anything arriving from the browser.

## Changing what it says

Every spoken line is in the `script:` block of
`config/prompts/conversation.md`. `{{name}}` and `{{topic}}` are filled in at
runtime. Editing that file changes the dialogue with no code involved —
the same arrangement as the rubric.

To add a stage: add it to `Stage` in `lib/session.ts`, add its lines to the
script, add a `case` in `app/api/turn/route.ts`.

## The spreadsheet

Rows are appended to `data/answers.json` and `data/users.json` as people
speak. Visit **/api/export** to download them as an .xlsx with two sheets,
Users and Answers. The criteria columns are generated from the rubric, so
adding a criterion adds a column.

Two things to know:

- **This does not survive deployment.** Vercel's filesystem is read-only
  apart from `/tmp`, which is wiped between requests. The driver notices,
  logs a warning, and carries on rather than breaking the session — but
  nothing is kept. For a live site, implement `UserLog` in `lib/users.ts`
  against Postgres, Vercel Blob, or the Google Sheets API. The interface is
  four methods and the export reads through it, so nothing else changes.
- **`/api/export` has no authentication.** It hands out every learner's name
  and transcript. Put a check on it before this is reachable by anyone else.

## One thing to decide

You are now collecting names and recordings of what people said. Worth a line
on the opening screen saying what you keep and why, and worth deciding how
long you keep it. Easier to write that now than to retrofit it.
