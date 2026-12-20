export type AudioPlaybackState = "IDLE" | "PLAYING" | "UNSUPPORTED";

/** The only cloud audio is a fixed, bilingual historical sample. */
export function playCachedSample(onState: (state: AudioPlaybackState) => void) {
  const clip = new Audio("/v1/voice");
  let cancelled = false;
  const failed = () => {
    if (!cancelled) onState("UNSUPPORTED");
  };
  clip.onended = () => {
    if (!cancelled) onState("IDLE");
  };
  clip.onerror = failed;
  void clip.play().then(() => {
    if (!cancelled) onState("PLAYING");
  }, failed);
  return () => {
    cancelled = true;
    clip.pause();
    onState("IDLE");
  };
}

export function speakBilingualPreview(
  hindiText: string,
  englishText: string,
  onStateChange: (state: AudioPlaybackState) => void,
): () => void {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onStateChange("UNSUPPORTED");
    return () => {};
  }

  let cancelled = false;
  window.speechSynthesis.cancel();
  onStateChange("PLAYING");

  const hiUtterance = new SpeechSynthesisUtterance(hindiText);
  hiUtterance.lang = "hi-IN";
  hiUtterance.rate = 0.96;

  const enUtterance = new SpeechSynthesisUtterance(englishText);
  enUtterance.lang = "en-IN";
  enUtterance.rate = 0.98;

  hiUtterance.onend = () => {
    if (!cancelled) {
      window.speechSynthesis.speak(enUtterance);
    }
  };
  hiUtterance.onerror = () => {
    if (!cancelled) {
      onStateChange("IDLE");
    }
  };
  enUtterance.onend = () => {
    if (!cancelled) {
      onStateChange("IDLE");
    }
  };
  enUtterance.onerror = () => {
    if (!cancelled) {
      onStateChange("IDLE");
    }
  };

  window.speechSynthesis.speak(hiUtterance);

  return () => {
    cancelled = true;
    window.speechSynthesis.cancel();
    onStateChange("IDLE");
  };
}
