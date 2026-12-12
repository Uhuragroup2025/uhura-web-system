import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import ecoFace from '../../../assets/images/eco/eco-face.png';
import type { TourStep } from './tourSteps';
import { keepFocusInside } from './focusTrap';

interface GuidedTourProps {
  steps: TourStep[];
  /** Nombre de la guía en la etiqueta: «Guía de ECO» (bienvenida) o «Guía · Proyectos». */
  label?: string;
  onFinish: () => void;
  onSkip: () => void;
}

type Rect = { top: number; left: number; width: number; height: number };

const PAD = 8;
const GUTTER = 16;
/** Ancho mínimo de la burbuja cuando va al lado de lo que resalta. */
const SIDE_MIN = 300;
/** Línea de acento en tonos Holographic Flow (la misma del horizonte de la bienvenida). */
const HOLO_LINE = 'linear-gradient(90deg, #8a4dff, #4be5ff 50%, #d4ff4a)';

/** Busca el elemento visible del paso: primero el de escritorio y luego el de móvil. */
function findTarget(step: TourStep): HTMLElement | null {
  for (const key of [step.target, step.mobileTarget]) {
    if (!key) continue;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${key}"]`));
    const visible = nodes.find((n) => {
      const r = n.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    });
    if (visible) return visible;
  }
  return null;
}

/**
 * Guía de bienvenida sobre la pantalla real (§36). Oscurece todo menos la parte que explica
 * y la mascota ECO la cuenta en una burbuja, que nunca tapa la parte resaltada. Los pasos cuyo elemento no está en pantalla
 * (por ejemplo, Dirección no tiene «¿Cómo voy?») se saltan solos.
 */
export const GuidedTour: React.FC<GuidedTourProps> = ({ steps, label = 'Guía de ECO', onFinish, onSkip }) => {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [available, setAvailable] = useState<TourStep[] | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  // Se decide qué pasos existen en esta pantalla una vez que Mi Día ya se pintó.
  useEffect(() => {
    window.dispatchEvent(new Event('eco:tour-open-sidebar'));
    const t = window.setTimeout(() => {
      setAvailable(steps.filter((s) => !s.target || findTarget(s)));
    }, 250);
    return () => window.clearTimeout(t);
  }, [steps]);

  const list = available || [];
  const step = list[index];
  const isLast = index === list.length - 1;

  const measure = useCallback(() => {
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    if (!step?.target) {
      setRect(null);
      return;
    }
    const el = findTarget(step);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    setRect({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step]);

  // Al cambiar de paso: llevar el elemento a la vista y medirlo.
  useLayoutEffect(() => {
    if (!step) return;
    const el = step.target ? findTarget(step) : null;
    if (el) {
      const r = el.getBoundingClientRect();
      const outOfView = r.top < 80 || r.bottom > window.innerHeight - 120;
      if (outOfView) el.scrollIntoView({ block: r.height > window.innerHeight * 0.6 ? 'start' : 'center' });
    }
    measure();
    const raf = window.requestAnimationFrame(measure);
    const t = window.setTimeout(measure, 350);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [step, measure]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [measure]);

  useEffect(() => {
    nextRef.current?.focus();
  }, [index, available]);

  const next = useCallback(() => {
    if (isLast) onFinish();
    else setIndex((i) => Math.min(i + 1, list.length - 1));
  }, [isLast, onFinish, list.length]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);
  // En el último paso, cerrar también cuenta como terminar.
  const close = isLast ? onFinish : onSkip;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Tab da la vuelta dentro de la burbuja: el foco no se va a la app de atrás.
      if (e.key === 'Tab') keepFocusInside(e, bubbleRef.current);
      else if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, back, close]);

  const bubbleWidth = Math.min(400, viewport.w - GUTTER * 2);
  /**
   * Dónde va la burbuja, sin tapar lo que se resalta: debajo o encima si cabe; si la parte es muy alta,
   * al lado (escritorio). En el celular, si no cabe en ningún lado, va abajo y el resaltado se recorta
   * hasta donde empieza la burbuja.
   */
  const layout = useMemo<{ bubble: React.CSSProperties; spot: Rect | null }>(() => {
    if (!rect) {
      return { bubble: { width: bubbleWidth, left: (viewport.w - bubbleWidth) / 2, top: Math.max(GUTTER, viewport.h / 2 - 150) }, spot: null };
    }
    const estHeight = bubbleRef.current?.offsetHeight || 260;
    const sideTopFor = () => Math.min(Math.max(GUTTER, rect.top), viewport.h - estHeight - GUTTER);
    // Elementos del menú lateral: la burbuja va a la derecha para no tapar el menú.
    const isSideNav = viewport.w >= 1024 && rect.left + rect.width < Math.min(320, viewport.w * 0.3);
    if (isSideNav) {
      const sideTop = Math.min(Math.max(GUTTER, rect.top + rect.height / 2 - estHeight / 2), viewport.h - estHeight - GUTTER);
      return { bubble: { width: bubbleWidth, left: rect.left + rect.width + 14, top: sideTop }, spot: rect };
    }
    const below = rect.top + rect.height + 12;
    const above = rect.top - 12 - estHeight;
    const centered = rect.left + rect.width / 2 - bubbleWidth / 2;
    const left = Math.min(Math.max(GUTTER, centered), viewport.w - bubbleWidth - GUTTER);
    if (below + estHeight <= viewport.h - GUTTER) return { bubble: { width: bubbleWidth, left, top: below }, spot: rect };
    if (above >= GUTTER) return { bubble: { width: bubbleWidth, left, top: above }, spot: rect };
    // Parte muy alta: al lado, donde haya más espacio.
    const spaceRight = viewport.w - (rect.left + rect.width) - 14 - GUTTER;
    const spaceLeft = rect.left - 14 - GUTTER;
    if (Math.max(spaceRight, spaceLeft) >= SIDE_MIN) {
      const width = Math.min(400, Math.max(spaceRight, spaceLeft));
      const sideLeft = spaceRight >= spaceLeft ? rect.left + rect.width + 14 : rect.left - 14 - width;
      return { bubble: { width, left: sideLeft, top: sideTopFor() }, spot: rect };
    }
    // Sin espacio al lado (celular): burbuja abajo y el resaltado termina donde ella empieza.
    const top = Math.max(GUTTER, viewport.h - estHeight - GUTTER - 72);
    const visibleTop = Math.max(rect.top, 0);
    const spotHeight = Math.max(48, top - 12 - visibleTop);
    return { bubble: { width: bubbleWidth, left, top }, spot: { ...rect, top: visibleTop, height: spotHeight } };
  }, [rect, viewport, bubbleWidth]);
  const bubbleStyle = layout.bubble;
  const spot = layout.spot;

  if (!available || !step) return null;

  return (
    <div className="eco-tour-in fixed inset-0 z-[200]" aria-live="polite">
      {/* Capa que bloquea clics: la guía no deja tocar la pantalla mientras explica. */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />
      {spot ? (
        <div
          aria-hidden="true"
          className="absolute rounded-2xl pointer-events-none transition-all duration-300 ease-out"
          style={{
            top: spot.top,
            left: spot.left,
            width: spot.width,
            height: spot.height,
            // Borde lima de marca + oscurecer todo lo demás (una sola sombra para que no se pisen).
            boxShadow: '0 0 0 3px #d4ff4a, 0 0 0 9999px rgba(15, 6, 32, 0.62)'
          }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-[#0f0620]/60 pointer-events-none" />
      )}

      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="eco-tour-title"
        aria-describedby="eco-tour-body"
        className="eco-tour-bubble-in absolute overflow-hidden bg-white/[0.98] backdrop-blur-xl rounded-[28px] p-6 shadow-[0_24px_64px_-12px_rgba(15,6,32,0.45),0_0_0_1px_rgba(80,31,146,0.06)] transition-[top,left,width] duration-300 ease-out"
        style={bubbleStyle}
      >
        {/* Acento de la bienvenida: línea Holographic Flow arriba, para que la guía se sienta del mismo mundo. */}
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px]" style={{ background: HOLO_LINE }} />
        <button
          type="button"
          onClick={close}
          className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#f2f0f7] text-[#6b6685] hover:bg-[#e8e4f2] hover:text-[#1c1530] flex items-center justify-center transition-colors cursor-pointer after:absolute after:-inset-1.5 after:rounded-full"
          aria-label="Saltar la guía"
        >
          <X className="w-4 h-4" strokeWidth={2.25} />
        </button>

        <div className="flex items-start gap-4 pr-8">
          {/* Solo la cara de ECO, sin temporada: la guía usa siempre la misma imagen. Aro lima de marca. */}
          <div className="w-14 h-14 rounded-full bg-[#f3eefc] overflow-hidden shrink-0 ring-2 ring-[#d4ff4a] ring-offset-2 ring-offset-white">
            <img src={ecoFace} alt="" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0 pt-0.5">
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[#f3eefc] text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#6a35c2]">
              {label} · {index + 1} de {list.length}
            </span>
            <h2 id="eco-tour-title" className="text-[19px] font-bold text-[#140d24] leading-tight tracking-[-0.01em] mt-2.5">
              {step.title}
            </h2>
          </div>
        </div>

        <p id="eco-tour-body" className="text-[14px] text-[#5b5670] leading-[1.6] mt-3">
          {step.body}
        </p>

        <div className="flex items-center gap-1.5 mt-5" aria-hidden="true">
          {list.map((s, i) => (
            <span
              key={s.id}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === index ? 'w-6 bg-gradient-to-r from-[#501f92] to-[#8a4dff]' : i < index ? 'w-1.5 bg-[#c9b7ff]' : 'w-1.5 bg-[#e7e3f0]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3 mt-5">
          <button
            type="button"
            onClick={close}
            className="relative text-[13px] font-semibold text-[#501f92] hover:text-[#3d1670] cursor-pointer py-2 after:absolute after:-inset-y-1 after:-inset-x-2"
          >
            {isLast ? 'Cerrar' : 'Saltar por ahora'}
          </button>
          <div className="flex items-center gap-1">
            {index > 0 && (
              <button
                type="button"
                onClick={back}
                className="px-3.5 py-3 rounded-full text-[13px] font-semibold text-[#6b6685] hover:text-[#1c1530] hover:bg-[#f2f0f7] transition-colors cursor-pointer"
              >
                Atrás
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              onClick={next}
              className="inline-flex items-center gap-1.5 pl-5 pr-4 py-3 rounded-full text-[13px] font-semibold text-white bg-[#501f92] hover:bg-[#3d1670] shadow-[0_8px_20px_-6px_rgba(80,31,146,0.55)] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d4ff4a] focus-visible:ring-offset-2"
            >
              {index === 0 ? 'Empezar' : isLast ? 'Terminar' : 'Siguiente'}
              {isLast ? <Check className="w-4 h-4" strokeWidth={2.5} /> : <ArrowRight className="w-4 h-4" strokeWidth={2.5} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
