'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

// Carrossel leve: rolagem horizontal com scroll-snap (funciona sem JS) + setas e pontos.
// autoplay: avança sozinho a cada N ms; pausa com mouse/foco em cima ou se o usuário prefere menos movimento.
export function Carousel({
  children,
  label,
  variant = 'cards',
  autoplay = 0,
}: {
  children: ReactNode[];
  label: string;
  variant?: 'hero' | 'cards';
  autoplay?: number;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = children.length;

  const slideWidth = () => {
    const el = track.current?.firstElementChild as HTMLElement | null;
    return el ? el.offsetWidth + parseFloat(getComputedStyle(track.current!).columnGap || '0') : 1;
  };

  const go = (i: number) => {
    const el = track.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const n = (i + count) % count;
    el.scrollTo({ left: Math.min(n * slideWidth(), max), behavior: 'smooth' });
  };

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setIndex(Math.round(el.scrollLeft / slideWidth()));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!autoplay || paused || count < 2) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => {
      const el = track.current;
      if (!el) return;
      const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      go(atEnd ? 0 : index + 1);
    }, autoplay);
    return () => clearInterval(t);
  }, [autoplay, paused, index, count]);

  if (!count) return null;

  return (
    <div
      className={`carousel carousel-${variant}`}
      role="region"
      aria-roledescription="carrossel"
      aria-label={label}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className="carousel-track" ref={track}>
        {children.map((c, i) => (
          <div className="carousel-slide" key={i} aria-roledescription="slide" aria-label={`${i + 1} de ${count}`}>
            {c}
          </div>
        ))}
      </div>
      {count > 1 && (
        <>
          <button type="button" className="carousel-btn carousel-prev" aria-label="Anterior" onClick={() => go(index - 1)}>
            ‹
          </button>
          <button type="button" className="carousel-btn carousel-next" aria-label="Próximo" onClick={() => go(index + 1)}>
            ›
          </button>
          {variant === 'hero' && (
            <div className="carousel-dots">
              {children.map((_, i) => (
                <button
                  type="button"
                  key={i}
                  aria-label={`Ir para o destaque ${i + 1}`}
                  aria-current={i === index || undefined}
                  onClick={() => go(i)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
