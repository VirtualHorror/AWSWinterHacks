import { describe, expect, it } from "vitest";
import {
  evaluateCandidateReviewWindow,
  evaluateCorridorGate,
  type NormalizedAreaSample,
  type NormalizedCorridorSlice,
} from "../src/index.js";

function makeArea(
  index: number,
  overrides: Partial<NormalizedAreaSample> = {},
): NormalizedAreaSample {
  const ids = ["greater-noida", "jewar", "mathura", "agra"] as const;
  const names = ["Greater Noida", "Jewar", "Mathura", "Agra"] as const;
  const tTenths = overrides.temperatureTenthsC ?? 120;
  const tdTenths = overrides.dewPointTenthsC ?? 90;
  return {
    areaId: ids[index]!,
    areaName: names[index]!,
    status: "OK",
    requestedLat: 28,
    requestedLon: 77,
    returnedLat: 28.01,
    returnedLon: 77.01,
    offsetKm: 2.0,
    visibilityM: 5000,
    temperatureC: tTenths / 10,
    dewPointC: tdTenths / 10,
    temperatureTenthsC: tTenths,
    dewPointTenthsC: tdTenths,
    spreadTenthsC: Math.max(0, tTenths - tdTenths),
    windSpeedMs: 2.5,
    relativeHumidityPct: 80,
    notes: [],
    issues: [],
    ...overrides,
  };
}

function makeSlice(
  utcIso: string,
  areas: NormalizedAreaSample[],
  provenance: NormalizedCorridorSlice["provenance"] = "LIVE_MODEL",
): NormalizedCorridorSlice {
  return {
    provenance,
    sliceUtcIso: utcIso,
    sliceEpochMs: Date.parse(utcIso),
    sliceIstDateLabel: "15 Dec 2025",
    sliceIstTimeLabel: "04:30 IST",
    retrievedAtUtcIso: utcIso,
    valid: areas.every((a) => a.status === "OK"),
    globalIssues: [],
    areas,
  };
}

describe("Deterministic screening rules v1 boundary tables", () => {
  it.each([
    [0, "HOLD", "VERY_LOW_VISIBILITY", true],
    [199, "HOLD", "VERY_LOW_VISIBILITY", true],
    [200, "HOLD", "LOW_VISIBILITY", false],
    [999, "HOLD", "LOW_VISIBILITY", false],
    [1000, "CHECK_LOCALLY", "ALL_AREAS_PASS", false],
  ] as const)(
    "visibility %im -> %s (%s, urgent=%s)",
    (vis, expectedDecision, expectedReason, expectedUrgent) => {
      const slice = makeSlice("2025-12-15T04:00:00Z", [
        makeArea(0, { visibilityM: 6000 }),
        makeArea(1, { visibilityM: 6000 }),
        makeArea(2, { visibilityM: vis }),
        makeArea(3, { visibilityM: 6000 }),
      ]);
      const res = evaluateCorridorGate(slice, { hasUnresolvedHold: false });
      expect(res.decision).toBe(expectedDecision);
      expect(res.primaryReason).toBe(expectedReason);
      expect(res.supervisorUrgent).toBe(expectedUrgent);
    },
  );

  it.each([
    // IST time boundaries: 03:59 (22:29Z prev), 04:00 (22:30Z), 08:59 (03:29Z), 09:00 (03:30Z)
    ["2025-12-14T22:29:00Z", 10, 95, 2.0, "CHECK_LOCALLY"],
    ["2025-12-14T22:30:00Z", 10, 95, 2.0, "HOLD"],
    ["2025-12-15T03:29:00Z", 10, 95, 2.0, "HOLD"],
    ["2025-12-15T03:30:00Z", 10, 95, 2.0, "CHECK_LOCALLY"],
    // RH 94 vs 95
    ["2025-12-14T23:00:00Z", 10, 94, 2.0, "CHECK_LOCALLY"],
    ["2025-12-14T23:00:00Z", 10, 95, 2.0, "HOLD"],
    // Spread 1.0°C (10 tenths) vs 1.1°C (11 tenths)
    ["2025-12-14T23:00:00Z", 10, 95, 2.0, "HOLD"],
    ["2025-12-14T23:00:00Z", 11, 95, 2.0, "CHECK_LOCALLY"],
    // Wind 2.00 vs 2.01 m/s
    ["2025-12-14T23:00:00Z", 10, 95, 2.0, "HOLD"],
    ["2025-12-14T23:00:00Z", 10, 95, 2.01, "CHECK_LOCALLY"],
  ] as const)(
    "moisture+light-wind caution @ %s spread=%d tenths RH=%d%% wind=%d -> %s",
    (utcIso, spreadTenths, rh, wind, expectedDecision) => {
      const slice = makeSlice(utcIso, [
        makeArea(0, {
          visibilityM: 6000,
          temperatureTenthsC: 100 + spreadTenths,
          dewPointTenthsC: 100,
          spreadTenthsC: spreadTenths,
          relativeHumidityPct: rh,
          windSpeedMs: wind,
        }),
        makeArea(1, { visibilityM: 6000 }),
        makeArea(2, { visibilityM: 6000 }),
        makeArea(3, { visibilityM: 6000 }),
      ]);
      const res = evaluateCorridorGate(slice, { hasUnresolvedHold: false });
      expect(res.decision).toBe(expectedDecision);
      if (expectedDecision === "HOLD") {
        expect(res.primaryReason).toBe("SIGNALS_DISAGREE_MOISTURE_LIGHT_WIND");
      }
    },
  );

  it("keeps severe visibility HOLD AND appends coverage warning when another area is missing", () => {
    const slice = makeSlice("2025-12-14T23:00:00Z", [
      makeArea(0, { visibilityM: 6000 }),
      makeArea(1, { status: "MISSING", visibilityM: null, issues: ["Missing visibility"] }),
      makeArea(2, { visibilityM: 80 }),
      makeArea(3, { visibilityM: 5000 }),
    ]);
    const res = evaluateCorridorGate(slice, { hasUnresolvedHold: false });
    expect(res.decision).toBe("HOLD");
    expect(res.primaryReason).toBe("VERY_LOW_VISIBILITY");
    expect(res.limitingAreaId).toBe("mathura");
    expect(res.allReasons).toContain("COVERAGE_INCOMPLETE");
    expect(res.missingAreas).toContain("Jewar");
  });

  it("holds with named missing area when coverage is incomplete and no low vis reading exists", () => {
    const slice = makeSlice("2025-12-15T04:00:00Z", [
      makeArea(0, { visibilityM: 6000 }),
      makeArea(1, { status: "MISSING", visibilityM: null, issues: ["Null visibility"] }),
      makeArea(2, { visibilityM: 6000 }),
      makeArea(3, { visibilityM: 6000 }),
    ]);
    const res = evaluateCorridorGate(slice, { hasUnresolvedHold: false });
    expect(res.decision).toBe("HOLD");
    expect(res.primaryReason).toBe("COVERAGE_INCOMPLETE");
    expect(res.limitingAreaId).toBe("jewar");
  });

  it("refuses CHECK_LOCALLY when a prior unresolved hold still exists", () => {
    const slice = makeSlice("2025-12-15T06:00:00Z", [
      makeArea(0, { visibilityM: 8000 }),
      makeArea(1, { visibilityM: 8000 }),
      makeArea(2, { visibilityM: 8000 }),
      makeArea(3, { visibilityM: 8000 }),
    ]);
    const res = evaluateCorridorGate(slice, { hasUnresolvedHold: true });
    expect(res.decision).toBe("HOLD");
    expect(res.requiresExplicitReview).toBe(true);
  });

  it("evaluates live candidate review window: requires two consecutive 3600s slots >= 2000m with no caution", () => {
    const nowUtc = "2026-12-20T00:00:00Z"; // 05:30 IST
    const makeHour = (offsetH: number, visM: number, rh = 80) =>
      makeSlice(
        new Date(Date.parse(nowUtc) + offsetH * 3600_000).toISOString(),
        [0, 1, 2, 3].map((i) => makeArea(i, { visibilityM: visM, relativeHumidityPct: rh })),
      );

    // Single good hour only -> no window
    const singleGood = evaluateCandidateReviewWindow(nowUtc, true, [
      makeHour(1, 500),
      makeHour(2, 3000),
      makeHour(3, 1500),
    ]);
    expect(singleGood.qualified).toBe(false);

    // Gap between two good hours (7200s apart) -> no window
    const gapped = evaluateCandidateReviewWindow(nowUtc, true, [
      makeHour(2, 3000),
      makeHour(4, 3000),
    ]);
    expect(gapped.qualified).toBe(false);

    // Stale current data -> no window even if forecast looks good
    const staleCurrent = evaluateCandidateReviewWindow(nowUtc, false, [
      makeHour(1, 3000),
      makeHour(2, 3000),
    ]);
    expect(staleCurrent.qualified).toBe(false);

    // Consecutive pair at +2h (07:30 IST) and +3h (08:30 IST) >= 2000m -> qualifies!
    const valid = evaluateCandidateReviewWindow(nowUtc, true, [
      makeHour(0, 3000), // <= now, discarded
      makeHour(1, 1500),
      makeHour(2, 2200),
      makeHour(3, 2800),
    ]);
    expect(valid.qualified).toBe(true);
    expect(valid.startIstLabel).toBe("07:30 IST");
    expect(valid.secondIstLabel).toBe("08:30 IST");
    expect(valid.summary).toBe("Recheck around 07:30 IST · model improves at 07:30 and 08:30");

    // Truncated 1-hour future forecast -> cannot qualify
    const truncated = evaluateCandidateReviewWindow(nowUtc, true, [makeHour(1, 3000)]);
    expect(truncated.qualified).toBe(false);

    // Moisture caution in second future hour disqualifies pair even when vis >= 2000m
    const moistureBlocked = evaluateCandidateReviewWindow(nowUtc, true, [
      makeHour(1, 3000, 80),
      makeSlice(
        new Date(Date.parse(nowUtc) + 2 * 3600_000).toISOString(),
        [
          makeArea(0, {
            visibilityM: 3000,
            temperatureTenthsC: 105,
            dewPointTenthsC: 100,
            spreadTenthsC: 5,
            relativeHumidityPct: 96,
            windSpeedMs: 1.5,
          }),
          makeArea(1, { visibilityM: 3000 }),
          makeArea(2, { visibilityM: 3000 }),
          makeArea(3, { visibilityM: 3000 }),
        ],
      ),
    ]);
    expect(moistureBlocked.qualified).toBe(false);
  });

  it("monotonicity: adding a worse visibility reading never weakens a HOLD", () => {
    const sliceA = makeSlice("2025-12-15T04:00:00Z", [
      makeArea(0, { visibilityM: 6000 }),
      makeArea(1, { visibilityM: 6000 }),
      makeArea(2, { visibilityM: 600 }),
      makeArea(3, { visibilityM: 6000 }),
    ]);
    const sliceB = makeSlice("2025-12-15T04:00:00Z", [
      makeArea(0, { visibilityM: 6000 }),
      makeArea(1, { visibilityM: 6000 }),
      makeArea(2, { visibilityM: 600 }),
      makeArea(3, { visibilityM: 90 }),
    ]);
    const resA = evaluateCorridorGate(sliceA);
    const resB = evaluateCorridorGate(sliceB);
    expect(resA.decision).toBe("HOLD");
    expect(resB.decision).toBe("HOLD");
    expect(resB.supervisorUrgent).toBe(true);
    expect(resB.limitingAreaId).toBe("agra");
  });
});
