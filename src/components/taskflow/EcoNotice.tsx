import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

/** El chulo que se dibuja al completar algo (§66.1). Dura menos de un segundo; con «reducir movimiento» sale ya dibujado. */
export const DoneCheck: React.FC<{ className?: string }> = ({ className = 'w-9 h-9' }) => (
  <svg viewBox="0 0 36 36" className={`eco-done-check shrink-0 ${className}`} fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="18" fill="#dcfce7" />
    <path d="M11 18.6 16 23.5 25.4 13.4" pathLength={1} stroke="#15803d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Lo que dura un aviso antes de irse solo: un poco más si propone hacer algo. */
const NOTICE_SECONDS = 6;
const NOTICE_SECONDS_WITH_ACTION = 10;
/** Con el cursor encima espera un poco más, pero también se va: al soltar una tarea el cursor suele quedar ahí. */
const NOTICE_EXTRA_SECONDS = 4;
const FADE_MS = 400;
/** Celular: con dos botones van siempre debajo, a todo el ancho. */
const NARROW_PX = 460;
const LINE_PX = 20;
/** Computador: con menos ancho que esto, el texto al lado de los botones se lee mal. */
const MIN_TEXT_PX = 220;

/**
 * Aviso corto de ECO, abajo: qué pasó y como máximo dos respuestas, siempre con palabras (§47).
 * Con `onClose` es un aviso: trae X y se difumina solo. Con `onDismiss` es una pregunta: espera la respuesta, y la X la
 * cierra sin hacer nada (§50.5). Texto y botones van en un renglón; si el texto es largo o es celular, los botones van debajo.
 */
export const EcoNotice: React.FC<{
  title: string;
  detail?: string;
  secondary?: { label: string; onClick: () => void };
  primary?: { label: string; onClick: () => void };
  onClose?: () => void;
  /** Pregunta: qué hace la X. Deja todo como estaba. */
  onDismiss?: () => void;
  testId?: string;
  /** Dentro de otra ventana: sin sombra. */
  inline?: boolean;
  /** Algo se completó: el chulo se dibuja al lado (§66.1). */
  done?: boolean;
  /** Duración propia, contando lo que tarda en irse. Con botón, espera un poco más solo con el cursor encima. */
  lasts?: number;
}> = ({ title, detail, secondary, primary, onClose, onDismiss, testId, inline, done, lasts }) => {
  // Espera mientras lo están leyendo (cursor encima), con tope, y no corre con ECO en segundo plano
  const [held, setHeld] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const close = useRef(onClose);
  close.current = onClose;
  const closes = Boolean(onClose);
  const x = onClose || onDismiss;
  const box = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  // Se miden las dos formas, botones al lado y botones debajo, y queda la más baja
  useLayoutEffect(() => {
    const el = box.current;
    const p = words.current;
    if (!el || !p) return;
    const lines = detail ? 2 : 1; // un texto corto cabe en su renglón: no está apretado
    const fit = () => {
      const narrow = (el.parentElement?.clientWidth || el.clientWidth) < NARROW_PX;
      el.dataset.layout = 'stacked';
      if (narrow && primary && secondary) return;
      const below = el.offsetHeight;
      el.dataset.layout = 'row';
      if ((primary || secondary) && (narrow ? p.offsetHeight > 3 * LINE_PX + 8 : el.offsetHeight > below || (p.offsetWidth < MIN_TEXT_PX && p.offsetHeight > lines * LINE_PX + 8))) el.dataset.layout = 'stacked';
    };
    fit();
    document.fonts?.ready.then(fit);
    const seen = new ResizeObserver(fit);
    if (el.parentElement) seen.observe(el.parentElement);
    return () => seen.disconnect();
  }, [title, detail, primary?.label, secondary?.label]);
  const seconds = lasts ? lasts - FADE_MS / 1000 : primary ? NOTICE_SECONDS_WITH_ACTION : NOTICE_SECONDS;
  const extra = lasts && !primary ? 0 : NOTICE_EXTRA_SECONDS;

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  useEffect(() => {
    if (!closes || held || hidden) return;
    const t = setTimeout(() => setLeaving(true), seconds * 1000);
    return () => clearTimeout(t);
  }, [closes, held, hidden, title, detail, seconds]);
  useEffect(() => {
    setLeaving(false);
    if (!closes || hidden) return;
    const t = setTimeout(() => setLeaving(true), (seconds + extra) * 1000);
    return () => clearTimeout(t);
  }, [closes, hidden, title, detail, seconds, extra]);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => close.current?.(), FADE_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  return (
    <div
      ref={box}
      role="status"
      data-testid={testId}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true); }}
      onPointerLeave={() => setHeld(false)}
      style={{ transitionDuration: `${FADE_MS}ms` }}
      className={`group/notice transition-opacity ${leaving ? 'opacity-0' : 'opacity-100'} ${inline ? 'bg-[#f5f3ff]' : 'bg-white shadow-2xl data-[layout=row]:sm:w-fit data-[layout=row]:sm:max-w-full mx-auto'} relative border border-[#ddd6fe] rounded-2xl flex items-center gap-2 py-2 pl-4 ${x ? 'pr-1.5' : 'pr-2'} data-[layout=stacked]:flex-wrap data-[layout=stacked]:justify-end data-[layout=stacked]:gap-y-3 data-[layout=stacked]:p-4`}
    >
      {done && <DoneCheck />}
      <p ref={words} className={`flex-1 min-w-0 text-sm leading-5 text-pretty py-1 ${done ? 'group-data-[layout=stacked]/notice:basis-0' : 'group-data-[layout=stacked]/notice:basis-full'} ${x ? 'group-data-[layout=stacked]/notice:pr-8' : ''} group-data-[layout=stacked]/notice:py-0`}>
        <span className="block font-semibold text-[#0f172a]">{title}</span>
        {detail && <span className="block text-[#475569]">{detail}</span>}
      </p>
      {(secondary || primary) && (
        <div className={`shrink-0 flex items-center gap-1 group-data-[layout=stacked]/notice:gap-2 group-data-[layout=stacked]/notice:w-full ${done ? 'justify-end' : 'sm:group-data-[layout=stacked]/notice:w-auto'}`}>
          {secondary && (
            <button type="button" onClick={secondary.onClick} className="h-11 sm:h-10 px-3 rounded-xl text-sm font-semibold whitespace-nowrap text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer max-sm:group-data-[layout=stacked]/notice:flex-1 max-sm:group-data-[layout=stacked]/notice:bg-[#f5f3ff]">
              {secondary.label}
            </button>
          )}
          {primary && (
            <button type="button" onClick={primary.onClick} className="h-11 sm:h-10 px-4 rounded-xl text-sm font-bold whitespace-nowrap bg-[#501f92] text-white hover:bg-[#3f1873] cursor-pointer max-sm:group-data-[layout=stacked]/notice:flex-1">
              {primary.label}
            </button>
          )}
        </div>
      )}
      {x && (
        <button type="button" onClick={x} aria-label={onClose ? 'Cerrar aviso' : 'Cerrar sin hacer cambios'} className="shrink-0 w-11 h-11 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center text-[#475569] hover:bg-[#f1f5f9] cursor-pointer group-data-[layout=stacked]/notice:absolute group-data-[layout=stacked]/notice:top-1 group-data-[layout=stacked]/notice:right-1">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
