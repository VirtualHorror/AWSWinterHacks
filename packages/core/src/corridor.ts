import rules from "./rules.json" with { type: "json" };

export type AreaId = "greater-noida" | "jewar" | "mathura" | "agra";

export interface CorridorAnchor {
  readonly id: AreaId;
  readonly index: number;
  readonly name: string;
  readonly nameHi: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly role: "DEPOT" | "WAYPOINT" | "DESTINATION";
}

export const CORRIDOR_ANCHORS: readonly CorridorAnchor[] = [
  {
    id: "greater-noida",
    index: 0,
    name: "Greater Noida",
    nameHi: "ग्रेटर नोएडा",
    latitude: 28.47,
    longitude: 77.51,
    role: "DEPOT",
  },
  {
    id: "jewar",
    index: 1,
    name: "Jewar",
    nameHi: "जेवर",
    latitude: 28.12,
    longitude: 77.56,
    role: "WAYPOINT",
  },
  {
    id: "mathura",
    index: 2,
    name: "Mathura",
    nameHi: "मथुरा",
    latitude: 27.5,
    longitude: 77.67,
    role: "WAYPOINT",
  },
  {
    id: "agra",
    index: 3,
    name: "Agra",
    nameHi: "आगरा",
    latitude: 27.18,
    longitude: 78.01,
    role: "DESTINATION",
  },
] as const;

export const EXPECTED_UNITS = {
  visibility: "m",
  temperature_2m: "°C",
  dew_point_2m: "°C",
  wind_speed_10m: "m/s",
  relative_humidity_2m: "%",
} as const;

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const rLat1 = toRad(lat1);
  const rLat2 = toRad(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return rules.earthRadiusKm * c;
}

export function findNearestAnchor(lat: number, lon: number): {
  anchor: CorridorAnchor;
  distanceKm: number;
} {
  let best = CORRIDOR_ANCHORS[0]!;
  let bestDist = haversineDistanceKm(best.latitude, best.longitude, lat, lon);
  for (let i = 1; i < CORRIDOR_ANCHORS.length; i++) {
    const candidate = CORRIDOR_ANCHORS[i]!;
    const d = haversineDistanceKm(candidate.latitude, candidate.longitude, lat, lon);
    if (d < bestDist) {
      best = candidate;
      bestDist = d;
    }
  }
  return { anchor: best, distanceKm: bestDist };
}

export function buildOpenMeteoLiveUrl(): string {
  const lats = CORRIDOR_ANCHORS.map((a) => a.latitude.toFixed(2)).join(",");
  const lons = CORRIDOR_ANCHORS.map((a) => a.longitude.toFixed(2)).join(",");
  return (
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lats}` +
    `&longitude=${lons}` +
    `&current=visibility,temperature_2m,dew_point_2m,wind_speed_10m,relative_humidity_2m` +
    `&hourly=visibility,temperature_2m,dew_point_2m,wind_speed_10m,relative_humidity_2m` +
    `&wind_speed_unit=ms` +
    `&timezone=GMT` +
    `&timeformat=unixtime` +
    `&forecast_hours=10`
  );
}

export function buildOpenMeteoHistoricalUrl(): string {
  const lats = CORRIDOR_ANCHORS.map((a) => a.latitude.toFixed(2)).join(",");
  const lons = CORRIDOR_ANCHORS.map((a) => a.longitude.toFixed(2)).join(",");
  return (
    `https://historical-forecast-api.open-meteo.com/v1/forecast` +
    `?latitude=${lats}` +
    `&longitude=${lons}` +
    `&start_date=2025-12-14` +
    `&end_date=2025-12-15` +
    `&hourly=visibility,temperature_2m,dew_point_2m,wind_speed_10m,relative_humidity_2m` +
    `&wind_speed_unit=ms` +
    `&timezone=GMT`
  );
}

export { rules as RULES_V1 };
