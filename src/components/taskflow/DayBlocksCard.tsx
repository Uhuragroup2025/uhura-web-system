import React from 'react';
import { CalendarClock, CheckCircle2, FastForward, ListTodo, Play } from 'lucide-react';
import type { ActiveTimerState, TaskItem } from './types';
import { dueLabel, pendingHours, type DayBlock, type DayBlocks } from './schedule/dayBlocks';
import { isUrgentTask } from './auth/taskVisibility';
import { doneText } from './schedule/nextUp';
import { formatNearDate, formatWorkedTime } from '../../utils/formatters';
import { Group, Row, RowAction, TaskTile, Tile, type Tone } from './TaskLook';

export interface DayBlocksCardProps {
  blocks: DayBlocks;
  todayIso: string;
  activeTimer: ActiveTimerState | null;
  toneOf: (task: TaskItem) => Tone;
  /** «No alcanza para el viernes…» de cada tarea (agenda). */
  lateNoteOf: (taskId: string) => string | null;
  onStartTimer: (task: TaskItem) => void;
  onPauseResumeTimer?: () => void;
  onStopTimer: () => void;
  onOpenTask: (taskId: string) => void;
  /** La que acaba de entregar: la siguiente se presenta como «Sigue esta» (§47.1). */
  justDelivered?: TaskItem | null;
  /** Quién mira: lo que uno mismo movió no se le anuncia. */
  currentUserId?: string;
}

/** Entregar abre la tarea directo en la parte de entrega. */
const openDelivery = (taskId: string) =>
  window.dispatchEvent(new CustomEvent('eco:open-task', { detail: { taskId, focus: 'entregables' } }));

interface Fact { text: string; tone?: 'late' | 'risk' | 'new' | 'due' }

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
const factsOf = ({ task, kind }: DayBlock, todayIso: string, lateNote: string | null, me?: string): Fact[] => {
  const due = dueLabel(task, todayIso, (iso) => formatNearDate(iso, todayIso));
  const spent = (task.consumedSeconds || 0) / 3600;
  const budget = task.budgetedHours || 0;
  const facts: Fact[] = [];
  if (kind === 'revisar') facts.push({ text: task.assignee?.name ? `La hizo ${task.assignee.name.split(' ')[0]}, espera tu revisión` : 'Espera tu revisión' });
  const news = kind === 'hacer' ? planNews(task, todayIso, me) : null;
  if (news) facts.push({ text: news, tone: 'new' });
  if (isUrgentTask(task)) facts.push({ text: 'Urgente', tone: 'late' });
  // Un ajuste en curso se dice una sola vez: quién lo pidió y qué
  if (task.adjustment && task.planChange?.kind === 'adjusted') {
    const who = task.planChange.byId === me ? 'Ajuste' : `${task.planChange.byName.split(' ')[0]} pidió un ajuste`;
    facts.push({ text: task.reworkReason ? `${who}: ${task.reworkReason}` : who, tone: 'new' });
  } else if (task.isRework) facts.push({ text: task.reworkRound ? `Ajuste, ronda ${task.reworkRound}` : 'Ajuste' });
  if (lateNote) facts.push({ text: lateNote, tone: 'risk' });
  else if (due) facts.push({ text: due.text, tone: due.tone === 'late' ? 'late' : 'due' });
  if (kind === 'hacer' && budget > 0 && spent > budget) facts.push({ text: `Lleva ${formatWorkedTime(spent)} de ${formatWorkedTime(budget)}`, tone: 'risk' });
  return facts;
};

const projectOf = (t: TaskItem) => t.projectName || t.board || t.clientName || '';

/** Los datos en una línea, separados por puntos. El color es solo para lo que pide atención. `strong`: la entrega resalta. */
const Facts: React.FC<{ items: Fact[]; strong?: boolean }> = ({ items, strong }) => (
  <>
    {items.filter((f) => f.text).map((f, i) => (
      <React.Fragment key={f.text}>
        {i > 0 && ' · '}
        <span className={f.tone === 'late' ? 'text-[#b91c1c] font-medium' : f.tone === 'risk' ? 'text-[#b45309] font-medium' : f.tone === 'new' ? 'text-[#501f92] font-medium' : f.tone === 'due' && strong ? 'text-[#0f172a] font-medium' : undefined}>{f.text}</span>
      </React.Fragment>
    ))}
  </>
);

export const DayBlocksCard: React.FC<DayBlocksCardProps> = ({ blocks, todayIso, activeTimer, toneOf, lateNoteOf, onStartTimer, onPauseResumeTimer, onStopTimer, onOpenTask, justDelivered, currentUserId }) => {
  const { now, next, soon, ahead, delivered } = blocks;

  const row = (b: DayBlock) => {
    const hours = b.hours || (b.kind === 'hacer' ? pendingHours(b.task) : 0);
    return (
      <Row
        key={b.task.id}
        tile={<TaskTile task={b.task} tone={toneOf(b.task)} review={b.kind === 'revisar'} />}
        title={b.task.title}
        meta={<Facts items={[{ text: projectOf(b.task) }, ...factsOf(b, todayIso, lateNoteOf(b.task.id), currentUserId)]} />}
        duration={hours > 0 ? formatWorkedTime(hours) : undefined}
        onOpen={() => onOpenTask(b.task.id)}
        action={
          b.kind === 'revisar'
            ? <RowAction onClick={() => onOpenTask(b.task.id)} label={`Revisar ${b.task.title}`}>Revisar</RowAction>
            : <RowAction onClick={() => onStartTimer(b.task)} label={`Iniciar ${b.task.title}`}><Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" /> Iniciar</RowAction>
        }
      />
    );
  };

  const running = now && activeTimer?.taskId === now.task.id;
  /** Entregada con el cronómetro sin cerrar: solo falta guardar el tiempo. */
  const unsaved = activeTimer ? delivered.find((t) => t.id === activeTimer.taskId) : undefined;
  /** Recién entregó y todavía no arranca otra: la siguiente resalta. */
  const follows = Boolean((justDelivered || unsaved) && !running);
  const started = Boolean(now && (now.task.consumedSeconds || 0) > 0 && now.task.status !== 'To Do');
  const deliverLabel = now?.task.requiresReview === false ? 'Terminar' : 'Entregar';
  const main = 'h-11 px-5 rounded-xl bg-[#501f92] hover:bg-[#3f1873] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer';
  const side = 'h-11 px-3 rounded-xl text-sm font-medium text-[#501f92] hover:bg-[#ede9fe] cursor-pointer';
  /** Una sola línea (§51.2): de qué proyecto es y cuándo se entrega. Lo que toca hoy va a la derecha, como en las demás. */
  const facts: Fact[] = now ? [{ text: projectOf(now.task) }, ...factsOf(now, todayIso, lateNoteOf(now.task.id), currentUserId)] : [];

  return (
    <div className="space-y-7">
      {(justDelivered || unsaved) && (
        <div role="status" data-testid="day-just-delivered" className="flex flex-wrap items-center gap-x-4 gap-y-3 px-1 mb-3">
          <p className="flex-1 basis-60 flex items-start gap-2.5 text-sm text-[#334155]">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-[#047857]" aria-hidden="true" />
            <span>
              {doneText(unsaved || justDelivered!)}
              {unsaved && ` Falta guardar el tiempo.`}
            </span>
          </p>
          {unsaved && <RowAction onClick={onStopTimer} label={`Guardar el tiempo de ${unsaved.title}`}>Guardar tiempo</RowAction>}
        </div>
      )}
      {now && (
        <section
          aria-label={follows ? 'Sigue esta' : 'Ahora'}
          data-testid="day-now"
          className={`rounded-2xl p-4 sm:p-5 bg-[#f5f3ff] flex flex-wrap items-center gap-x-6 gap-y-4 ${follows ? 'ring-2 ring-[#8a4dff] animate-in fade-in slide-in-from-bottom-2 duration-300' : ''}`}
        >
          <div className="flex-1 basis-72 min-w-0">
            <h3 className="text-sm font-medium text-[#501f92] flex items-center gap-1.5">
              {running && <span className={`w-2 h-2 rounded-full ${activeTimer?.isPaused ? 'bg-[#b45309]' : 'bg-[#501f92] motion-safe:animate-pulse'}`} aria-hidden="true" />}
              {follows ? 'Sigue esta' : running ? (activeTimer?.isPaused ? 'En pausa' : 'Trabajando en esto') : 'Ahora'}
            </h3>
            <button type="button" onClick={() => onOpenTask(now.task.id)} className="block mt-0.5 text-left text-lg sm:text-xl font-semibold leading-snug text-[#0f172a] hover:text-[#501f92] cursor-pointer">
              {now.task.title}
            </button>
            <p data-testid="day-now-facts" className="text-sm text-[#475569] mt-1"><Facts items={facts} strong />{now.hours > 0 && <span className="sm:hidden"> · {formatWorkedTime(now.hours)}</span>}</p>
          </div>
          {now.hours > 0 && <span title="Lo que cabe hoy de esta tarea. Es un tope, no una meta" className="hidden sm:block shrink-0 text-sm text-[#475569]">{formatWorkedTime(now.hours)}</span>}
          <div className="flex items-center gap-x-1 gap-y-2 flex-wrap">
            {running ? (
              <>
                {now.kind === 'hacer' && <button type="button" onClick={() => openDelivery(now.task.id)} className={main}>{deliverLabel}</button>}
                {onPauseResumeTimer && <button type="button" onClick={onPauseResumeTimer} className={side}>{activeTimer?.isPaused ? 'Continuar' : 'Pausar'}</button>}
                <button type="button" onClick={onStopTimer} className={side}>Detener</button>
              </>
            ) : now.kind === 'revisar' ? (
              <button type="button" onClick={() => onOpenTask(now.task.id)} className={main}>Revisar</button>
            ) : (
              <>
                <button type="button" onClick={() => onStartTimer(now.task)} className={main}>
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" /> {started ? 'Continuar' : 'Iniciar'}
                </button>
                {started && <button type="button" onClick={() => openDelivery(now.task.id)} className={side}>{deliverLabel}</button>}
              </>
            )}
          </div>
        </section>
      )}

      {!now && delivered.length > 0 && (
        <div className="flex items-center gap-3 rounded-2xl p-5 bg-[#ecfdf5] text-base font-medium text-[#047857]">
          <CheckCircle2 className="w-6 h-6 shrink-0" aria-hidden="true" /> Terminaste lo de hoy.
        </div>
      )}

      {next.length > 0 && (
        <Group icon={ListTodo} title="Después" total={next.filter((b) => b.hours > 0).length > 1 ? formatWorkedTime(next.reduce((s, b) => s + b.hours, 0)) : undefined} testId="day-next">
          {next.map(row)}
        </Group>
      )}

      {soon.length > 0 && (
        <Group icon={CalendarClock} title="Empieza pronto" hint="No es para hoy, pero el tiempo ya está justo." testId="day-soon">
          {soon.map(row)}
        </Group>
      )}

      {ahead.length > 0 && (
        <Group icon={FastForward} title={now ? 'Si terminas antes' : 'Puedes adelantar'} hint="No es para hoy." quiet testId="day-ahead">
          {ahead.map(row)}
        </Group>
      )}

      {delivered.length > 0 && (
        <Group icon={CheckCircle2} title="Ya entregadas" testId="day-delivered">
          {delivered.map((t) => (
            <Row
              key={t.id}
              tile={<Tile icon={CheckCircle2} tone={{ soft: '#ecfdf5', text: '#047857' }} />}
              title={t.title}
              meta={`${projectOf(t)} · ${t.completed ? 'Completada' : 'En revisión'}`}
              onOpen={() => onOpenTask(t.id)}
              muted
            />
          ))}
        </Group>
      )}
    </div>
  );
};
