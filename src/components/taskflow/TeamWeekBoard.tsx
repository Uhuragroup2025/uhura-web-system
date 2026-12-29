/**
 * La semana del equipo (§48.2, §50.1): una sola vista por persona. Primero quien necesita ayuda, después quien
 * tiene trabajo y al final, en compacto, quien no tiene tareas por hacer y puede recibir.
 * Las tareas se mueven de un día a otro o de una persona a otra. Es la misma agenda de Mi Día y de «Mi semana».
 * En «Mes» cada columna es una semana, sin tareas: solo cuánto tiene y cuánto le queda libre.
 */
import React from 'react';
import { CalendarDays, LifeBuoy, UserPlus, UserX, type LucideIcon } from 'lucide-react';
import type { TaskItem } from './types';
import { UserAvatar } from './UserAvatar';
import { DropDay, MovingBar, TaskBlock, type MoveApi, type TaskNote } from './MoveTask';
import { dayStatus, type WeekDay } from './WeekCalendar';
import { groupByNeed, teamPhrase } from './schedule/teamNeeds';
import type { Tone } from './TaskLook';
import { formatWorkedTime } from '../../utils/formatters';

export interface BoardWeek {
  key: string;
  /** «29 – 31 Dic» */
  label: string;
  /** Semanas desde esta: abre esa semana. Las que ya pasaron no se abren. */
  offset: number;
  past: boolean;
  away: boolean;
  pending: number;
  done: number;
  free: number;
}

export interface BoardPerson {
  id: string;
  name: string;
  initials: string;
  avatarBg: string;
  avatarUrl?: string | null;
  /** «Ahora en «X»» o «Hoy lleva 2 h». Vacío si hoy no ha registrado. */
  live: string;
  working: boolean;
  days: WeekDay[];
  /** Solo en «Mes». */
  weeks: BoardWeek[];
  /** Por qué necesita ayuda. Vacío = va bien. */
  needs: string[];
  busy: boolean;
  /** Horas libres desde hoy en estos días. */
  free: number;
  away: boolean;
}

/** «hoy, jueves y viernes»: en celular, los días sin tareas se dicen en una línea. */
const freeDays = (p: BoardPerson, todayIso: string) => {
  const names = p.days.filter((d) => d.iso >= todayIso && !d.absent && !d.full && d.free >= 1).map((d) => (d.iso === todayIso ? 'hoy' : d.name.toLowerCase()));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] || '';
};

const roomText = (p: BoardPerson) => (p.away ? 'No disponible' : p.free > 0.05 ? `${formatWorkedTime(p.free)} libres` : 'Sin espacio');

const Photo: React.FC<{ p: BoardPerson }> = ({ p }) => (
  <UserAvatar name={p.name} initials={p.initials} avatarBg={p.avatarBg} avatarUrl={p.avatarUrl || undefined} size="lg" className="w-11 h-11 rounded-xl text-sm font-bold shrink-0" />
);

const Section: React.FC<{ icon: LucideIcon; title: string; hint?: React.ReactNode; testId: string; children: React.ReactNode }> = ({ icon: Icon, title, hint, testId, children }) => (
  <section aria-label={title} data-testid={testId}>
    <div className="flex items-start gap-2.5">
      <Icon className="w-5 h-5 mt-0.5 shrink-0 text-[#501f92]" aria-hidden="true" />
      <div>
        <h4 className="text-base font-semibold text-[#0f172a]">{title}</h4>
        {hint && <p className="text-sm text-[#475569]">{hint}</p>}
      </div>
    </div>
    {children}
  </section>
);

export const TeamWeekBoard: React.FC<{
  view: 'today' | 'week' | 'month';
  people: BoardPerson[];
  unassigned: TaskItem[];
  todayIso: string;
  /** Qué periodo se ve y a quién. */
  header: React.ReactNode;
  move: MoveApi;
  toneOf: (t: Partial<TaskItem>) => Tone;
  notesOf: (t: TaskItem, iso: string, personId: string | null) => TaskNote[];
  hoursOf: (t: TaskItem) => number;
  onOpenTask?: (t: TaskItem) => void;
  onOpenPerson: (id: string) => void;
  onOpenWeek: (offset: number) => void;
}> = ({ view, people, unassigned, todayIso, header, move, toneOf, notesOf, hoursOf, onOpenTask, onOpenPerson, onOpenWeek }) => {
  const { help, working, idle } = groupByNeed(people);
  const oneDay = view === 'today';
  /** Qué se puede hacer, junto a lo que se mueve y una sola vez. */
  const howTo = view === 'month'
    ? 'Toca una semana para ver sus tareas.'
    : <span className="hidden lg:inline">{oneDay ? 'Arrastra una tarea para pasarla a otra persona.' : 'Arrastra una tarea a otro día o a otra persona.'}</span>;
  const tapping = Boolean(move.moving?.tap);

  const row = (p: BoardPerson) => (
    <li key={p.id} data-row={p.id} className="py-4 space-y-2">
      <button type="button" onClick={() => onOpenPerson(p.id)} title={`Ver a ${p.name}`} className="w-full flex items-center gap-3 text-left cursor-pointer group">
        <Photo p={p} />
        <span className="flex-1 min-w-0 sm:flex sm:items-center sm:gap-4">
          <span className="block flex-1 min-w-0">
            <span className="block text-sm font-bold text-[#0f172a] group-hover:text-[#501f92] leading-snug">{p.name}</span>
            {(p.needs.length > 0 || p.live) && (
              <span className="block text-sm text-[#475569]">
                {p.needs.length > 0 && <span className="font-semibold text-[#b91c1c]">{p.needs.join(', ')}</span>}
                {p.needs.length > 0 && p.live && ' · '}
                {p.live && <span className={p.working ? 'font-semibold text-[#047857]' : undefined}>{p.live}</span>}
              </span>
            )}
          </span>
          <span className={`block shrink-0 text-sm font-semibold ${p.free > 0.05 && !p.away ? 'text-[#047857]' : 'text-[#475569]'}`}>{roomText(p)}</span>
        </span>
      </button>

      {view === 'month' ? (
        <div className="grid gap-2 lg:[grid-template-columns:var(--cols)]" style={{ '--cols': `repeat(${p.weeks.length}, minmax(0, 1fr))` } as React.CSSProperties}>
          {p.weeks.map((w) => {
            const text = w.past
              ? (w.done > 0 ? `${formatWorkedTime(w.done)} registradas` : 'Sin registro')
              : w.away ? 'No disponible'
              : [w.pending > 0.05 ? `${formatWorkedTime(w.pending)} por hacer` : 'Sin tareas', w.free > 0.05 ? `${formatWorkedTime(w.free)} libres` : 'sin espacio'].join(', ');
            const box = `block w-full rounded-xl p-3 text-left text-sm ${w.offset === 0 ? 'bg-[#f5f3ff]' : 'bg-[#f8fafc]'}`;
            const inner = <><span className="font-bold text-[#0f172a]">{w.offset === 0 ? 'Esta semana' : w.label}</span><span className="block text-[#475569]">{text}</span></>;
            return w.past
              ? <span key={w.key} className={`${box} ${w.done > 0 ? '' : 'max-lg:hidden'}`}>{inner}</span>
              : <button key={w.key} type="button" onClick={() => onOpenWeek(w.offset)} title="Ver esa semana" className={`${box} cursor-pointer hover:brightness-95`}>{inner}</button>;
          })}
        </div>
      ) : (
        <>
          {!oneDay && !tapping && freeDays(p, todayIso) && <p className="lg:hidden text-sm text-[#475569]">Con espacio: {freeDays(p, todayIso)}</p>}
          <div className="grid gap-2 lg:[grid-template-columns:var(--cols)]" style={{ '--cols': `repeat(${p.days.length}, minmax(0, 1fr))` } as React.CSSProperties}>
            {p.days.map((d) => {
              const isToday = d.iso === todayIso;
              const over = d.over > 0 && d.iso >= todayIso;
              return (
                <DropDay key={d.iso} move={move} personId={p.id} iso={d.iso} label={`${p.name}, ${d.name} ${d.num}`} className={`rounded-xl p-1.5 min-w-0 ${!oneDay && !d.items.length && !tapping ? 'max-lg:hidden' : ''} ${oneDay ? 'grid content-start sm:grid-cols-2 xl:grid-cols-3 gap-1.5' : 'flex flex-col gap-1.5'} ${isToday ? 'bg-[#f5f3ff]' : 'bg-[#f8fafc]'}`}>
                  <span className="col-span-full px-1 py-0.5 text-xs text-[#475569]">
                    <span className={`font-bold ${isToday ? 'text-[#501f92]' : 'text-[#0f172a]'}`}>{isToday ? 'Hoy' : `${d.name} ${d.num}`}</span>
                    <span className={`block ${over ? 'font-semibold text-[#b91c1c]' : ''}`}>
                      {d.absent ? (d.holiday ? 'Festivo' : 'No disponible') : d.iso >= todayIso && !over && !d.full && d.free > 0.05 ? `${formatWorkedTime(d.free)} libres` : dayStatus(d, todayIso)}
                    </span>
                  </span>
                  {d.items.map((x) => (
                    <TaskBlock key={x.id} small item={x} tone={toneOf(x.task || {})} iso={d.iso} personId={p.id} move={move} onOpen={onOpenTask} notes={x.task && !x.done ? notesOf(x.task, d.iso, p.id) : []} />
                  ))}
                </DropDay>
              );
            })}
          </div>
        </>
      )}
    </li>
  );

  return (
    <section data-testid="team-week" data-tour="capacidad-equipo" aria-label="El equipo" className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-7">
      <div className="space-y-4">
        {header}
        {people.length > 0 && <p data-testid="team-summary" className="text-base text-[#334155]">{teamPhrase(help.length)}</p>}
      </div>

      <MovingBar move={move} toPeople />

      {unassigned.length > 0 && (
        <div data-testid="team-unassigned" data-tour="capacidad-sin-asignar">
          <Section icon={UserX} testId="team-unassigned-list" title="Sin responsable" hint={`${unassigned.length === 1 ? '1 tarea' : `${unassigned.length} tareas`}, ${formatWorkedTime(unassigned.reduce((s, t) => s + hoursOf(t), 0))} por asignar.`}>
            <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-2 rounded-2xl bg-[#fffbeb] p-2">
              {unassigned.map((t) => (
                <TaskBlock key={t.id} small item={{ id: t.id, title: t.title, hours: hoursOf(t), done: false, task: t }} tone={toneOf(t)} iso="" personId={null} move={view === 'month' ? undefined : move} onOpen={onOpenTask} notes={notesOf(t, '', null)} />
              ))}
            </div>
          </Section>
        </div>
      )}

      {help.length > 0 && (
        <Section icon={LifeBuoy} title="Necesitan ayuda" hint={howTo} testId="team-help">
          <ul className="divide-y divide-[#e2e8f0]">{help.map(row)}</ul>
        </Section>
      )}

      {working.length > 0 && (
        <Section icon={CalendarDays} title={help.length > 0 ? 'Van bien' : 'Con trabajo'} hint={help.length > 0 ? undefined : howTo} testId="team-working">
          <ul className="divide-y divide-[#e2e8f0]">{working.map(row)}</ul>
        </Section>
      )}

      {idle.length > 0 && (
        <Section icon={UserPlus} title="Sin tareas por hacer" hint="Pueden recibir trabajo." testId="team-idle">
          <ul className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {idle.map((p) => {
              const target = p.days.find((d) => d.iso >= todayIso && !d.absent && !d.full) || p.days.find((d) => d.iso >= todayIso);
              const card = (
                <button type="button" onClick={() => onOpenPerson(p.id)} title={`Ver a ${p.name}`} className="w-full min-h-14 flex items-center gap-2.5 text-left cursor-pointer group">
                  <Photo p={p} />
                  <span className="flex-1 min-w-0 max-sm:flex max-sm:items-center max-sm:gap-3">
                    <span className="block flex-1 min-w-0">
                      <span className="block text-sm font-bold leading-snug text-[#0f172a] group-hover:text-[#501f92]">{p.name}</span>
                      {p.live && !p.away && <span className={`block text-sm ${p.working ? 'font-semibold text-[#047857]' : 'text-[#475569]'}`}>{p.live}</span>}
                    </span>
                    <span className={`block shrink-0 text-sm ${p.away ? 'text-[#475569]' : 'text-[#047857]'}`}>{roomText(p)}</span>
                  </span>
                </button>
              );
              return (
                <li key={p.id} data-row={p.id}>
                  {target && view !== 'month'
                    ? <DropDay move={move} personId={p.id} iso={target.iso} label={`${p.name}, ${target.name} ${target.num}`} className="h-full rounded-xl p-2 bg-[#f8fafc] space-y-2">{card}</DropDay>
                    : <div className="h-full rounded-xl p-2 bg-[#f8fafc]">{card}</div>}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {people.length === 0 && <p className="p-6 text-center text-sm text-[#475569] rounded-xl bg-[#f8fafc]">No hay personas en esta área. Prueba con otra.</p>}
    </section>
  );
};
