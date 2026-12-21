// Adapt read-only notice and event text for display. Polly still receives the original script.
export function displayMessage(message: string) {
  return message
    .replace(/\bcoach\b/gi, "bus")
    .replace(
      "A fresh later evidence packet (within 60 s) is required before closing.",
      "Load the two later cleared weather hours (11:30 & 12:30 IST). Close the drill within 60 seconds of loading them.",
    )
    .replace("Load later evidence packet", "Load the two later cleared weather hours (11:30 & 12:30 IST)")
    .replace(
      "Loaded later archive evidence packet (11:30 + 12:30 IST)",
      "Loaded the two later cleared weather hours (11:30 & 12:30 IST)",
    );
}
