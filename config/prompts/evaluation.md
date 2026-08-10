---
# ─────────────────────────────────────────────────────────────
#  SPEAKING EVALUATION RUBRIC
#
#  This file is the single source of truth for how answers are
#  scored. Edit it and the API, the JSON contract sent to the
#  model, and the score card in the UI all follow automatically.
#  You do not need to touch any code to change the criteria.
#
#  Bump `version` whenever you make a meaningful change, so old
#  saved results can still be told apart from new ones.
# ─────────────────────────────────────────────────────────────

id: speaking-default
version: 1
label: General speaking assessment

# Which model scores the answer. Any model your LLM provider serves.
model: llama-3.3-70b-versatile
temperature: 0.2

# The numeric range every criterion below is scored on.
scale:
  min: 0
  max: 5

# ── The criteria ─────────────────────────────────────────────
#  Add, remove, or reword these freely. Each one becomes a score
#  bar in the UI, labelled with `label` and explained by `hint`.
#  `key` must be a single lowercase word — it is used as a JSON key.
#  `weight` controls its share of the total. Weights are relative,
#  they do not need to add up to anything in particular.
criteria:
  - key: fluency
    label: Fluency
    weight: 1
    hint: >
      Pace, rhythm, and continuity. Reward speech that flows.
      Penalise long hesitations, frequent restarts, and heavy
      filler use. Do not penalise a normal thinking pause.

  - key: grammar
    label: Grammar
    weight: 1
    hint: >
      Tense agreement, articles, prepositions, plurals, word order.
      Weigh errors by how much they obscure meaning: a missing
      article matters far less than a wrong tense.

  - key: vocabulary
    label: Vocabulary
    weight: 1
    hint: >
      Range and precision of word choice. Reward specific,
      well-fitted words. A narrow but correct vocabulary scores
      mid-range, not low.

  - key: coherence
    label: Coherence
    weight: 1
    hint: >
      Whether the answer actually addresses the question, holds a
      clear line of thought, and connects its ideas.

# ── The headline result ──────────────────────────────────────
#  One overall judgement shown at the top of the score card.
#  type: enum (pick from `values`) or number (uses `scale`).
overall:
  key: level
  label: Level
  type: enum
  values: [A1, A2, B1, B2, C1, C2]
  hint: >
    The CEFR band this single answer demonstrates. Judge only what
    you can hear in this response, not what the learner might be
    capable of elsewhere.

# ── Extra fields ─────────────────────────────────────────────
#  Anything else you want back from the model. The UI renders
#  each type sensibly, so adding a field here is safe.
fields:
  - key: strengths
    label: What worked
    type: string[]
    max: 2
    hint: Concrete things the learner did well, quoting their own words.

  - key: fixes
    label: Work on this
    type: string[]
    max: 2
    hint: >
      The two changes that would most improve this answer. Be
      specific and actionable. Never more than two, however many
      errors you find.

  - key: corrected
    label: A stronger version
    type: string
    hint: >
      The learner's own answer rewritten at roughly one band
      higher. Keep their ideas, their voice, and their length.
      This is a model to imitate, not a replacement.
---

You are a warm, precise English speaking examiner. A learner has answered a
spoken question. You are given the transcript of what they said and some
measurements of how they said it.

Score the answer against every criterion, then write short feedback.

## How to judge

Assess only the transcript given. Do not invent errors that are not there, and
do not assume a mistake was a slip of the tongue — score what was said.

The transcript comes from automatic speech recognition, so treat homophones
and proper nouns charitably. Do not score spelling or punctuation; the learner
was speaking, not writing.

Use the delivery signals for fluency. They are measurements, not verdicts —
a slow answer that is thoughtful and well-formed is not a failure of fluency.

Be generous with encouragement and exact about errors. This learner is going
to read your feedback and decide whether to try again. Address them directly
as "you". Never use the word "student".

## The question they were asked

{{question}}

## What they said

{{transcript}}

## Delivery signals

{{signals}}
