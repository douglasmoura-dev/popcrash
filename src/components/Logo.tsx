// Marca do PopCrash: estrela de impacto (laranja → ciano) + wordmark.
export function BurstMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="pc-burst" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff7a1a" />
          <stop offset="0.5" stopColor="#ffd23f" />
          <stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
      </defs>
      <polygon
        points="32,2 38,20 56,8 46,26 62,32 46,38 56,56 38,44 32,62 26,44 8,56 18,38 2,32 18,26 8,8 26,20"
        fill="url(#pc-burst)"
      />
      <circle cx="32" cy="32" r="9" fill="#0b0b12" />
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <span className="logo" style={{ fontSize: size * 0.72 }}>
      <BurstMark size={size} />
      <span className="logo-word">
        <span className="logo-pop">POP</span>
        <span className="logo-crash">CRASH</span>
      </span>
    </span>
  );
}
