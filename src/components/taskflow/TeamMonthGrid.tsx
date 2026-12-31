/**
 * El mes del equipo (§48.6): una fila por persona y una columna por día, para ver de un vistazo quién está
 * cargado y quién tiene espacio. Al tocar a una persona o un día se abre su semana, donde se mueven las tareas.
 * Son las mismas horas de la agenda que usan «Semana» y Mi Día.
 */
import React, { useEffect, useRef } from 'react';
import { UserAvatar } from './UserAvatar';
import type { BoardPerson } from './TeamWeekBoard';
import type { WeekDay } from './WeekCalendar';
import { formatWorkedTime } from '../../utils/formatters';

type Level = 'off' | 'past' | 'empty' | 'room' | 'full' | 'over';

const LOOK: Record<Level, string> = {
  off: 'bg-[#e2e8f0] text-[#475569]',
  past: 'bg-[#f8fafc] text-[#475569]',
  empty: 'bg-white ring-1 ring-inset ring-[#e2e8f0] text-[#475569]',
  room: 'bg-[#d1fae5] text-[#065f46]',
  full: 'bg-[#fde68a] text-[#78350f]',
  over: 'bg-[#fecaca] text-[#991b1b] font-bold'
};
const LEGEND: Array<[Level, string]> = [['room', 'Con espacio'], ['full', 'Lleno'], ['over', 'Más que la jornada'], ['off', 'Festivo o ausencia']];
/** Dos letras: con una sola, martes y miércoles se confunden y la «X» de miércoles no se entiende. */
const DAY_NAMES = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];

const levelOf = (d: WeekDay, todayIso: string): Level =>
  d.absent ? 'off' : d.iso < todayIso ? 'past' : d.over > 0.05 ? 'over' : d.full ? 'full' : hoursOf(d, todayIso) > 0.05 ? 'room' : 'empty';
/** Días que pasaron: lo registrado. Hoy: lo registrado y lo que falta. Los que vienen: lo planeado. */
const hoursOf = (d: WeekDay, todayIso: string) => (d.iso < todayIso ? d.done : d.iso === todayIso ? d.pending + d.done : d.plan);
const short = (h: number) => (h > 0.05 ? h.toLocaleString('es-CO', { maximumFractionDigits: 1 }) : '');

/** Todo lo del día en palabras: se lee al pasar el cursor y con lector de pantalla. */
const dayText = (d: WeekDay, todayIso: string) => {
  const h = hoursOf(d, todayIso);
  const state = d.absent ? (d.holiday ? 'festivo' : 'no disponible')
    : d.iso < todayIso ? (h > 0.05 ? `${formatWorkedTime(h)} cargadas` : 'sin horas')
    : [h > 0.05 ? formatWorkedTime(h) : 'sin tareas', d.over > 0.05 ? `${formatWorkedTime(d.over)} de más` : d.holidayFor ? `festivo, solo ${d.holidayFor}` : d.full ? 'lleno' : `${formatWorkedTime(d.free)} libres`].join(', ');
  return [`${d.name} ${d.num}: ${state}`, ...(d.iso < todayIso ? [] : [...(d.meetings || []), ...d.items]).map((x) => `• ${x.title}, ${formatWorkedTime(x.hours)}`)].join('\n');
};

const newWeek = (days: WeekDay[], i: number) => i > 0 && new Date(`${days[i].iso}T12:00:00`).getDay() <= new Date(`${days[i - 1].iso}T12:00:00`).getDay();

export const TeamMonthGrid: React.FC<{
  people: BoardPerson[];
  todayIso: string;
  /** Abre la semana de ese día con la persona de primera. Sin día: la primera semana que queda del mes. */
  onOpenWeek: (personId: string, iso?: string) => void;
}> = ({ people, todayIso, onOpenWeek }) => {
  const days = people[0]?.days || [];
  const scroller = useRef<HTMLDivElement>(null);
  // Si no caben todos los días, empieza en la semana de hoy
  useEffect(() => {
    const box = scroller.current;
    const today = box?.querySelector<HTMLElement>('[data-today]');
    const name = box?.querySelector<HTMLElement>('th');
    if (box && today && name) box.scrollLeft = Math.max(0, today.offsetLeft - name.offsetWidth - 40);
  }, [days[0]?.iso, todayIso]);
  const gap = (i: number) => (newWeek(days, i) ? 'pl-2.5' : 'pl-0.5');
  const sticky = 'sticky left-0 z-10 bg-white';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <p className="text-sm text-[#475569]">Horas por día. Toca a una persona o un día para abrir su semana y mover tareas.</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Colores">
          {LEGEND.map(([k, label]) => (
            <li key={k} className="flex items-center gap-1.5 text-xs text-[#475569]"><span className={`w-3.5 h-3.5 rounded ${LOOK[k]}`} aria-hidden="true" />{label}</li>
          ))}
        </ul>
      </div>
      <div ref={scroller} className="overflow-x-auto relative" data-testid="team-month">
        <table className="w-full border-separate border-spacing-y-1 border-spacing-x-0">
          <thead>
            <tr className="text-xs text-[#475569]">
              <th scope="col" className={`${sticky} text-left font-semibold pr-2`}>Persona</th>
              {days.map((d, i) => (
                <th key={d.iso} scope="col" data-today={d.iso === todayIso || undefined} aria-label={`${d.name} ${d.num}`} className={`${gap(i)} pb-1 font-medium text-center`}>
                  <span className={`block rounded-md leading-tight py-0.5 ${d.iso === todayIso ? 'bg-[#ede9fe] text-[#501f92] font-bold' : ''}`}>{DAY_NAMES[new Date(`${d.iso}T12:00:00`).getDay()]}<br />{d.num}</span>
                </th>
              ))}
              <th scope="col" className="pl-3 text-right font-semibold whitespace-nowrap">En el mes</th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id} data-row={p.id}>
                <th scope="row" className={`${sticky} pr-2 text-left font-normal`}>
                  <button type="button" onClick={() => onOpenWeek(p.id)} title={`Abrir la semana de ${p.name}`} className="w-28 sm:w-40 min-h-11 flex items-center gap-2 text-left cursor-pointer group">
                    <UserAvatar name={p.name} initials={p.initials} avatarBg={p.avatarBg} avatarUrl={p.avatarUrl || undefined} size="custom" className="w-8 h-8 rounded-lg text-xs font-bold shrink-0 max-sm:hidden" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-tight text-[#0f172a] group-hover:text-[#501f92] group-hover:underline">{p.name}</span>
                      {p.needs[0] && <span className="block text-xs leading-tight text-[#b91c1c]">{p.needs[0]}</span>}
                    </span>
                  </button>
                </th>
                {p.days.map((d, i) => {
                  const level = levelOf(d, todayIso);
                  const look = `w-full min-w-7 sm:min-w-[22px] h-9 rounded-md flex items-center justify-center text-xs tabular-nums ${LOOK[level]} ${d.iso === todayIso ? 'outline-2 outline-[#8a4dff]' : ''}`;
                  const text = level === 'off' ? '' : short(hoursOf(d, todayIso));
                  return (
                    <td key={d.iso} className={`${gap(i)} p-0`}>
                      {d.iso < todayIso
                        ? <span className={look} title={dayText(d, todayIso)}>{text}<span className="sr-only">{dayText(d, todayIso)}</span></span>
                        : <button type="button" data-cell={d.iso} data-level={level} onClick={() => onOpenWeek(p.id, d.iso)} title={dayText(d, todayIso)} aria-label={`${p.name}, ${dayText(d, todayIso)}`} className={`${look} cursor-pointer hover:brightness-95`}>{text}</button>}
                    </td>
                  );
                })}
                <td className="pl-3 text-right text-xs whitespace-nowrap leading-tight">
                  <span className="block text-sm font-semibold text-[#0f172a]">{short(p.days.reduce((s, d) => s + hoursOf(d, todayIso), 0)) || '0'} h</span>
                  <span className={p.free > 0.05 && !p.away ? 'text-[#047857]' : 'text-[#475569]'}>{p.away ? 'No disponible' : p.free > 0.05 ? `${short(p.free)} h libres` : 'Sin espacio'}</span>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="text-xs text-[#475569]">
              <th scope="row" className={`${sticky} text-left font-semibold pt-2`}>Equipo</th>
              {days.map((d, i) => <td key={d.iso} className={`${gap(i)} pt-2 text-center tabular-nums`}>{short(people.reduce((s, p) => s + hoursOf(p.days[i], todayIso), 0))}</td>)}
              <td className="pl-3 pt-2 text-right text-sm font-semibold text-[#0f172a] whitespace-nowrap">{short(people.reduce((s, p) => s + p.days.reduce((a, d) => a + hoursOf(d, todayIso), 0), 0)) || '0'} h</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
};
