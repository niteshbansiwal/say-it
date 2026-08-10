# Brief: hands-free conversation mode

## Goal

Remove the tap-to-speak step. After the app finishes speaking, it should start
listening on its own, notice when the learner has stopped talking, and send the
audio automatically. The learner taps once at the start of the session and then
just talks.

## Non-goals — do not do these

- **Do not add WebSockets or a streaming STT provider.** This must keep working
  on Vercel Hobby serverless. Transcription stays a single POST to
  `/api/transcribe`.
- **Do not attempt true duplex** (hearing the learner mid-sentence while still
  speaking, streaming partial transcripts). Out of scope.
- **Do not change** `app/api/*`, `lib/session.ts`, `lib/evaluate.ts`,
  `lib/prompt-file.ts`, or the rubric. This is a client-side change. The turn
  contract stays exactly as it is.
- **Do not delete the manual record button.** It becomes the fallback.

## Files you will touch

| File | Change |
|---|---|
| `lib/useRecorder.ts` | Persistent mic stream, voice activity detection, auto-stop |
| `components/Talk.tsx` | Auto-advance the phase machine, barge-in, mode toggle |
| `components/Recorder.tsx` | Show listening state; button only in manual mode |
| `config/app.config.ts` | New `conversation` settings block |
| `config/prompts/conversation.md` | Add a `thinking:` script block |
| `app/globals.css` | Styles for the listening indicator |

---

## 1. Voice activity detection

`useRecorder` already runs an `AnalyserNode` and computes RMS for the level
meter. Reuse that loop — do not add a second audio graph.

Important: the existing `level` value is smoothed for display
(`prev * 0.7 + ...`). **Use the raw per-frame RMS for detection**, not the
smoothed value, or the trailing average will delay the stop by half a second.

### Algorithm

```
on start:
  calibrate for the first 400ms — take the mean RMS as `ambient`
  threshold = max(0.015, ambient * 2.5)
  armed = false

each frame:
  speaking = rms > threshold
  if speaking and elapsed > leadInMs:  armed = true, lastVoiceAt = now
  if armed and (now - lastVoiceAt) > silenceHoldMs and speechMs > minSpeechMs:
      stop and submit
  if elapsed > maxRecordMs: stop and submit
```

### Constants — put these in `appConfig.conversation`, do not hardcode

```
leadInMs: 800        grace before silence can trigger, covers the learner's think time
silenceHoldMs: 1500  how long quiet must last before we decide they finished
minSpeechMs: 1000    must have actually heard speech, so silence alone never submits
maxRecordMs: reuse appConfig.recording.maxSec
noiseFloorMs: 400    calibration window
bargeInMs: 300       sustained speech needed to interrupt the app
```

`silenceHoldMs` is the number you will end up tuning. Below ~1200ms it cuts
learners off mid-thought, which is much worse for a language app than waiting
too long — a learner searching for a word sounds exactly like a learner who has
finished. Err long.

### Behaviour on a false trigger

If a recording comes back with an empty transcript or under `minSec`, do not
show an error and stop. Re-arm and listen again, silently. Only after two
consecutive empty results should it say something and fall back to manual mode.

---

## 2. Persistent microphone stream

Currently `useRecorder` calls `getUserMedia` on start and stops all tracks on
finish. Hands-free needs the stream open across the whole session so barge-in
can work while the app is speaking, and so the learner is not re-prompted for
permission.

Change to: acquire once on the first Speak tap, keep the `MediaStream` and
`AudioContext` alive for the session, create a new `MediaRecorder` per turn.
Release everything on unmount and when the session ends.

Expose an `isMonitoring` mode that runs the analyser without recording, so
levels are available during the `speaking` phase.

---

## 3. Barge-in

While the app is speaking, the learner will start answering before it finishes.
Handle it:

- Monitor RMS during the `speaking` phase.
- If it stays above threshold for `bargeInMs`, call `stopSpeaking()` from
  `lib/tts.ts` and move straight to `listening`.
- Discard the audio captured during the interruption itself, then start the
  real recording. Do not try to keep it — the first fragment is usually clipped.

Echo is the risk here: on speakers, the mic hears the app's own voice and
barge-in fires against itself. `echoCancellation: true` is already set and
handles most cases. Additionally, **do not arm barge-in during the first 600ms
of each spoken line**, and raise the barge-in threshold to `ambient * 4` while
the app is speaking. If it still misfires, the fallback is to disable barge-in
when no headphones are detected — but try the thresholds first.

---

## 4. Filling the silence

Between the learner finishing and the response arriving there is a 2–4 second
gap that currently reads as the app having died.

Add a `thinking:` block to the `script:` section of
`config/prompts/conversation.md` with a few short lines ("Let me have a think",
"One moment"). When a recording is submitted during the `answer` stage, speak
one at random immediately, while the request is in flight. Keep them short
enough that they finish before the reply lands.

Only for the `answer` stage — name and topic turns come back fast enough that
an acknowledgement makes it feel slower, not quicker.

---

## 5. Mode toggle and fallback

Add `appConfig.conversation.handsFree: true` as the default.

Fall back to manual mode automatically when:
- `getUserMedia` fails or permission is denied
- two consecutive recordings return empty transcripts
- `MediaRecorder` is unavailable

Show a small, always-visible control letting the learner switch between
hands-free and tap-to-speak. When it falls back automatically, say so in one
plain line — explain what happened and what to do, do not just change the UI
underneath them.

iOS Safari is the reason this fallback is not optional. Autoplay and mic rules
there are strict, and the first tap on Speak may not be enough to authorise
everything for the whole session.

---

## 6. UI states

`Talk.tsx` already has `idle | speaking | listening | thinking | feedback`. Keep
those. What changes is that transitions happen on their own rather than on taps.

The `listening` state now needs to show, without a button:
- that it is listening, unambiguously
- the live level, so a learner who is speaking too quietly can see it
- a hint of the silence countdown once they stop, so the cut-off is not a surprise

Reuse `.mic-ring` — it already scales with `level`. A visible ring that responds
to the voice is the whole affordance now that the button is gone.

Keep a manual "I'm done" control available even in hands-free mode, for the
learner who wants to end a turn immediately.

---

## Acceptance criteria

1. Tap Speak once. Greeting plays, the mic arms on its own, saying a name
   advances the conversation with no further taps.
2. A full session — name, choice, topic, answer, feedback, another question —
   runs on one tap plus the "Another question" button.
3. Pausing for two seconds mid-answer while thinking does not end the turn.
4. Speaking over the app's question interrupts it and starts recording.
5. Silence alone never submits a recording.
6. On denied mic permission, it falls back to manual and explains why.
7. Nothing in `app/api/` changed.
8. `npm run build` passes.

## Test it like this

Say a name with a long pause in the middle ("my name is… Rahul"). Answer a
question with a five-second thinking pause. Sit silent for thirty seconds. Talk
over the question. Run it once on a phone with speakers rather than headphones,
which is where echo problems show up.
