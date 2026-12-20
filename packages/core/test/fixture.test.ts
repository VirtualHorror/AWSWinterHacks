import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  evaluateArchiveHindsight,
  evaluateCorridorGate,
  loadBundledDec15Fixture,
  normalizeArchiveSlice,
  verifyFixtureDigest,
} from "../src/index.js";

const FIXTURES_DIR = path.resolve(import.meta.dirname, "../../../fixtures");

describe("Dec 15, 2025 attributed weather fixture integrity", () => {
  it("matches exact SHA-256 digest of verbatim Open-Meteo raw bytes (fails on drift)", () => {
    const rawPath = path.join(FIXTURES_DIR, "dec15-2025.raw.json");
    const metaPath = path.join(FIXTURES_DIR, "dec15-2025.meta.json");
    const rawBytes = fs.readFileSync(rawPath);
    const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
      sha256: string;
      byteLength: number;
      attribution: { license: string };
    };

    const actualHash = crypto.createHash("sha256").update(rawBytes).digest("hex");
    expect(actualHash).toBe(meta.sha256);
    expect(rawBytes.length).toBe(meta.byteLength);
    expect(meta.attribution.license).toBe("CC BY 4.0");

    expect(verifyFixtureDigest(rawBytes, meta.sha256)).toBe(true);
    expect(verifyFixtureDigest(Buffer.from(rawBytes.toString("utf8") + " "), meta.sha256)).toBe(false);
  });

  it("reproduces exact 04:30 IST (2025-12-14T23:00 GMT) 4-area readings, offsets, mean, and Mathura HOLD", () => {
    const { raw, meta } = loadBundledDec15Fixture();
    const slice = normalizeArchiveSlice(raw, "2025-12-14T23:00", meta.retrievedAtUtc);

    expect(slice.valid).toBe(true);
    expect(slice.sliceUtcIso).toBe("2025-12-14T23:00:00.000Z");
    expect(slice.areas.map((a) => a.areaId)).toEqual([
      "greater-noida",
      "jewar",
      "mathura",
      "agra",
    ]);
    expect(slice.areas.map((a) => a.visibilityM)).toEqual([6400, 8400, 80, 100]);

    // Approximate geodesic offsets from EVIDENCE.md: 4.02, 4.29, 4.18, 3.78 km
    expect(slice.areas[0]?.offsetKm).toBeCloseTo(4.02, 2);
    expect(slice.areas[1]?.offsetKm).toBeCloseTo(4.29, 2);
    expect(slice.areas[2]?.offsetKm).toBeCloseTo(4.18, 2);
    expect(slice.areas[3]?.offsetKm).toBeCloseTo(3.78, 2);

    const assessment = evaluateCorridorGate(slice, { hasUnresolvedHold: false });
    expect(assessment.decision).toBe("HOLD");
    expect(assessment.primaryReason).toBe("VERY_LOW_VISIBILITY");
    expect(assessment.supervisorUrgent).toBe(true);
    expect(assessment.limitingAreaId).toBe("mathura");
    expect(assessment.limitingVisibilityM).toBe(80);
    expect(assessment.meanVisibilityM).toBe(3745);

    // Greater Noida at 04:30 IST has T=10.4, Td=10.2 (0.2°C spread), RH=99%, wind=1.49 -> moisture caution!
    // Never claim Greater Noida passed the screen at 04:30 IST.
    const depot = assessment.areaEvaluations.find((a) => a.areaId === "greater-noida");
    expect(depot?.passedScreen).toBe(false);
    expect(depot?.reasons).toContain("SIGNALS_DISAGREE_MOISTURE_LIGHT_WIND");
  });

  it("reproduces 09:30 IST north-clears-south-holds counterexample and 11:30+12:30 recovery pair", () => {
    const { raw, meta } = loadBundledDec15Fixture();
    const hindsight = evaluateArchiveHindsight(raw, meta.retrievedAtUtc);

    // 09:30 IST = 2025-12-15T04:00 GMT
    expect(hindsight.midMorning0930.assessment.decision).toBe("HOLD");
    expect(hindsight.midMorning0930.assessment.limitingAreaId).toBe("agra");
    expect(hindsight.midMorning0930.assessment.limitingVisibilityM).toBe(100);
    expect(
      hindsight.midMorning0930.assessment.areaEvaluations.find((a) => a.areaId === "greater-noida")?.passedScreen,
    ).toBe(true);
    expect(
      hindsight.midMorning0930.assessment.areaEvaluations.find((a) => a.areaId === "jewar")?.passedScreen,
    ).toBe(true);
    expect(
      hindsight.midMorning0930.assessment.areaEvaluations.find((a) => a.areaId === "mathura")?.visibilityM,
    ).toBe(120);

    // 11:30 & 12:30 IST = 2025-12-15T06:00 & 07:00 GMT recovery pair qualifies at 12:30
    expect(hindsight.recoveryPair.qualifiedAtSecondSlice).toBe(true);
    expect(hindsight.recoveryPair.firstSlice.assessment.decision).toBe("CHECK_LOCALLY");
    expect(hindsight.recoveryPair.secondSlice.assessment.decision).toBe("CHECK_LOCALLY");
    expect(hindsight.recoveryPair.secondSlice.sliceIstLabel).toBe("12:30 IST");
  });
});
