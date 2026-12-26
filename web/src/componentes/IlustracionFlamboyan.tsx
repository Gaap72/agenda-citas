/** Ilustración ornamental de una copa de flamboyán en flor, hecha en SVG propio. */
export function IlustracionFlamboyan({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 320 130"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* Ramas curvas de la copa */}
      <path
        d="M274 128C268 96 254 78 228 66M250 128C242 98 220 82 184 74M236 102C218 82 194 64 150 58M212 86C184 68 148 56 104 54M172 72C146 60 116 54 78 60"
        stroke="var(--flamboyan-tronco)"
        strokeWidth="2.4"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Follaje fino verde oscuro */}
      <ellipse cx="105" cy="56" rx="44" ry="18" fill="var(--flamboyan-hoja)" opacity="0.22" />
      <ellipse cx="176" cy="52" rx="58" ry="22" fill="var(--flamboyan-hoja)" opacity="0.24" />
      <ellipse cx="242" cy="64" rx="46" ry="20" fill="var(--flamboyan-hoja-clara)" opacity="0.22" />
      <ellipse cx="144" cy="40" rx="34" ry="14" fill="var(--flamboyan-hoja-clara)" opacity="0.26" />

      {/* Hojas estilizadas */}
      <path
        d="M66 58c10-6 20-6 30 0-10 6-20 6-30 0Zm48-18c11-7 22-7 33 0-11 7-22 7-33 0Zm82 2c12-7 24-7 36 0-12 7-24 7-36 0Zm46 18c10-6 20-6 30 0-10 6-20 6-30 0Z"
        fill="var(--flamboyan-hoja)"
        opacity="0.55"
      />

      {/* Racimos de flores rojo-naranja del flamboyán */}
      <g fill="var(--flamboyan-flor-1)">
        <circle cx="92" cy="48" r="8" opacity="0.88" />
        <circle cx="156" cy="34" r="10" opacity="0.9" />
        <circle cx="218" cy="42" r="9.5" opacity="0.88" />
        <circle cx="264" cy="58" r="8" opacity="0.85" />
        <circle cx="128" cy="60" r="7" opacity="0.8" />
      </g>
      <g fill="var(--flamboyan-flor-2)">
        <circle cx="104" cy="42" r="7" opacity="0.92" />
        <circle cx="142" cy="40" r="7.5" opacity="0.9" />
        <circle cx="172" cy="38" r="8.5" opacity="0.92" />
        <circle cx="204" cy="48" r="8" opacity="0.9" />
        <circle cx="234" cy="48" r="7.5" opacity="0.88" />
        <circle cx="250" cy="64" r="6.5" opacity="0.85" />
      </g>
      <g fill="var(--flamboyan-flor-3)">
        <circle cx="96" cy="54" r="4.5" opacity="0.92" />
        <circle cx="164" cy="28" r="5" opacity="0.95" />
        <circle cx="186" cy="44" r="4.5" opacity="0.9" />
        <circle cx="224" cy="36" r="5" opacity="0.92" />
        <circle cx="272" cy="52" r="4.5" opacity="0.9" />
        <circle cx="76" cy="54" r="4" opacity="0.85" />
      </g>
      {/* Pétalos cayendo suavemente */}
      <ellipse cx="118" cy="86" rx="4" ry="2.2" transform="rotate(-24 118 86)" fill="var(--flamboyan-flor-2)" opacity="0.7" />
      <ellipse cx="192" cy="96" rx="3.5" ry="2" transform="rotate(18 192 96)" fill="var(--flamboyan-flor-3)" opacity="0.65" />
      <ellipse cx="62" cy="76" rx="3.2" ry="1.8" transform="rotate(-14 62 76)" fill="var(--flamboyan-flor-1)" opacity="0.55" />
    </svg>
  );
}
