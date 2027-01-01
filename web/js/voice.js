import { h, icon, toast } from "./ui.js?v=5.1.0";
import { api } from "./api.js?v=5.1.0";

const LOCALE = { en: "en-IN", hi: "hi-IN", kn: "kn-IN", ta: "ta-IN", te: "te-IN", ml: "ml-IN" };
const RANGES = [[0x0900, 0x097f, "hi"], [0x0b80, 0x0bff, "ta"], [0x0c00, 0x0c7f, "te"], [0x0c80, 0x0cff, "kn"], [0x0d00, 0x0d7f, "ml"]];

export function scriptLang(text) {
  const c = {};
  let letters = 0;
  for (const ch of text) {
    if (!/\p{L}/u.test(ch)) continue;
    letters++;
    const o = ch.codePointAt(0);
    for (const [lo, hi, code] of RANGES) if (o >= lo && o <= hi) c[code] = (c[code] || 0) + 1;
  }
  const best = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
  return best && c[best] / letters >= 0.25 ? best : null;
}

export const voiceInfo = { stt: false, loaded: false };
// set from the signed-in profile (see app.js and settings)
export const voicePrefs = { rate: 1, name: "" };
export async function loadVoiceInfo() {
  try { voiceInfo.stt = (await api("/api/voice/status")).stt; } catch (_) { voiceInfo.stt = false; }
  voiceInfo.loaded = true;
}

/* ---------- text to speech (uses voices installed on this computer) ---------- */
const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
export const tts = {
  supported: !!synth,
  state: "idle",
  voicesFor(code) {
    if (!synth) return [];
    return synth.getVoices().filter((v) => v.lang.toLowerCase().startsWith(code || "en"));
  },
  voiceFor(code) {
    if (!synth) return null;
    const vs = synth.getVoices();
    const chosen = voicePrefs.name && vs.find((v) => v.name === voicePrefs.name && v.lang.toLowerCase().startsWith(code));
    if (chosen) return chosen;
    return vs.find((v) => v.lang.toLowerCase() === (LOCALE[code] || "").toLowerCase()) || vs.find((v) => v.lang.toLowerCase().startsWith(code)) || null;
  },
  speak(text, code, onState) {
    if (!synth) return toast("This browser cannot read text aloud.");
    const lang = code || scriptLang(text) || "en";
    const voice = this.voiceFor(lang);
    if (!voice && lang !== "en") {
      toast(`No ${lang.toUpperCase()} voice is installed on this device, so it cannot be read aloud. You can add one in your system language settings.`);
      return;
    }
    this.stop();
    const parts = text.match(/[^.!?।\n]+[.!?।]*/g) || [text];
    const set = (s) => { this.state = s; if (onState) onState(s); };
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p.trim());
      if (voice) u.voice = voice;
      u.lang = LOCALE[lang] || "en-IN";
      u.rate = voicePrefs.rate || 1;
      if (i === parts.length - 1) { u.onend = () => set("idle"); u.onerror = () => set("idle"); }
      synth.speak(u);
    });
    set("speaking");
  },
  pause(cb) { if (synth) { synth.pause(); this.state = "paused"; if (cb) cb("paused"); } },
  resume(cb) { if (synth) { synth.resume(); this.state = "speaking"; if (cb) cb("speaking"); } },
  stop(cb) { if (synth) { synth.cancel(); this.state = "idle"; if (cb) cb("idle"); } },
};
if (synth) synth.getVoices();

export function speakerButton(getText, getLang) {
  const btn = h("button", { class: "btn ghost icon sm", type: "button", title: "Read aloud", "aria-label": "Read aloud" }, icon("speaker", 16));
  const pause = h("button", { class: "btn ghost icon sm hidden", type: "button", title: "Pause", "aria-label": "Pause" }, icon("pause", 16));
  const stop = h("button", { class: "btn ghost icon sm hidden", type: "button", title: "Stop", "aria-label": "Stop reading" }, icon("stop", 16));
  const show = (s) => {
    btn.classList.toggle("hidden", s !== "idle" && s !== "paused");
    btn.firstChild.replaceWith(icon(s === "paused" ? "play" : "speaker", 16));
    pause.classList.toggle("hidden", s !== "speaking");
    stop.classList.toggle("hidden", s === "idle");
  };
  btn.onclick = () => (tts.state === "paused" ? tts.resume(show) : tts.speak(getText(), getLang && getLang(), show));
  pause.onclick = () => tts.pause(show);
  stop.onclick = () => tts.stop(show);
  return h("span", { class: "row", style: { gap: "2px" } }, btn, pause, stop);
}

/* ---------- speech to text ---------- */
class Recorder {
  constructor() { this.chunks = []; }
  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start();
  }
  pause() { this.rec.pause(); }
  resume() { this.rec.resume(); }
  stop() {
    return new Promise((res) => {
      this.rec.onstop = () => {
        this.stream.getTracks().forEach((t) => t.stop());
        res(new Blob(this.chunks, { type: this.rec.mimeType || "audio/webm" }));
      };
      this.rec.stop();
    });
  }
  cancel() { try { this.rec.stop(); } catch (_) {} if (this.stream) this.stream.getTracks().forEach((t) => t.stop()); }
}

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// getLang: () => 'auto' | 'en' | 'kn' ...   onText: (text) => void
export function micWidget(getLang, onText) {
  const status = h("span", { class: "tiny muted" });
  const mic = h("button", { class: "btn icon", type: "button", title: "Speak", "aria-label": "Start recording" }, icon("mic", 18));
  const pause = h("button", { class: "btn icon hidden", type: "button", title: "Pause", "aria-label": "Pause recording" }, icon("pause", 18));
  const stop = h("button", { class: "btn icon hidden", type: "button", title: "Stop", "aria-label": "Stop recording" }, icon("stop", 18));
  const rec = h("span", { class: "rec hidden" });
  const box = h("span", { class: "mic" }, mic, pause, stop, rec, status);

  const ui = (s) => {
    mic.classList.toggle("hidden", s !== "idle");
    pause.classList.toggle("hidden", s !== "recording" && s !== "paused");
    pause.firstChild.replaceWith(icon(s === "paused" ? "play" : "pause", 18));
    pause.title = s === "paused" ? "Resume" : "Pause";
    stop.classList.toggle("hidden", s === "idle" || s === "working");
    rec.classList.toggle("hidden", s !== "recording");
    status.textContent = { recording: "Listening…", paused: "Paused", working: "Turning speech into text…", idle: "" }[s];
  };

  if (voiceInfo.stt && navigator.mediaDevices && window.MediaRecorder) {
    let r = null, paused = false;
    mic.onclick = async () => {
      try { r = new Recorder(); await r.start(); paused = false; ui("recording"); }
      catch (_) { toast("The microphone is blocked. Allow microphone access in the browser address bar."); ui("idle"); }
    };
    pause.onclick = () => { paused ? r.resume() : r.pause(); paused = !paused; ui(paused ? "paused" : "recording"); };
    stop.onclick = async () => {
      ui("working");
      try {
        const blob = await r.stop();
        const fd = new FormData();
        fd.append("audio", blob, "voice.webm");
        const l = getLang();
        fd.append("lang", l === "auto" ? "" : l);
        const out = await api("/api/voice/stt", { method: "POST", form: fd });
        if (out.text) onText(out.text); else toast("Nothing was picked up. Try again a little closer to the microphone.");
      } catch (e) { toast(e.message); }
      ui("idle");
    };
    ui("idle");
    box.title = "Speech is turned into text on this computer.";
  } else if (SR) {
    let sr = null, text = "", paused = false;
    const begin = () => {
      sr = new SR();
      sr.lang = LOCALE[getLang()] || navigator.language || "en-IN";
      sr.continuous = true;
      sr.interimResults = false;
      sr.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) text += e.results[i][0].transcript + " "; };
      sr.onerror = () => { toast("Voice input stopped. Check the microphone permission."); ui("idle"); };
      sr.start();
    };
    mic.onclick = () => { text = ""; paused = false; begin(); ui("recording"); };
    pause.onclick = () => { if (paused) { begin(); ui("recording"); } else { sr.onend = null; sr.stop(); ui("paused"); } paused = !paused; };
    stop.onclick = () => { sr.onend = null; try { sr.stop(); } catch (_) {} if (text.trim()) onText(text.trim()); ui("idle"); };
    ui("idle");
    box.title = "This browser's own speech service is used. It may send audio to the browser vendor. Install faster-whisper to keep speech fully local.";
    status.textContent = "";
  } else {
    mic.disabled = true;
    mic.title = "Voice input needs faster-whisper installed on the server, or a browser with speech recognition.";
    box.append(h("span", { class: "tiny muted" }, "Voice input is not set up"));
  }
  return box;
}
