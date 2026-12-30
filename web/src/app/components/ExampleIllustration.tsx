import type { CSSProperties } from 'react';
import type { ExampleId } from '../data/exampleLibrary';

/**
 * One exact, meaningful phrase highlighted inside each example's original
 * English client request. Never modifies or paraphrases the source message.
 */
export const EXAMPLE_HIGHLIGHT_PHRASE: Readonly<Partial<Record<ExampleId, string>>> = {
  bakery: 'daily menu',
  clothing: 'around 25 items',
  portfolio: 'six project case studies',
  restaurant: 'fast mobile-friendly menu page',
  photography: 'booking inquiry page',
  travel: 'four itineraries',
  appointment: 'appointment request form',
  conflicting: 'sign in to check their order status',
};

function d(ms: number): CSSProperties {
  return { '--ink-delay': `${ms}ms` } as CSSProperties;
}

function dd(delayMs: number, durMs: number): CSSProperties {
  return { '--ink-delay': `${delayMs}ms`, '--ink-dur': `${durMs}ms` } as CSSProperties;
}

interface ExampleIllustrationProps {
  readonly id: ExampleId;
  readonly drawKey?: number;
  readonly state: 'pending' | 'draw' | 'settled';
}

function BakerySvg() {
  return (
    <>
      {/* Signboard */}
      <rect className="ex2-stroke" pathLength={1} x="46" y="18" width="148" height="22" rx="1.5" style={dd(0, 420)} />
      <path className="ex2-stroke" pathLength={1} d="M96 29h14M130 29h14" style={dd(180, 260)} />
      <path className="ex2-stroke" pathLength={1} d="M120 22.5l8 6.5-8 6.5-8-6.5z" style={dd(220, 320)} />

      {/* Sloped striped awning */}
      <path className="ex2-stroke" pathLength={1} d="M46 40L28 74h184l-18-34" style={dd(140, 480)} />
      <path className="ex2-stroke" pathLength={1} d="M62 40L48 74M80 40L70 74M98 40L92 74M120 40v34M142 40l6 34M160 40l10 34M178 40l14 34" style={dd(340, 460)} />
      {/* Scalloped awning valence */}
      <path
        className="ex2-stroke"
        pathLength={1}
        d="M28 74c0 9 18 9 18 0c0 9 18 9 18 0c0 9 18 9 18 0c0 9 19 9 19 0c0 9 19 9 19 0c0 9 19 9 19 0c0 9 18 9 18 0c0 9 18 9 18 0c0 9 19 9 19 0"
        style={dd(460, 520)}
      />

      {/* Storefront walls */}
      <path className="ex2-stroke" pathLength={1} d="M40 81v65h160V81" style={dd(260, 480)} />

      {/* Left display window + bread loaves */}
      <rect className="ex2-stroke" pathLength={1} x="58" y="96" width="76" height="36" rx="1.5" style={dd(480, 400)} />
      <path className="ex2-stroke" pathLength={1} d="M58 122h76" style={dd(600, 260)} />
      <path className="ex2-stroke" pathLength={1} d="M68 122c0-13 56-13 56 0" style={dd(660, 380)} />
      <path className="ex2-stroke" pathLength={1} d="M84 114l4 6M96 112v8M108 114l-4 6" style={dd(780, 260)} />

      {/* Right doorway */}
      <rect className="ex2-stroke" pathLength={1} x="148" y="90" width="38" height="56" rx="1" style={dd(520, 400)} />
      <rect className="ex2-stroke" pathLength={1} x="155" y="97" width="24" height="22" rx="1" style={dd(660, 320)} />
      <path className="ex2-stroke" pathLength={1} d="M155 129h6" style={dd(760, 220)} />

      {/* Small potted plant on the left */}
      <path className="ex2-stroke" pathLength={1} d="M18 130h16l-3 16h-10l-3-16z" style={dd(700, 340)} />
      <path className="ex2-stroke" pathLength={1} d="M26 130v-18" style={dd(760, 260)} />
      <path className="ex2-stroke" pathLength={1} d="M26 122c-10-4-11-16-2-18 4 5 4 12 2 18z" style={dd(800, 320)} />
      <path className="ex2-stroke" pathLength={1} d="M26 118c9-4 11-15 3-17-4 5-4 11-3 17z" style={dd(840, 320)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M16 150c66-2 132-2 198 0" style={dd(1000, 340)} />
    </>
  );
}

function ClothingSvg() {
  return (
    <>
      {/* Clothing rack frame */}
      <path className="ex2-stroke" pathLength={1} d="M44 34h152" style={dd(0, 400)} />
      <path className="ex2-stroke" pathLength={1} d="M52 34L44 142M188 34l8 108" style={dd(160, 480)} />
      <path className="ex2-stroke" pathLength={1} d="M36 142h22M182 142h22" style={dd(340, 300)} />
      <path className="ex2-stroke" pathLength={1} d="M48 124h144" style={dd(380, 380)} />

      {/* Left hanger & blazer/jacket */}
      <path className="ex2-stroke" pathLength={1} d="M78 34v8m0 0c0-3 4-4 4-1m-4 1l-12 10m12-10l12 10" style={dd(280, 340)} />
      <path
        className="ex2-stroke"
        pathLength={1}
        d="M64 52l-10 10 6 38 6-1v-22m24-25l10 10-6 38-6-1v-22M66 52h24v54H66z"
        style={dd(420, 560)}
      />
      <path className="ex2-stroke" pathLength={1} d="M78 52v54M72 52l6 12 6-12" style={dd(640, 320)} />

      {/* Center hanger & flowing dress */}
      <path className="ex2-stroke" pathLength={1} d="M120 34v8m0 0l-11 9m11-9l11 9" style={dd(360, 300)} />
      <path
        className="ex2-stroke"
        pathLength={1}
        d="M111 51h18l3 24 12 41H96l12-41 3-24z"
        style={dd(500, 540)}
      />
      <path className="ex2-stroke" pathLength={1} d="M108 75h24" style={dd(740, 220)} />

      {/* Right hanger & tee/shirt */}
      <path className="ex2-stroke" pathLength={1} d="M162 34v8m0 0l-11 9m11-9l11 9" style={dd(440, 300)} />
      <path
        className="ex2-stroke"
        pathLength={1}
        d="M150 51h24l10 10-7 10-4-4v33h-22V67l-4 4-7-10 10-10z"
        style={dd(560, 520)}
      />
      <path className="ex2-stroke" pathLength={1} d="M156 51c2 5 10 5 12 0" style={dd(780, 240)} />

      {/* Shoe / folded box on lower shelf */}
      <rect className="ex2-stroke" pathLength={1} x="82" y="130" width="38" height="12" rx="1.5" style={dd(760, 300)} />
      <path className="ex2-stroke" pathLength={1} d="M138 142c4-11 10-11 14-5h14c4 0 6 2 6 5h-34z" style={dd(820, 320)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M26 149c62-1.5 126-1.5 188 0.5" style={dd(1020, 340)} />
    </>
  );
}

function PortfolioSvg() {
  return (
    <>
      {/* Main architectural pitched-roof studio pavilion */}
      <path className="ex2-stroke" pathLength={1} d="M48 80l56-34 86 24-56 36-86-26z" style={dd(0, 560)} />
      <path className="ex2-stroke" pathLength={1} d="M48 80v64h86v-38" style={dd(220, 440)} />
      <path className="ex2-stroke" pathLength={1} d="M134 106v38h56V70" style={dd(340, 420)} />

      {/* Skylight turret & side chimney */}
      <path className="ex2-stroke" pathLength={1} d="M68 68V42l22-12 22 10v16" style={dd(300, 440)} />
      <path className="ex2-stroke" pathLength={1} d="M90 30v26" style={dd(460, 240)} />
      <path className="ex2-stroke" pathLength={1} d="M128 56V32l24-8v40" style={dd(420, 380)} />

      {/* Left glass studio panes */}
      <path className="ex2-stroke" pathLength={1} d="M60 144v-46l62 18v28" style={dd(520, 440)} />
      <path className="ex2-stroke" pathLength={1} d="M80 104v40M101 110v34" style={dd(660, 340)} />

      {/* Right wide window facade */}
      <path className="ex2-stroke" pathLength={1} d="M142 144v-30l40-26v56" style={dd(560, 420)} />
      <path className="ex2-stroke" pathLength={1} d="M142 126l40-24M162 101v43" style={dd(700, 340)} />

      {/* Front patio steps */}
      <path className="ex2-stroke" pathLength={1} d="M96 144l-14 14h62l-10-14" style={dd(760, 340)} />
      <path className="ex2-stroke" pathLength={1} d="M40 144h160" style={dd(640, 300)} />

      {/* Flanking studio saplings/trees */}
      <path className="ex2-stroke" pathLength={1} d="M26 144V98" style={dd(720, 280)} />
      <path className="ex2-stroke" pathLength={1} d="M26 106c-12-8-14-34-2-42 12 8 14 34 2 42z" style={dd(780, 360)} />
      <path className="ex2-stroke" pathLength={1} d="M208 144v-38" style={dd(760, 280)} />
      <path className="ex2-stroke" pathLength={1} d="M208 112c-10-8-11-28-1-35 11 7 12 27 1 35z" style={dd(820, 360)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M22 149c64-1.5 130-1.5 196 0.5" style={dd(1020, 340)} />
    </>
  );
}

function RestaurantSvg() {
  return (
    <>
      {/* Bistro facade */}
      <rect className="ex2-stroke" pathLength={1} x="46" y="34" width="148" height="110" rx="1.5" style={dd(0, 500)} />
      {/* Awning band */}
      <path className="ex2-stroke" pathLength={1} d="M36 60L46 34h148l10 26H36z" style={dd(180, 440)} />
      <path className="ex2-stroke" pathLength={1} d="M68 34l-5 26M94 34l-2 26M120 34v26M146 34l2 26M172 34l5 26" style={dd(360, 400)} />
      <path className="ex2-stroke" pathLength={1} d="M36 60c0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0 0 7 14 7 14 0" style={dd(460, 480)} />

      {/* Arched doorway */}
      <path className="ex2-stroke" pathLength={1} d="M66 144v-44a16 16 0 0 1 32 0v44" style={dd(480, 420)} />
      <path className="ex2-stroke" pathLength={1} d="M74 118h16M88 126h2" style={dd(680, 220)} />

      {/* Serving window with menu sign */}
      <rect className="ex2-stroke" pathLength={1} x="114" y="84" width="60" height="32" rx="1.5" style={dd(540, 380)} />
      <path className="ex2-stroke" pathLength={1} d="M124 94h22M124 102h40M124 109h18" style={dd(680, 320)} />

      {/* Sidewalk outdoor table + cloche + two chairs */}
      <path className="ex2-stroke" pathLength={1} d="M128 126h44M150 126v18M138 144h24" style={dd(700, 340)} />
      <path className="ex2-stroke" pathLength={1} d="M140 126a10 10 0 0 1 20 0M150 113v3" style={dd(800, 280)} />
      <path className="ex2-stroke" pathLength={1} d="M112 118v26M112 132h12v12" style={dd(760, 300)} />
      <path className="ex2-stroke" pathLength={1} d="M188 118v26M188 132h-12v12" style={dd(800, 300)} />

      {/* A-frame chalkboard menu on left */}
      <path className="ex2-stroke" pathLength={1} d="M22 144l8-28h14l8 28M27 132h18" style={dd(780, 340)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M16 149c68-1.5 138-1.5 206 0.5" style={dd(1020, 340)} />
    </>
  );
}

function PhotographySvg() {
  return (
    <>
      {/* Subtle viewfinder corner brackets */}
      <path className="ex2-stroke" pathLength={1} d="M22 44V26h18M218 44V26h-18M22 126v18h18M218 126v18h-18" style={dd(0, 420)} />

      {/* Camera body */}
      <rect className="ex2-stroke" pathLength={1} x="46" y="54" width="148" height="82" rx="8" style={dd(140, 520)} />

      {/* Viewfinder pentaprism hump */}
      <path className="ex2-stroke" pathLength={1} d="M84 54l10-20h52l10 20" style={dd(320, 380)} />
      <path className="ex2-stroke" pathLength={1} d="M108 34h24v-6h-24z" style={dd(460, 260)} />

      {/* Mode dial & shutter button */}
      <path className="ex2-stroke" pathLength={1} d="M62 54v-8h18v8" style={dd(440, 240)} />
      <path className="ex2-stroke" pathLength={1} d="M162 54v-6h18v6" style={dd(480, 240)} />
      <path className="ex2-stroke" pathLength={1} d="M171 48v-4" style={dd(560, 180)} />

      {/* Camera grip seam + small flash indicator */}
      <path className="ex2-stroke" pathLength={1} d="M72 64v62" style={dd(520, 260)} />
      <rect className="ex2-stroke" pathLength={1} x="164" y="68" width="16" height="9" rx="2" style={dd(580, 260)} />

      {/* Concentric camera lens */}
      <circle className="ex2-stroke" pathLength={1} cx="120" cy="95" r="30" style={dd(460, 480)} />
      <circle className="ex2-stroke" pathLength={1} cx="120" cy="95" r="22" style={dd(600, 420)} />
      <circle className="ex2-stroke" pathLength={1} cx="120" cy="95" r="12" style={dd(720, 360)} />

      {/* Subtle lens glass reflection arc */}
      <path className="ex2-stroke" pathLength={1} d="M111 86a12 12 0 0 1 11-4" style={dd(860, 240)} />
      <path className="ex2-stroke" pathLength={1} d="M103 108c4 4 10 6 16 6" style={dd(900, 240)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M40 148c54-1.5 108-1.5 160 0.5" style={dd(1020, 340)} />
    </>
  );
}

function TravelSvg() {
  return (
    <>
      <defs>
        <mask id="ex2-flight-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="240" height="162">
          <path
            className="ex2-stroke ex2-mask-stroke"
            pathLength={1}
            d="M52 124c28 16 66 10 92-18s28-46 5-50c-16-3-22 10-12 20"
            style={{ ...dd(200, 620), stroke: '#FFFFFF', strokeWidth: 6 }}
          />
        </mask>
      </defs>

      {/* Origin map pin */}
      <path className="ex2-stroke" pathLength={1} d="M36 124c-9-11-12-19-12-25a12 12 0 1 1 24 0c0 6-3 14-12 25z" style={dd(0, 460)} />
      <circle className="ex2-stroke" pathLength={1} cx="36" cy="99" r="4.5" style={dd(220, 240)} />

      {/* Curved dashed flight path progressively revealed by SVG mask */}
      <path
        className="ex2-flight-dashes"
        pathLength={1}
        mask="url(#ex2-flight-mask)"
        d="M52 124c28 16 66 10 92-18s28-46 5-50c-16-3-22 10-12 20"
      />

      {/* Detailed editorial aeroplane angled upward right */}
      <path
        className="ex2-stroke"
        pathLength={1}
        d="M114 78l82-46c7-4 14-1 11 5l-24 14 14 48-11 6-26-41-30 17-3 17-9 5-6-21-20-6 9-5 15 3z"
        style={dd(420, 620)}
      />
      {/* Upper wing */}
      <path className="ex2-stroke" pathLength={1} d="M138 64l-26-26 11-6 40 20" style={dd(680, 380)} />
      {/* Tail fin accent */}
      <path className="ex2-stroke" pathLength={1} d="M110 74l-14-11 7-4 15 8" style={dd(780, 280)} />
      {/* Tiny fuselage windows */}
      <path className="ex2-stroke" pathLength={1} d="M150 61l3-1.5M162 54l3-1.5M174 47l3-1.5M186 40l3-1.5" style={dd(840, 260)} />

      {/* Light horizon cloud wisps */}
      <path className="ex2-stroke" pathLength={1} d="M68 48h28c6 0 9-5 4-9-2-6-12-8-18-3-6-2-12 2-12 8" style={dd(600, 360)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M20 148c64-1.5 130-1.5 196 0.5" style={dd(1020, 340)} />
    </>
  );
}

function AppointmentSvg() {
  return (
    <>
      {/* Outer calendar sheet */}
      <rect className="ex2-stroke" pathLength={1} x="46" y="34" width="136" height="110" rx="6" style={dd(0, 500)} />
      <path className="ex2-stroke" pathLength={1} d="M46 62h136" style={dd(220, 320)} />

      {/* Binding rings */}
      <path className="ex2-stroke" pathLength={1} d="M78 22v22M114 22v22M150 22v22" style={dd(180, 300)} />

      {/* Weekday / date grid cells */}
      <rect className="ex2-stroke" pathLength={1} x="62" y="76" width="18" height="15" rx="2" style={dd(360, 240)} />
      <rect className="ex2-stroke" pathLength={1} x="90" y="76" width="18" height="15" rx="2" style={dd(400, 240)} />
      <rect className="ex2-stroke" pathLength={1} x="118" y="76" width="18" height="15" rx="2" style={dd(440, 240)} />
      <rect className="ex2-stroke" pathLength={1} x="146" y="76" width="18" height="15" rx="2" style={dd(480, 240)} />

      <rect className="ex2-stroke" pathLength={1} x="62" y="102" width="18" height="15" rx="2" style={dd(520, 240)} />
      <rect className="ex2-stroke" pathLength={1} x="90" y="102" width="18" height="15" rx="2" style={dd(560, 240)} />
      <rect className="ex2-stroke" pathLength={1} x="118" y="102" width="18" height="15" rx="2" style={dd(600, 240)} />

      {/* Checkmark badge overlapping bottom right */}
      <circle className="ex2-stroke ex2-fill-white" pathLength={1} cx="176" cy="118" r="26" style={dd(620, 420)} />
      <path className="ex2-stroke" pathLength={1} d="M164 118l8 9 16-18" style={dd(820, 340)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M38 149c56-1.5 112-1.5 166 0.5" style={dd(1020, 340)} />
    </>
  );
}

function ConflictingSvg() {
  return (
    <>
      {/* Back tilted document sheet */}
      <g transform="rotate(-7 94 84)">
        <rect className="ex2-stroke" pathLength={1} x="46" y="28" width="84" height="106" rx="4" style={dd(0, 480)} />
        <path className="ex2-stroke" pathLength={1} d="M62 50h46M62 66h36M62 82h42M62 98h28" style={dd(260, 420)} />
      </g>

      {/* Front tilted document sheet */}
      <g transform="rotate(6 146 88)">
        <rect className="ex2-stroke ex2-fill-white" pathLength={1} x="108" y="34" width="84" height="106" rx="4" style={dd(220, 500)} />
        <path className="ex2-stroke" pathLength={1} d="M124 58h48M124 74h38M124 90h46M124 106h30" style={dd(460, 420)} />
      </g>

      {/* Center conflict badge with opposing arrows */}
      <circle className="ex2-stroke ex2-fill-white" pathLength={1} cx="120" cy="88" r="24" style={dd(560, 400)} />
      <path className="ex2-stroke" pathLength={1} d="M106 82h26M125 75l7 7-7 7" style={dd(760, 280)} />
      <path className="ex2-stroke" pathLength={1} d="M134 95h-26M115 88l-7 7 7 7" style={dd(840, 280)} />

      {/* Small exclamation/tension tick top */}
      <path className="ex2-stroke" pathLength={1} d="M118 22l2-8M132 24l6-6" style={dd(900, 240)} />

      {/* Subtle yellow hand-drawn ground underline */}
      <path className="ex2-ground" pathLength={1} d="M32 149c60-1.5 120-1.5 178 0.5" style={dd(1020, 340)} />
    </>
  );
}

export function ExampleIllustration({ id, drawKey = 0, state }: ExampleIllustrationProps) {
  return (
    <svg
      key={`${id}-${drawKey}`}
      className="ex2-illus-svg"
      data-anim={state}
      viewBox="0 0 240 162"
      fill="none"
      aria-hidden="true"
      focusable="false"
      style={d(0)}
    >
      {id === 'bakery' && <BakerySvg />}
      {id === 'clothing' && <ClothingSvg />}
      {id === 'portfolio' && <PortfolioSvg />}
      {id === 'restaurant' && <RestaurantSvg />}
      {id === 'photography' && <PhotographySvg />}
      {id === 'travel' && <TravelSvg />}
      {id === 'appointment' && <AppointmentSvg />}
      {id === 'conflicting' && <ConflictingSvg />}
    </svg>
  );
}
