import type { SVGProps } from "react";

type IllustrationProps = SVGProps<SVGSVGElement>;

/**
 * Lightweight, brand-native card illustrations.
 *
 * They are drawn with `currentColor` and opacity so each card can tint its own
 * artwork without shipping extra image files. Decorative only: callers should
 * keep the surrounding card copy as the accessible name.
 */

export function BuildingsArt(props: IllustrationProps) {
  return (
    <svg viewBox="0 0 320 230" fill="none" aria-hidden="true" {...props}>
      <rect x="18" y="82" width="74" height="144" rx="7" fill="currentColor" fillOpacity="0.18" />
      <rect x="34" y="100" width="13" height="15" rx="2" fill="currentColor" fillOpacity="0.38" />
      <rect x="63" y="100" width="13" height="15" rx="2" fill="currentColor" fillOpacity="0.38" />
      <rect x="34" y="128" width="13" height="15" rx="2" fill="currentColor" fillOpacity="0.38" />
      <rect x="63" y="128" width="13" height="15" rx="2" fill="currentColor" fillOpacity="0.38" />
      <rect x="44" y="190" width="22" height="36" rx="3" fill="currentColor" fillOpacity="0.28" />

      <path d="M116 226V112l64-46 64 46v114z" fill="currentColor" fillOpacity="0.2" />
      <path
        d="M105 118l75-54 75 54"
        stroke="currentColor"
        strokeOpacity="0.48"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <rect x="151" y="137" width="23" height="23" rx="3" fill="currentColor" fillOpacity="0.38" />
      <rect x="186" y="137" width="23" height="23" rx="3" fill="currentColor" fillOpacity="0.38" />
      <rect x="165" y="182" width="30" height="44" rx="3" fill="currentColor" fillOpacity="0.3" />

      <rect x="238" y="128" width="62" height="98" rx="7" fill="currentColor" fillOpacity="0.14" />
      <rect x="252" y="145" width="12" height="13" rx="2" fill="currentColor" fillOpacity="0.32" />
      <rect x="275" y="145" width="12" height="13" rx="2" fill="currentColor" fillOpacity="0.32" />
      <rect x="252" y="170" width="12" height="13" rx="2" fill="currentColor" fillOpacity="0.32" />

      <rect x="0" y="224" width="320" height="6" rx="3" fill="currentColor" fillOpacity="0.2" />
    </svg>
  );
}

export function ListPropertyArt(props: IllustrationProps) {
  return (
    <svg viewBox="0 0 150 120" fill="none" aria-hidden="true" {...props}>
      <path d="M30 58 66 31l36 27v47a6 6 0 0 1-6 6H36a6 6 0 0 1-6-6z" fill="currentColor" fillOpacity="0.16" />
      <path
        d="M20 60 66 25l46 35"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="46" y="76" width="16" height="14" rx="2" fill="currentColor" fillOpacity="0.36" />
      <rect x="72" y="76" width="16" height="14" rx="2" fill="currentColor" fillOpacity="0.36" />
      <path d="M58 111V92h16v19" fill="currentColor" fillOpacity="0.3" />

      <circle cx="116" cy="32" r="24" fill="currentColor" fillOpacity="0.26" />
      <circle cx="116" cy="32" r="24" stroke="currentColor" strokeOpacity="0.5" strokeWidth="2.5" />
      <path d="M116 22v20M106 32h20" stroke="currentColor" strokeOpacity="0.9" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export function VerifiedPropertyArt(props: IllustrationProps) {
  return (
    <svg viewBox="0 0 150 120" fill="none" aria-hidden="true" {...props}>
      <path
        d="M75 14 120 31v30c0 27-18 44-45 55-27-11-45-28-45-55V31z"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeOpacity="0.5"
        strokeWidth="3"
      />
      <path
        d="m56 62 13 13 26-29"
        stroke="currentColor"
        strokeOpacity="0.9"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M117 73v29M103 87h28"
        stroke="currentColor"
        strokeOpacity="0.38"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function InteriorArt(props: IllustrationProps) {
  return (
    <svg viewBox="0 0 150 120" fill="none" aria-hidden="true" {...props}>
      <path d="M28 64V53a11 11 0 0 1 11-11h58a11 11 0 0 1 11 11v11" stroke="currentColor" strokeOpacity="0.45" strokeWidth="3.5" />
      <path
        d="M20 66a8 8 0 0 1 8 8v10h80V74a8 8 0 0 1 16 0v21a7 7 0 0 1-7 7H27a7 7 0 0 1-7-7z"
        fill="currentColor"
        fillOpacity="0.18"
      />
      <path d="M42 102v10M102 102v10" stroke="currentColor" strokeOpacity="0.4" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M120 26v37M112 26h16l-4 12h-8z" stroke="currentColor" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="120" cy="22" r="7" fill="currentColor" fillOpacity="0.3" />
      <path d="M32 38v18M28 56h8M32 56v8" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function MovingArt(props: IllustrationProps) {
  return (
    <svg viewBox="0 0 150 120" fill="none" aria-hidden="true" {...props}>
      <rect x="14" y="48" width="56" height="38" rx="6" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeOpacity="0.4" strokeWidth="2.5" />
      <path d="M70 58h30l18 18v10H70z" fill="currentColor" fillOpacity="0.26" />
      <path d="M82 58v18h36" stroke="currentColor" strokeOpacity="0.4" strokeWidth="2.5" />
      <circle cx="41" cy="92" r="9" fill="currentColor" fillOpacity="0.7" />
      <circle cx="103" cy="92" r="9" fill="currentColor" fillOpacity="0.7" />
      <path d="M14 86h10M112 86h18" stroke="currentColor" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />
      <rect x="28" y="26" width="26" height="22" rx="4" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2.5" />
      <path d="M28 36h26M41 26v22" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path d="M118 24v12M112 30h12M128 46v8M124 50h8" stroke="currentColor" strokeOpacity="0.4" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function PaymentsArt(props: IllustrationProps) {
  return (
    <svg viewBox="0 0 180 140" fill="none" aria-hidden="true" {...props}>
      <rect x="57" y="12" width="68" height="116" rx="13" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeOpacity="0.45" strokeWidth="3" />
      <rect x="66" y="28" width="50" height="66" rx="6" fill="currentColor" fillOpacity="0.2" />
      <rect x="66" y="40" width="50" height="16" rx="3" fill="currentColor" fillOpacity="0.42" />
      <path d="m74 72 8 8 16-18" stroke="currentColor" strokeOpacity="0.85" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="83" y="108" width="16" height="5" rx="2.5" fill="currentColor" fillOpacity="0.5" />

      <path
        d="M136 34a36 36 0 0 1 0 44M146 26a47 47 0 0 1 0 60"
        stroke="currentColor"
        strokeOpacity="0.4"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M44 34a36 36 0 0 0 0 44M34 26a47 47 0 0 0 0 60"
        stroke="currentColor"
        strokeOpacity="0.28"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <rect x="18" y="62" width="28" height="20" rx="4" fill="currentColor" fillOpacity="0.2" />
      <path d="M18 68h28" stroke="currentColor" strokeOpacity="0.4" strokeWidth="3" />
      <rect x="134" y="58" width="28" height="20" rx="4" fill="currentColor" fillOpacity="0.2" />
      <path d="M134 64h28" stroke="currentColor" strokeOpacity="0.4" strokeWidth="3" />
    </svg>
  );
}
