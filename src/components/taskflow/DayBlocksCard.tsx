import React, { useLayoutEffect, useRef } from 'react';
import { Pause, Play, Square, Timer } from 'lucide-react';
import type { ActiveTimerState, TaskItem } from './types';
import { dueLabel, pendingHours, type DayBlock, type DayBlocks } from './schedule/dayBlocks';
import { makeHours } from './tasks/taskEngine';
import { isUrgentTask, taskScheduleDate } from './auth/taskVisibility';
import { formatClock, formatNearDate, formatWorkedTime } from '../../utils/formatters';
import { TaskStatusBadge } from '../ui/TaskStatusBadge';
import { clientWaitText, isWithClient } from './tasks/clientWait';
import { Group, PlayAction, Row, RowAction, TaskTile, Tile, type Tone } from './TaskLook';

export interface DayBlocksCardProps {
  blocks: DayBlocks;
  todayIso: string;
  activeTimer: ActiveTimerState | null;
  toneOf: (task: TaskItem) => Tone;
  /** «No alcanza para el viernes…» de cada tarea (agenda). */
  lateNoteOf: (taskId: string) => string | null;
  /** «Antes de la reunión de las 12:00 p. m.», si la puso ahí (§48.9). */
  placeNoteOf?: (taskId: string) => string | null;
  /** «Textos» se entregó 2 días tarde. Te quedan 3 días (§64.2). */
  inheritedOf?: (task: TaskItem) => string | null;
  onStartTimer: (task: TaskItem) => void;
  onPauseResumeTimer?: () => void;
  onStopTimer: () => void;
  onOpenTask: (taskId: string) => void;
  /** La que acaba de entregar: la siguiente se presenta como «Sigue esta» (§47.1). */
  justDelivered?: TaskItem | null;
  /** Quién mira: lo que uno mismo movió no se le anuncia. */
  currentUserId?: string;
  /** ¿Se está viendo el reloj de esta tarjeta? Mientras sí, el de arriba (o el de abajo, en celular) se esconde (§50.5). */
  onClockVisible?: (visible: boolean) => void;
}

/** Entregar abre la tarea directo en la parte de entrega. */
const openDelivery = (taskId: string) =>
  window.dispatchEvent(new CustomEvent('eco:open-task', { detail: { taskId, focus: 'entregables' } }));

interface Fact { text: string; tone?: 'late' | 'risk' | 'new' }

/** Lo que otra persona cambió hoy en mi agenda (§48.3). Mañana ya no es novedad. */
const planNews = (t: TaskItem, todayIso: string, me?: string): string | null => {
  const c = t.planChange;
  if (!c || (c.byId && c.byId === me)) return null;
  const at = new Date(c.at);
  if (`${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}` !== todayIso) return null;
  const who = c.byName.split(' ')[0];
  if (c.kind === 'assigned') return `Nueva: te la asignó ${who}`;
  if (c.kind === 'adjusted') return t.adjustment ? null : `${who} pidió ajustes`; // con horas propias, lo dice el ajuste
  return t.plannedDay === todayIso ? `${who} la puso para hoy` : null;
};

/** Lo que hay que saber de la tarea además de cuánto dura. Rojo: vencida o urgente. Ámbar: no alcanza. */
const factsOf = ({ task, kind }: DayBlock, todayIso: string, lateNote: string | null, me?: string, inherited?: string | null): Fact[] => {
  const due = dueLabel(task, todayIso, (iso) => formatNearDate(iso, todayIso));
  const spent = (task.consumedSeconds || 0) / 3600;
  // Pasarse es pasarse de las horas para hacerla; con un ajuste en curso ya cuenta lo apartado (§64.1)
  const budget = task.adjustment ? task.budgetedHours || 0 : makeHours(task);
  const facts: Fact[] = [];
  // El cliente ya debía responder (§70): vuelve a quien la revisa, para preguntarle
  if (isWithClient(task)) facts.push({ text: clientWaitText(task, todayIso, (iso) => formatNearDate(iso, todayIso)), tone: 'risk' });
  else if (kind === 'revisar') facts.push({ text: task.assignee?.name ? `La hizo ${task.assignee.name.split(' ')[0]}, espera tu revisión` : 'Espera tu revisión' });
  const news = kind === 'hacer' ? planNews(task, todayIso, me) : null;
  if (news) facts.push({ text: news, tone: 'new' });
  if (isUrgentTask(task)) facts.push({ text: 'Urgente', tone: 'late' });
  // Un ajuste en curso se dice una sola vez: quién lo pidió y qué
  if (task.adjustment && task.planChange?.kind === 'adjusted') {
    const who = task.planChange.byId === me ? 'Ajuste' : `${task.planChange.byName.split(' ')[0]} pidió un ajuste`;
    facts.push({ text: task.reworkReason ? `${who}: ${task.reworkReason}` : who, tone: 'new' });
  } else if (task.isRework) facts.push({ text: task.reworkRound ? `Ajuste, ronda ${task.reworkRound}` : 'Ajuste' });
  // Si el atraso viene de otra tarea se dice eso con los días que quedan: la entrega ya no hace falta (§64.2)
  if (inherited && kind === 'hacer') facts.push({ text: inherited });
  if (lateNote) facts.push({ text: lateNote, tone: 'risk' });
  else if (due && !inherited) facts.push({ text: due.text, tone: due.tone === 'late' ? 'late' : undefined });
  if (kind === 'hacer' && budget > 0 && spent > budget) facts.push({ text: `Lleva ${formatWorkedTime(spent)} de ${formatWorkedTime(budget)}`, tone: 'risk' });
  return facts;
};

const projectOf = (t: TaskItem) => t.projectName || t.board || t.clientName || '';

/** Los datos en una línea, separados por puntos. El color es solo para lo que pide atención. */
const Facts: React.FC<{ items: Fact[] }> = ({ items }) => (
  <>
    {items.filter((f) => f.text).map((f, i) => (
      <React.Fragment key={f.text}>
        {i > 0 && ' · '}
        <span className={f.tone === 'late' ? 'text-[#b91c1c] font-medium' : f.tone === 'risk' ? 'text-[#b45309] font-medium' : f.tone === 'new' ? 'text-[#501f92] font-medium' : undefined}>{f.text}</span>
      </React.Fragment>
    ))}
  </>
);

/** Entregada con el cronómetro sin cerrar: solo falta guardar el tiempo. */
export const unsavedDelivery = (blocks: DayBlocks, activeTimer: ActiveTimerState | null) =>
  activeTimer ? blocks.delivered.find((t) => t.id === activeTimer.taskId) : undefined;

/** Lo único que falta de una entrega (§61.3): va de primero, con su botón. */
export const UnsavedTimeCard: React.FC<{ task: TaskItem; seconds: number; solid: boolean; onSave: () => void }> = ({ task, seconds, solid, onSave }) => (
  <ul data-testid="day-unsaved" aria-label="Horas sin cargar" className={`rounded-2xl border ${solid ? 'border-[#ddd6fe] bg-[#f5f3ff]' : 'border-[#e2e8f0] bg-white'}`}>
    <Row
      tile={<Tile icon={Timer} tone={{ soft: solid ? '#ffffff' : '#f5f3ff', text: '#501f92' }} />}
      title={seconds >= 60 ? `Carga tus ${formatWorkedTime(seconds / 3600)}` : 'Carga tu tiempo'}
      meta={`${task.title} · ya entregada`}
      onOpen={onSave}
      solidAction={solid}
      action={solid
        ? <button type="button" onClick={onSave} aria-label={`Cargar las horas de ${task.title}`} className="relative h-9 px-3.5 rounded-xl bg-[#501f92] hover:bg-[#3f1873] text-white text-sm font-medium cursor-pointer before:absolute before:inset-x-0 before:-inset-y-1">Cargar</button>
        : <RowAction onClick={onSave} label={`Cargar las horas de ${task.title}`}>Cargar</RowAction>}
    />
  </ul>
);

/**
 * Ya entregadas (§61.3): el mismo estado que se ve en Tareas, dicho una vez, y al lado los nombres seguidos.
 * No piden nada, así que no ocupan una fila cada una.
 */
export const DeliveredList: React.FC<{ tasks: TaskItem[]; onOpenTask: (taskId: string) => void }> = ({ tasks, onOpenTask }) => {
  const groups = [
    { status: 'Review', list: tasks.filter((t) => !t.completed && !isWithClient(t)) },
    { status: 'Client', list: tasks.filter((t) => isWithClient(t)) },
    { status: 'Done', list: tasks.filter((t) => t.completed) }
  ].filter((g) => g.list.length > 0);
  if (groups.length === 0) return null;
  return (
    <section aria-label="Ya entregadas" data-testid="day-delivered" className="px-1 space-y-1">
      {groups.map((g) => (
        <div key={g.status} className="flex items-start gap-3">
          <TaskStatusBadge status={g.status} className="shrink-0 mt-1" />
          <ul className="min-w-0 flex flex-wrap gap-x-4">
            {g.list.map((t) => (
              <li key={t.id} className="min-w-0 max-w-full">
                <button type="button" onClick={() => onOpenTask(t.id)} title={projectOf(t)} className={`relative block max-w-full truncate leading-8 text-left text-sm text-[#5b6779] hover:text-[#501f92] cursor-pointer before:absolute before:inset-x-0 before:-inset-y-1 ${t.completed ? 'line-through' : ''}`}>{t.title}</button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
};

export const DayBlocksCard: React.FC<DayBlocksCardProps> = ({ blocks, todayIso, activeTimer, toneOf, lateNoteOf, placeNoteOf, inheritedOf, onStartTimer, onPauseResumeTimer, onStopTimer, onOpenTask, justDelivered, currentUserId, onClockVisible }) => {
  const { now, next, soon, ahead, freeHours } = blocks;

  /** «Si alcanzas»: el día en que le tocaba, si no es el de la entrega. Así se entiende por qué va de primera. */
  const dayFact = (b: DayBlock): Fact[] =>
    b.day && b.day > todayIso && b.day !== taskScheduleDate(b.task) ? [{ text: `Te toca ${/^el /.test(formatNearDate(b.day, todayIso)) ? '' : 'el '}${formatNearDate(b.day, todayIso)}` }] : [];

  const placeFact = (b: DayBlock): Fact[] => { const text = placeNoteOf?.(b.task.id); return text ? [{ text }] : []; };

  const row = (b: DayBlock) => {
    const hours = b.hours || (b.kind === 'hacer' ? pendingHours(b.task) : 0);
    return (
      <Row
        key={b.task.id}
        tile={<TaskTile task={b.task} tone={toneOf(b.task)} review={b.kind === 'revisar'} />}
        title={b.task.title}
        meta={<Facts items={[{ text: projectOf(b.task) }, ...dayFact(b), ...placeFact(b), ...factsOf(b, todayIso, lateNoteOf(b.task.id), currentUserId, inheritedOf?.(b.task))]} />}
        duration={hours > 0 ? formatWorkedTime(hours) : undefined}
        onOpen={() => onOpenTask(b.task.id)}
        inlineAction={b.kind !== 'revisar'}
        action={
          b.kind === 'revisar'
            ? <RowAction onClick={() => onOpenTask(b.task.id)} label={`Revisar ${b.task.title}`}>Revisar</RowAction>
            : <PlayAction onClick={() => onStartTimer(b.task)} title={b.task.title} />
        }
      />
    );
  };

  const running = now && activeTimer?.taskId === now.task.id;
  const clockRef = useRef<HTMLSpanElement>(null);
  const nowId = now?.task.id;
  // Antes de pintar: si se espera al observador, el reloj de arriba alcanza a salir y desaparece
  useLayoutEffect(() => {
    const el = clockRef.current;
    if (!running || !el || !onClockVisible) return;
    // Los 72 px descuentan el encabezado y el menú de abajo en celular, que tapan la página
    const box = el.getBoundingClientRect();
    onClockVisible(box.bottom > 72 && box.top < window.innerHeight - 72);
    const seen = new IntersectionObserver(([e]) => onClockVisible(e.isIntersecting), { rootMargin: '-72px 0px -72px 0px' });
    seen.observe(el);
    return () => { seen.disconnect(); onClockVisible(false); };
  }, [running, nowId, onClockVisible]);
  const unsaved = unsavedDelivery(blocks, activeTimer);
  /** Recién entregó y todavía no arranca otra: la siguiente resalta. */
  const follows = Boolean((justDelivered || unsaved) && !running);
  const started = Boolean(now && (now.task.consumedSeconds || 0) > 0 && now.task.status !== 'To Do');
  const deliverLabel = now?.task.requiresReview === false ? 'Terminar' : 'Entregar';
  /** 36 px a la vista; el área que responde al toque sigue siendo de 44 */
  const main = 'relative h-9 px-3.5 rounded-xl bg-[#501f92] hover:bg-[#3f1873] text-white text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer before:absolute before:inset-x-0 before:-inset-y-1';
  const side = 'h-11 px-3 rounded-xl text-sm font-medium text-[#501f92] hover:bg-[#ede9fe] cursor-pointer';
  // Los mismos colores del cronómetro de arriba: amarillo pausa, verde continúa, rojo detiene
  const icon = 'relative w-9 h-9 rounded-xl text-white inline-flex items-center justify-center cursor-pointer before:absolute before:-inset-1';
  const nowFacts = now ? [...(running ? [] : placeFact(now)), ...factsOf(now, todayIso, lateNoteOf(now.task.id), currentUserId, inheritedOf?.(now.task))] : [];
  /** En un solo renglón, para que la tarjeta mida lo mismo que las demás aunque lleve más botones: se recorta el nombre del proyecto, nunca la entrega. Un texto largo (la razón de un ajuste) sí baja de renglón. */
  const oneLine = nowFacts.reduce((n, f) => n + f.text.length, 0) <= 45;
  const nowMeta = now && (oneLine && projectOf(now.task) && nowFacts.length > 0
    ? <span className="sm:flex"><span className="sm:truncate" title={projectOf(now.task)}>{projectOf(now.task)}</span><span className="sm:shrink-0 whitespace-pre-wrap sm:whitespace-pre"> · <Facts items={nowFacts} /></span></span>
    : <Facts items={[{ text: projectOf(now.task) }, ...nowFacts]} />);

  return (
    <div className="space-y-8">
      {now && (
        <Group
          title={follows ? 'Sigue esta' : running ? (activeTimer?.isPaused ? 'En pausa' : 'Trabajando en esto') : 'Ahora'}
          accent
          ring={follows}
          testId="day-now"
        >
          <Row
            tile={<TaskTile task={now.task} tone={{ ...toneOf(now.task), soft: '#ffffff' }} review={now.kind === 'revisar'} />}
            title={now.task.title}
            meta={nowMeta}
            duration={running && activeTimer
              ? <span ref={clockRef} data-testid="day-clock" className="text-base font-semibold tabular-nums text-[#501f92]">{formatClock(activeTimer.elapsedSeconds)}</span>
              : now.hours > 0 ? formatWorkedTime(now.hours) : undefined}
            onOpen={() => onOpenTask(now.task.id)}
            solidAction
            action={
              <span className={`flex items-center ${running ? 'gap-2' : 'gap-1'} ${!running && started && now.kind === 'hacer' ? '-ml-3 sm:ml-0' : ''}`}>
                {running ? (
                  <>
                    {onPauseResumeTimer && (
                      <button type="button" onClick={onPauseResumeTimer} aria-label={activeTimer?.isPaused ? 'Continuar' : 'Pausar'} title={activeTimer?.isPaused ? 'Continuar' : 'Pausar'} className={`${icon} ${activeTimer?.isPaused ? 'bg-[#10b981] hover:bg-[#059669]' : 'bg-[#f59e0b] hover:bg-[#d97706]'}`}>
                        {activeTimer?.isPaused ? <Play className="w-4 h-4 fill-current" aria-hidden="true" /> : <Pause className="w-4 h-4 fill-current" aria-hidden="true" />}
                      </button>
                    )}
                    <button type="button" onClick={onStopTimer} aria-label="Detener" title="Detener y cargar horas" className={`${icon} bg-[#dc2626] hover:bg-[#b91c1c]`}>
                      <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                    </button>
                    {now.kind === 'hacer' && <button type="button" onClick={() => openDelivery(now.task.id)} className={main}>{deliverLabel}</button>}
                  </>
                ) : now.kind === 'revisar' ? (
                  <button type="button" onClick={() => onOpenTask(now.task.id)} className={main}>Revisar</button>
                ) : (
                  <>
                    {started && <button type="button" onClick={() => openDelivery(now.task.id)} className={side}>{deliverLabel}</button>}
                    <button type="button" onClick={() => onStartTimer(now.task)} className={main}>
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" /> {started ? 'Continuar' : 'Iniciar'}
                    </button>
                  </>
                )}
              </span>
            }
          />
        </Group>
      )}

      {next.length > 0 && (
        <Group title="Después" total={next.filter((b) => b.hours > 0).length > 1 ? formatWorkedTime(next.reduce((s, b) => s + b.hours, 0)) : undefined} testId="day-next">
          {next.map(row)}
        </Group>
      )}

      {soon.length > 0 && (
        <Group title="Empieza pronto" testId="day-soon">
          {soon.map(row)}
        </Group>
      )}

      {ahead.length > 0 && (
        <Group title={now ? 'Si alcanzas' : '¿Qué tal si adelantas?'} total={now && Number.isFinite(freeHours) ? `Te quedan ${formatWorkedTime(freeHours)}` : undefined} quiet testId="day-ahead">
          {ahead.map(row)}
        </Group>
      )}
    </div>
  );
};
