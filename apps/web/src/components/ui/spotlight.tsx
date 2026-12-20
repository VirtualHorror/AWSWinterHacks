import { cn } from "@/lib/utils";

type SpotlightProps = {
  className?: string;
  fill?: string;
};

/**
 * Bounded Aceternity Spotlight: single 600ms sweep on scenario change,
 * clipped to the route diagram container. Decorative only (aria-hidden).
 */
export const Spotlight = ({ className, fill = "#FF6200" }: SpotlightProps) => {
  return (
    <svg
      aria-hidden="true"
      className={cn(
        "animate-spotlight pointer-events-none absolute z-[1] h-[145%] w-[120%] opacity-0",
        className,
      )}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 3787 2842"
      fill="none"
    >
      <g filter="url(#kg-spotlight-filter)">
        <ellipse
          cx="2040"
          cy="1180"
          rx="1450"
          ry="240"
          transform="rotate(-24 2040 1180)"
          fill={fill}
          fillOpacity="0.16"
        />
      </g>
      <defs>
        <filter
          id="kg-spotlight-filter"
          x="0.86"
          y="0.84"
          width="3785.16"
          height="2840.26"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape" />
          <feGaussianBlur stdDeviation="145" result="kg-spotlight-blur" />
        </filter>
      </defs>
    </svg>
  );
};
