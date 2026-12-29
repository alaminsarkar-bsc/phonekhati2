// Bengali Voice Guidance utility using Web Speech API (zero external keys)

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Safe ignore
  }
}

export function pickBengaliVoice(): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === 'bn-bd') ||
    voices.find((v) => v.lang.toLowerCase() === 'bn-in') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('bn')) ||
    voices.find((v) => /bengali|bangla/i.test(v.name)) ||
    null
  );
}

export function speakBn(
  text: string,
  enabled: boolean,
  onEnd?: () => void
): void {
  if (!enabled || !isSpeechSupported()) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const bnVoice = pickBengaliVoice();
    if (bnVoice) {
      utter.voice = bnVoice;
      utter.lang = bnVoice.lang;
    } else {
      utter.lang = 'bn-BD';
    }
    utter.rate = 0.98;
    utter.pitch = 1.0;
    utter.volume = 1.0;
    if (onEnd) {
      utter.onend = () => onEnd();
      utter.onerror = () => onEnd();
    }
    window.speechSynthesis.speak(utter);
  } catch {
    onEnd?.();
  }
}
