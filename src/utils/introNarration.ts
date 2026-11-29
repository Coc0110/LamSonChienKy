import { sounds } from './soundEffects';

/**
 * Điều khiển giọng đọc dẫn truyện tiếng Việt qua Web Speech API (window.speechSynthesis),
 * tự động fallback an toàn nếu trình duyệt không hỗ trợ hoặc người dùng tắt âm thanh.
 */

function pickVietnameseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const exactVi = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
  if (exactVi) return exactVi;
  const namedVi = voices.find((v) => /viet/i.test(v.name));
  return namedVi ?? null;
}

export function stopIntroNarration(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Bỏ qua lỗi từ Web Speech API trong môi trường headless
  }
}

export function isSpeechNarrationAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speakIntroStanza(
  text: string,
  options?: {
    enabled?: boolean;
    rate?: number;
    pitch?: number;
    onEnd?: () => void;
  }
): () => void {
  const enabled = options?.enabled ?? sounds.enabled;
  let cancelled = false;
  let fallbackTimer: number | null = null;

  stopIntroNarration();

  const estimatedMs = Math.max(3800, Math.min(13000, text.length * 72 + 1200));

  const scheduleFallback = () => {
    if (typeof window === 'undefined' || !options?.onEnd) return;
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    fallbackTimer = window.setTimeout(() => {
      if (!cancelled) options.onEnd?.();
    }, estimatedMs);
  };

  if (!enabled || !isSpeechNarrationAvailable()) {
    scheduleFallback();
    return () => {
      cancelled = true;
      if (fallbackTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(fallbackTimer);
      }
    };
  }

  try {
    const cleanText = text.replace(/\n+/g, ', ').replace(/\.\.\./g, '. ').trim();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'vi-VN';
    utterance.rate = options?.rate ?? 0.88;
    utterance.pitch = options?.pitch ?? 0.9;
    utterance.volume = 0.95;

    const voices = window.speechSynthesis.getVoices();
    const viVoice = pickVietnameseVoice(voices);
    if (viVoice) utterance.voice = viVoice;

    let handledEnd = false;
    const finish = () => {
      if (handledEnd || cancelled) return;
      handledEnd = true;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      options?.onEnd?.();
    };

    utterance.onend = finish;
    utterance.onerror = finish;

    // Phòng trường hợp trình duyệt headless không bắn onend của SpeechSynthesis
    if (typeof window !== 'undefined' && options?.onEnd) {
      fallbackTimer = window.setTimeout(finish, estimatedMs + 2500);
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    scheduleFallback();
  }

  return () => {
    cancelled = true;
    if (fallbackTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(fallbackTimer);
    }
    stopIntroNarration();
  };
}
