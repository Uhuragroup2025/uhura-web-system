import React from 'react';
import { fmtHours, type RoleBagStatus } from './roleBag';

/** Bolsa del rol (§37.10), en vivo mientras se crea la tarea. Verde hay espacio, ámbar llega al 90 %, rojo suave se pasa. Nunca bloquea. */
export const RoleBagMeter: React.FC<{ bag: RoleBagStatus }> = ({ bag: b }) => {
  const scope = b.isMonthly ? `este mes${b.cycleLabel ? ` (${b.cycleLabel})` : ''}` : 'en el proyecto';
  if (b.level === 'no_bag') {
    return (
      <p className="px-3 py-2 rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] text-[11px] text-[#64748b]">
        Este proyecto no tiene horas aprobadas por rol, así que no hay bolsa con qué comparar.
      </p>
    );
  }
  const tone = b.level === 'over' || b.level === 'unquoted'
    ? { box: 'bg-[#fff1f2] border-[#fecdd3]', bar: 'bg-[#f43f5e]', text: 'text-[#9f1239]' }
    : b.level === 'near'
    ? { box: 'bg-[#fffbeb] border-[#fde68a]', bar: 'bg-[#f59e0b]', text: 'text-[#92400e]' }
    : { box: 'bg-[#f0fdf4] border-[#bbf7d0]', bar: 'bg-[#10b981]', text: 'text-[#166534]' };
  const usedPct = b.quotedHours > 0 ? Math.min(100, (b.plannedHours / b.quotedHours) * 100) : 0;
  const taskPct = b.quotedHours > 0 ? Math.max(0, Math.min(100, (b.withTaskHours / b.quotedHours) * 100) - usedPct) : 0;
  return (
    <div role="status" aria-live="polite" data-testid="role-bag" className={`p-3 rounded-2xl border text-xs space-y-1.5 ${tone.box}`}>
      <p className={`font-semibold ${tone.text}`}>
        <strong>{b.roleName}</strong>
        {b.quotedHours > 0
          ? <> · {fmtHours(b.plannedHours)} de {fmtHours(b.quotedHours)} usadas {scope} · te quedan {fmtHours(Math.max(0, b.quotedHours - b.plannedHours))}</>
          : <> · sin horas aprobadas {scope}</>}
      </p>
      {b.quotedHours > 0 && (
        <div className="h-2 rounded-full bg-white/80 border border-black/5 overflow-hidden flex" aria-hidden="true">
          <div className={`${tone.bar} opacity-60`} style={{ width: `${usedPct}%` }} />
          <div className={tone.bar} style={{ width: `${taskPct}%` }} />
        </div>
      )}
      {b.newTaskHours > 0 && (
        <p className={`text-[11px] leading-snug ${tone.text}`}>
          {b.level === 'over'
            ? <>Esta tarea pasa la bolsa del rol por <strong>{fmtHours(-b.remainingHours)}</strong> ({fmtHours(b.withTaskHours)} de {fmtHours(b.quotedHours)}). Puedes crearla igual.</>
            : b.level === 'unquoted'
            ? <>Este rol no tiene horas aprobadas: las {fmtHours(b.newTaskHours)} de esta tarea quedan por fuera de la bolsa. Puedes crearla igual.</>
            : b.level === 'near'
            ? <>Con esta tarea: {fmtHours(b.withTaskHours)} de {fmtHours(b.quotedHours)}. {b.remainingHours <= 0.05 ? <>Usa toda la bolsa del rol {scope}: otra tarea de este rol la pasaría.</> : <>Quedan {fmtHours(b.remainingHours)} para otras tareas de este rol.</>} Es una guía; puedes crearla igual.</>
            : <>Con esta tarea: {fmtHours(b.withTaskHours)} de {fmtHours(b.quotedHours)}.</>}
        </p>
      )}
    </div>
  );
};
