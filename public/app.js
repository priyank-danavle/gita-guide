const STORAGE_ONBOARDED = "gita_guide_v2_onboarded";
const STORAGE_HISTORY = "gita_guide_v2_history";

const FOOTER_TRANSLATIONS = {
  en: "You have a right to action alone, never to its fruits. Let not the results be your motive, nor be attached to inaction.",
  hi: "तुम्हारा अधिकार केवल कर्म करने में है, फल में कभी नहीं। कर्मफल की इच्छा को अपना उद्देश्य मत बनाओ, और अकर्मण्यता में भी आसक्त मत हो।",
  gu: "તારો અધિકાર માત્ર કર્મ કરવામાં છે, ફળમાં ક્યારેય નહીં. કર્મફળની ઇચ્છાને તારું કારણ ન બનાવ, અને અકર્મણ્યતામાં પણ આસક્ત ન થા.",
};

const chatForm = document.getElementById("chat-form");
const userInput = document.getElementById("user-input");
const sendBtn = document.getElementById("send-btn");
const newChatBtn = document.getElementById("new-chat-btn");
const micBtn = document.getElementById("mic-btn");
const topicChips = document.querySelectorAll(".chip");

const captionsPanel = document.getElementById("captions-panel");
const heroBlock = document.querySelector(".hero-block");
const voiceStateBar = document.getElementById("voice-state-bar");
const voiceStateText = document.getElementById("voice-state-text");
const doneListeningBtn = document.getElementById("done-listening-btn");
const stopSpeechBtn = document.getElementById("stop-speech-btn");
const endVoiceBtn = document.getElementById("end-voice-btn");
const conversationLog = document.getElementById("conversation-log");
const verseCard = document.getElementById("verse-card");
const verseCardRef = document.getElementById("verse-card-ref");
const verseCardSanskrit = document.getElementById("verse-card-sanskrit");
const verseCardTranslation = document.getElementById("verse-card-translation");
const statusBanner = document.getElementById("status-banner");
const footerTranslation = document.getElementById("footer-translation");

const muteBtn = document.getElementById("mute-btn");
const muteIconOn = document.getElementById("mute-icon-on");
const muteIconOff = document.getElementById("mute-icon-off");
const historyBtn = document.getElementById("history-btn");
const signinBtn = document.getElementById("signin-btn");

const welcomeDialog = document.getElementById("welcome-dialog");
const welcomeForm = document.getElementById("welcome-form");
const ageConfirm = document.getElementById("age-confirm");
const welcomeError = document.getElementById("welcome-error");

const historyDialog = document.getElementById("history-dialog");
const closeHistoryBtn = document.getElementById("close-history-btn");
const historyList = document.getElementById("history-list");
const clearHistoryBtn = document.getElementById("clear-history-btn");

const signinDialog = document.getElementById("signin-dialog");
const closeSigninBtn = document.getElementById("close-signin-btn");
const okSigninBtn = document.getElementById("ok-signin-btn");

let isAdult = localStorage.getItem(STORAGE_ONBOARDED) === "true";
let currentMessages = [];
let currentLanguage = "en";
let voiceModeActive = false;
let isBusy = false;
let activeRecorder = null;
let activeStream = null;
let activeSpeechCancel = null;

function getSelectedLanguage() {
  const checked = document.querySelector('input[name="language"]:checked');
  return checked ? checked.value : "en";
}

document.querySelectorAll('input[name="language"]').forEach((radio) => {
  radio.addEventListener("change", () => {
    currentLanguage = getSelectedLanguage();
    footerTranslation.textContent = FOOTER_TRANSLATIONS[currentLanguage] || FOOTER_TRANSLATIONS.en;
  });
});

// First-visit popup
if (!isAdult) {
  welcomeDialog.showModal();
}

welcomeDialog.addEventListener("cancel", (e) => {
  if (!isAdult) e.preventDefault();
});

welcomeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!ageConfirm.checked) {
    welcomeError.textContent = "Please confirm that you are 18 or older to continue.";
    welcomeError.hidden = false;
    return;
  }
  welcomeError.hidden = true;
  isAdult = true;
  localStorage.setItem(STORAGE_ONBOARDED, "true");
  welcomeDialog.close();
  musicController.startAfterFirstTap();
});

// Sign In dialog ("Coming soon")
signinBtn.addEventListener("click", () => signinDialog.showModal());
closeSigninBtn.addEventListener("click", () => signinDialog.close());
okSigninBtn.addEventListener("click", () => signinDialog.close());

// Floating golden particles
(function initParticles() {
  const canvas = document.getElementById("particles-canvas");
  if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = canvas.getContext("2d");
  let particles = [];

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    particles = Array.from({ length: 28 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 0.9 + Math.random() * 1.8,
      vy: -(0.12 + Math.random() * 0.28),
      vx: (Math.random() - 0.5) * 0.14,
      a: 0.2 + Math.random() * 0.45,
    }));
  }

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of particles) {
      p.y += p.vy;
      p.x += p.vx;
      if (p.y < -10) p.y = canvas.height + 10;
      if (p.x < -10) p.x = canvas.width + 10;
      if (p.x > canvas.width + 10) p.x = -10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(245, 222, 158, ${p.a})`;
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }

  resize();
  window.addEventListener("resize", resize);
  tick();
})();

// Web Audio API Music Controller (loops /music.mp3 softly, ducks during speech, falls back if absent)
const musicController = (() => {
  let ctx = null;
  let gainNode = null;
  let sourceNode = null;
  let started = false;
  let muted = false;
  let stoppedForSafety = false;
  let fallbackOscs = [];
  let fluteTimer = null;

  const BASE_VOL = 0.2;
  const DUCKED_VOL = 0.05;

  // Raga Bhupali / Yaman inspired Krishna bansuri phrases (Hz)
  const FLUTE_PHRASES = [
    [392.0, 440.0, 523.25, 587.33, 659.25],
    [659.25, 587.33, 523.25, 440.0, 392.0],
    [329.63, 392.0, 440.0, 523.25, 440.0],
    [523.25, 587.33, 659.25, 783.99, 659.25],
  ];
  let phraseIdx = 0;

  function ensureContext() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
      gainNode.connect(ctx.destination);
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function fadeTo(target, seconds = 0.8) {
    if (!ctx || !gainNode) return;
    const now = ctx.currentTime;
    gainNode.gain.cancelScheduledValues(now);
    gainNode.gain.setValueAtTime(Math.max(gainNode.gain.value, 0.0001), now);
    gainNode.gain.linearRampToValueAtTime(muted ? 0.0001 : target, now + seconds);
  }

  function playBansuriNote(freq, prevFreq, startAt, dur) {
    if (!ctx || !gainNode || stoppedForSafety) return;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = "sine";
    osc2.type = "triangle";

    // Gentle meend (glide) from previous note into current note
    const startFreq = prevFreq || freq;
    osc.frequency.setValueAtTime(startFreq, startAt);
    osc.frequency.exponentialRampToValueAtTime(freq, startAt + Math.min(0.28, dur * 0.25));
    osc2.frequency.setValueAtTime(startFreq * 2, startAt);
    osc2.frequency.exponentialRampToValueAtTime(freq * 2, startAt + Math.min(0.28, dur * 0.25));

    vib.type = "sine";
    vib.frequency.setValueAtTime(4.8, startAt);
    vibGain.gain.setValueAtTime(3.2, startAt);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1150, startAt);
    filter.Q.setValueAtTime(1.4, startAt);

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.08, startAt);

    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(0.32, startAt + 0.35);
    env.gain.setValueAtTime(0.26, startAt + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, startAt + dur);

    osc.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    filter.connect(env);
    env.connect(gainNode);

    osc.start(startAt);
    osc2.start(startAt);
    vib.start(startAt);
    osc.stop(startAt + dur + 0.06);
    osc2.stop(startAt + dur + 0.06);
    vib.stop(startAt + dur + 0.06);
  }

  function scheduleFlutePhrase() {
    if (!ctx || stoppedForSafety) return;
    const phrase = FLUTE_PHRASES[phraseIdx % FLUTE_PHRASES.length];
    phraseIdx += 1;

    let cursor = ctx.currentTime + 0.1;
    let prev = null;
    for (let i = 0; i < phrase.length; i++) {
      const note = phrase[i];
      const dur = i === phrase.length - 1 ? 2.4 : 1.15 + (i % 2) * 0.35;
      playBansuriNote(note, prev, cursor, dur);
      prev = note;
      cursor += dur * 0.86;
    }

    const phraseDurationMs = (cursor - ctx.currentTime) * 1000 + 1800;
    fluteTimer = setTimeout(scheduleFlutePhrase, phraseDurationMs);
  }

  function startFallbackDrone() {
    const now = ctx.currentTime;
    // Soft tanpura shimmer underneath the bansuri melody
    const freqs = [130.81, 196.0];
    fallbackOscs = freqs.map((f, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(340, now);
      g.gain.setValueAtTime(idx === 0 ? 0.11 : 0.07, now);
      osc.connect(filter);
      filter.connect(g);
      g.connect(gainNode);
      osc.start(now);
      return osc;
    });
    scheduleFlutePhrase();
  }

  async function startAfterFirstTap() {
    if (started || stoppedForSafety) return;
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    started = true;

    try {
      const res = await fetch("/music.mp3");
      if (!res.ok) throw new Error("music.mp3 not found");
      const arr = await res.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(arr);
      if (stoppedForSafety) return;
      sourceNode = audioCtx.createBufferSource();
      sourceNode.buffer = decoded;
      sourceNode.loop = true;
      sourceNode.connect(gainNode);
      sourceNode.start(0);
      fadeTo(BASE_VOL, 1.4);
    } catch {
      if (!stoppedForSafety) {
        startFallbackDrone();
        fadeTo(BASE_VOL, 1.4);
      }
    }
  }

  function duck(isSpeaking) {
    if (!started || stoppedForSafety) return;
    fadeTo(isSpeaking ? DUCKED_VOL : BASE_VOL, 0.45);
  }

  function toggleMute() {
    muted = !muted;
    muteBtn.setAttribute("aria-pressed", String(muted));
    muteIconOn.hidden = muted;
    muteIconOff.hidden = !muted;
    if (started && !stoppedForSafety) {
      fadeTo(BASE_VOL, 0.3);
    }
  }

  function stopForSafety() {
    stoppedForSafety = true;
    if (fluteTimer) {
      clearTimeout(fluteTimer);
      fluteTimer = null;
    }
    fadeTo(0.0001, 0.35);
    setTimeout(() => {
      try { sourceNode?.stop(); } catch {}
      fallbackOscs.forEach((o) => { try { o.stop(); } catch {} });
      fallbackOscs = [];
    }, 400);
  }

  return { startAfterFirstTap, duck, toggleMute, stopForSafety, ensureContext };
})();

document.addEventListener("pointerdown", () => musicController.startAfterFirstTap(), { once: true });
muteBtn.addEventListener("click", () => musicController.toggleMute());

// History (local device only)
function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_HISTORY) || "[]");
  } catch {
    return [];
  }
}

function saveCurrentConversation() {
  if (currentMessages.length === 0) return;
  const list = loadHistory();
  const firstUser = currentMessages.find((m) => m.role === "user");
  const title = (firstUser?.text || "Conversation").slice(0, 60);
  list.unshift({
    id: Date.now().toString(36),
    createdAt: new Date().toLocaleString(),
    title,
    messages: currentMessages,
  });
  localStorage.setItem(STORAGE_HISTORY, JSON.stringify(list.slice(0, 25)));
}

function renderHistoryList() {
  const list = loadHistory();
  historyList.innerHTML = "";
  if (list.length === 0) {
    historyList.innerHTML = '<p class="modal-note">No saved conversations yet.</p>';
    return;
  }
  for (const item of list) {
    const row = document.createElement("div");
    row.className = "history-item";

    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.className = "history-open-btn";
    openBtn.textContent = `${item.title} · ${item.createdAt}`;
    openBtn.addEventListener("click", () => {
      currentMessages = item.messages || [];
      renderConversation();
      historyDialog.close();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "history-del-btn";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      const updated = loadHistory().filter((x) => x.id !== item.id);
      localStorage.setItem(STORAGE_HISTORY, JSON.stringify(updated));
      renderHistoryList();
    });

    row.append(openBtn, delBtn);
    historyList.appendChild(row);
  }
}

historyBtn.addEventListener("click", () => {
  renderHistoryList();
  historyDialog.showModal();
});
closeHistoryBtn.addEventListener("click", () => historyDialog.close());
clearHistoryBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_HISTORY);
  renderHistoryList();
});

newChatBtn.addEventListener("click", () => {
  endVoiceConversation();
  saveCurrentConversation();
  currentMessages = [];
  conversationLog.innerHTML = "";
  verseCard.hidden = true;
  captionsPanel.hidden = true;
  captionsPanel.classList.remove("safety-mode");
  if (heroBlock) heroBlock.hidden = false;
  statusBanner.hidden = true;
  userInput.value = "";
  userInput.focus();
});

function renderConversation() {
  conversationLog.innerHTML = "";
  if (currentMessages.length === 0) {
    captionsPanel.hidden = true;
    if (heroBlock) heroBlock.hidden = false;
    return;
  }
  if (heroBlock) heroBlock.hidden = true;
  for (const msg of currentMessages) {
    const div = document.createElement("div");
    div.className = `msg-bubble ${msg.role === "user" ? "msg-user" : "msg-guide"}`;
    div.textContent = msg.text;
    conversationLog.appendChild(div);
  }
  captionsPanel.hidden = false;
  conversationLog.scrollTop = conversationLog.scrollHeight;
}

function showVerse(verse) {
  if (!verse) {
    verseCard.hidden = true;
    return;
  }
  verseCardRef.textContent = `Bhagavad Gita · Chapter ${verse.chapter}, Verse ${verse.verse}`;
  verseCardSanskrit.textContent = verse.sanskrit;
  verseCardTranslation.textContent = verse.translation;
  verseCard.hidden = false;
}

function setVoiceState(stateLabel) {
  if (!voiceModeActive && !stateLabel) {
    voiceStateBar.hidden = true;
    doneListeningBtn.hidden = true;
    stopSpeechBtn.hidden = true;
    return;
  }
  voiceStateBar.hidden = false;
  voiceStateText.textContent = stateLabel;
  doneListeningBtn.hidden = stateLabel !== "Listening";
  stopSpeechBtn.hidden = stateLabel !== "Speaking";
}

function createReverbImpulse(audioCtx, seconds = 1.4, decay = 2.6) {
  const rate = audioCtx.sampleRate;
  const length = Math.floor(rate * seconds);
  const impulse = audioCtx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

async function fetchTtsBuffer(audioCtx, text, emotion) {
  const res = await fetch("/api/listen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, emotion, language: currentLanguage }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || "Voice unavailable right now.");
  }
  const arr = await res.arrayBuffer();
  return audioCtx.decodeAudioData(arr);
}

async function fetchUrlBuffer(audioCtx, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Verse audio unavailable");
  const arr = await res.arrayBuffer();
  return audioCtx.decodeAudioData(arr);
}

function playDecodedBuffer(audioCtx, buffer, withReverb = false) {
  return new Promise((resolve) => {
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;

    if (withReverb) {
      const dry = audioCtx.createGain();
      const wet = audioCtx.createGain();
      const convolver = audioCtx.createConvolver();
      convolver.buffer = createReverbImpulse(audioCtx);
      dry.gain.value = 0.85;
      wet.gain.value = 0.24;
      source.connect(dry);
      source.connect(convolver);
      convolver.connect(wet);
      dry.connect(audioCtx.destination);
      wet.connect(audioCtx.destination);
    } else {
      source.connect(audioCtx.destination);
    }

    let finished = false;
    const cleanup = () => {
      if (finished) return;
      finished = true;
      activeSpeechCancel = null;
      resolve();
    };

    activeSpeechCancel = () => {
      try { source.stop(); } catch {}
      cleanup();
    };

    source.onended = cleanup;
    source.start(0);
  });
}

function waitMs(ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      activeSpeechCancel = null;
      resolve();
    }, ms);
    activeSpeechCancel = () => {
      clearTimeout(timer);
      activeSpeechCancel = null;
      resolve();
    };
  });
}

// Sequence: opening -> (1s silence -> verse clip with light reverb -> 2s silence) -> guidance
async function speakGuideResponse(data) {
  const audioCtx = musicController.ensureContext();
  if (!audioCtx) return;

  let cancelled = false;
  const checkCancelled = () => cancelled || (!voiceModeActive && activeSpeechCancel === null);

  setVoiceState("Speaking");
  musicController.duck(true);

  const prevStopHandler = () => {
    cancelled = true;
    activeSpeechCancel?.();
  };
  stopSpeechBtn.onclick = prevStopHandler;

  try {
    if (data.opening) {
      const openBuf = await fetchTtsBuffer(audioCtx, data.opening, data.emotion);
      if (cancelled) return;
      await playDecodedBuffer(audioCtx, openBuf, false);
    }
    if (cancelled) return;

    if (data.verse?.audioUrl) {
      await waitMs(1000);
      if (cancelled) return;
      const verseBuf = await fetchUrlBuffer(audioCtx, data.verse.audioUrl);
      if (cancelled) return;
      await playDecodedBuffer(audioCtx, verseBuf, true);
      if (cancelled) return;
      await waitMs(2000);
    }
    if (cancelled) return;

    if (data.guidance) {
      const guideBuf = await fetchTtsBuffer(audioCtx, data.guidance, data.emotion);
      if (cancelled) return;
      await playDecodedBuffer(audioCtx, guideBuf, false);
    }
  } catch (err) {
    statusBanner.textContent = err.message;
    statusBanner.hidden = false;
  } finally {
    musicController.duck(false);
    if (!voiceModeActive) {
      setVoiceState("");
    }
  }
}

async function handleResponseData(data, userTextOverride = null) {
  const userText = userTextOverride || data.transcript || "";
  if (userText) {
    currentMessages.push({ role: "user", text: userText });
  }
  currentMessages.push({ role: "guide", text: data.reply });
  renderConversation();

  if (data.safetyTriggered) {
    captionsPanel.classList.add("safety-mode");
    showVerse(null);
    musicController.stopForSafety();
    voiceModeActive = false;
    micBtn.classList.remove("mic-active");
    micBtn.setAttribute("aria-pressed", "false");
  } else {
    captionsPanel.classList.remove("safety-mode");
    showVerse(data.verse);
  }

  if (voiceModeActive || data.safetyTriggered) {
    await speakGuideResponse(data);
  }
}

async function submitTextMessage(message) {
  if (!isAdult) {
    welcomeDialog.showModal();
    return;
  }
  const trimmed = message.trim();
  if (!trimmed || isBusy) return;

  isBusy = true;
  statusBanner.hidden = true;
  sendBtn.disabled = true;
  if (voiceModeActive) setVoiceState("Reflecting");

  try {
    const res = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        isAdult: true,
        language: getSelectedLanguage(),
        message: trimmed,
        history: currentMessages.slice(-4),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      statusBanner.textContent = data.error || "Something went wrong. Please try again.";
      statusBanner.hidden = false;
      return;
    }
    userInput.value = "";
    await handleResponseData(data, trimmed);
  } catch {
    statusBanner.textContent = "Could not reach the guide right now. Please try again.";
    statusBanner.hidden = false;
  } finally {
    isBusy = false;
    sendBtn.disabled = false;
  }
}

chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  submitTextMessage(userInput.value);
});

topicChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const topic = chip.dataset.topic || chip.textContent;
    userInput.value = topic;
    submitTextMessage(topic);
  });
});

// Voice Conversation loop: tap mic once -> listen -> pause detection -> send audio -> speak -> listen again
function stopMicStream() {
  if (activeRecorder && activeRecorder.state !== "inactive") {
    try { activeRecorder.stop(); } catch {}
  }
  activeRecorder = null;
  if (activeStream) {
    activeStream.getTracks().forEach((t) => t.stop());
    activeStream = null;
  }
}

function endVoiceConversation() {
  voiceModeActive = false;
  activeSpeechCancel?.();
  stopMicStream();
  micBtn.classList.remove("mic-active");
  micBtn.setAttribute("aria-pressed", "false");
  setVoiceState("");
  musicController.duck(false);
}

endVoiceBtn.addEventListener("click", endVoiceConversation);

async function startListeningTurn() {
  if (!voiceModeActive || isBusy) return;
  statusBanner.hidden = true;
  captionsPanel.hidden = false;
  setVoiceState("Listening");

  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    activeStream = stream;
  } catch {
    statusBanner.textContent = "Microphone access was denied. You can still type your message below.";
    statusBanner.hidden = false;
    endVoiceConversation();
    return;
  }

  const audioCtx = musicController.ensureContext();
  if (audioCtx && audioCtx.state === "suspended") {
    await audioCtx.resume().catch(() => {});
  }
  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);

  const chunks = [];
  const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
    ? "audio/webm;codecs=opus"
    : MediaRecorder.isTypeSupported("audio/webm")
      ? "audio/webm"
      : "";
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
  activeRecorder = recorder;

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  doneListeningBtn.onclick = () => {
    if (recorder.state === "recording") {
      recorder.stop();
    }
  };

  recorder.onstop = async () => {
    doneListeningBtn.onclick = null;
    stream.getTracks().forEach((t) => t.stop());
    activeStream = null;
    if (!voiceModeActive) return;

    const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
    if (blob.size < 400) {
      if (voiceModeActive) startListeningTurn();
      return;
    }

    isBusy = true;
    setVoiceState("Reflecting");
    musicController.duck(false);

    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result).split(",")[1] || "");
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const res = await fetch("/api/ask-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isAdult: true,
          language: getSelectedLanguage(),
          audioBase64: base64,
          mimeType: blob.type || "audio/webm",
          history: currentMessages.slice(-4),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        statusBanner.textContent = data.error || "Could not understand audio. Please try again.";
        statusBanner.hidden = false;
      } else {
        await handleResponseData(data);
      }
    } catch {
      statusBanner.textContent = "Voice request failed. Please try again.";
      statusBanner.hidden = false;
    } finally {
      isBusy = false;
    }

    if (voiceModeActive) {
      startListeningTurn();
    }
  };

  recorder.start(250);

  // Adaptive RMS silence detection: calibrate noise floor for 350ms, then stop after 1.5s of silence
  const dataArray = new Uint8Array(analyser.frequencyBinCount);
  let spoke = false;
  let lastSpeechAt = Date.now();
  const startedAt = Date.now();
  let baselineSum = 0;
  let baselineCount = 0;

  const checkSilence = () => {
    if (!voiceModeActive || recorder.state !== "recording") return;
    analyser.getByteTimeDomainData(dataArray);
    let sum = 0;
    for (let i = 0; i < dataArray.length; i++) {
      const v = (dataArray[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / dataArray.length);
    const now = Date.now();

    if (now - startedAt < 350) {
      baselineSum += rms;
      baselineCount += 1;
    } else {
      const baseline = baselineCount > 0 ? baselineSum / baselineCount : 0.004;
      const threshold = Math.max(0.009, baseline * 2.2);
      if (rms > threshold) {
        spoke = true;
        lastSpeechAt = now;
        musicController.duck(true);
      }
    }

    if ((spoke && now - lastSpeechAt > 1500) || now - startedAt > 20000) {
      if (recorder.state === "recording") recorder.stop();
      return;
    }
    requestAnimationFrame(checkSilence);
  };
  requestAnimationFrame(checkSilence);
}

micBtn.addEventListener("click", () => {
  if (!isAdult) {
    welcomeDialog.showModal();
    return;
  }
  musicController.startAfterFirstTap();

  if (activeSpeechCancel) {
    activeSpeechCancel();
    return;
  }

  if (voiceModeActive) {
    endVoiceConversation();
  } else {
    voiceModeActive = true;
    micBtn.classList.add("mic-active");
    micBtn.setAttribute("aria-pressed", "true");
    startListeningTurn();
  }
});
