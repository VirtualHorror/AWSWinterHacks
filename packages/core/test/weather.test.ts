import { describe, expect, it } from "vitest";
import {
  haversineDistanceKm,
  loadBundledDec15Fixture,
  normalizeArchiveSlice,
  normalizeLiveResponse,
} from "../src/index.js";

function cloneFixtureRaw() {
  const { raw, meta } = loadBundledDec15Fixture();
  return {
    raw: structuredClone(raw) as unknown[],
    retrievedAtUtc: meta.retrievedAtUtc,
  };
}

function makeLivePayload(overrides?: {
  currentTimeSec?: number;
  visibilities?: (number | null)[];
  units?: Record<string, string>;
  coords?: Array<[number, number]>;
}) {
  const currentTimeSec = overrides?.currentTimeSec ?? Math.floor(Date.parse("2026-12-20T00:00:00Z") / 1000);
  const coords = overrides?.coords ?? [
    [28.50615, 77.50853],
    [28.154655, 77.579185],
    [27.521967, 77.70437],
    [27.170473, 77.973274],
  ];
  const vis = overrides?.visibilities ?? [5500, 4820, 4480, 4580];
  const hourlyTimes = Array.from({ length: 10 }, (_, idx) => currentTimeSec + idx * 3600);

  return coords.map(([lat, lon], i) => ({
    location_id: i,
    latitude: lat,
    longitude: lon,
    timezone: "GMT",
    utc_offset_seconds: 0,
    current_units: {
      time: "unixtime",
      visibility: overrides?.units?.visibility ?? "m",
      temperature_2m: overrides?.units?.temperature_2m ?? "°C",
      dew_point_2m: overrides?.units?.dew_point_2m ?? "°C",
      wind_speed_10m: overrides?.units?.wind_speed_10m ?? "m/s",
      relative_humidity_2m: overrides?.units?.relative_humidity_2m ?? "%",
    },
    current: {
      time: currentTimeSec,
      visibility: vis[i],
      temperature_2m: 10.6,
      dew_point_2m: 8.8,
      wind_speed_10m: 1.5,
      relative_humidity_2m: 89,
    },
    hourly_units: {
      time: "unixtime",
      visibility: overrides?.units?.visibility ?? "m",
      temperature_2m: overrides?.units?.temperature_2m ?? "°C",
      dew_point_2m: overrides?.units?.dew_point_2m ?? "°C",
      wind_speed_10m: overrides?.units?.wind_speed_10m ?? "m/s",
      relative_humidity_2m: overrides?.units?.relative_humidity_2m ?? "%",
    },
    hourly: {
      time: hourlyTimes,
      visibility: hourlyTimes.map(() => vis[i] ?? 4500),
      temperature_2m: hourlyTimes.map(() => 11.0),
      dew_point_2m: hourlyTimes.map(() => 8.5),
      wind_speed_10m: hourlyTimes.map(() => 1.8),
      relative_humidity_2m: hourlyTimes.map(() => 85),
    },
  }));
}

describe("Open-Meteo weather normalizer & defensive validators", () => {
  it("computes geodesic haversine distance accurately", () => {
    expect(haversineDistanceKm(28.47, 77.51, 28.50615, 77.50853)).toBeCloseTo(4.02, 2);
    expect(haversineDistanceKm(27.5, 77.67, 27.521967, 77.70437)).toBeCloseTo(4.18, 2);
  });

  it("never coerces null visibility to 0, while preserving genuine 0 m", () => {
    const { raw, retrievedAtUtc } = cloneFixtureRaw();
    const mathura = raw[2] as { hourly: { time: string[]; visibility: (number | null)[] } };
    const idx = mathura.hourly.time.indexOf("2025-12-14T23:00");
    mathura.hourly.visibility[idx] = null;

    const nullSlice = normalizeArchiveSlice(raw, "2025-12-14T23:00", retrievedAtUtc);
    const mathuraSample = nullSlice.areas[2];
    expect(mathuraSample?.status).toBe("MISSING");
    expect(mathuraSample?.visibilityM).toBeNull();

    // Now test genuine 0 m
    mathura.hourly.visibility[idx] = 0;
    const zeroSlice = normalizeArchiveSlice(raw, "2025-12-14T23:00", retrievedAtUtc);
    expect(zeroSlice.areas[2]?.status).toBe("OK");
    expect(zeroSlice.areas[2]?.visibilityM).toBe(0);
  });

  it("rejects wrong units (e.g. km/h instead of m/s)", () => {
    const { raw, retrievedAtUtc } = cloneFixtureRaw();
    const first = raw[0] as { hourly_units: Record<string, string> };
    first.hourly_units.wind_speed_10m = "km/h";

    const slice = normalizeArchiveSlice(raw, "2025-12-14T23:00", retrievedAtUtc);
    expect(slice.valid).toBe(false);
    expect(slice.areas[0]?.status).toBe("INCONSISTENT");
    expect(slice.globalIssues.some((msg) => /unit/i.test(msg))).toBe(true);
  });

  it("rejects swapped location order and duplicate grid cells", () => {
    const { raw, retrievedAtUtc } = cloneFixtureRaw();
    // Swap Greater Noida and Agra
    const swapped = [raw[3], raw[1], raw[2], raw[0]];
    const swappedSlice = normalizeArchiveSlice(swapped, "2025-12-14T23:00", retrievedAtUtc);
    expect(swappedSlice.valid).toBe(false);
    expect(swappedSlice.areas[0]?.status).toBe("INCONSISTENT");

    // Duplicate grid cell: copy Jewar's coordinates onto Mathura
    const { raw: rawDup } = cloneFixtureRaw();
    const jewar = rawDup[1] as { latitude: number; longitude: number };
    const mathura = rawDup[2] as { latitude: number; longitude: number };
    mathura.latitude = jewar.latitude;
    mathura.longitude = jewar.longitude;
    const dupSlice = normalizeArchiveSlice(rawDup, "2025-12-14T23:00", retrievedAtUtc);
    expect(dupSlice.valid).toBe(false);
    expect(dupSlice.globalIssues.some((m) => /duplicate/i.test(m))).toBe(true);
  });

  it("rejects grid displacement > 15 km", () => {
    const { raw, retrievedAtUtc } = cloneFixtureRaw();
    const agra = raw[3] as { latitude: number; longitude: number };
    // Shift Agra ~22 km south
    agra.latitude = 26.98;
    const slice = normalizeArchiveSlice(raw, "2025-12-14T23:00", retrievedAtUtc);
    expect(slice.valid).toBe(false);
    expect(slice.areas[3]?.status).toBe("INCONSISTENT");
    expect(slice.areas[3]?.offsetKm).toBeGreaterThan(15);
  });

  it("clamps small negative dew-point spread <= 0.2°C with a note, rejects > 0.2°C", () => {
    const { raw, retrievedAtUtc } = cloneFixtureRaw();
    const gn = raw[0] as { hourly: { time: string[]; temperature_2m: number[]; dew_point_2m: number[] } };
    const idx = gn.hourly.time.indexOf("2025-12-14T23:00");

    // Td exceeds T by 0.2°C -> clamp to 0 spread with note
    gn.hourly.temperature_2m[idx] = 10.0;
    gn.hourly.dew_point_2m[idx] = 10.2;
    const clamped = normalizeArchiveSlice(raw, "2025-12-14T23:00", retrievedAtUtc);
    expect(clamped.areas[0]?.status).toBe("OK");
    expect(clamped.areas[0]?.spreadTenthsC).toBe(0);
    expect(clamped.areas[0]?.notes.some((n) => /clamped/i.test(n))).toBe(true);

    // Td exceeds T by 0.3°C -> inconsistent
    gn.hourly.dew_point_2m[idx] = 10.3;
    const bad = normalizeArchiveSlice(raw, "2025-12-14T23:00", retrievedAtUtc);
    expect(bad.areas[0]?.status).toBe("INCONSISTENT");
  });

  it("enforces live freshness bounds: sample age [0, 1800s), fetch age [0, 600s), rejects future", () => {
    const sampleSec = Math.floor(Date.parse("2026-12-20T00:00:00Z") / 1000);
    const payload = makeLivePayload({ currentTimeSec: sampleSec });

    // Valid: sample 10 min old, fetch 2 min old
    const ok = normalizeLiveResponse(
      payload,
      "2026-12-20T00:08:00Z",
      "2026-12-20T00:10:00Z",
    );
    expect(ok.currentSlice.valid).toBe(true);

    // Exact 600s fetch age -> STALE
    const staleFetch = normalizeLiveResponse(
      payload,
      "2026-12-20T00:00:00Z",
      "2026-12-20T00:10:00Z",
    );
    expect(staleFetch.currentSlice.valid).toBe(false);
    expect(staleFetch.currentSlice.areas.every((a) => a.status === "STALE")).toBe(true);

    // Exact 1800s sample age -> STALE
    const staleSample = normalizeLiveResponse(
      payload,
      "2026-12-20T00:29:00Z",
      "2026-12-20T00:30:00Z",
    );
    expect(staleSample.currentSlice.valid).toBe(false);
    expect(staleSample.currentSlice.areas.every((a) => a.status === "STALE")).toBe(true);

    // Future sample timestamp -> INCONSISTENT
    const futureSample = normalizeLiveResponse(
      payload,
      "2026-12-19T23:55:00Z",
      "2026-12-19T23:59:00Z",
    );
    expect(futureSample.currentSlice.valid).toBe(false);
    expect(futureSample.currentSlice.areas.every((a) => a.status === "INCONSISTENT")).toBe(true);
  });

  it("handles UTC midnight boundary cleanly (23:00 GMT Dec 14 -> 04:30 IST Dec 15)", () => {
    const { raw, retrievedAtUtc } = cloneFixtureRaw();
    const slice = normalizeArchiveSlice(raw, "2025-12-14T23:00", retrievedAtUtc);
    expect(slice.sliceIstDateLabel).toBe("15 Dec 2025");
    expect(slice.sliceIstTimeLabel).toBe("04:30 IST");
  });

  it("rejects missing target hour, non-monotonic timestamps, and out-of-range RH/negative visibility", () => {
    const { raw, retrievedAtUtc } = cloneFixtureRaw();
    const missingHour = normalizeArchiveSlice(raw, "2025-12-20T00:00", retrievedAtUtc);
    expect(missingHour.valid).toBe(false);
    expect(missingHour.areas.every((a) => a.status === "MISSING")).toBe(true);

    // Non-monotonic timestamp in area 0
    const { raw: nonMono } = cloneFixtureRaw();
    const loc0 = nonMono[0] as { hourly: { time: string[] } };
    loc0.hourly.time[2] = loc0.hourly.time[1]!;
    const nonMonoSlice = normalizeArchiveSlice(nonMono, "2025-12-14T23:00", retrievedAtUtc);
    expect(nonMonoSlice.valid).toBe(false);
    expect(nonMonoSlice.areas[0]?.status).toBe("INCONSISTENT");

    // Negative visibility & RH > 100%
    const { raw: badRanges } = cloneFixtureRaw();
    const loc2 = badRanges[2] as {
      hourly: { time: string[]; visibility: number[]; relative_humidity_2m: number[] };
    };
    const idx = loc2.hourly.time.indexOf("2025-12-14T23:00");
    loc2.hourly.visibility[idx] = -5;
    loc2.hourly.relative_humidity_2m[idx] = 105;
    const badRangeSlice = normalizeArchiveSlice(badRanges, "2025-12-14T23:00", retrievedAtUtc);
    expect(badRangeSlice.areas[2]?.status).toBe("INCONSISTENT");
  });
});
