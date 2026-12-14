import { sounds } from './soundEffects';

/**
 * Điều khiển giọng đọc dẫn truyện tiếng Việt qua Web Speech API (window.speechSynthesis),
 * hỗ trợ callback từng từ (onBoundary) để đồng bộ thẻ tướng và tự động fallback bằng timer.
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
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

export function speakIntroStanza(
  text: string,
  options?: {
    enabled?: boolean;
    rate?: number;
    pitch?: number;
    pauseAfterMs?: number;
    fallbackDurationMs?: number;
    onStart?: () => void;
    onBoundary?: (charIndex: number) => void;
    onPauseStart?: () => void;
    onEnd?: () => void;
  }
): () => void {
  const enabled = options?.enabled ?? sounds.enabled;
  const pauseAfterMs = options?.pauseAfterMs ?? 650;
  let cancelled = false;
  let handledEnd = false;
  let fallbackTimer: number | null = null;
  let postPauseTimer: number | null = null;

  stopIntroNarration();

  // Giữ độ dài tương đương chuỗi gốc để e.charIndex khớp trực tiếp với vị trí ký tự
  const cleanText = text.replace(/\n/g, ' ').trim();
  const mutedReadingMs =
    options?.fallbackDurationMs ??
    Math.max(2200, Math.min(40000, cleanText.length * 82 + 900));
  const speechWatchdogMs =
    options?.fallbackDurationMs ??
    Math.max(3800, Math.min(48000, cleanText.length * 95 + 2600));

  const clearTimers = () => {
    if (typeof window === 'undefined') return;
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (postPauseTimer !== null) {
      window.clearTimeout(postPauseTimer);
      postPauseTimer = null;
    }
  };

  const triggerEnd = (withPause: boolean) => {
    if (handledEnd || cancelled || !options?.onEnd) return;
    handledEnd = true;
    clearTimers();
    const shouldPause = (withPause || Boolean(options?.onPauseStart)) && pauseAfterMs > 0;
    if (shouldPause && typeof window !== 'undefined') {
      options?.onPauseStart?.();
      postPauseTimer = window.setTimeout(() => {
        if (!cancelled) options.onEnd?.();
      }, pauseAfterMs);
    } else {
      options.onEnd();
    }
  };

  if (!enabled || !isSpeechNarrationAvailable()) {
    if (typeof window !== 'undefined' && options?.onEnd) {
      fallbackTimer = window.setTimeout(() => triggerEnd(false), mutedReadingMs);
    }
    return () => {
      cancelled = true;
      clearTimers();
    };
  }

  try {
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = 'vi-VN';
    utterance.rate = options?.rate ?? 0.9;
    utterance.pitch = options?.pitch ?? 0.9;
    utterance.volume = 0.95;

    const voices = window.speechSynthesis.getVoices();
    const viVoice = pickVietnameseVoice(voices);
    if (viVoice) utterance.voice = viVoice;

    const speakStartedAt = Date.now();
    const minRealisticSpeechMs = Math.max(900, Math.min(10000, cleanText.length * 24));

    if (options?.onStart) {
      utterance.onstart = () => {
        if (!cancelled) options.onStart?.();
      };
    }

    if (options?.onBoundary) {
      utterance.onboundary = (event) => {
        if (!cancelled && typeof event.charIndex === 'number') {
          options.onBoundary?.(event.charIndex);
        }
      };
    }

    utterance.onend = () => {
      const elapsed = Date.now() - speakStartedAt;
      if (elapsed < minRealisticSpeechMs) {
        // Trình duyệt không đọc thực sự (vd: thiếu gói giọng vi-VN), giữ fallbackTimer chạy đúng nhịp đọc
        return;
      }
      triggerEnd(true);
    };
    utterance.onerror = () => {
      // Giữ nguyên fallbackTimer (hoặc chuyển sang nhịp đọc im lặng nếu timer đang là watchdog dài)
      if (!cancelled && !handledEnd && options?.onEnd && typeof window !== 'undefined') {
        clearTimers();
        const remaining = Math.max(400, mutedReadingMs - (Date.now() - speakStartedAt));
        fallbackTimer = window.setTimeout(() => triggerEnd(false), remaining);
      }
    };

    if (typeof window !== 'undefined' && options?.onEnd) {
      fallbackTimer = window.setTimeout(
        () => triggerEnd(false),
        viVoice ? speechWatchdogMs : mutedReadingMs
      );
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    if (typeof window !== 'undefined' && options?.onEnd) {
      fallbackTimer = window.setTimeout(() => triggerEnd(false), mutedReadingMs);
    }
  }

  return () => {
    cancelled = true;
    clearTimers();
    stopIntroNarration();
  };
}
