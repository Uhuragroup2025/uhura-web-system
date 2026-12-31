import React, { useState } from 'react';

/** Confeti: piezas en colores de marca que caen una vez. Solo transform y opacidad; quieto con «reducir movimiento». */
const CONFETTI_COLORS = ['#d4ff4a', '#8a4dff', '#4be5ff', '#c9b7ff', '#501f92', '#ffffff'];
export const Confetti: React.FC<{
  /** Cuántas piezas caen. */
  count?: number;
  /** Segundos en que se reparte la caída: más alto = lluvia más larga. */
  spread?: number;
  className?: string;
}> = ({ count = 64, spread = 0.9, className = 'z-[5]' }) => {
  const [pieces] = useState(() =>
    Array.from({ length: count }, (_, i) => {
      const r = (k: number) => {
        const x = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453;
        return x - Math.floor(x);
      };
      const ribbon = r(1) > 0.55;
      return {
        left: `${(r(2) * 100).toFixed(2)}%`,
        width: ribbon ? 5 : 8,
        height: ribbon ? 14 : 8,
        radius: ribbon ? '2px' : r(3) > 0.5 ? '50%' : '2px',
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        d: `${(2.6 + r(4) * 1.8).toFixed(2)}s`,
        delay: `${(0.15 + r(5) * spread).toFixed(2)}s`,
        x: `${Math.round((r(6) - 0.5) * 160)}px`,
        rot: `${Math.round(360 + r(7) * 540) * (r(8) > 0.5 ? 1 : -1)}deg`
      };
    })
  );
  return (
    <div aria-hidden="true" className={`eco-confetti fixed inset-0 pointer-events-none overflow-hidden ${className}`}>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="eco-confetti-piece absolute top-0"
          style={{
            left: p.left,
            width: `${p.width}px`,
            height: `${p.height}px`,
            borderRadius: p.radius,
            background: p.color,
            boxShadow: p.color === '#ffffff' ? '0 0 0 1px rgba(80,31,146,0.12)' : 'none',
            '--d': p.d,
            '--delay': p.delay,
            '--x': p.x,
            '--r': p.rot
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
};
