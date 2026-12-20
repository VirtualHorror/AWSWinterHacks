import {
  CORRIDOR_ANCHORS,
  EXPECTED_UNITS,
  RULES_V1,
  findNearestAnchor,
  haversineDistanceKm,
  type CorridorAnchor,
} from "./corridor.js";
import { formatIstDate, formatIstTime } from "./clock.js";
import type {
  AreaSampleStatus,
  NormalizedAreaSample,
  NormalizedCorridorSlice,
  ProvenanceMode,
} from "./contracts.js";

interface RawOpenMeteoLocation {
  location_id?: number;
  latitude?: unknown;
  longitude?: unknown;
  timezone?: unknown;
  utc_offset_seconds?: unknown;
  current_units?: Record<string, unknown>;
  current?: Record<string, unknown>;
  hourly_units?: Record<string, unknown>;
  hourly?: {
    time?: unknown[];
    visibility?: unknown[];
    temperature_2m?: unknown[];
    dew_point_2m?: unknown[];
    wind_speed_10m?: unknown[];
    relative_humidity_2m?: unknown[];
  };
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function parseGmtTimeKeyToEpochMs(key: unknown): number | null {
  if (typeof key === "number" && Number.isFinite(key)) {
    return key * 1000;
  }
  if (typeof key === "string") {
    // Open-Meteo GMT hourly times look like "2025-12-14T23:00"
    const normalized = key.endsWith("Z") ? key : `${key}:00.000Z`;
    const parsed = Date.parse(normalized);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function validateUnits(units: Record<string, unknown> | undefined): string[] {
  if (!units || typeof units !== "object") {
    return ["Missing units map in provider response"];
  }
  const issues: string[] = [];
  for (const [field, expected] of Object.entries(EXPECTED_UNITS)) {
    const actual = units[field];
    if (actual !== expected) {
      issues.push(`Unit mismatch for ${field}: expected "${expected}", got "${String(actual)}"`);
    }
  }
  return issues;
}

function buildInvalidArea(
  anchor: CorridorAnchor,
  status: AreaSampleStatus,
  issues: string[],
  returnedLat: number | null = null,
  returnedLon: number | null = null,
  offsetKm: number | null = null,
): NormalizedAreaSample {
  return {
    areaId: anchor.id,
    areaName: anchor.name,
    status,
    requestedLat: anchor.latitude,
    requestedLon: anchor.longitude,
    returnedLat,
    returnedLon,
    offsetKm,
    visibilityM: null,
    temperatureC: null,
    dewPointC: null,
    temperatureTenthsC: null,
    dewPointTenthsC: null,
    spreadTenthsC: null,
    windSpeedMs: null,
    relativeHumidityPct: null,
    notes: [],
    issues,
  };
}

function validateLocationGrid(
  rawLocations: RawOpenMeteoLocation[],
): {
  globalIssues: string[];
  perAreaGrid: Array<{
    ok: boolean;
    returnedLat: number | null;
    returnedLon: number | null;
    offsetKm: number | null;
    issues: string[];
  }>;
} {
  const globalIssues: string[] = [];
  const seenCoords = new Set<string>();
  const perAreaGrid = CORRIDOR_ANCHORS.map((anchor, idx) => {
    const loc = rawLocations[idx];
    const issues: string[] = [];
    if (!loc || typeof loc !== "object") {
      issues.push(`Missing location payload for ${anchor.name}`);
      return { ok: false, returnedLat: null, returnedLon: null, offsetKm: null, issues };
    }
    if (!isFiniteNumber(loc.latitude) || !isFiniteNumber(loc.longitude)) {
      issues.push(`Non-finite coordinates for ${anchor.name}`);
      return { ok: false, returnedLat: null, returnedLon: null, offsetKm: null, issues };
    }

    const returnedLat = loc.latitude;
    const returnedLon = loc.longitude;
    const coordKey = `${returnedLat.toFixed(6)},${returnedLon.toFixed(6)}`;
    if (seenCoords.has(coordKey)) {
      const msg = `Duplicate grid cell returned (${coordKey}) at ${anchor.name}`;
      issues.push(msg);
      globalIssues.push(msg);
    }
    seenCoords.add(coordKey);

    const offsetKm = haversineDistanceKm(
      anchor.latitude,
      anchor.longitude,
      returnedLat,
      returnedLon,
    );
    const nearest = findNearestAnchor(returnedLat, returnedLon);
    if (nearest.anchor.id !== anchor.id) {
      const msg = `Swapped or mismatched anchor for ${anchor.name}: returned point is nearest to ${nearest.anchor.name}`;
      issues.push(msg);
      globalIssues.push(msg);
    }
    if (offsetKm > RULES_V1.maxAnchorDisplacementKm) {
      const msg = `Grid displacement ${offsetKm.toFixed(2)} km exceeds ${RULES_V1.maxAnchorDisplacementKm} km limit at ${anchor.name}`;
      issues.push(msg);
      globalIssues.push(msg);
    }

    return {
      ok: issues.length === 0,
      returnedLat,
      returnedLon,
      offsetKm: Math.round(offsetKm * 100) / 100,
      issues,
    };
  });

  return { globalIssues, perAreaGrid };
}

function normalizeMeasurements(
  anchor: CorridorAnchor,
  grid: {
    ok: boolean;
    returnedLat: number | null;
    returnedLon: number | null;
    offsetKm: number | null;
    issues: string[];
  },
  unitIssues: string[],
  rawVals: {
    visibility: unknown;
    temperature_2m: unknown;
    dew_point_2m: unknown;
    wind_speed_10m: unknown;
    relative_humidity_2m: unknown;
  },
  freshnessStatus: "OK" | "STALE" | "INCONSISTENT" = "OK",
  freshnessIssue?: string,
): NormalizedAreaSample {
  const issues = [...grid.issues, ...unitIssues];
  if (freshnessIssue) issues.push(freshnessIssue);

  if (freshnessStatus === "STALE") {
    return buildInvalidArea(
      anchor,
      "STALE",
      issues,
      grid.returnedLat,
      grid.returnedLon,
      grid.offsetKm,
    );
  }
  if (freshnessStatus === "INCONSISTENT" || !grid.ok || unitIssues.length > 0) {
    return buildInvalidArea(
      anchor,
      "INCONSISTENT",
      issues,
      grid.returnedLat,
      grid.returnedLon,
      grid.offsetKm,
    );
  }

  // Strict missing check: NEVER coerce null / undefined / NaN to 0
  const missingFields: string[] = [];
  if (!isFiniteNumber(rawVals.visibility)) missingFields.push("visibility");
  if (!isFiniteNumber(rawVals.temperature_2m)) missingFields.push("temperature_2m");
  if (!isFiniteNumber(rawVals.dew_point_2m)) missingFields.push("dew_point_2m");
  if (!isFiniteNumber(rawVals.wind_speed_10m)) missingFields.push("wind_speed_10m");
  if (!isFiniteNumber(rawVals.relative_humidity_2m)) missingFields.push("relative_humidity_2m");

  if (missingFields.length > 0) {
    return buildInvalidArea(
      anchor,
      "MISSING",
      [...issues, `Missing or non-numeric fields at ${anchor.name}: ${missingFields.join(", ")}`],
      grid.returnedLat,
      grid.returnedLon,
      grid.offsetKm,
    );
  }

  const vis = rawVals.visibility as number;
  const temp = rawVals.temperature_2m as number;
  const dew = rawVals.dew_point_2m as number;
  const wind = rawVals.wind_speed_10m as number;
  const rh = rawVals.relative_humidity_2m as number;

  const rangeIssues: string[] = [];
  if (vis < 0) rangeIssues.push(`Negative visibility (${vis} m)`);
  if (wind < 0) rangeIssues.push(`Negative wind speed (${wind} m/s)`);
  if (rh < 0 || rh > 100) rangeIssues.push(`RH out of [0,100]% bounds (${rh}%)`);

  const tTenths = Math.round(temp * 10);
  const tdTenths = Math.round(dew * 10);
  const rawSpreadTenths = tTenths - tdTenths;
  const notes: string[] = [];

  if (rawSpreadTenths < -RULES_V1.maxNegativeSpreadClampTenthsC) {
    rangeIssues.push(
      `Inconsistent dew point (${dew}°C exceeds temperature ${temp}°C by more than 0.2°C)`,
    );
  }

  if (rangeIssues.length > 0) {
    return buildInvalidArea(
      anchor,
      "INCONSISTENT",
      [...issues, ...rangeIssues],
      grid.returnedLat,
      grid.returnedLon,
      grid.offsetKm,
    );
  }

  let spreadTenths = rawSpreadTenths;
  if (rawSpreadTenths < 0) {
    spreadTenths = 0;
    notes.push(
      `Dew-point spread (${(rawSpreadTenths / 10).toFixed(1)}°C) clamped to 0.0°C within 0.2°C tolerance`,
    );
  }

  return {
    areaId: anchor.id,
    areaName: anchor.name,
    status: "OK",
    requestedLat: anchor.latitude,
    requestedLon: anchor.longitude,
    returnedLat: grid.returnedLat,
    returnedLon: grid.returnedLon,
    offsetKm: grid.offsetKm,
    visibilityM: vis,
    temperatureC: temp,
    dewPointC: dew,
    temperatureTenthsC: tTenths,
    dewPointTenthsC: tdTenths,
    spreadTenthsC: spreadTenths,
    windSpeedMs: wind,
    relativeHumidityPct: rh,
    notes,
    issues: [],
  };
}

function validateHourlySeriesStructure(loc: RawOpenMeteoLocation, areaName: string): string[] {
  const hourly = loc.hourly;
  if (!hourly || !Array.isArray(hourly.time) || hourly.time.length === 0) {
    return [`Missing hourly series for ${areaName}`];
  }
  const len = hourly.time.length;
  const arrays = [
    ["visibility", hourly.visibility],
    ["temperature_2m", hourly.temperature_2m],
    ["dew_point_2m", hourly.dew_point_2m],
    ["wind_speed_10m", hourly.wind_speed_10m],
    ["relative_humidity_2m", hourly.relative_humidity_2m],
  ] as const;

  const issues: string[] = [];
  for (const [name, arr] of arrays) {
    if (!Array.isArray(arr) || arr.length !== len) {
      issues.push(`Hourly array length mismatch for ${name} at ${areaName}`);
    }
  }
  let prevMs: number | null = null;
  for (let i = 0; i < len; i++) {
    const ms = parseGmtTimeKeyToEpochMs(hourly.time[i]);
    if (ms === null) {
      issues.push(`Unparseable hourly timestamp at index ${i} for ${areaName}`);
      break;
    }
    if (prevMs !== null && ms <= prevMs) {
      issues.push(`Non-monotonic or duplicate hourly timestamp at index ${i} for ${areaName}`);
      break;
    }
    prevMs = ms;
  }
  return issues;
}

export function normalizeArchiveSlice(
  rawPayload: unknown,
  targetGmtTimeKey: string,
  retrievedAtUtcIso: string,
  provenance: ProvenanceMode = "ARCHIVED_MODEL",
): NormalizedCorridorSlice {
  const targetEpochMs = parseGmtTimeKeyToEpochMs(targetGmtTimeKey) ?? 0;
  const sliceUtcIso = new Date(targetEpochMs).toISOString();

  if (!Array.isArray(rawPayload) || rawPayload.length !== CORRIDOR_ANCHORS.length) {
    return {
      provenance,
      sliceUtcIso,
      sliceEpochMs: targetEpochMs,
      sliceIstDateLabel: formatIstDate(targetEpochMs),
      sliceIstTimeLabel: formatIstTime(targetEpochMs),
      retrievedAtUtcIso,
      valid: false,
      globalIssues: [
        `Expected ${CORRIDOR_ANCHORS.length} location objects, received ${Array.isArray(rawPayload) ? rawPayload.length : typeof rawPayload}`,
      ],
      areas: CORRIDOR_ANCHORS.map((anchor) =>
        buildInvalidArea(anchor, "MISSING", ["Invalid four-area response shape"]),
      ),
    };
  }

  const locations = rawPayload as RawOpenMeteoLocation[];
  const { globalIssues, perAreaGrid } = validateLocationGrid(locations);

  const areas = CORRIDOR_ANCHORS.map((anchor, idx) => {
    const loc = locations[idx]!;
    const grid = perAreaGrid[idx]!;
    const unitIssues = validateUnits(loc.hourly_units);
    if (unitIssues.length > 0) {
      globalIssues.push(...unitIssues);
    }
    const seriesIssues = validateHourlySeriesStructure(loc, anchor.name);
    if (seriesIssues.length > 0) {
      globalIssues.push(...seriesIssues);
      return buildInvalidArea(
        anchor,
        "INCONSISTENT",
        [...grid.issues, ...unitIssues, ...seriesIssues],
        grid.returnedLat,
        grid.returnedLon,
        grid.offsetKm,
      );
    }

    const hourly = loc.hourly!;
    const matchIndex = hourly.time!.findIndex((t) => {
      if (t === targetGmtTimeKey) return true;
      const ms = parseGmtTimeKeyToEpochMs(t);
      return ms !== null && ms === targetEpochMs;
    });

    if (matchIndex < 0) {
      return buildInvalidArea(
        anchor,
        "MISSING",
        [...grid.issues, ...unitIssues, `Timestamp ${targetGmtTimeKey} missing for ${anchor.name}`],
        grid.returnedLat,
        grid.returnedLon,
        grid.offsetKm,
      );
    }

    return normalizeMeasurements(anchor, grid, unitIssues, {
      visibility: hourly.visibility![matchIndex],
      temperature_2m: hourly.temperature_2m![matchIndex],
      dew_point_2m: hourly.dew_point_2m![matchIndex],
      wind_speed_10m: hourly.wind_speed_10m![matchIndex],
      relative_humidity_2m: hourly.relative_humidity_2m![matchIndex],
    });
  });

  const valid = globalIssues.length === 0 && areas.every((a) => a.status === "OK");
  return {
    provenance,
    sliceUtcIso,
    sliceEpochMs: targetEpochMs,
    sliceIstDateLabel: formatIstDate(targetEpochMs),
    sliceIstTimeLabel: formatIstTime(targetEpochMs),
    retrievedAtUtcIso,
    valid,
    globalIssues,
    areas,
  };
}

export interface NormalizedLiveBundle {
  currentSlice: NormalizedCorridorSlice;
  hourlySlices: NormalizedCorridorSlice[];
  fetchedAtUtcIso: string;
  evaluatedAtUtcIso: string;
}

export function normalizeLiveResponse(
  rawPayload: unknown,
  fetchedAtUtcIso: string,
  nowUtcIso: string,
): NormalizedLiveBundle {
  const nowMs = Date.parse(nowUtcIso);
  const fetchedMs = Date.parse(fetchedAtUtcIso);

  if (!Array.isArray(rawPayload) || rawPayload.length !== CORRIDOR_ANCHORS.length) {
    const emptySlice: NormalizedCorridorSlice = {
      provenance: "LIVE_MODEL",
      sliceUtcIso: nowUtcIso,
      sliceEpochMs: nowMs,
      sliceIstDateLabel: formatIstDate(nowMs),
      sliceIstTimeLabel: formatIstTime(nowMs),
      retrievedAtUtcIso: fetchedAtUtcIso,
      valid: false,
      globalIssues: ["Expected 4 location objects in live Open-Meteo response"],
      areas: CORRIDOR_ANCHORS.map((anchor) =>
        buildInvalidArea(anchor, "MISSING", ["Invalid live response shape"]),
      ),
    };
    return {
      currentSlice: emptySlice,
      hourlySlices: [],
      fetchedAtUtcIso,
      evaluatedAtUtcIso: nowUtcIso,
    };
  }

  const locations = rawPayload as RawOpenMeteoLocation[];
  const { globalIssues, perAreaGrid } = validateLocationGrid(locations);

  // Check fetch age [0, 600s)
  let fetchFreshness: "OK" | "STALE" | "INCONSISTENT" = "OK";
  let fetchFreshnessIssue: string | undefined;
  const fetchAgeSec = (nowMs - fetchedMs) / 1000;
  if (!Number.isFinite(fetchAgeSec) || fetchAgeSec < 0) {
    fetchFreshness = "INCONSISTENT";
    fetchFreshnessIssue = "Fetch timestamp is in the future or invalid";
    globalIssues.push(fetchFreshnessIssue);
  } else if (fetchAgeSec >= RULES_V1.liveMaxFetchAgeSeconds) {
    fetchFreshness = "STALE";
    fetchFreshnessIssue = `Cached retrieval is ${Math.floor(fetchAgeSec)}s old (>= ${RULES_V1.liveMaxFetchAgeSeconds}s limit)`;
    globalIssues.push(fetchFreshnessIssue);
  }

  // Validate aligned current timestamps across all 4 locations
  const currentTimesMs = locations.map((loc) => parseGmtTimeKeyToEpochMs(loc.current?.time));
  const distinctValidTimes = new Set(currentTimesMs.filter((t): t is number => t !== null));
  if (distinctValidTimes.size > 1) {
    globalIssues.push("Current timestamps are not aligned across all four areas");
  }
  const primaryCurrentMs = currentTimesMs.find((t): t is number => t !== null) ?? nowMs;

  const areas = CORRIDOR_ANCHORS.map((anchor, idx) => {
    const loc = locations[idx]!;
    const grid = perAreaGrid[idx]!;
    const unitIssues = validateUnits(loc.current_units);
    if (unitIssues.length > 0) globalIssues.push(...unitIssues);

    const sampleMs = currentTimesMs[idx] ?? null;
    let status: "OK" | "STALE" | "INCONSISTENT" = fetchFreshness;
    let freshnessIssue = fetchFreshnessIssue;

    if (sampleMs === null) {
      status = "INCONSISTENT";
      freshnessIssue = `Missing current timestamp for ${anchor.name}`;
    } else if (distinctValidTimes.size > 1) {
      status = "INCONSISTENT";
      freshnessIssue = "Current timestamps misaligned across corridor";
    } else if (status === "OK") {
      const sampleAgeSec = (nowMs - sampleMs) / 1000;
      if (sampleAgeSec < 0) {
        status = "INCONSISTENT";
        freshnessIssue = `Future current model timestamp (${Math.round(-sampleAgeSec)}s ahead)`;
      } else if (sampleAgeSec >= RULES_V1.liveMaxSampleAgeSeconds) {
        status = "STALE";
        freshnessIssue = `Current model sample is ${Math.floor(sampleAgeSec)}s old (>= ${RULES_V1.liveMaxSampleAgeSeconds}s limit)`;
      }
    }

    const cur = loc.current ?? {};
    return normalizeMeasurements(
      anchor,
      grid,
      unitIssues,
      {
        visibility: cur.visibility,
        temperature_2m: cur.temperature_2m,
        dew_point_2m: cur.dew_point_2m,
        wind_speed_10m: cur.wind_speed_10m,
        relative_humidity_2m: cur.relative_humidity_2m,
      },
      status,
      freshnessIssue,
    );
  });

  const currentSlice: NormalizedCorridorSlice = {
    provenance: "LIVE_MODEL",
    sliceUtcIso: new Date(primaryCurrentMs).toISOString(),
    sliceEpochMs: primaryCurrentMs,
    sliceIstDateLabel: formatIstDate(primaryCurrentMs),
    sliceIstTimeLabel: formatIstTime(primaryCurrentMs),
    retrievedAtUtcIso: fetchedAtUtcIso,
    valid: globalIssues.length === 0 && areas.every((a) => a.status === "OK"),
    globalIssues,
    areas,
  };

  // Parse aligned hourly slices if present
  const firstTimes = locations[0]?.hourly?.time;
  const hourlySlices: NormalizedCorridorSlice[] = [];
  if (Array.isArray(firstTimes)) {
    for (const rawT of firstTimes) {
      const ms = parseGmtTimeKeyToEpochMs(rawT);
      if (ms === null) continue;
      const iso = new Date(ms).toISOString();
      hourlySlices.push(normalizeArchiveSlice(rawPayload, iso, fetchedAtUtcIso, "LIVE_MODEL"));
    }
  }

  return {
    currentSlice,
    hourlySlices,
    fetchedAtUtcIso,
    evaluatedAtUtcIso: nowUtcIso,
  };
}
