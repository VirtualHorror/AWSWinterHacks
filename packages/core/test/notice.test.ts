import { describe, expect, it } from "vitest";
import {
  buildBilingualNotice,
  evaluateCorridorGate,
  loadBundledDec15Fixture,
  normalizeArchiveSlice,
} from "../src/index.js";

describe("Bilingual EN / हिन्दी notice builder parity", () => {
  it("produces reviewed Dec 15 Mathura HOLD scripts with identical route, place, date, and expiry bindings", () => {
    const { raw, meta } = loadBundledDec15Fixture();
    const slice = normalizeArchiveSlice(raw, "2025-12-14T23:00", meta.retrievedAtUtc);
    const assessment = evaluateCorridorGate(slice, { hasUnresolvedHold: false });

    const notice = buildBilingualNotice({
      coachRunLabel: "Y-05",
      assessment,
      scenarioDateLabel: "15 Dec 2025",
      validUntilTimeLabel: "05:30 IST",
      isDrill: true,
    });

    expect(notice.bindings.coachRunLabel).toBe("Y-05");
    expect(notice.bindings.limitingAreaId).toBe("mathura");
    expect(notice.bindings.validUntilTimeLabel).toBe("05:30 IST");
    expect(notice.bindings.scenarioDateLabel).toBe("15 Dec 2025");

    // Exact reviewed ~17 s bilingual voice scripts
    expect(notice.hi.voiceScript).toBe(
      "अभ्यास है, मथुरा के पास कोहरा है, बस डिपो पर रोकें। पंद्रह दिसंबर सुबह साढ़े पाँच बजे तक मान्य, निर्देश का इंतज़ार करें।",
    );
    expect(notice.en.voiceScript).toBe(
      "Drill: hold coach at depot for fog near Mathura. Valid until five thirty a.m., December fifteenth; wait for instructions.",
    );

    // Captions and headlines carry identical bindings across both languages
    expect(notice.en.caption).toContain("Y-05");
    expect(notice.en.caption).toContain("05:30 IST");
    expect(notice.en.caption).toContain("15 Dec 2025");
    expect(notice.hi.caption).toContain("Y-05");
    expect(notice.hi.caption).toContain("05:30 IST");
    expect(notice.hi.caption).toContain("15 Dec 2025");
    expect(notice.hi.headline).toContain("मथुरा");
    expect(notice.en.headline).toContain("Mathura");
  });
});
