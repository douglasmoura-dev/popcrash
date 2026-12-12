// Logos oficiais do PopCrash (brand kit em public/brand).
export function Logo({ height = 44 }: { height?: number }) {
  return (
    <img
      src="/brand/logo-header.png"
      alt="PopCrash"
      width={Math.round((height * 520) / 176)}
      height={height}
      className="logo"
    />
  );
}

export function LogoMono({ height = 40 }: { height?: number }) {
  return (
    <img
      src="/brand/logo-mono-sm.png"
      alt="PopCrash"
      width={Math.round((height * 400) / 143)}
      height={height}
      className="logo"
    />
  );
}
