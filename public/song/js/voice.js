// Voice prompts with the Web Speech API (vi-VN). Falls back to text only when the device
// has no Vietnamese voice (we never read Vietnamese with a foreign voice).

let viVoice = null;
let checked = false;

function pick() {
  if (!("speechSynthesis" in window)) return;
  const voices = speechSynthesis.getVoices();
  viVoice = voices.find((v) => /^vi([-_]|$)/i.test(v.lang) && v.localService) ||
    voices.find((v) => /^vi([-_]|$)/i.test(v.lang)) || null;
  checked = voices.length > 0;
}

if ("speechSynthesis" in window) {
  pick();
  speechSynthesis.addEventListener?.("voiceschanged", pick);
}

/** "voice" | "text-only" | "unsupported" */
export function voiceStatus() {
  if (!("speechSynthesis" in window)) return "unsupported";
  if (!checked) pick();
  return viVoice ? "voice" : "text-only";
}

export function voiceName() { return viVoice ? `${viVoice.name} (${viVoice.lang})` : null; }

/** Speak text if enabled and a Vietnamese voice exists. Returns true if spoken. */
export function speak(text, enabled = true) {
  if (!enabled || !text || voiceStatus() !== "voice") return false;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = viVoice.lang || "vi-VN";
    u.voice = viVoice;
    u.rate = 1;
    speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking() {
  try { if ("speechSynthesis" in window) speechSynthesis.cancel(); } catch { /* ignore */ }
}
