import { useId } from 'react'

export function ArchedTitle({ text = 'OUR MENU' }: { text?: string }) {
  const pathId = useId()
  return (
    <svg
      className="arched-title-svg"
      viewBox="0 0 420 92"
      role="img"
      aria-label={text}
    >
      <defs>
        <path id={pathId} d="M 26 78 Q 210 24 394 78" />
      </defs>
      <text className="arched-title-text" textAnchor="middle">
        <textPath href={`#${pathId}`} startOffset="50%">
          {text}
        </textPath>
      </text>
    </svg>
  )
}

export function WavyDivider({ className = '' }: { className?: string }) {
  return (
    <svg
      className={`wavy-divider ${className}`.trim()}
      viewBox="0 0 180 22"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 12 C 18 2, 30 2, 42 12 C 54 22, 66 22, 78 12 C 90 2, 102 2, 114 12 C 126 22, 138 22, 150 12 C 160 4, 168 4, 174 11"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function TakeawayCupSketch({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 110 150"
      fill="none"
      aria-hidden="true"
    >
      {/* Gentle steam */}
      <path
        d="M52 24 C48 16, 56 12, 53 6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M65 26 C62 19, 69 16, 66 10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <g transform="rotate(11 55 86)">
        {/* Lid */}
        <path
          d="M24 44 L88 44 L84 34 L28 34 Z"
          fill="currentColor"
          fillOpacity="0.9"
        />
        <rect x="20" y="44" width="72" height="7" rx="3" fill="currentColor" />
        {/* Cup body */}
        <path
          d="M27 51 L35 134 C35.5 137 38 139 42 139 L70 139 C74 139 76.5 137 77 134 L85 51"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Sleeve bands */}
        <path d="M30 74 L82 74" stroke="currentColor" strokeWidth="2.2" />
        <path d="M33 108 L79 108" stroke="currentColor" strokeWidth="2.2" />
        {/* Smiling eyes on sleeve */}
        <path d="M47 89 C47 93, 51 93, 51 89" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M61 89 C61 93, 65 93, 65 89" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M53 97 Q56 100 59 97" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    </svg>
  )
}

export function CoffeeBeanFriendSketch({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 130 140"
      fill="none"
      aria-hidden="true"
    >
      {/* Steam from small cup */}
      <path
        d="M28 50 C23 44, 31 39, 26 33"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Small cup held in hand */}
      <path
        d="M18 62 L44 62 L41 79 C40 84 35 87 31 87 C26 87 22 84 21 79 Z"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M19 67 C12 67, 12 77, 20 77"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Bean body */}
      <ellipse
        cx="78"
        cy="56"
        rx="30"
        ry="42"
        transform="rotate(-8 78 56)"
        stroke="currentColor"
        strokeWidth="2.4"
      />
      {/* Bean crease */}
      <path
        d="M73 15 C64 40, 86 66, 80 96"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      {/* Happy eyes */}
      <path d="M62 46 C62 52, 67 52, 67 46" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M84 44 C84 50, 89 50, 89 44" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
      {/* Arms */}
      <path d="M51 64 Q45 68 42 70" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M107 52 C118 58, 118 76, 102 82" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      {/* Saucer */}
      <ellipse cx="97" cy="78" rx="14" ry="7" transform="rotate(-14 97 78)" stroke="currentColor" strokeWidth="2" />
      {/* Legs */}
      <path d="M72 97 L77 124 L67 126" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M90 94 L98 121 L88 123" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function BrewingTrioSketch({ className = '' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 280 120"
      fill="none"
      aria-hidden="true"
    >
      {/* 1. Glass Coffee Server */}
      <g>
        <path d="M22 36 L68 36 L64 82 C64 86 60 88 55 88 L35 88 C30 88 26 86 26 82 Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M25 60 L65 60 L64 82 C64 86 60 88 55 88 L35 88 C30 88 26 86 26 82 Z" fill="currentColor" fillOpacity="0.88" />
        <path d="M67 44 L80 44 L77 65 L66 65" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        {/* Smiling eyes */}
        <path d="M35 50 Q37 46 39 50" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        <path d="M47 50 Q49 46 51 50" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        {/* Walking legs */}
        <path d="M36 88 L29 112" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M54 88 L63 112" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </g>

      {/* 2. Gooseneck Kettle */}
      <g>
        <circle cx="144" cy="20" r="4.5" fill="currentColor" />
        <path d="M126 32 Q144 21 162 32 Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M126 32 L162 32 L166 86 C166 89 162 92 144 92 C126 92 122 89 122 86 Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M124 62 L164 62" stroke="currentColor" strokeWidth="1.8" />
        {/* Spout */}
        <path d="M123 70 C110 66, 112 44, 102 34" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        {/* Handle */}
        <path d="M163 40 C176 40, 178 66, 165 72" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        {/* Smiling eyes */}
        <path d="M134 49 Q136 45 138 49" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        <path d="M146 49 Q148 45 150 49" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        {/* Walking legs */}
        <path d="M135 92 L129 112" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M153 92 L161 112" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </g>

      {/* 3. Moka Pot */}
      <g>
        <rect x="223" y="13" width="10" height="6" rx="2" fill="currentColor" />
        <path d="M210 26 L228 19 L246 26 Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M210 26 L246 26 L241 56 L215 56 Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M215 56 L241 56 L249 90 L207 90 Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M228 26 L228 90" stroke="currentColor" strokeWidth="1.6" strokeOpacity="0.6" />
        {/* Handle */}
        <path d="M245 31 C258 31, 258 55, 243 56" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        {/* Smiling eyes */}
        <path d="M218 42 Q220 38 222 42" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M233 42 Q235 38 237 42" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        {/* Walking legs */}
        <path d="M218 90 L212 112" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M238 90 L246 112" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </g>
    </svg>
  )
}
