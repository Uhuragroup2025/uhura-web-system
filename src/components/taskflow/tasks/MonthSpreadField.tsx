import React from 'react';
import { InfoTip } from '../ui/InfoTip';
import { businessDaysInRange } from '../schedule/scheduleEngine';

/** Último día hábil del mes en que empieza la tarea. */
export function lastBusinessDayOfMonth(startIso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso)) return null;
  const [y, m] = startIso.slice(0, 7).split('-').map(Number);
  const days = businessDaysInRange(startIso, new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10));
  return days[days.length - 1] || null;
}

/** Fee (§37.13): cómo se trabaja en el mes. Va antes de las fechas: «Todo el mes» fija la entrega al fin de mes. */
export const MonthSpreadField: React.FC<{ spread: boolean; onChange: (spread: boolean) => void; start: string; due: string; hours: number }> = ({ spread, onChange, start, due, hours }) => {
  const days = start && due && due >= start ? businessDaysInRange(start, due).length : 0;
  const perDay = days > 0 ? hours / days : 0;
  const opt = (active: boolean) => `flex-1 min-w-[12rem] text-left p-3 rounded-xl border cursor-pointer ${active ? 'border-[#501f92] bg-[#faf5ff] ring-1 ring-[#501f92]/30' : 'border-[#e2e8f0] bg-white hover:border-[#c4b5fd]'}`;
  return (
    <div className="space-y-2">
      <span className="block font-bold text-[#0f172a]">
        ¿Cómo se trabaja en el mes?
        <InfoTip label="Cómo se trabaja en el mes" hover>
          «Todo el mes»: actividades del día a día (publicar, gestionar comentarios, pauta). ECO reparte sus horas parejo en los días hábiles hasta la entrega máxima. «Con fecha»: algo que se entrega en una fecha (un informe, una campaña). ECO lo ubica en los primeros días con espacio antes de esa fecha.
        </InfoTip>
      </span>
      <div role="radiogroup" aria-label="Cómo se trabaja en el mes" className="flex flex-wrap gap-2">
        <button type="button" role="radio" aria-checked={spread} onClick={() => onChange(true)} className={opt(spread)}>
          <span className="block text-xs font-bold text-[#0f172a]">Todo el mes</span>
          <span className="block text-[11px] text-[#64748b]">Se reparte parejo por día hábil</span>
        </button>
        <button type="button" role="radio" aria-checked={!spread} onClick={() => onChange(false)} className={opt(!spread)}>
          <span className="block text-xs font-bold text-[#0f172a]">Con fecha</span>
          <span className="block text-[11px] text-[#64748b]">Se entrega a más tardar ese día</span>
        </button>
      </div>
      {spread && perDay > 0 && (
        <p className="text-[11px] text-[#475569]">
          ≈ {(Math.round(perDay * 10) / 10).toLocaleString('es-CO')} h por día durante {days} días hábiles, hasta fin de mes.
        </p>
      )}
    </div>
  );
};
