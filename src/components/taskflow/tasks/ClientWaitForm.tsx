import React, { useState } from 'react';

interface Props {
  /** AAAA-MM-DD que ya viene puesto. */
  initialDate: string;
  /** Hoy: no se puede esperar una respuesta para ayer. */
  minDate: string;
  /** Ya se había enviado: solo cambia la fecha. */
  editing?: boolean;
  /** Otra tarea depende de esta. */
  next?: string;
  onCancel: () => void;
  onSubmit: (expectedDate: string) => void;
}

/** «Enviar al cliente» (§70): una sola pregunta, cuándo debe responder. */
export const ClientWaitForm: React.FC<Props> = ({ initialDate, minDate, editing, next, onCancel, onSubmit }) => {
  const [date, setDate] = useState(initialDate);
  const [problem, setProblem] = useState('');
  const submit = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setProblem('Elige la fecha.');
    if (date < minDate) return setProblem('Esa fecha ya pasó.');
    onSubmit(date);
  };
  return (
    <div role="dialog" aria-label={editing ? 'Cambiar la fecha de respuesta' : 'Enviar al cliente'} data-testid="client-wait" className="absolute right-0 top-full mt-2 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-xl space-y-3 text-left">
      <div>
        <label htmlFor="client-wait-date" className="block text-xs font-semibold text-[#334155] mb-1">¿Cuándo debe responder el cliente?</label>
        <input id="client-wait-date" type="date" min={minDate} value={date} onChange={(e) => { setDate(e.target.value); setProblem(''); }} className="w-full h-9 px-2.5 rounded-lg border border-[#cbd5e1] bg-white text-xs text-[#0f172a] focus:outline-none focus:border-[#501f92]" />
      </div>
      {!editing && (
        <p className="text-xs text-[#475569] leading-snug">
          Márcalo cuando ya se lo hayas enviado: ECO no le escribe al cliente. Mientras responde, la tarea no sale vencida{next ? ` y «${next}» no empieza` : ''}.
        </p>
      )}
      {problem && <p role="alert" className="text-xs text-[#b91c1c]">{problem}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="min-h-9 px-3 rounded-lg text-xs font-semibold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer">Cancelar</button>
        <button type="button" onClick={submit} className="min-h-9 px-3 rounded-lg bg-[#501f92] hover:bg-[#381566] text-white text-xs font-semibold cursor-pointer">{editing ? 'Guardar' : 'Ya lo envié'}</button>
      </div>
    </div>
  );
};
