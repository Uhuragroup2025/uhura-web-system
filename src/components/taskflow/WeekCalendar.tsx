import React from 'react';
import { CalendarClock, Check, PartyPopper, Plane } from 'lucide-react';
import type { TaskItem } from './types';
import type { WeekItem } from './schedule/weekPlan';
import { dueLabel } from './schedule/dayBlocks';
import { formatWorkedTime } from '../../utils/formatters';
import type { Tone } from './TaskLook';
import { DropDay, TaskBlock, type DayRow, type MoveApi } from './MoveTask';
import { layoutDay, type DayEntry, type DayOrder } from './schedule/dayOrder';
import { timeLabel } from './meetings/teamMeetings';

/** Una reunión del calendario en su día (§63.3). No se mueve en ECO: se cambia en Google Calendar. */
export interface DayMeeting { id: string; title: string; time?: string; hours: number; logged?: boolean; open?: () => void; /** Le toca decir de qué proyecto es: el bloque lo pide. */ asks?: boolean }

export const MeetingBlock: React.FC<{ meeting: DayMeeting; small?: boolean; style?: React.CSSProperties; className?: string }> = ({ meeting: m, small, style, className = '' }) => {
  const body = (
    <>
      <span className="flex items-center gap-2 text-xs font-semibold text-[#475569]">
        {m.logged ? <Check className="w-4 h-4 shrink-0" aria-label="Registrada" /> : <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />}
        <span className="flex-1">{m.time ? timeLabel(m.time) : 'Reunión'}</span>
        <span>{formatWorkedTime(m.hours)}</span>
      </span>
      <span className={`block font-medium leading-snug text-[#334155] ${small ? 'text-xs' : 'text-sm'}`}>{m.title}</span>
      {m.asks && <span className={`block font-semibold text-[#501f92] ${small ? 'text-xs' : 'text-[13px]'}`}>Elegir proyecto</span>}
    </>
  );
  const look = `w-full rounded-xl ${small ? 'p-2' : 'p-2.5'} flex flex-col gap-1 text-left bg-white border border-[#e2e8f0] ${m.logged ? 'opacity-75' : ''} ${className}`;
  return m.open
    ? <button type="button" data-meeting={m.id} onClick={m.open} style={style} className={`${look} cursor-pointer hover:border-[#c4b5fd]`}>{body}</button>
    : <div data-meeting={m.id} style={style} className={look}>{body}</div>;
};

export interface WeekDay {
  /** Orden elegido a mano (§48.9). */
  order?: DayOrder;
  /** Del calendario conectado, por hora. */
  meetings?: DayMeeting[];
  iso: string;
  name: string;
  num: number;
  items: WeekItem[];
  /** Horas del plan (o lo trabajado, si el día ya pasó). */
  plan: number;
  done: number;
  /** Lo que falta por hacer ese día. */
  pending: number;
  free: number;
  over: number;
  /** Ya no cabe más trabajo (80 % de la jornada). */
  full: boolean;
  holiday: boolean;
  /** Festivo que se trabaja solo para estos clientes (§72.2). */
  holidayFor?: string;
  /** Todo el día sin jornada: festivo, vacaciones o permiso. */
  absent: boolean;
}

/** 1 hora = 34 px en computador. En celular los días van uno debajo del otro y el alto es el del texto. */
const PX_PER_HOUR = 34;
const height = (hours: number) => ({ '--h': `${Math.round(hours * PX_PER_HOUR)}px` }) as React.CSSProperties;

/** Las reuniones a su hora y las tareas en su orden, cada una con su bloque. Vale para «Mi semana» y la del equipo. */
export const dayRows = (d: WeekDay, meeting: (m: DayMeeting) => React.ReactNode, task: (x: WeekItem) => React.ReactNode): DayRow[] =>
  layoutDay(
    (d.meetings || []).map((m): DayEntry => ({ id: m.id, kind: 'meeting', title: m.title, hours: m.hours, time: m.time })),
    d.items.map((x): DayEntry => ({ id: x.id, kind: 'task', title: x.title, hours: x.hours, done: x.done })),
    d.order
  ).map((e) => ({ ...e, node: e.kind === 'meeting' ? meeting(d.meetings!.find((m) => m.id === e.id)!) : task(d.items.find((x) => x.id === e.id)!) }));

/** Cómo va el día, en palabras: el mismo texto en «Mi semana» y en la del equipo. */
export const dayStatus = (d: WeekDay, todayIso: string) =>
  d.absent
    ? ''
    : d.holidayFor && d.iso >= todayIso && !(d.over > 0)
    ? `${formatWorkedTime(d.plan)} · Festivo, solo ${d.holidayFor}`
    : d.iso < todayIso
    ? (d.done > 0 ? `${formatWorkedTime(d.done)} cargadas` : 'Sin horas')
    : d.over > 0
    ? `${formatWorkedTime(d.over)} de más`
    : d.iso === todayIso && d.done * 60 >= 1
    ? [d.pending > 0.05 && `${formatWorkedTime(d.pending)} por hacer`, `${formatWorkedTime(d.done)} cargadas`].filter(Boolean).join(', ')
    : d.plan > 0
    ? `${formatWorkedTime(d.plan)}${d.full ? ', lleno' : ''}`
    : 'Sin tareas';

export const WeekCalendar: React.FC<{
  days: WeekDay[];
  todayIso: string;
  selectedIso: string;
  personId: string;
  move?: MoveApi;
  toneOf: (t: Partial<TaskItem>) => Tone;
  lateNoteOf: (taskId: string, iso: string) => string | null;
  onSelectDay: (iso: string) => void;
  onOpenTask?: (task: TaskItem) => void;
}> = ({ days, todayIso, selectedIso, personId, move, toneOf, lateNoteOf, onSelectDay, onOpenTask }) => (
  <div data-testid="week-calendar" className="grid grid-cols-1 lg:grid-cols-5 gap-4 lg:gap-2">
    {days.map((d) => {
      const isToday = d.iso === todayIso;
      const isPast = d.iso < todayIso;
      const rows = dayRows(d, (m) => <MeetingBlock meeting={m} style={height(m.hours)} className="lg:min-h-[var(--h)]" />, (x) => {
        const lateNote = x.done ? null : lateNoteOf(x.id, d.iso);
        const due = isToday && x.task && !x.done ? dueLabel(x.task, todayIso, String) : null;
        return (
          <TaskBlock
            item={x}
            tone={toneOf(x.task || {})}
            iso={d.iso}
            personId={personId}
            move={move}
            onOpen={onOpenTask}
            notes={[...(due?.tone === 'late' ? [{ text: due.text, late: true }] : []), ...(lateNote ? [{ text: lateNote }] : [])]}
            style={height(x.hours)}
            className="lg:min-h-[var(--h)]"
          />
        );
      });
      const free = !isPast && !d.absent && d.free > 0.05 && (
              <div style={height(d.free)} className="lg:min-h-[var(--h)] min-h-10 rounded-xl border border-dashed border-[#cbd5e1] text-xs font-medium text-[#475569] flex items-center justify-center p-2 text-center">
                  {formatWorkedTime(d.free)} libres
                </div>
              );
      return (
        <DropDay key={d.iso} move={move} personId={personId} iso={d.iso} label={`${d.name} ${d.num}`} className={`rounded-2xl p-2 flex flex-col gap-2 ${isToday ? 'bg-[#f5f3ff]' : 'bg-[#f8fafc]'}`} rows={rows} after={free}>
          <button
            type="button"
            onClick={() => onSelectDay(d.iso)}
            aria-pressed={d.iso === selectedIso}
            title="Ver los tiempos registrados de este día"
            className={`w-full px-2 py-2 rounded-xl flex lg:block items-baseline justify-between gap-2 text-left cursor-pointer hover:bg-white ${d.iso === selectedIso ? 'bg-white ring-1 ring-inset ring-[#501f92]' : ''}`}
          >
            <span className="flex items-baseline gap-2">
              <span className={`text-2xl font-bold ${isToday ? 'text-[#501f92]' : isPast ? 'text-[#475569]' : 'text-[#0f172a]'}`}>{d.num}</span>
              <span className={`text-sm font-semibold ${isToday ? 'text-[#501f92]' : 'text-[#475569]'}`}>{isToday ? 'Hoy' : d.name}</span>
            </span>
            <span className={`block text-xs font-medium min-h-4 ${d.over > 0 && !isPast ? 'text-[#b91c1c] font-semibold' : 'text-[#475569]'}`}>{dayStatus(d, todayIso)}</span>
          </button>

          {d.absent && (
            <div className="flex-1 min-h-16 rounded-xl bg-[#e2e8f0]/60 text-[#475569] text-sm font-semibold flex flex-col items-center justify-center gap-1.5 p-3">
              {d.holiday ? <PartyPopper className="w-5 h-5" aria-hidden="true" /> : <Plane className="w-5 h-5" aria-hidden="true" />}
              {d.holiday ? 'Festivo' : 'No disponible'}
            </div>
          )}
        </DropDay>
      );
    })}
  </div>
);
