/* Inline SVG illustrations (no external images, so the strict CSP stays unchanged). */

export function AirScene({ className }) {
  return (
    <svg viewBox="0 0 480 320" className={className} role="img" aria-label="A calm city skyline under clean, flowing air">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e0f7f1" /><stop offset="1" stopColor="#f3fbff" /></linearGradient>
        <linearGradient id="sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fde68a" /><stop offset="1" stopColor="#fbbf24" /></linearGradient>
        <linearGradient id="bldA" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5fc9ad" /><stop offset="1" stopColor="#17a384" /></linearGradient>
        <linearGradient id="bldB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a7e3d3" /><stop offset="1" stopColor="#6fcfb6" /></linearGradient>
        <linearGradient id="bldC" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#bae6fd" /><stop offset="1" stopColor="#7dd3fc" /></linearGradient>
        <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c7efe2" /><stop offset="1" stopColor="#e9f8f2" /></linearGradient>
      </defs>
      <rect width="480" height="320" rx="28" fill="url(#sky)" />
      <circle cx="372" cy="78" r="34" fill="url(#sun)" opacity="0.9" />
      <circle cx="372" cy="78" r="52" fill="#fde68a" opacity="0.18" />
      <g fill="none" strokeLinecap="round">
        <path d="M30 96c40-18 80 18 120 0s80-18 120 0" stroke="#17a384" strokeOpacity="0.35" strokeWidth="4" />
        <path d="M70 126c36-14 72 14 108 0s72-14 108 0" stroke="#38bdf8" strokeOpacity="0.35" strokeWidth="4" />
        <path d="M250 150c30-12 60 12 90 0s60-12 90 0" stroke="#17a384" strokeOpacity="0.25" strokeWidth="4" />
      </g>
      <path d="M0 250c80-34 160-34 240-10s160 26 240-6v86H0z" fill="url(#hill)" />
      <g>
        <rect x="70" y="170" width="44" height="100" rx="6" fill="url(#bldB)" />
        <rect x="118" y="140" width="52" height="130" rx="6" fill="url(#bldA)" />
        <rect x="176" y="186" width="40" height="84" rx="6" fill="url(#bldC)" />
        <rect x="222" y="120" width="46" height="150" rx="6" fill="url(#bldB)" />
        <rect x="274" y="160" width="58" height="110" rx="6" fill="url(#bldA)" />
        <rect x="338" y="196" width="40" height="74" rx="6" fill="url(#bldC)" />
        <g fill="#ffffff" opacity="0.7">
          {[0, 1, 2, 3, 4].map((r) => [0, 1].map((c) => <rect key={`a${r}${c}`} x={128 + c * 18} y={154 + r * 20} width="10" height="8" rx="2" />))}
          {[0, 1, 2, 3, 4, 5].map((r) => [0, 1].map((c) => <rect key={`b${r}${c}`} x={232 + c * 16} y={134 + r * 20} width="9" height="8" rx="2" />))}
          {[0, 1, 2, 3].map((r) => [0, 1, 2].map((c) => <rect key={`c${r}${c}`} x={284 + c * 16} y={174 + r * 20} width="9" height="8" rx="2" />))}
        </g>
      </g>
      <g>
        <circle cx="410" cy="236" r="26" fill="#17a384" opacity="0.9" />
        <rect x="407" y="250" width="6" height="26" rx="3" fill="#0c6a5b" />
        <circle cx="44" cy="244" r="20" fill="#3fbf9f" />
        <rect x="41" y="254" width="6" height="22" rx="3" fill="#0c6a5b" />
      </g>
      <rect x="0" y="270" width="480" height="50" rx="0" fill="#e9f8f2" />
      <g transform="translate(290 232)">
        <rect width="150" height="54" rx="14" fill="#ffffff" stroke="#d5f4ea" />
        <circle cx="26" cy="27" r="13" fill="#16a34a" opacity="0.14" />
        <circle cx="26" cy="27" r="6" fill="#16a34a" />
        <text x="46" y="24" fontSize="15" fontWeight="700" fill="#0f1f2a">AQI 32</text>
        <text x="46" y="40" fontSize="10.5" fill="#64748b">Good · great for a walk</text>
      </g>
    </svg>
  );
}

/** Small decorative breeze lines used behind hero cards. */
export function Breeze({ className }) {
  return (
    <svg viewBox="0 0 300 120" className={className} aria-hidden fill="none" strokeLinecap="round">
      <path d="M10 40c40-20 80 20 120 0s80-20 120 0" stroke="currentColor" strokeOpacity="0.25" strokeWidth="5" />
      <path d="M40 75c35-16 70 16 105 0s70-16 105 0" stroke="currentColor" strokeOpacity="0.18" strokeWidth="5" />
      <path d="M90 105c28-12 56 12 84 0s56-12 84 0" stroke="currentColor" strokeOpacity="0.12" strokeWidth="5" />
    </svg>
  );
}
