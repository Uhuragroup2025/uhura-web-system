/** «¡Feliz 2027!» en Mi Día (§21.1): una tarjeta con ECO celebrando y confeti una sola vez. */
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { mascotImage } from '../mascot/ecoMascot';
import { Confetti } from './Confetti';
import { newYearToGreet, readNewYearStep, saveNewYearStep } from './newYear';

export const NewYearCard: React.FC<{
  userId: string;
  /** Hay una guía o la bienvenida encima: el confeti espera a que se cierre. */
  wait?: boolean;
}> = ({ userId, wait = false }) => {
  const [year] = useState(() => newYearToGreet());
  const [closed, setClosed] = useState(() => year === null || readNewYearStep(year, userId) === 'cerrado');
  /** Cada número distinto es una lluvia nueva; 0 = sin confeti. */
  const [party, setParty] = useState(0);

  useEffect(() => {
    if (wait || year === null || readNewYearStep(year, userId) !== null) return;
    // La guía se abre casi un segundo después que Mi Día: se le da tiempo antes de lanzar el confeti
    const start = window.setTimeout(() => {
      saveNewYearStep(year, userId, 'visto');
      setParty(1);
    }, 1200);
    return () => window.clearTimeout(start);
  }, [year, userId, wait]);
  useEffect(() => {
    if (!party) return;
    const done = window.setTimeout(() => setParty(0), 6500);
    return () => window.clearTimeout(done);
  }, [party]);

  if (year === null || closed) return null;
  return (
    <section
      aria-labelledby="feliz-ano"
      data-testid="new-year"
      className="relative rounded-2xl bg-gradient-to-r from-[#1c0f36] via-[#371768] to-[#501f92] text-white flex items-end gap-4 sm:gap-6 pl-3 sm:pl-6 pr-12 mt-6"
    >
      <button
        type="button"
        onClick={() => setParty((n) => n + 1)}
        aria-label="Lanzar confeti"
        title="Tócame"
        className="shrink-0 -mt-6 cursor-pointer rounded-2xl transition-transform hover:-translate-y-1 active:scale-95 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <img src={mascotImage('celebrating')} alt="" className="h-28 sm:h-32 w-auto select-none" draggable={false} />
      </button>
      <div className="self-center py-4 min-w-0">
        <h2 id="feliz-ano" className="text-2xl sm:text-[28px] font-semibold leading-tight tracking-[-0.02em]">
          ¡Feliz <span className="text-[#d4ff4a]">{year}</span>!
        </h2>
        <p className="mt-1 text-sm sm:text-base text-white/85">Otro año para seguir superando retos, juntos.</p>
      </div>
      <button
        type="button"
        onClick={() => {
          saveNewYearStep(year, userId, 'cerrado');
          setClosed(true);
        }}
        aria-label="Cerrar saludo"
        className="absolute top-1 right-1 w-11 h-11 flex items-center justify-center rounded-xl text-white/70 hover:text-white cursor-pointer"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
      {party > 0 && createPortal(<Confetti key={party} count={80} className="z-[60]" />, document.body)}
    </section>
  );
};
