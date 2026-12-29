import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

/** Lo que dura un aviso antes de irse solo: un poco más si propone hacer algo. */
const NOTICE_SECONDS = 6;
const NOTICE_SECONDS_WITH_ACTION = 10;

/**
 * Aviso corto de ECO, abajo: qué pasó y como máximo dos respuestas, siempre con palabras (§47).
 * Con `onClose` es un aviso: trae X y se va solo. Sin `onClose` es una pregunta: espera la respuesta (§50.5).
 */
export const EcoNotice: React.FC<{
  title: string;
  detail?: string;
  secondary?: { label: string; onClick: () => void };
  primary?: { label: string; onClick: () => void };
  onClose?: () => void;
  testId?: string;
  /** Dentro de otra ventana: sin sombra. */
  inline?: boolean;
}> = ({ title, detail, secondary, primary, onClose, testId, inline }) => {
  // No corre mientras lo están leyendo (cursor o foco encima) ni con ECO en segundo plano
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const close = useRef(onClose);
  close.current = onClose;
  const closes = Boolean(onClose);
  const seconds = primary ? NOTICE_SECONDS_WITH_ACTION : NOTICE_SECONDS;

  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  useEffect(() => {
    if (!closes || held || hidden) return;
    const t = setTimeout(() => close.current?.(), seconds * 1000);
    return () => clearTimeout(t);
  }, [closes, held, hidden, title, detail, seconds]);

  return (
    <div
      role="status"
      data-testid={testId}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHeld(true); }}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className={`${inline ? 'bg-[#f5f3ff]' : 'bg-white shadow-2xl'} relative border border-[#ddd6fe] rounded-2xl p-3 pl-4 ${onClose ? 'pr-14' : ''} flex flex-wrap sm:flex-nowrap items-center justify-end gap-2`}
    >
      <p className="flex-1 basis-full sm:basis-0 min-w-0 text-sm">
        <span className="block font-semibold text-[#0f172a]">{title}</span>
        {detail && <span className="block text-xs text-[#475569]">{detail}</span>}
      </p>
      {secondary && (
        <button type="button" onClick={secondary.onClick} className="shrink-0 h-11 sm:h-10 px-3 rounded-xl text-sm font-semibold text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
          {secondary.label}
        </button>
      )}
      {primary && (
        <button type="button" onClick={primary.onClick} className="shrink-0 h-11 sm:h-10 px-4 rounded-xl text-sm font-bold bg-[#501f92] text-white hover:bg-[#3f1873] cursor-pointer">
          {primary.label}
        </button>
      )}
      {onClose && (
        <button type="button" onClick={onClose} aria-label="Cerrar aviso" className="absolute top-1.5 right-1.5 w-11 h-11 rounded-xl flex items-center justify-center text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
