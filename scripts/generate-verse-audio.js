const fs = require("node:fs");
const path = require("node:path");

const TTS_MODEL = "gemini-3.8-flash-tts";
const VOICE_NAME = "Charon";

function loadApiKey() {
  if (process.env.GEMINI_API_KEY) {
    return process.env.GEMINI_API_KEY.trim();
  }
  const envCandidates = [
    path.join(__dirname, "..", ".env"),
    path.join(__dirname, "..", "..", ".env"),
  ];
  for (const envPath of envCandidates) {
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf8");
      const match = content.match(/^GEMINI_API_KEY=(.+)$/m);
      if (match) {
        return match[1].trim().replace(/^["']|["']$/g, "");
      }
    }
  }
  return "";
}

function pcm16ToWav(pcmBuffer, sampleRate = 24000, channels = 1) {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function main() {
  const includeAll = process.argv.includes("--all");
  const force = process.argv.includes("--force");
  const apiKey = loadApiKey();
  if (!apiKey) {
    console.error("GEMINI_API_KEY not found in environment or .env");
    process.exit(1);
  }

  const versesPath = path.join(__dirname, "..", "verses.json");
  const outDir = path.join(__dirname, "..", "public", "verses-audio");
  fs.mkdirSync(outDir, { recursive: true });

  const verses = JSON.parse(fs.readFileSync(versesPath, "utf8"));
  const targets = includeAll
    ? verses
    : verses.filter((v) => v.status === "verified");

  if (targets.length === 0) {
    console.log(
      "No verified verses found in verses.json. Mark entries as \"verified\" first, or pass --all to pre-generate drafts for review."
    );
    return;
  }

  for (const v of targets) {
    const outFile = path.join(outDir, `${v.id}.wav`);
    if (fs.existsSync(outFile) && !force) {
      console.log(`Skipping ${v.id} (already exists).`);
      continue;
    }

    console.log(`Generating recitation for ${v.id} (BG ${v.chapter}.${v.verse})...`);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: v.sanskrit }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_NAME } },
            },
          },
        }),
      }
    );

    const data = await res.json();
    const inlineData = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!res.ok || !inlineData?.data) {
      console.error(`Failed for ${v.id}:`, data.error?.message || res.status);
      continue;
    }

    let buf = Buffer.from(inlineData.data, "base64");
    const mime = inlineData.mimeType || "audio/wav";
    if (mime.startsWith("audio/L16") || mime.includes("pcm")) {
      const rateMatch = mime.match(/rate=(\d+)/);
      buf = pcm16ToWav(buf, rateMatch ? Number(rateMatch[1]) : 24000, 1);
    }
    fs.writeFileSync(outFile, buf);
    console.log(`Saved ${outFile} (${buf.length} bytes)`);
    await new Promise((r) => setTimeout(r, 1500));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

