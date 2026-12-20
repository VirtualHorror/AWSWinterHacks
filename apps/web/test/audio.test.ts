import { expect, it, vi } from "vitest";
import * as audio from "../src/lib/audio";

it("plays only the fixed MP3 and stops it at cutoff without stale callbacks", async () => {
  const events: string[] = [];
  class Preview {
    constructor(src: string) {
      events.push(src);
    }
    pause() {
      events.push("paused");
    }
    play() {
      return Promise.resolve();
    }
  }
  vi.stubGlobal("Audio", Preview);
  try {
    const stop = audio.playCachedSample((state) => events.push(state));
    await Promise.resolve();
    stop();
    expect(events).toEqual(["/v1/voice", "PLAYING", "paused", "IDLE"]);
  } finally {
    vi.unstubAllGlobals();
  }
});
