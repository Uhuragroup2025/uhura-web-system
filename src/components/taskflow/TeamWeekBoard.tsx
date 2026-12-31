/**
 * La semana del equipo (§48.2, §50.1). Arriba, en tarjetas pequeñas, quién necesita ayuda y por qué: se sabe sin
 * bajar ni abrir nada (§50.8). Al tocar a alguien se abre su semana ahí mismo. Después, quien tiene trabajo y, en
 * compacto, quien no tiene tareas por hacer y puede recibir.
 * Las tareas se mueven de un día a otro o de una persona a otra. Es la misma agenda de Mi Día y de «Mi semana».
 * «Mes» es un calendario de personas por día (`TeamMonthGrid`); al tocar a alguien se abre aquí su semana, de primera.
 */
import React from 'react';
import { CalendarDays, LifeBuoy, UserPlus, UserX, X, type LucideIcon } from 'lucide-react';
import type { TaskItem } from './types';
import { UserAvatar } from './UserAvatar';
import { DropDay, MovingBar, TaskBlock, type MoveApi, type TaskNote } from './MoveTask';
import { MeetingBlock, dayRows, dayStatus, type WeekDay } from './WeekCalendar';
import { TeamMonthGrid } from './TeamMonthGrid';
import { groupByNeed, namedTasks, teamPhrase } from './schedule/teamNeeds';
import type { Tone } from './TaskLook';
import type { WeekItem } from './schedule/weekPlan';
import { formatNearDate, formatWorkedTime } from '../../utils/formatters';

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
  /** Por qué necesita ayuda. Vacío = va bien. */
  needs: string[];
  /** Las tareas vencidas o que no le alcanzan, primero las vencidas. */
  needTasks: string[];
  /** De esas, las que no salen en los días que se ven, con el día en que la agenda las puso. */
  hidden: { item: WeekItem; iso: string; /** Espera a otra tarea: todavía no se puede pasar a un día. */ waits: boolean }[];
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
  /** Desde «Mes»: abre la semana de esa persona. */
  onOpenWeek: (personId: string, iso?: string) => void;
  /** Persona elegida arriba o en «Mes»: sus días quedan abiertos debajo de las tarjetas. */
  focusId?: string | null;
  onFocus: (personId: string | null) => void;
}> = ({ view, people, unassigned, todayIso, header, move, toneOf, notesOf, hoursOf, onOpenTask, onOpenPerson, onOpenWeek, focusId, onFocus }) => {
  const groups = groupByNeed(people);
  const focused = view === 'month' ? undefined : people.find((p) => p.id === focusId);
  const others = (list: BoardPerson[]) => list.filter((p) => p !== focused);
  const help = groups.help;
  const [working, idle] = [others(groups.working), others(groups.idle)];
  const oneDay = view === 'today';
  /** Qué se puede hacer, junto a lo que se mueve y una sola vez. */
  const howTo = <span className="hidden lg:inline">{oneDay ? 'Arrastra una tarea para pasarla a otra persona.' : 'Arrastra una tarea a otro día o a otra persona.'}</span>;
  const tapping = Boolean(move.moving?.tap);
  /** Al soltar una tarea sobre una tarjeta, cae en el primer día con espacio. */
  const dropTarget = (p: BoardPerson) => p.days.find((d) => d.iso >= todayIso && !d.absent && !d.full) || p.days.find((d) => d.iso >= todayIso);

  /** Por qué pide ayuda: la agenda lo dice en el último día de la tarea. */
  const hiddenNotes = (x: WeekItem, personId: string) => (x.task ? notesOf(x.task, 'last', personId) : []);

  const row = (p: BoardPerson) => (
    <div data-row={p.id} className="space-y-2">
      <button type="button" onClick={() => onOpenPerson(p.id)} title={`Ver a ${p.name}`} className="w-full flex items-center gap-3 text-left cursor-pointer group">
        <Photo p={p} />
        <span className="flex-1 min-w-0 sm:flex sm:items-center sm:gap-4">
          <span className="block flex-1 min-w-0">
            <span className="block text-sm font-bold text-[#0f172a] group-hover:text-[#501f92] leading-snug">{p.name}</span>
            {p.live && <span className={`block text-sm ${p.working ? 'font-semibold text-[#047857]' : 'text-[#475569]'}`}>{p.live}</span>}
          </span>
          <span className={`block shrink-0 text-sm font-semibold ${p.free > 0.05 && !p.away ? 'text-[#047857]' : 'text-[#475569]'}`}>{roomText(p)}</span>
        </span>
      </button>

          {!oneDay && !tapping && freeDays(p, todayIso) && <p className="lg:hidden text-sm text-[#475569]">Con espacio: {freeDays(p, todayIso)}</p>}
          <div className="grid gap-2 lg:[grid-template-columns:var(--cols)]" style={{ '--cols': `repeat(${p.days.length}, minmax(0, 1fr))` } as React.CSSProperties}>
            {p.days.map((d) => {
              const isToday = d.iso === todayIso;
              const over = d.over > 0 && d.iso >= todayIso;
              return (
                <DropDay key={d.iso} move={move} personId={p.id} iso={d.iso} label={`${p.name}, ${d.name} ${d.num}`} className={`rounded-xl p-1.5 min-w-0 ${!oneDay && !d.items.length && !d.meetings?.length && !tapping ? 'max-lg:hidden' : ''} ${oneDay ? 'grid content-start sm:grid-cols-2 xl:grid-cols-3 gap-1.5' : 'flex flex-col gap-1.5'} ${isToday ? 'bg-[#f5f3ff]' : 'bg-[#f8fafc]'}`} rows={dayRows(d, (m) => <MeetingBlock small meeting={m} />, (x) => (
                  <TaskBlock small item={x} tone={toneOf(x.task || {})} iso={d.iso} personId={p.id} move={move} onOpen={onOpenTask} notes={x.task && !x.done ? notesOf(x.task, d.iso, p.id) : []} />
                ))}>
                  <span className="col-span-full px-1 py-0.5 text-xs text-[#475569]">
                    <span className={`font-bold ${isToday ? 'text-[#501f92]' : 'text-[#0f172a]'}`}>{isToday ? 'Hoy' : `${d.name} ${d.num}`}</span>
                    <span className={`block ${over ? 'font-semibold text-[#b91c1c]' : ''}`}>
                      {d.absent ? (d.holiday ? 'Festivo' : 'No disponible') : d.iso >= todayIso && !over && !d.full && d.free > 0.05 ? `${formatWorkedTime(d.free)} libres` : dayStatus(d, todayIso)}
                    </span>
                  </span>
                </DropDay>
              );
            })}
          </div>
    </div>
  );

  return (
    <section data-testid="team-week" data-tour="capacidad-equipo" aria-label="El equipo" className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-7">
      <div className="space-y-4">
        {header}
        {people.length > 0 && help.length === 0 && <p data-testid="team-summary" className="text-base text-[#334155]">{teamPhrase(0)}.</p>}
      </div>

      <MovingBar move={move} toPeople />

      {view !== 'month' && help.length > 0 && (
        <Section icon={LifeBuoy} title={teamPhrase(help.length)} hint={`Toca a una persona para ver su ${oneDay ? 'día' : 'semana'} y mover sus tareas.`} testId="team-help">
          <ul className="mt-3 grid gap-2 sm:grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]">
            {help.map((p) => {
              const open = p === focused;
              const target = dropTarget(p);
              const look = `h-full rounded-xl p-2 border ${open ? 'bg-[#f5f3ff] border-[#8a4dff]' : 'bg-[#f8fafc] border-transparent hover:border-[#ddd6fe]'}`;
              const card = (
                <button type="button" aria-expanded={open} onClick={() => onFocus(open ? null : p.id)} className="w-full min-h-14 flex items-start gap-2.5 text-left cursor-pointer group">
                  <Photo p={p} />
                  <span className="block flex-1 min-w-0">
                    <span className="block text-sm font-bold leading-snug text-[#0f172a] group-hover:text-[#501f92]">{p.name}</span>
                    {p.needs.map((n) => <span key={n} className="block text-sm leading-snug font-semibold text-[#b91c1c]">{n}</span>)}
                    {p.needTasks.length > 0 && <span className="block mt-0.5 text-xs leading-snug text-[#475569]">{namedTasks(p.needTasks)}</span>}
                  </span>
                </button>
              );
              return (
                <li key={p.id} data-help={p.id}>
                  {target && !open
                    ? <DropDay move={move} personId={p.id} iso={target.iso} label={`${p.name}, ${target.name} ${target.num}`} className={look}>{card}</DropDay>
                    : <div className={look}>{card}</div>}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {focused && (
        <section data-testid="team-focus" aria-label={`${oneDay ? 'Día' : 'Semana'} de ${focused.name}`} className="!mt-3 scroll-my-24 rounded-2xl border border-[#ddd6fe] p-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-[#475569]">{howTo}</p>
            <button type="button" onClick={() => onFocus(null)} className="shrink-0 min-h-11 md:min-h-9 px-2 inline-flex items-center gap-1 rounded-lg text-sm font-semibold text-[#501f92] hover:bg-[#ede9fe] cursor-pointer"><X className="w-4 h-4" aria-hidden="true" />Cerrar</button>
          </div>
          {focused.hidden.length > 0 && (
            <div data-testid="team-hidden" className="rounded-xl bg-[#fffbeb] p-2.5 space-y-2">
              <p className="px-0.5 text-sm text-[#0f172a]">
                <span className="font-semibold">{focused.hidden.length === 1 ? `Esta tarea no sale en ${oneDay ? 'el día de hoy' : 'esta semana'}.` : `Estas tareas no salen en ${oneDay ? 'el día de hoy' : 'esta semana'}.`}</span>{' '}
                {focused.hidden.every((x) => x.waits)
                  ? `Todavía no ${focused.hidden.length === 1 ? 'puede empezar: ábrela' : 'pueden empezar: ábrelas'} y cambia la entrega.`
                  : `Pásala${focused.hidden.length === 1 ? '' : 's'} a un día, o ábrela${focused.hidden.length === 1 ? '' : 's'} y cambia la entrega.`}
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {focused.hidden.map(({ item, iso }) => (
                  <TaskBlock key={item.id} small item={item} tone={toneOf(item.task || {})} iso={iso} personId={focused.id} move={move} onOpen={onOpenTask} notes={[...(iso ? [{ text: `ECO la puso para ${formatNearDate(iso, todayIso)}`, plain: true }] : []), ...hiddenNotes(item, focused.id)]} />
                ))}
              </div>
            </div>
          )}
          {row(focused)}
        </section>
      )}

      {view === 'month' && people.length > 0 && <TeamMonthGrid people={[...groups.help, ...groups.working, ...groups.idle]} todayIso={todayIso} onOpenWeek={onOpenWeek} />}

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

      {view !== 'month' && working.length > 0 && (
        <Section icon={CalendarDays} title={help.length > 0 ? 'Van bien' : 'Con trabajo'} hint={focused ? undefined : howTo} testId="team-working">
          <ul className="divide-y divide-[#e2e8f0]">{working.map((p) => <li key={p.id} className="py-4">{row(p)}</li>)}</ul>
        </Section>
      )}

      {view !== 'month' && idle.length > 0 && (
        <Section icon={UserPlus} title="Sin tareas por hacer" hint="Pueden recibir trabajo." testId="team-idle">
          <ul className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {idle.map((p) => {
              const target = dropTarget(p);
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
                  {target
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
