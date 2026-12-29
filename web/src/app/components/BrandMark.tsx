/**
 * Original handwritten signature-style BriefReady wordmark.
 * Flowing royal-blue ink stroke with a subtle integrated checkmark tail — no enclosing box.
 */
export function BrandMark() {
  return (
    <svg
      className="brand-wordmark-svg"
      viewBox="0 0 184 42"
      fill="none"
      role="img"
      aria-label="BriefReady"
    >
      <text
        x="2"
        y="27"
        fill="#101828"
        fontFamily="'Caveat', cursive"
        fontSize="33"
        fontWeight="700"
        letterSpacing="-0.5"
      >
        Brief
      </text>
      <text
        x="61"
        y="27"
        fill="#3048D8"
        fontFamily="'Caveat', cursive"
        fontSize="33"
        fontWeight="700"
        letterSpacing="-0.5"
      >
        Ready
      </text>
      {/* Continuous flowing ink flourish ending in a subtle checkmark */}
      <path
        d="M5 33.5C36 37.5 84 35.5 128 32C139 31.1 146 31.8 151.5 34.8L157 38L174 21"
        stroke="#3048D8"
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
