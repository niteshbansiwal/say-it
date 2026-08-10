/**
 * Pre-generates spoken audio for every question, once, on your machine.
 *
 *   npm run audio
 *
 * Questions are fixed, so there is no reason to synthesise them at runtime.
 * The files land in public/audio and are served as plain static assets: no
 * API calls, no cold start, no model download on the learner's phone. The
 * browser's own voice stays as the fallback for anything dynamic.
 *
 * Kokoro is Apache-2.0 and runs locally, so this costs nothing. The first
 * run downloads roughly 90 MB of model weights and caches them.
 */

import fs from "node:fs";
import path from "node:path";

const QUESTIONS_DIR = path.join(process.cwd(), "config", "questions");
const OUT_DIR = path.join(process.cwd(), "public", "audio");
const VOICE = process.env.KOKORO_VOICE ?? "bf_emma";

async function main() {
  let KokoroTTS;
  try {
    ({ KokoroTTS } = await import("kokoro-js"));
  } catch {
    console.error(
      "kokoro-js is not installed. Run:\n\n  npm install kokoro-js\n\n" +
        "Skipping audio generation — the app will use the browser voice instead."
    );
    process.exit(0);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("Loading Kokoro (first run downloads the model)…");
  const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    dtype: "q8",
    device: "cpu",
  });

  const files = fs.readdirSync(QUESTIONS_DIR).filter((f) => f.endsWith(".json"));

  for (const file of files) {
    const fullPath = path.join(QUESTIONS_DIR, file);
    const set = JSON.parse(fs.readFileSync(fullPath, "utf8"));
    let changed = false;

    for (const question of set.questions) {
      const name = `${set.id}-${question.id}.wav`;
      const dest = path.join(OUT_DIR, name);

      if (!fs.existsSync(dest)) {
        process.stdout.write(`  ${name} … `);
        const audio = await tts.generate(question.text, { voice: VOICE, speed: 0.95 });
        await audio.save(dest);
        console.log("done");
      }

      const publicPath = `/audio/${name}`;
      if (question.audio !== publicPath) {
        question.audio = publicPath;
        changed = true;
      }
    }

    if (changed) {
      fs.writeFileSync(fullPath, `${JSON.stringify(set, null, 2)}\n`);
      console.log(`Updated ${file} with audio paths.`);
    }
  }

  console.log("\nAudio ready. Commit public/audio if you want it deployed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
