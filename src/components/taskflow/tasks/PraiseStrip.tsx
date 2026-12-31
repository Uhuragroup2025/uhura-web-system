import React, { useState } from 'react';
import { X } from 'lucide-react';
import { DoneCheck } from '../EcoNotice';
import { PRAISES } from './taskWin';

/**
 * Después de aprobar (§66.2): decirle algo a quien la hizo, con un toque. La tarea ya quedó aprobada:
 * esto es opcional, y cerrar la ventana no pierde nada.
 */
export const PraiseStrip: React.FC<{ firstTime: boolean; names: string[]; onSend: (text: string) => void; onClose: () => void }> = ({ firstTime, names, onSend, onClose }) => {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const send = () => { if (text.trim()) onSend(text.trim()); };
  return (
    <div role="status" data-testid="praise" className="relative mx-4 sm:mx-6 mt-3 shrink-0 rounded-2xl border border-[#bbf7d0] bg-[#f0fdf4] p-3 pr-12 flex items-start gap-3">
      <DoneCheck />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-[#0f172a]">{firstTime ? 'Aprobada a la primera' : 'Aprobada'}</p>
        <p className="text-sm text-[#475569]">¿{names.length > 1 ? 'Les' : 'Le'} dices algo a {names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0]}?</p>
        {writing ? (
          <form className="flex flex-wrap gap-2 mt-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input
              autoFocus
              value={text}
              maxLength={140}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setWriting(false); } }}
              aria-label="Tu mensaje"
              placeholder="Qué te gustó de lo que hizo"
              className="flex-1 min-w-40 h-10 px-3 rounded-xl border border-[#cbd5e1] bg-white text-sm text-[#0f172a] placeholder:text-[#64748b] focus:outline-none focus:border-[#501f92]"
            />
            <button type="submit" disabled={!text.trim()} className="h-10 px-4 rounded-xl bg-[#501f92] hover:bg-[#3f1873] disabled:bg-[#e2e8f0] disabled:text-[#64748b] text-white text-sm font-semibold cursor-pointer disabled:cursor-default">Enviar</button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2 mt-2">
            {PRAISES.map((p) => (
              <button key={p} type="button" onClick={() => onSend(p)} className="min-h-10 px-3 rounded-xl border border-[#ddd6fe] bg-white hover:bg-[#f5f3ff] text-sm font-medium text-[#501f92] cursor-pointer">{p}</button>
            ))}
            <button type="button" onClick={() => setWriting(true)} className="min-h-10 px-3 rounded-xl text-sm font-medium text-[#501f92] hover:bg-white cursor-pointer">Escribir otro</button>
          </div>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="Cerrar sin escribir nada" className="absolute top-1.5 right-1.5 w-11 h-11 rounded-xl flex items-center justify-center text-[#475569] hover:bg-white cursor-pointer"><X className="w-4 h-4" aria-hidden="true" /></button>
    </div>
  );
};
