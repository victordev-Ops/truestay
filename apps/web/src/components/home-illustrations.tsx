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
