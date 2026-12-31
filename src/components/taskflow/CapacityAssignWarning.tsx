import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { TaskItem, TeamAbsenceEvent, UserItem } from './types';
import { buildLoadContext, checkAssignment, BUSY_DAY_RATIO } from './schedule/teamLoadAdvisor';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const short = (iso: string) => { const d = new Date(`${iso}T12:00:00`); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };

/**
 * Aviso al asignar o cambiar el colaborador de una tarea (regla 3 de `teamLoadAdvisor`, con la agenda
 * de `personalAgenda.ts`, 27 Nov 2026). La entrega es el límite: si la tarea le cabe a la persona en
 * algún día con espacio antes de la entrega, no hay aviso. Avisa si no le cabe, si no está disponible o si,
 * por ser más prioritaria, deja a otra tarea suya sin alcanzar su entrega. Sugiere hasta 3 personas
 * del mismo rol (o afín) con espacio. No bloquea.
 */
export const CapacityAssignWarning: React.FC<{
  personName?: string;
  role: string;
  start?: string;
  due?: string;
  hours: number;
  /** Prioridad de la tarea: una urgente o alta pasa delante de las demás de la persona. */
  priority?: string;
  /** Fee «Todo el mes» (§37.13): se reparte parejo en la ventana. */
  spread?: boolean;
  /** Festivos del proyecto (§72.2). */
  calendar?: 'CO' | 'MX';
  tasks: TaskItem[];
  users: UserItem[];
  absences?: TeamAbsenceEvent[];
  /** La tarea que se está editando (no se cuenta dos veces). */
  excludeTaskId?: string;
  onPick: (user: UserItem) => void;
}> = ({ personName, role, start, due, hours, priority, spread, calendar, tasks, users, absences, excludeTaskId, onPick }) => {
  const check = useMemo(() => {
    // Sin fecha de entrega no hay contra qué medir: no se avisa todavía
    if (!personName || personName === '-' || !(hours > 0) || !/^\d{4}-\d{2}-\d{2}/.test(due || '')) return null;
    const ctx = buildLoadContext({ allTasks: tasks, users, absences, excludeTaskIds: excludeTaskId ? new Set([excludeTaskId]) : undefined });
    return checkAssignment(ctx, { users, personName, role, start: (start || '').slice(0, 10), due: (due || '').slice(0, 10), hours, priority, spread, calendar });
  }, [personName, role, start, due, hours, priority, spread, calendar, tasks, users, absences, excludeTaskId]);

  if (!check) return null;
  const first = personName!.replace(/\s*\(.*?\)/, '').split(' ')[0];
  if (check.fits && check.displaced.length === 0 && !check.absent) {
    // Entre el 80 % y el 100 % no es una alerta: se dice, y quien asigna decide (§71)
    return check.fillsUp ? <p className="mt-1.5 text-xs text-[#475569]" role="status">Le cabe. {first} queda con más del {Math.round(BUSY_DAY_RATIO * 100)} % de su jornada en esos días.</p> : null;
  }
  const dueTxt = due ? short(due.slice(0, 10)) : 'la entrega';
  const headline = check.absent
    ? `${first} no está disponible esos días`
    : !check.fits
      ? `${first} no tiene espacio antes del ${dueTxt}`
      : `Cabe, pero se corre otra tarea de ${first}`;
  const detail = check.absent
    ? `${first} no está disponible ningún día entre el inicio y la entrega.`
    : !check.fits
      ? `Le faltan ${check.missingHours} h para terminarla antes del ${dueTxt}, contando todo lo que ya tiene en todos sus proyectos (con su jornada completa).`
      : `Esta tarea va primero (por su prioridad o porque se entrega antes) y ${check.displaced.slice(0, 2).map((d) => `«${d.title}» ya no alcanza antes del ${short(d.due)}`).join(' y ')}.`;

  return (
    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-[11px] text-[#92400e]" role="status">
      <span className="group relative inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#fffbeb] border border-[#fde68a] font-semibold cursor-help" tabIndex={0} aria-label={`Agenda llena: ${detail}`}>
        <AlertTriangle className="w-3 h-3" />
        {headline}
        <span className="pointer-events-none absolute left-0 top-full mt-1 z-50 w-56 p-2 rounded-lg bg-[#0f172a] text-white text-[11px] font-normal leading-snug shadow-lg opacity-0 group-hover:opacity-100 group-focus:opacity-100 transition-opacity">
          {detail}
        </span>
      </span>
      {check.alternatives.length > 0 && <span className="text-[#92400e]/80">Sugerencia:</span>}
      {check.alternatives.length > 0 ? (
        check.alternatives.map((a) => (
          <button
            key={a.user.id}
            type="button"
            onClick={() => onPick(a.user)}
            className="px-2 py-0.5 rounded-full bg-white border border-[#e2e8f0] hover:border-[#501f92] text-[#501f92] font-semibold cursor-pointer"
            title={`Asignar a ${a.user.name} (${a.fit === 'affine' ? 'rol afín' : 'mismo rol'})`}
          >
            {a.user.name.split(' ').slice(0, 2).join(' ')} ·{a.freeHours}h libres
          </button>
        ))
      ) : (
        <span className="text-[#92400e]/80">Nadie del rol tiene espacio: mueve la fecha o habla con el líder</span>
      )}
    </div>
  );
};
