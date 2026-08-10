# Say It

Speaking practice for English learners. Answer a spoken question, get back a
transcript of exactly what you said and marks against a rubric you control.

Free to run end to end: Whisper and the scoring model both sit on Groq's free
tier, question audio is pre-generated locally with Kokoro, and the whole thing
deploys to Vercel Hobby.

---

## Running it

```bash
npm install
cp .env.example .env
# put your key from https://console.groq.com/keys into .env
npm run dev
```

Optionally, generate the question audio once:

```bash
npm install kokoro-js
npm run audio
```

This writes `.wav` files into `public/audio` and records their paths back into
the question JSON. Skip it and the browser's built-in voice reads the questions
instead — the app works either way.

## Deploying

Push to GitHub, import into Vercel, add `GROQ_API_KEY` as an environment
variable. Nothing else to configure.

Two things worth knowing before you launch:

- **Vercel Hobby is non-commercial only.** The moment the site takes money you
  need Pro.
- **Groq's free tier is roughly 30 requests a minute, organisation-wide.** Each
  answer costs two requests (one transcription, one scoring), so about fifteen
  learners can be mid-answer at once. Fine for a demo, not for a launch.

---

## Changing how answers are scored

Everything about the rubric lives in **`config/prompts/evaluation.md`**. It is a
markdown file with a YAML header. The header declares the criteria; the body is
the instruction sent to the model.

To add pronunciation as a fifth criterion, add this to the `criteria:` list:

```yaml
  - key: pronunciation
    label: Pronunciation
    weight: 1
    hint: >
      Clarity of individual sounds and word stress, judged only from
      what the transcript suggests was misheard.
```

Save the file. That is the whole change. The JSON contract sent to the model,
the validation of its reply, and the score card in the browser all read from
that list, so a new criterion appears end to end with no code edits. The same
goes for removing one, renaming a label, changing the 0–5 scale, or swapping
CEFR bands for your own levels.

In development the file is re-read on every request, so you can edit and
refresh. In production it is cached, so a change needs a redeploy.

Two rules to keep in mind:

- `key` must be lowercase letters, digits or underscores — it becomes a JSON key.
- Bump `version` when you change the rubric meaningfully. Saved attempts store a
  snapshot of the rubric they were scored under, so old results keep rendering
  correctly, and the version tells you which is which.

You can have more than one rubric. Add `config/prompts/interview.md`, then point
a question set at it with `"prompt": "interview"`.

## Adding questions

Drop a JSON file into `config/questions/`. It is picked up automatically — no
imports, no registry.

```json
{
  "id": "travel",
  "title": "Travel",
  "description": "Airports, directions, and going wrong in a new city.",
  "level": "A2 – B1",
  "prompt": "evaluation",
  "questions": [{ "id": "lost", "text": "Describe a time you got lost." }]
}
```

## Adding a page

1. Create `app/<name>/page.tsx`.
2. Add an entry to `config/modules.ts`.

The nav is generated from that list, so the link appears on its own. Entries
have an `enabled` flag if you want to build something behind a switch.

## Swapping providers

`lib/providers/llm.ts` and `lib/providers/stt.ts` both talk the OpenAI API, so
OpenRouter, Cerebras, Together, or a local Ollama all work by setting
`LLM_BASE_URL` in `.env`. Nothing else in the app knows which provider is in
use. For something with a different API shape, write a class implementing
`LlmProvider` or `SttProvider` from `lib/providers/types.ts` and return it from
the corresponding `get*()` function.

## Moving off localStorage

Results currently live in the browser. `lib/storage.ts` defines an
`AttemptStore` interface with two implementations behind it. When you want
accounts and shared history, implement `/api/attempts` and set
`NEXT_PUBLIC_STORAGE_DRIVER=remote`. The pages call the interface, not the
storage, so they do not change.

---

## How a turn works

```
tap Speak
  → MediaRecorder captures audio in the browser
  → POST /api/transcribe  → Whisper → transcript + segment timings
  → timings become delivery signals (pace, pauses, fillers, restarts)
  → POST /api/evaluate    → rubric + transcript + signals → LLM → JSON
  → validated against the rubric, saved, rendered
```

The delivery signals matter more than they look. A model reading only a
transcript has no idea whether an answer took twelve seconds or ninety, so
"fluency" scored from text alone is guesswork. Measuring pace and hesitation
from Whisper's segment timings and passing them in gives the model something
real to judge.

## What this does not do

It does not score pronunciation or accent, and the rubric should not pretend
otherwise. By the time speech has become a transcript, that information is
gone. Scoring it properly needs the audio itself and a purpose-built model.
Everything here judges *what* was said and how fluently it was delivered.

## Layout

```
config/
  prompts/evaluation.md   the rubric — edit this
  questions/*.json        question sets — drop files in
  app.config.ts           non-secret runtime settings
  modules.ts              page registry
lib/
  prompt-file.ts          parses the rubric, derives the JSON contract
  providers/              swappable LLM and speech-to-text
  signals.ts              pace, pauses, fillers from Whisper timings
  storage.ts              attempt store behind an interface
app/api/                  transcribe, evaluate, config
components/               Session, Recorder, ScoreEntry, Nav
scripts/                  one-off Kokoro audio generation
```
