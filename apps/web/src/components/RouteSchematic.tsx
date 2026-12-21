import { useMemo } from "react";
import {
  CORRIDOR_ANCHORS,
  formatVisibilityShort,
  type AreaId,
  type CorridorAssessment,
  type NormalizedAreaSample,
  type NormalizedCorridorSlice,
} from "@kohraguard/core";
import {
  DepotGlyph,
  FogBarsGlyph,
  GateGlyph,
  UnknownCoverageGlyph,
  WaveGlyph,
} from "@/components/koto/KotoGlyphs";
import { Spotlight } from "@/components/ui/spotlight";
import { cn } from "@/lib/utils";

export type HindsightStep = "0430" | "0930" | "1230";

interface RouteSchematicProps {
  slice: NormalizedCorridorSlice;
  assessment: CorridorAssessment;
  lang: "en" | "hi";
  selectedAreaId: AreaId | null;
  onSelectArea: (areaId: AreaId | null) => void;
  mode: "replay" | "live";
  hindsightStep: HindsightStep;
  onStepHindsight: (step: HindsightStep) => void;
  spotlightKey: string;
}

/**
 * 5 categorical density bins driven purely by rule-output visibility:
 * 0 (>=5000m) clear air, 1 (2000-4999m) light haze, 2 (1000-1999m) mist,
 * 3 (200-999m) low vis, 4 (<200m) dense fog wall.
 */
function visibilityBin(area: NormalizedAreaSample): number {
  if (area.status !== "OK" || area.visibilityM === null) return 3;
  if (area.visibilityM < 200) return 4;
  if (area.visibilityM < 1000) return 3;
  if (area.visibilityM < 2000) return 2;
  if (area.visibilityM < 5000) return 1;
  return 0;
}

const BIN_CHAR_PALETTES = [
  [" ", " ", " ", ".", " "],
  [" ", ".", ".", ":", "."],
  [".", ":", ";", "=", ":"],
  [":", "=", "+", "*", "#"],
  ["*", "#", "%", "@", "%"],
] as const;

function buildAsciiFogRows(areas: readonly NormalizedAreaSample[]): string[] {
  const rows = 26;
  const cols = 66;
  const bin0 = visibilityBin(areas[0]!);
  const bin1 = visibilityBin(areas[1]!);
  const bin2 = visibilityBin(areas[2]!);
  const bin3 = visibilityBin(areas[3]!);

  // Centers corresponding to Greater Noida, Jewar, Mathura, Agra inside the 66x26 mist field
  const centers: Array<{ cx: number; cy: number; rx: number; ry: number; bin: number }> = [
    { cx: 14, cy: 4, rx: 14, ry: 5, bin: bin0 },
    { cx: 36, cy: 5, rx: 16, ry: 6, bin: bin1 },
    { cx: 36, cy: 14, rx: 24, ry: 8.5, bin: bin2 },
    { cx: 52, cy: 20, rx: 18, ry: 6.5, bin: bin3 },
  ];

  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = "";
    for (let c = 0; c < cols; c++) {
      let maxIntensity = 0;
      for (const node of centers) {
        if (node.bin === 0) continue;
        const dx = (c - node.cx) / node.rx;
        const dy = (r - node.cy) / node.ry;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 1.15) {
          const weight = Math.max(0, 1 - dist / 1.15) * (node.bin / 4);
          if (weight > maxIntensity) maxIntensity = weight;
        }
      }

      if (maxIntensity < 0.08) {
        line += " ";
      } else {
        const effBin = Math.min(4, Math.max(1, Math.ceil(maxIntensity * 4)));
        const palette = BIN_CHAR_PALETTES[effBin]!;
        const hash = (r * 31 + c * 17) % palette.length;
        line += palette[hash];
      }
    }
    lines.push(line);
  }
  return lines;
}

function getWaypointColor(
  area: NormalizedAreaSample,
  isLimiting: boolean,
  decision: CorridorAssessment["decision"],
): string {
  if (area.status !== "OK") return "#FF4D8B";
  if (area.visibilityM !== null && area.visibilityM < 1000) return "#FF6200";
  if (isLimiting && decision === "HOLD") return "#FF6200";
  if (area.areaId === "jewar") return "#80BDFF";
  return "#0578FF";
}

function renderGlyph(
  area: NormalizedAreaSample,
  color: string,
  size: number,
  closedGate: boolean,
) {
  if (area.status !== "OK") return <UnknownCoverageGlyph size={size} />;
  switch (area.areaId) {
    case "greater-noida":
      return <DepotGlyph fill={color} size={size} />;
    case "jewar":
      return <WaveGlyph fill={color} size={size} />;
    case "mathura":
      return <GateGlyph fill={color} closed={closedGate} size={size} />;
    case "agra":
      return <FogBarsGlyph fill={color} size={size} />;
  }
}

export function RouteSchematic({
  slice,
  assessment,
  lang,
  selectedAreaId,
  onSelectArea,
  mode,
  hindsightStep,
  onStepHindsight,
  spotlightKey,
}: RouteSchematicProps) {
  const asciiRows = useMemo(() => buildAsciiFogRows(slice.areas), [slice.areas]);

  const selectedArea = useMemo(
    () => slice.areas.find((a) => a.areaId === selectedAreaId) ?? null,
    [slice.areas, selectedAreaId],
  );
  const selectedEval = useMemo(
    () => assessment.areaEvaluations.find((a) => a.areaId === selectedAreaId) ?? null,
    [assessment.areaEvaluations, selectedAreaId],
  );

  const limitingArea =
    slice.areas.find((a) => a.areaId === assessment.limitingAreaId) ?? slice.areas[2]!;
  const isHold = assessment.decision === "HOLD";
  const isHindsight = mode === "replay" && hindsightStep !== "0430";

  const gn = slice.areas[0]!;
  const jw = slice.areas[1]!;
  const mt = slice.areas[2]!;
  const ag = slice.areas[3]!;

  const areaName = (id: AreaId) => {
    const anchor = CORRIDOR_ANCHORS.find((a) => a.id === id)!;
    return lang === "hi" ? anchor.nameHi : anchor.name;
  };

  const nextHindsightStep: HindsightStep =
    hindsightStep === "0430" ? "0930" : hindsightStep === "0930" ? "1230" : "0430";

  const spotlightColor = isHold ? "#FF6200" : "#0578FF";

  return (
    <section
      aria-label={lang === "hi" ? "मार्ग दृश्यता योजना" : "Corridor visibility schematic"}
      className="relative flex flex-col justify-between"
    >
      {/* Desktop receding road + ASCII fog bank (matches DEPARTURE-BOARD.svg) */}
      <div className="relative hidden md:block">
        {/* Bounded Aceternity Spotlight: single 600ms sweep on scenario change, softly masked */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-x-6 -inset-y-4 overflow-hidden [mask-image:radial-gradient(ellipse_70%_70%_at_58%_50%,black_40%,transparent_95%)]"
        >
          <Spotlight
            key={spotlightKey}
            fill={spotlightColor}
            className="-top-16 left-8"
          />
        </div>

        {isHindsight && (
          <div className="relative z-20 mb-2 flex flex-wrap items-center justify-between gap-2 rounded border border-[#0578FF]/60 bg-[#0578FF]/12 px-3 py-1.5">
            <span className="tabular-mono text-xs font-semibold uppercase tracking-wider text-[#80BDFF]">
              {hindsightStep === "1230"
                ? lang === "hi"
                  ? "बाद की पुनर्विचार जाँच · 12:30 IST (04:30 डिस्पैच से अलग)"
                  : "LATER RECHECK EVIDENCE · 12:30 IST (separate from 04:30 dispatch)"
                : lang === "hi"
                  ? `आर्काइव पश्चात-दृश्य · ${slice.sliceIstTimeLabel} (04:30 डिस्पैच से अलग)`
                  : `ARCHIVE HINDSIGHT · ${slice.sliceIstTimeLabel} (separate from 04:30 dispatch)`}
            </span>
            <span className="text-xs text-[#F6F7F4]">
              {hindsightStep === "0930"
                ? lang === "hi"
                  ? "उत्तरी छोर (10.1 km / 8.4 km) साफ, पर दक्षिण (120 m / 100 m) अभी भी HOLD है।"
                  : "North clears (10.1 km / 8.4 km), but south still holds (120 m / 100 m)."
                : lang === "hi"
                  ? "11:30 और 12:30 IST पर चारों स्थानों की जाँच सफल रही। न्यूनतम दृश्यता 5,260 मीटर (लगभग 5.3 किमी) थी। अब समीक्षा की जा सकती है।"
                  : "Two later cleared weather hours (11:30 & 12:30 IST). All 4 areas passed the review checks, with a minimum of 5,260 m (about 5.3 km)."}
            </span>
          </div>
        )}

        <div className="relative min-h-[430px] w-full select-none">
          {/* Decorative ASCII fog bank driven by visibility bins, masked cleanly right of the callout */}
          <pre
            aria-hidden="true"
            className="tabular-mono pointer-events-none absolute inset-0 z-[2] overflow-hidden whitespace-pre text-[13px] leading-[1.22] text-[#8BB6D5]/45 [mask-image:linear-gradient(to_right,transparent_0%,transparent_33%,black_47%,black_94%,transparent_100%)]"
          >
            {asciiRows.join("\n")}
          </pre>

          {/* Receding SVG road path matching DEPARTURE-BOARD.svg geometry */}
          <svg
            viewBox="0 0 760 455"
            className="relative z-10 h-auto w-full"
            role="img"
            aria-label={`Route schematic from Greater Noida (${formatVisibilityShort(gn.visibilityM)}) via Jewar (${formatVisibilityShort(jw.visibilityM)}) and Mathura (${formatVisibilityShort(mt.visibilityM)}) to Agra (${formatVisibilityShort(ag.visibilityM)})`}
          >
            <defs>
              <radialGradient id="kg-night-wash" cx="56%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#013357" stopOpacity="0.92" />
                <stop offset="100%" stopColor="#0B1015" stopOpacity="0" />
              </radialGradient>
              <path
                id="kg-road-path"
                d="M 88 116 H 362 Q 512 116 438 202 L 395 250 Q 332 322 450 374 L 600 424"
              />
            </defs>
            <ellipse cx="425" cy="235" rx="355" ry="220" fill="url(#kg-night-wash)" />
            <use href="#kg-road-path" stroke="#38526A" strokeWidth="44" fill="none" />
            <use href="#kg-road-path" stroke="#0B1015" strokeWidth="40" fill="none" />
            <use
              href="#kg-road-path"
              stroke="#DBE7F4"
              strokeWidth="2"
              strokeDasharray="16 12"
              fill="none"
            />

            {/* Greater Noida (Depot) */}
            <g
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${areaName("greater-noida")}: ${formatVisibilityShort(gn.visibilityM)}`}
              className="cursor-pointer outline-none"
              onClick={() =>
                onSelectArea(selectedAreaId === "greater-noida" ? null : "greater-noida")
              }
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectArea(selectedAreaId === "greater-noida" ? null : "greater-noida");
                }
              }}
            >
              <text
                x="60"
                y="50"
                fill="#F6F7F4"
                fontSize="26"
                fontWeight="700"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {formatVisibilityShort(gn.visibilityM)}
              </text>
              <text x="60" y="74" fill="#ACBFCC" fontSize="16">
                {areaName("greater-noida")}
              </text>
              <g transform="translate(60 88)">
                {renderGlyph(
                  gn,
                  getWaypointColor(gn, assessment.limitingAreaId === "greater-noida", assessment.decision),
                  56,
                  false,
                )}
                {selectedAreaId === "greater-noida" && (
                  <rect
                    x="-5"
                    y="-5"
                    width="66"
                    height="66"
                    rx="6"
                    fill="none"
                    stroke="#80BDFF"
                    strokeWidth="2.5"
                  />
                )}
              </g>
            </g>

            {/* Jewar */}
            <g
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${areaName("jewar")}: ${formatVisibilityShort(jw.visibilityM)}`}
              className="cursor-pointer outline-none"
              onClick={() => onSelectArea(selectedAreaId === "jewar" ? null : "jewar")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectArea(selectedAreaId === "jewar" ? null : "jewar");
                }
              }}
            >
              <text
                x="334"
                y="50"
                fill="#F6F7F4"
                fontSize="26"
                fontWeight="700"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {formatVisibilityShort(jw.visibilityM)}
              </text>
              <text x="334" y="74" fill="#ACBFCC" fontSize="16">
                {areaName("jewar")}
              </text>
              <g transform="translate(334 88)">
                {renderGlyph(
                  jw,
                  getWaypointColor(jw, assessment.limitingAreaId === "jewar", assessment.decision),
                  56,
                  false,
                )}
                {selectedAreaId === "jewar" && (
                  <rect
                    x="-5"
                    y="-5"
                    width="66"
                    height="66"
                    rx="6"
                    fill="none"
                    stroke="#80BDFF"
                    strokeWidth="2.5"
                  />
                )}
              </g>
            </g>

            {/* Limiting point callout left of Mathura (exact DEPARTURE-BOARD.svg signature) */}
            <text
              x="56"
              y="238"
              fill={isHold ? "#FF6200" : "#80BDFF"}
              fontSize="13"
              fontWeight="600"
              letterSpacing="1.3"
              className="tabular-mono"
            >
              {lang === "hi" ? "सीमित करने वाला स्थान" : "LIMITING POINT"}
            </text>
            <text
              x="54"
              y="300"
              fill="#F6F7F4"
              fontSize="62"
              fontWeight="700"
              letterSpacing="-1.5"
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {formatVisibilityShort(limitingArea.visibilityM)}
            </text>
            <text x="56" y="334" fill="#F6F7F4" fontSize="22" fontWeight="500">
              {areaName(limitingArea.areaId)}
            </text>
            {limitingArea.areaId === "agra" ? (
              <path
                d="M 264 314 L 558 416"
                stroke={isHold ? "#FF6200" : "#0578FF"}
                strokeWidth="2"
                strokeDasharray="6 4"
              />
            ) : (
              <path
                d="M 278 270 H 336"
                stroke={isHold ? "#FF6200" : "#0578FF"}
                strokeWidth="2"
              />
            )}

            {/* Mathura gate waypoint */}
            <g
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${areaName("mathura")}: ${formatVisibilityShort(mt.visibilityM)}`}
              className="cursor-pointer outline-none"
              onClick={() => onSelectArea(selectedAreaId === "mathura" ? null : "mathura")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectArea(selectedAreaId === "mathura" ? null : "mathura");
                }
              }}
            >
              {limitingArea.areaId !== "mathura" && (
                <>
                  <text
                    x="456"
                    y="258"
                    fill="#F6F7F4"
                    fontSize="20"
                    fontWeight="700"
                    style={{ fontVariantNumeric: "tabular-nums" }}
                  >
                    {formatVisibilityShort(mt.visibilityM)}
                  </text>
                  <text x="456" y="280" fill="#ACBFCC" fontSize="15">
                    {areaName("mathura")}
                  </text>
                </>
              )}
              <g transform="translate(394 270)">
                {/* Target corner brackets around Mathura gate */}
                <path
                  d="M -50 -50 h 18 m -18 0 v 18 m 82 -18 h 18 v 18 m 0 64 v 18 h -18 m -64 0 h -18 v -18"
                  stroke={isHold ? "#FF6200" : "#0578FF"}
                  strokeWidth="2"
                  fill="none"
                />
                <g transform="translate(-41 -41)">
                  {renderGlyph(
                    mt,
                    getWaypointColor(mt, assessment.limitingAreaId === "mathura", assessment.decision),
                    82,
                    isHold && (mt.visibilityM === null || mt.visibilityM < 1000),
                  )}
                </g>
                {selectedAreaId === "mathura" && (
                  <rect
                    x="-54"
                    y="-54"
                    width="108"
                    height="108"
                    rx="6"
                    fill="none"
                    stroke="#80BDFF"
                    strokeWidth="2.5"
                  />
                )}
              </g>
            </g>

            {/* Agra */}
            <g
              role="button"
              tabIndex={0}
              aria-label={`Inspect ${areaName("agra")}: ${formatVisibilityShort(ag.visibilityM)}`}
              className="cursor-pointer outline-none"
              onClick={() => onSelectArea(selectedAreaId === "agra" ? null : "agra")}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectArea(selectedAreaId === "agra" ? null : "agra");
                }
              }}
            >
              <g transform="translate(574 392)">
                {renderGlyph(
                  ag,
                  getWaypointColor(ag, assessment.limitingAreaId === "agra", assessment.decision),
                  56,
                  false,
                )}
                {selectedAreaId === "agra" && (
                  <rect
                    x="-5"
                    y="-5"
                    width="66"
                    height="66"
                    rx="6"
                    fill="none"
                    stroke="#80BDFF"
                    strokeWidth="2.5"
                  />
                )}
              </g>
              <text
                x="642"
                y="416"
                fill="#F6F7F4"
                fontSize="22"
                fontWeight="700"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {formatVisibilityShort(ag.visibilityM)}
              </text>
              <text x="642" y="440" fill="#ACBFCC" fontSize="17">
                {areaName("agra")}
              </text>
            </g>
          </svg>
        </div>
      </div>

      {/* Mobile vertical 4-stop list (320px - 767px: compact, right-aligned tabular numbers, zero sideways scroll) */}
      <div className="flex flex-col gap-2 md:hidden">
        {isHindsight && (
          <div className="rounded border border-[#0578FF]/60 bg-[#0578FF]/12 px-3 py-2 text-xs text-[#80BDFF]">
            <span className="tabular-mono font-semibold uppercase">
              {hindsightStep === "1230"
                ? "LATER RECHECK EVIDENCE · 12:30 IST (separate from 04:30 dispatch)"
                : `ARCHIVE HINDSIGHT · ${slice.sliceIstTimeLabel} (separate from 04:30 dispatch)`}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between text-xs text-[#ACBFCC]">
          <span className="tabular-mono uppercase tracking-wider">
            {lang === "hi" ? "4 क्षेत्र अनुमान (क्रमबद्ध)" : "4 Area Model Samples"}
          </span>
          <span className="tabular-mono uppercase">SCHEMATIC</span>
        </div>
        <ol className="flex flex-col divide-y divide-[#33414C] rounded-md border border-[#33414C] bg-[#111820]">
          {slice.areas.map((area) => {
            const isLimiting = area.areaId === assessment.limitingAreaId;
            const color = getWaypointColor(area, isLimiting, assessment.decision);
            const selected = selectedAreaId === area.areaId;
            return (
              <li key={area.areaId}>
                <button
                  type="button"
                  onClick={() => onSelectArea(selected ? null : area.areaId)}
                  aria-expanded={selected}
                  className={cn(
                    "flex min-h-[56px] w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-[#151E28]",
                    selected && "bg-[#151E28]",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {renderGlyph(area, color, 34, isHold && area.areaId === "mathura")}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[#F6F7F4]">
                          {areaName(area.areaId)}
                        </span>
                        {isLimiting && (
                          <span
                            className="tabular-mono rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
                            style={{
                              backgroundColor: isHold ? "#FF6200" : "#182430",
                              color: isHold ? "#0B1015" : "#80BDFF",
                            }}
                          >
                            {lang === "hi" ? "न्यूनतम" : "LIMITING"}
                          </span>
                        )}
                      </div>
                      <span className="tabular-mono text-[11px] text-[#ACBFCC]">
                        {area.offsetKm !== null ? `${area.offsetKm.toFixed(2)} km grid offset` : area.status}
                      </span>
                    </div>
                  </div>
                  <span className="tabular-mono shrink-0 text-base font-bold text-[#F6F7F4]">
                    {formatVisibilityShort(area.visibilityM)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Selected Waypoint Inspector (inline on the same baseline - no modal needed) */}
      {selectedArea && selectedEval && (
        <div
          role="region"
          aria-label={`Details for ${selectedArea.areaName}`}
          className="mt-3 rounded-md border border-[#33414C] bg-[#111820] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#F6F7F4]">
                {areaName(selectedArea.areaId)} ·{" "}
                <span className="tabular-mono text-[#FF6200]">
                  {formatVisibilityShort(selectedArea.visibilityM)}
                </span>
              </h3>
              <p className="mt-0.5 text-xs text-[#ACBFCC]">
                {selectedArea.offsetKm !== null
                  ? `Returned grid point (${selectedArea.returnedLat?.toFixed(4)}, ${selectedArea.returnedLon?.toFixed(4)}) is ${selectedArea.offsetKm.toFixed(2)} km from the ${selectedArea.areaName} reference point.`
                  : selectedArea.issues.join(" · ")}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectArea(null)}
              className="tabular-mono min-h-[36px] rounded border border-[#33414C] px-2.5 text-xs text-[#ACBFCC] hover:border-[#80BDFF] hover:text-[#F6F7F4]"
            >
              {lang === "hi" ? "बंद करें" : "Close"}
            </button>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
            <div>
              <dt className="tabular-mono text-[11px] uppercase text-[#ACBFCC]">T / Td</dt>
              <dd className="tabular-mono mt-0.5 font-semibold text-[#F6F7F4]">
                {selectedArea.temperatureC !== null && selectedArea.dewPointC !== null
                  ? `${selectedArea.temperatureC.toFixed(1)}°C / ${selectedArea.dewPointC.toFixed(1)}°C`
                  : "-"}
              </dd>
            </div>
            <div>
              <dt className="tabular-mono text-[11px] uppercase text-[#ACBFCC]">Spread (T−Td)</dt>
              <dd className="tabular-mono mt-0.5 font-semibold text-[#F6F7F4]">
                {selectedArea.spreadTenthsC !== null
                  ? `${(selectedArea.spreadTenthsC / 10).toFixed(1)}°C`
                  : "-"}
              </dd>
            </div>
            <div>
              <dt className="tabular-mono text-[11px] uppercase text-[#ACBFCC]">RH / Wind 10m</dt>
              <dd className="tabular-mono mt-0.5 font-semibold text-[#F6F7F4]">
                {selectedArea.relativeHumidityPct !== null && selectedArea.windSpeedMs !== null
                  ? `${selectedArea.relativeHumidityPct}% · ${selectedArea.windSpeedMs.toFixed(2)} m/s`
                  : "-"}
              </dd>
            </div>
            <div>
              <dt className="tabular-mono text-[11px] uppercase text-[#ACBFCC]">Rule Reason</dt>
              <dd className="tabular-mono mt-0.5 font-semibold text-[#80BDFF]">
                {selectedEval.reasons[0] ?? "ALL_AREAS_PASS"}
              </dd>
            </div>
          </dl>

          {assessment.meanVisibilityM !== null && (
            <p className="mt-3 border-t border-[#33414C] pt-2.5 text-xs text-[#ACBFCC]">
              {lang === "hi"
                ? `चार-स्थान औसत ${assessment.meanVisibilityM.toLocaleString("en-IN")} m है, लेकिन सबसे कम मान ${formatVisibilityShort(assessment.limitingVisibilityM)} (${areaName(assessment.limitingAreaId)}) है।`
                : `4-point arithmetic mean is ${assessment.meanVisibilityM.toLocaleString("en-IN")} m, hiding the ${formatVisibilityShort(assessment.limitingVisibilityM)} limiting estimate near ${assessment.limitingAreaName}.`}
              {selectedEval.moistureCaution &&
                " Signals disagree: 04:00-09:00 moisture + light-wind caution applies even with high modeled visibility."}
            </p>
          )}
        </div>
      )}

      {/* Route footer links matching DEPARTURE-BOARD.svg bottom of right column */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-5">
          <button
            type="button"
            onClick={() =>
              onSelectArea(
                selectedAreaId === assessment.limitingAreaId ? null : assessment.limitingAreaId,
              )
            }
            className="min-h-[44px] text-[15px] font-medium text-[#80BDFF] underline-offset-4 hover:underline"
          >
            {lang === "hi"
              ? `${areaName(assessment.limitingAreaId)} क्यों?`
              : `Why ${assessment.limitingAreaName}?`}
          </button>

          {mode === "replay" && (
            <button
              type="button"
              onClick={() => onStepHindsight(nextHindsightStep)}
              className="min-h-[44px] text-[15px] font-medium text-[#80BDFF] underline-offset-4 hover:underline"
            >
              {hindsightStep === "0430"
                ? lang === "hi"
                  ? "आगे क्या हुआ देखें (09:30 IST) →"
                  : "See what happened next →"
                : hindsightStep === "0930"
                  ? lang === "hi"
                    ? "11:30-12:30 सुधार जोड़ी देखें →"
                    : "Next: 11:30-12:30 recovery pair →"
                  : lang === "hi"
                    ? "← 04:30 IST डिस्पैच आधार पर लौटें"
                    : "← Return to 04:30 IST dispatch slice"}
            </button>
          )}
        </div>

        <span className="tabular-mono hidden text-xs tracking-wider text-[#ACBFCC] md:inline">
          SCHEMATIC · ORDINAL
        </span>
      </div>
    </section>
  );
}
