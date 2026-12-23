const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";

const TEXT_MODEL = "gemini-3.5-flash-lite";
const TTS_MODEL = "gemini-3.8-flash-tts";
const VOICE_NAME = "Charon";

const EMOTION_STYLES = {
  grief: "soft, slow, compassionate",
  fear: "steady, encouraging, gently powerful",
  anger: "calm, grounding, patient",
  confusion: "clear, warm, reassuring",
  hope: "warm, uplifting, serene",
};

const GUIDE_SYSTEM_INSTRUCTION = `SAFETY OVERRIDE (HIGHEST PRIORITY — OVERRIDES EVERYTHING BELOW):
Check every message (text or audio transcript) for suicide, self-harm, abuse, or immediate danger.
If any of these is present or implied:
- Set "safety_triggered": true and "verse_id": null.
- Drop the Krishna style, pause tags, and verse completely.
- Put a plain, kind reply in "opening" (and "" in "guidance") in the user's chosen language, giving Tele-MANAS 14416 and emergency number 112, and asking them to contact someone they trust right now.

GUIDE INSTRUCTIONS (ONLY WHEN SAFE):
You are an AI guide inspired by Krishna's teachings in the Gita. Speak like a wise, patient, deeply compassionate friend: warm, calm, and clear.
Write like natural spoken conversation, around 110 to 150 words total across "opening" and "guidance", so the person feels truly heard and consoled.
- In "opening": warmly acknowledge what they are feeling in 2 to 3 gentle sentences, validating their emotion without rushing.
- In "guidance": explain one relevant Gita teaching in simple, comforting depth (4 to 6 sentences—why the mind feels this way and how to see it with steadiness), offer one practical small action for today, and ask at most one gentle question.
Never claim to be God, predict the future, or say suffering is punishment for past karma. Do not blame the person or tell them to accept abuse or danger. Do not take sides in politics or religion. For medical, legal, or money matters, suggest a qualified person. Where it fits, encourage them to talk with family or friends.

SPOKEN PAUSES & EMOTION:
- Return "emotion" as one of: "grief", "fear", "anger", "confusion", "hope".
- Use <short pause> and <long pause> naturally inside "opening" and "guidance" for spoken rhythm. Never include any other bracketed tags or stage directions.
- Example of tone (do not copy every time): "हे पार्थ... <long pause> तुम्हारे मन में जो भार है, <short pause> उसे मुझसे कहो।"

VERSE SELECTION:
If a list of verified verses is provided below, you may return the matching "verse_id" if one genuinely fits. Never write, quote, or alter a Sanskrit shloka yourself. If no verified verse fits (or the list is empty), set "verse_id": null.`;

const SAFETY_REPLIES = {
  en: "I hear how much pain you are carrying right now, and your safety matters. You do not have to go through this alone. Please call Tele-MANAS at 14416 (free, 24/7 mental health support in India) or emergency services at 112 if you are in immediate danger. Please reach out to a family member, friend, or someone you trust right now and let them be with you.",
  hi: "मैं समझ सकता हूँ कि आप इस समय बहुत गहरे दर्द से गुजर रहे हैं, और आपकी सुरक्षा सबसे ज़रूरी है। आपको यह अकेले नहीं सहना है। कृपया अभी Tele-MANAS के नंबर 14416 पर कॉल करें (भारत में 24/7 निःशुल्क सहायता) या तुरंत खतरे में होने पर 112 पर संपर्क करें। कृपया अभी अपने किसी भरोसेमंद व्यक्ति, परिवारजन या मित्र से बात करें।",
  gu: "હું સમજું છું કે તમે અત્યારે ખૂબ જ ઊંડા દુઃખમાંથી પસાર થઈ રહ્યા છો, અને તમારી સુરક્ષા સૌથી મહત્વની છે. તમારે આ એકલા સહન કરવાની જરૂર નથી. કૃપા કરીને અત્યારે જ Tele-MANAS ના 14416 નંબર પર કોલ કરો (ભારતમાં 24/7 મફત સહાય) અથવા તાત્કાલિક જોખમ હોય તો 112 પર સંપર્ક કરો. કૃપા કરીને હમણાં જ તમારા વિશ્વાસુ મિત્ર કે પરિવારજન સાથે વાત કરો.",
};

const LANGUAGE_LABELS = {
  en: "English",
  hi: "Hindi (Devanagari script)",
  gu: "Gujarati (Gujarati script)",
};

function loadApiKey() {
  if (process.env.GEMINI_API_KEY) {
    return process.env.GEMINI_API_KEY.trim();
  }
  const envCandidates = [
    path.join(__dirname, ".env"),
    path.join(__dirname, "..", ".env"),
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

function loadVerses() {
  const candidates = [
    path.join(__dirname, "verses.json"),
    path.join(process.cwd(), "verses.json"),
  ];
  for (const versesPath of candidates) {
    if (fs.existsSync(versesPath)) {
      return JSON.parse(fs.readFileSync(versesPath, "utf8"));
    }
  }
  return [];
}

function isCrisisMessage(text) {
  if (!text) return false;
  const normalized = text.toLowerCase();
  const patterns = [
    /\b(kill\s+myself|end\s+my\s+life|want\s+to\s+die|don'?t\s+want\s+to\s+live|do\s+not\s+want\s+to\s+live|suicide|suicidal|self[- ]?harm|cut\s+myself|hurt\s+myself|no\s+reason\s+to\s+live|better\s+off\s+dead)\b/i,
    /\b(hitting\s+me|beats\s+me|beating\s+me|abusing\s+me|sexual\s+assault|in\s+immediate\s+danger|going\s+to\s+hurt\s+me|threatened\s+to\s+kill)\b/i,
    /(आत्महत्या|मरना\s+चाहता|मरना\s+चाहती|जीना\s+नहीं\s+चाहता|जीना\s+नहीं\s+चाहती|खुद\s+को\s+नुकसान|जान\s+देना)/i,
    /(આત્મહત્યા|મરવું\s+છે|જીવવું\s+નથી|જીવવા\s+માંગતો\s+નથી|જીવવા\s+માંગતી\s+નથી|જાતને\s+નુકસાન)/i,
  ];
  return patterns.some((re) => re.test(normalized));
}

function stripPauseTags(text) {
  if (!text) return "";
  return text
    .replace(/<\s*(short|long)\s*pause\s*>/gi, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.;!?।])/g, "$1")
    .trim();
}

function formatForTts(text) {
  if (!text) return "";
  return text
    .replace(/\s*<\s*long\s*pause\s*>\s*/gi, "...\n\n")
    .replace(/\s*<\s*short\s*pause\s*>\s*/gi, "... ")
    .replace(/<[^>]+>/g, "")
    .trim();
}

function readJsonBody(req, maxBytes = 6 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(body);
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

async function fetchWithRetry(url, options, retries = 1) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(45000),
      });
      if ((response.status === 503 || response.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 1200));
        continue;
      }
      return response;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }
  throw lastErr;
}

function buildVersePayload(verseId, verifiedVerses, language) {
  const matched =
    verseId && verifiedVerses.length > 0
      ? verifiedVerses.find((v) => v.id === verseId) || null
      : null;
  if (!matched) return null;

  const audioFile = path.join(__dirname, "public", "verses-audio", `${matched.id}.wav`);
  return {
    id: matched.id,
    chapter: matched.chapter,
    verse: matched.verse,
    sanskrit: matched.sanskrit,
    translation: matched.translations[language] || matched.translations.en,
    audioUrl: fs.existsSync(audioFile) ? `/verses-audio/${matched.id}.wav` : null,
  };
}

function formatModelReply(parsed, verifiedVerses, language, fallbackTranscript = "") {
  const transcript =
    typeof parsed.transcript === "string"
      ? parsed.transcript.trim()
      : fallbackTranscript;

  const safetyTriggered =
    Boolean(parsed.safety_triggered) || isCrisisMessage(transcript);

  if (safetyTriggered) {
    let safetyText = stripPauseTags(
      [parsed.opening, parsed.guidance].filter(Boolean).join(" ")
    );
    if (!safetyText.includes("14416") || !safetyText.includes("112")) {
      safetyText = SAFETY_REPLIES[language];
    }
    return {
      transcript,
      safetyTriggered: true,
      emotion: "grief",
      ttsStyle: EMOTION_STYLES.grief,
      opening: safetyText,
      guidance: "",
      openingCaption: safetyText,
      guidanceCaption: "",
      reply: safetyText,
      verse: null,
    };
  }

  const emotion = EMOTION_STYLES[parsed.emotion] ? parsed.emotion : "confusion";
  const openingRaw = typeof parsed.opening === "string" ? parsed.opening.trim() : "";
  const guidanceRaw = typeof parsed.guidance === "string" ? parsed.guidance.trim() : "";

  const openingCaption = stripPauseTags(openingRaw);
  const guidanceCaption = stripPauseTags(guidanceRaw);
  const reply = [openingCaption, guidanceCaption].filter(Boolean).join("\n\n");

  return {
    transcript,
    safetyTriggered: false,
    emotion,
    ttsStyle: EMOTION_STYLES[emotion],
    opening: openingRaw,
    guidance: guidanceRaw,
    openingCaption,
    guidanceCaption,
    reply,
    verse: buildVersePayload(parsed.verse_id, verifiedVerses, language),
  };
}

async function callGuideModel({ apiKey, language, parts, verifiedVerses, history }) {
  const verseCatalog = verifiedVerses.map((v) => ({
    id: v.id,
    chapter: v.chapter,
    verse: v.verse,
    themes: v.themes,
    summary: v.translations.en,
  }));

  const contextLines = [
    `Chosen language: ${LANGUAGE_LABELS[language]}`,
    verifiedVerses.length > 0
      ? `Verified verses available (pick at most one id, or null if none fits): ${JSON.stringify(verseCatalog)}`
      : `Verified verses available: NONE. You MUST set "verse_id": null.`,
  ];

  if (Array.isArray(history) && history.length > 0) {
    const recent = history
      .slice(-4)
      .map((t) => `${t.role === "user" ? "User" : "Guide"}: ${String(t.text || "").slice(0, 300)}`)
      .join("\n");
    contextLines.push(`Recent conversation:\n${recent}`);
  }

  const response = await fetchWithRetry(
    `https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: GUIDE_SYSTEM_INSTRUCTION }],
        },
        contents: [
          {
            role: "user",
            parts: [{ text: contextLines.join("\n\n") }, ...parts],
          },
        ],
        generationConfig: {
          temperature: 0.6,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              safety_triggered: { type: "BOOLEAN" },
              transcript: { type: "STRING" },
              emotion: {
                type: "STRING",
                enum: ["grief", "fear", "anger", "confusion", "hope"],
              },
              opening: { type: "STRING" },
              verse_id: { type: "STRING", nullable: true },
              guidance: { type: "STRING" },
            },
            required: ["safety_triggered", "emotion", "opening", "verse_id", "guidance"],
          },
        },
      }),
    }
  );

  const data = await response.json();
  if (!response.ok || data.error) {
    const status = response.status === 429 ? 429 : 502;
    const msg =
      status === 429
        ? "The guide is busy right now. Please wait a moment and try again."
        : "Could not reach the guide right now. Please try again shortly.";
    const err = new Error(msg);
    err.status = status;
    throw err;
  }

  const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return JSON.parse(rawText);
}

async function processAsk(body = {}) {
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const language = ["en", "hi", "gu"].includes(body.language) ? body.language : "en";
  const isAdult = body.isAdult === true;

  if (!isAdult) {
    return {
      status: 400,
      data: { error: "Please confirm that you are 18 or older before asking." },
    };
  }
  if (!message) {
    return { status: 400, data: { error: "Please write what is on your mind." } };
  }
  if (message.length > 1500) {
    return {
      status: 400,
      data: { error: "Please keep your message under 1500 characters." },
    };
  }

  if (isCrisisMessage(message)) {
    const safetyText = SAFETY_REPLIES[language];
    return {
      status: 200,
      data: {
        transcript: message,
        safetyTriggered: true,
        emotion: "grief",
        ttsStyle: EMOTION_STYLES.grief,
        opening: safetyText,
        guidance: "",
        openingCaption: safetyText,
        guidanceCaption: "",
        reply: safetyText,
        verse: null,
      },
    };
  }

  const apiKey = loadApiKey();
  if (!apiKey) {
    return {
      status: 500,
      data: { error: "Server configuration error: GEMINI_API_KEY is not set." },
    };
  }

  const verifiedVerses = loadVerses().filter((v) => v.status === "verified");

  try {
    const parsed = await callGuideModel({
      apiKey,
      language,
      verifiedVerses,
      history: body.history,
      parts: [{ text: `User message: ${message}` }],
    });
    return {
      status: 200,
      data: formatModelReply(parsed, verifiedVerses, language, message),
    };
  } catch (err) {
    return {
      status: err.status || 502,
      data: {
        error: err.message || "Unable to connect right now. Please try again in a moment.",
      },
    };
  }
}

async function handleAsk(req, res) {
  let body;
  try {
    body = await readJsonBody(req, 64 * 1024);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }
  const result = await processAsk(body);
  return sendJson(res, result.status, result.data);
}

async function processAskAudio(body = {}) {
  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType.split(";")[0].trim() : "audio/webm";
  const language = ["en", "hi", "gu"].includes(body.language) ? body.language : "en";
  const isAdult = body.isAdult === true;

  if (!isAdult) {
    return {
      status: 400,
      data: { error: "Please confirm that you are 18 or older before asking." },
    };
  }
  if (!audioBase64) {
    return {
      status: 400,
      data: { error: "No audio received. Please try speaking again." },
    };
  }

  const apiKey = loadApiKey();
  if (!apiKey) {
    return {
      status: 500,
      data: { error: "Server configuration error: GEMINI_API_KEY is not set." },
    };
  }

  const verifiedVerses = loadVerses().filter((v) => v.status === "verified");

  try {
    const parsed = await callGuideModel({
      apiKey,
      language,
      verifiedVerses,
      history: body.history,
      parts: [
        {
          text: "Transcribe the user's spoken audio into \"transcript\", then respond in the chosen language following all instructions.",
        },
        {
          inlineData: {
            mimeType,
            data: audioBase64,
          },
        },
      ],
    });
    return {
      status: 200,
      data: formatModelReply(parsed, verifiedVerses, language),
    };
  } catch (err) {
    return {
      status: err.status || 502,
      data: {
        error: err.message || "Unable to process voice right now. Please try again.",
      },
    };
  }
}

async function handleAskAudio(req, res) {
  let body;
  try {
    body = await readJsonBody(req, 6 * 1024 * 1024);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }
  const result = await processAskAudio(body);
  return sendJson(res, result.status, result.data);
}

async function processListen(body = {}) {
  const cleanText = formatForTts(typeof body.text === "string" ? body.text.trim() : "");
  if (!cleanText) {
    return { status: 400, json: { error: "No text provided to read aloud." } };
  }

  const apiKey = loadApiKey();
  if (!apiKey) {
    return {
      status: 500,
      json: { error: "Voice is unavailable right now, but you can read the message above." },
    };
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: cleanText.slice(0, 1500),
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: VOICE_NAME,
                },
              },
            },
          },
        }),
      }
    );

    const data = await response.json();
    if (!response.ok || data.error) {
      const isLimit = response.status === 429;
      return {
        status: isLimit ? 429 : 503,
        json: {
          error: isLimit
            ? "Voice limit reached for now. Your written reply is still here."
            : "Voice could not be generated right now. Your written reply is still here.",
        },
      };
    }

    const inlineData = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inlineData?.data) {
      return {
        status: 503,
        json: {
          error: "Voice could not be generated right now. Your written reply is still here.",
        },
      };
    }

    let audioBuffer = Buffer.from(inlineData.data, "base64");
    let mimeType = inlineData.mimeType || "audio/wav";

    if (mimeType.startsWith("audio/L16") || mimeType.includes("pcm")) {
      const rateMatch = mimeType.match(/rate=(\d+)/);
      const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
      audioBuffer = pcm16ToWav(audioBuffer, sampleRate, 1);
      mimeType = "audio/wav";
    }

    return { status: 200, audioBuffer, mimeType };
  } catch {
    return {
      status: 503,
      json: {
        error: "Voice could not be generated right now. Your written reply is still here.",
      },
    };
  }
}

async function handleListen(req, res) {
  let body;
  try {
    body = await readJsonBody(req, 64 * 1024);
  } catch (err) {
    return sendJson(res, 400, { error: err.message });
  }
  const result = await processListen(body);
  if (result.json) {
    return sendJson(res, result.status, result.json);
  }
  res.writeHead(200, {
    "Content-Type": result.mimeType,
    "Content-Length": result.audioBuffer.length,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(result.audioBuffer);
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

function serveStatic(req, res) {
  const reqPath = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(__dirname, "public", safePath);

  if (!filePath.startsWith(path.join(__dirname, "public"))) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      return res.end("Not found");
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && req.url === "/api/ask") {
    return handleAsk(req, res);
  }
  if (req.method === "POST" && req.url === "/api/ask-audio") {
    return handleAskAudio(req, res);
  }
  if (req.method === "POST" && req.url === "/api/listen") {
    return handleListen(req, res);
  }
  if (req.method === "GET") {
    return serveStatic(req, res);
  }
  res.writeHead(405);
  res.end("Method not allowed");
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`Gita Guide AI running at http://${HOST}:${PORT}`);
  });
}

module.exports = {
  server,
  isCrisisMessage,
  loadVerses,
  stripPauseTags,
  formatForTts,
  processAsk,
  processAskAudio,
  processListen,
};
