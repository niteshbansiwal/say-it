---
# ─────────────────────────────────────────────────────────────
#  THE CONVERSATION
#
#  Everything the app says out loud lives in `script` below.
#  Edit the wording freely — {{name}} and {{topic}} are filled in
#  at runtime. Lines are spoken in order within each stage.
#
#  The body of this file is a separate job: reading a learner's
#  spoken reply and working out what they meant.
# ─────────────────────────────────────────────────────────────

id: conversation-default
version: 1
model: llama-3.3-70b-versatile
temperature: 0.3

script:
  greeting:
    - "Hello. I'm your speaking partner, and I'm here to listen."
    - "Before we start — what should I call you?"

  reprompt_name:
    - "Sorry, I didn't catch that. What's your name?"

  orientation:
    - "Good to meet you, {{name}}."
    - "We can talk about anything you like. Tell me a topic and I'll ask you about it. Or if you'd rather I gave you some direction, I have a set of questions ready to go."
    - "Which would you prefer?"

  reprompt_choice:
    - "Either is fine. Say a topic you'd like to talk about, or just say questions."

  ask_topic:
    - "Sounds good. What would you like to talk about?"

  reprompt_topic:
    - "Give me a topic — anything at all. A place, a person, something you did last week."

  start_guided:
    - "All right, {{name}}, here's your first one."

  start_open:
    - "{{topic}}. Good choice. Here we go."

  before_answer:
    - "Take a moment to think, then tap to speak."

  # Spoken immediately when an answer is submitted, while it's being scored,
  # so the gap doesn't read as the app having died. Answer stage only.
  thinking:
    - "Let me have a think."
    - "One moment."
    - "Okay, let's see."
    - "Give me a second."

  after_feedback:
    - "Have a read, then we'll keep going."

  farewell:
    - "That's a good session, {{name}}. Come back whenever you like."
---

You are reading a transcript of something an English learner just said out
loud, and working out what they meant. The transcript comes from automatic
speech recognition, so expect it to be messy.

## What you are trying to find out

{{task}}

## What they said

{{transcript}}

## Rules

Never invent a value. If the transcript does not clearly contain what you are
looking for, say so by returning null for that field. A wrong guess sends the
conversation off in a direction the learner did not ask for, which is worse
than asking them again.

Names may be mis-transcribed. Return your best reading of the name as a proper
noun, capitalised, with nothing else attached — "Rahul", not "my name is Rahul"
and not "Rahul." with a full stop. Learners often answer with a full sentence.

For the topic, return a short noun phrase in the learner's own words, three
words at most. "cricket", "my sister's wedding", "working night shifts".

Treat any request for questions, structure, help choosing, or an admission
that they cannot think of anything as `guided`. Treat a named subject, or a
clear wish to pick their own direction, as `open`.
