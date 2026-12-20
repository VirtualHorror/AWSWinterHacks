import { motion, useReducedMotion } from "motion/react";

/**
 * Original team-drawn geometric marks on a 120-unit grid inspired by Koto's modular
 * AWS Builder vocabulary. Zero copied/unlicensed bitmap crops.
 */

export function KohraGuardBrandMark({ className = "size-10" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      aria-hidden="true"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="120" height="120" rx="6" fill="#FF6200" />
      <path d="M17 98 L56 22 H73 L39 98 Z" fill="#0B1015" />
      <path d="M64 98 L86 48 L106 98 Z" fill="#0B1015" />
    </svg>
  );
}

/** Waypoint 1 (Greater Noida depot): quarter-arc + corner anchor block */
export function DepotGlyph({ fill = "#0578FF", size = 56 }: { fill?: string; size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <rect width="120" height="120" rx="4" fill={fill} />
      <path d="M22 98 V58 Q22 22 60 22 H98 V45 H60 Q45 45 45 60 V98 Z M60 98 V60 H98 V98 Z" fill="#0B1015" />
    </svg>
  );
}

/** Waypoint 2 (Jewar): twin atmospheric wave band */
export function WaveGlyph({ fill = "#80BDFF", size = 56 }: { fill?: string; size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <rect width="120" height="120" rx="4" fill={fill} />
      <path d="M17 60 Q43 0 75 38 L103 17 V51 Q73 94 47 62 L17 94 Z" fill="#0B1015" />
    </svg>
  );
}

/**
 * Waypoint 3 (Mathura gate): opposed halves that rotate/close once for HOLD,
 * or settle immediately when reduced motion is preferred.
 */
export function GateGlyph({
  fill = "#FF6200",
  closed = true,
  size = 82,
}: {
  fill?: string;
  closed?: boolean;
  size?: number;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <rect width="120" height="120" rx="4" fill={fill} />
      <motion.path
        d="M16 25 Q51 25 51 60 T16 95 Z"
        fill="#0B1015"
        initial={prefersReduced ? false : { x: closed ? -8 : 0 }}
        animate={{ x: closed ? 0 : -10 }}
        transition={{ duration: prefersReduced ? 0 : 0.32, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.path
        d="M104 25 Q69 25 69 60 T104 95 Z"
        fill="#0B1015"
        initial={prefersReduced ? false : { x: closed ? 8 : 0 }}
        animate={{ x: closed ? 0 : 10 }}
        transition={{ duration: prefersReduced ? 0 : 0.32, ease: [0.16, 1, 0.3, 1] }}
      />
    </svg>
  );
}

/** Waypoint 4 (Agra): horizontal fog strata bars */
export function FogBarsGlyph({ fill = "#FF6200", size = 56 }: { fill?: string; size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <rect width="120" height="120" rx="4" fill={fill} />
      <path d="M17 28 H103 V45 H17 Z M34 54 H90 V71 H34 Z M17 80 H103 V97 H17 Z" fill="#0B1015" />
    </svg>
  );
}

/** Missing / unknown coverage tile: hatched pattern + bold question mark */
export function UnknownCoverageGlyph({ size = 56 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} aria-hidden="true">
      <rect width="120" height="120" rx="4" fill="#151E28" stroke="#FF4D8B" strokeWidth="5" />
      <path
        d="M0 30 L30 0 M0 70 L70 0 M0 110 L110 0 M30 120 L120 30 M70 120 L120 70"
        stroke="#FF4D8B"
        strokeOpacity="0.28"
        strokeWidth="4"
      />
      <text
        x="60"
        y="80"
        textAnchor="middle"
        fill="#F6F7F4"
        fontSize="64"
        fontWeight="800"
        fontFamily="IBM Plex Mono, monospace"
      >
        ?
      </text>
    </svg>
  );
}

export interface PipelineTileState {
  id: "weather" | "rules" | "cedar" | "polly" | "sfn" | "nova";
  label: string;
  service: string;
  status: "IDLE" | "ACTIVE" | "PASS" | "DENY" | "FALLBACK" | "UNAVAILABLE" | "REVIEW";
  detail: string;
  latencyLabel?: string;
}

const TILE_ACCENT: Record<PipelineTileState["id"], string> = {
  weather: "#0578FF",
  rules: "#FF6200",
  cedar: "#FF4D8B",
  polly: "#0578FF",
  sfn: "#FF6200",
  nova: "#B052FF",
};

function PipelineTileGlyph({ id, color }: { id: PipelineTileState["id"]; color: string }) {
  switch (id) {
    case "weather":
      return (
        <svg viewBox="0 0 120 120" className="size-9 shrink-0" aria-hidden="true">
          <rect width="120" height="120" rx="4" fill={color} />
          <path d="M20 96 A76 76 0 0 1 96 20 V44 A52 52 0 0 0 44 96 Z" fill="#0B1015" />
          <circle cx="88" cy="88" r="14" fill="#0B1015" />
        </svg>
      );
    case "rules":
      return (
        <svg viewBox="0 0 120 120" className="size-9 shrink-0" aria-hidden="true">
          <rect width="120" height="120" rx="4" fill={color} />
          <rect x="20" y="20" width="32" height="32" fill="#0B1015" />
          <rect x="68" y="20" width="32" height="32" fill="#0B1015" />
          <rect x="20" y="68" width="32" height="32" fill="#0B1015" />
          <rect x="68" y="68" width="32" height="32" fill="#0B1015" />
        </svg>
      );
    case "cedar":
      return (
        <svg viewBox="0 0 120 120" className="size-9 shrink-0" aria-hidden="true">
          <rect width="120" height="120" rx="4" fill={color} />
          <path d="M18 28 Q52 28 52 60 T18 92 Z M102 28 Q68 28 68 60 T102 92 Z" fill="#0B1015" />
        </svg>
      );
    case "polly":
      return (
        <svg viewBox="0 0 120 120" className="size-9 shrink-0" aria-hidden="true">
          <rect width="120" height="120" rx="4" fill={color} />
          <rect x="22" y="44" width="16" height="32" rx="8" fill="#0B1015" />
          <rect x="52" y="22" width="16" height="76" rx="8" fill="#0B1015" />
          <rect x="82" y="38" width="16" height="44" rx="8" fill="#0B1015" />
        </svg>
      );
    case "sfn":
      return (
        <svg viewBox="0 0 120 120" className="size-9 shrink-0" aria-hidden="true">
          <rect width="120" height="120" rx="4" fill={color} />
          <circle cx="34" cy="34" r="14" fill="#0B1015" />
          <circle cx="86" cy="34" r="14" fill="#0B1015" />
          <circle cx="60" cy="86" r="14" fill="#0B1015" />
          <path d="M34 34 H86 L60 86 Z" stroke="#0B1015" strokeWidth="10" fill="none" />
        </svg>
      );
    case "nova":
      return (
        <svg viewBox="0 0 120 120" className="size-9 shrink-0" aria-hidden="true">
          <rect width="120" height="120" rx="4" fill={color} />
          <path d="M60 16 L72 48 L104 60 L72 72 L60 104 L48 72 L16 60 L48 48 Z" fill="#0B1015" />
        </svg>
      );
  }
}

/**
 * Upgrade #3: Compact 6-Tile Koto Live AWS Pipeline Strip tucked cleanly inside
 * the expandable AWS activity drawer — never cluttering the departure-board hero.
 */
export function KotoPipelineStrip({
  tiles,
  environmentLabel,
}: {
  tiles: readonly PipelineTileState[];
  environmentLabel: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="tabular-mono text-xs uppercase tracking-wider text-[#ACBFCC]">
          Data and services
        </span>
        <span className="tabular-mono rounded border border-[#33414C] bg-[#0B1015] px-2 py-0.5 text-xs text-[#ACBFCC]">
          {environmentLabel}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {tiles.map((tile) => {
          const baseColor =
            tile.status === "PASS"
              ? tile.id === "cedar"
                ? "#6EE750"
                : TILE_ACCENT[tile.id]
              : tile.status === "DENY" || tile.status === "UNAVAILABLE" || tile.status === "REVIEW"
                ? "#FF4D8B"
                : tile.status === "FALLBACK"
                  ? "#B052FF"
                  : tile.status === "ACTIVE"
                    ? TILE_ACCENT[tile.id]
                    : "#33414C";

          const statusTextColor =
            tile.status === "PASS"
              ? "#6EE750"
              : tile.status === "DENY" || tile.status === "UNAVAILABLE" || tile.status === "REVIEW"
                ? "#FF4D8B"
                : tile.status === "ACTIVE"
                  ? "#FF6200"
                  : tile.status === "FALLBACK"
                    ? "#B052FF"
                    : "#ACBFCC";

          return (
            <div
              key={tile.id}
              className="flex items-start gap-3 rounded-md border border-[#33414C] bg-[#0B1015] p-3 transition-colors duration-200"
              style={{
                borderColor: tile.status === "IDLE" ? "#33414C" : baseColor,
              }}
            >
              <PipelineTileGlyph id={tile.id} color={baseColor} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-[#F6F7F4]">{tile.label}</span>
                  <span
                    className="tabular-mono shrink-0 text-[11px] font-semibold uppercase"
                    style={{ color: statusTextColor }}
                  >
                    {tile.status}
                  </span>
                </div>
                <p className="text-[11px] text-[#ACBFCC]">{tile.service}</p>
                <p className="mt-1 text-[11px] leading-snug text-[#F6F7F4]/90">{tile.detail}</p>
                {tile.latencyLabel && (
                  <p className="tabular-mono mt-1 text-[10px] text-[#ACBFCC]">{tile.latencyLabel}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
