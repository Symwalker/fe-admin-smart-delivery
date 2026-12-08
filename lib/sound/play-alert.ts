// lib/sound/play-alert.ts
//
// One-shot alert chime for live operator toasts. The element is created once
// and reused so repeated alerts don't allocate a decoder each time.
//
// Browsers refuse audio that was not preceded by a user gesture on the page
// (Chrome's autoplay policy). An operator who has logged in has clicked, so
// this normally plays; on a cold tab restored from session it may be refused,
// and that rejection is swallowed — the toast still shows, the sound is a
// courtesy, never a dependency.

const ALERT_SRC = "/sounds/rider-alert.wav";

let cached: HTMLAudioElement | null = null;

export function playAlertSound(volume = 0.6): void {
  if (typeof window === "undefined" || typeof Audio === "undefined") return;
  try {
    if (!cached) {
      cached = new Audio(ALERT_SRC);
      cached.preload = "auto";
    }
    cached.volume = Math.max(0, Math.min(1, volume));
    cached.currentTime = 0;
    void cached.play().catch(() => {
      /* autoplay refused — silent by design */
    });
  } catch {
    /* unsupported environment — silent by design */
  }
}
