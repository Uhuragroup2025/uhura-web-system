/**
 * Mover tareas en el calendario (§48): lo mismo en «Mi semana» y en la semana del equipo.
 * Con el ratón se arrastra. En celular o con teclado se toca «Mover» y luego «Mover aquí» en el día.
 */
import React, { useRef, useState } from 'react';
import { Check, CheckSquare } from 'lucide-react';
import type { TaskItem } from './types';
import type { WeekItem } from './schedule/weekPlan';
import type { Placement } from './schedule/moveTask';
import type { DayEntry } from './schedule/dayOrder';
import { workOf, type Tone } from './TaskLook';
import { formatWorkedTime } from '../../utils/formatters';

export interface Moving { task: TaskItem; fromId: string | null; fromIso: string; tap: boolean }

/** Dato de la tarea: vencida en rojo, por cuidar en ámbar o solo informativo. */
export interface TaskNote { text: string; late?: boolean; plain?: boolean }

/** Dónde se soltó dentro del día (§48.9): antes de qué. `null` = de última. */
export interface DropSpot { entries: DayEntry[]; beforeId: string | null }

export interface MoveApi {
  moving: Moving | null;
  canMove: (t: TaskItem) => boolean;
  start: (m: Moving) => void;
  cancel: () => void;
  place: (personId: string, iso: string) => Placement;
  /** ¿Se puede soltar ahí? Si no, al soltar se dice por qué. */
  allowed: (personId: string, iso: string) => boolean;
  drop: (personId: string, iso: string, spot?: DropSpot) => void;
  /** En su mismo día: ¿ahí hay espacio y cambia de lugar? */
  canPlace: (iso: string, spot: DropSpot) => boolean;
}

const DRAG_TYPE = 'application/x-eco-task';
const isTaskDrag = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes(DRAG_TYPE);

/** Un renglón del día y cómo se pinta. */
export interface DayRow extends DayEntry { node: React.ReactNode }

const tapButton = 'w-full min-h-11 rounded-xl border-2 border-dashed border-[#8a4dff] bg-white text-sm font-semibold text-[#501f92] cursor-pointer hover:bg-[#f5f3ff]';

/**
 * Un día que recibe tareas. Mientras se mueve algo, los días donde no se puede quedan apagados.
 * Con `rows`, además se elige el lugar dentro del día: antes o después de otra tarea o de una reunión (§48.9).
 */
export const DropDay: React.FC<{ move?: MoveApi; personId: string; iso: string; label: string; className?: string; rows?: DayRow[]; after?: React.ReactNode; children?: React.ReactNode }> = ({ move, personId, iso, label, className = '', rows = [], after, children }) => {
  const box = useRef<HTMLElement>(null);
  const [over, setOver] = useState(false);
  /** Antes de qué renglón se va a soltar; `null`, de última. */
  const [at, setAt] = useState<string | null>(null);
  const moving = move?.moving;
  const here = Boolean(moving && moving.fromId === personId && moving.fromIso === iso);
  const allowed = Boolean(moving && !here && move!.allowed(personId, iso));
  const spot = (beforeId: string | null) => (rows.length ? { entries: rows, beforeId } : undefined);
  const lastOpen = rows.filter((r) => !r.done || r.kind === 'meeting').pop()?.id;
  const spotAt = (e: React.DragEvent): string | null => {
    const els = Array.from(box.current?.querySelectorAll<HTMLElement>('[data-entry]') || []);
    const rects = els.map((el) => el.getBoundingClientRect());
    // En «Hoy» del equipo las tareas van en varias columnas: ahí manda la izquierda o la derecha
    const columns = rects.some((r, i) => i > 0 && Math.abs(r.top - rects[i - 1].top) < 4 && r.left > rects[i - 1].left);
    const i = rects.findIndex((r) => e.clientY < r.top || (e.clientY <= r.bottom && (columns ? e.clientX < r.left + r.width / 2 : e.clientY < r.top + r.height / 2)));
    return i < 0 ? null : els[i].dataset.entry || null;
  };
  const line = (beforeId: string | null) => Boolean(over && moving && (here ? move!.canPlace(iso, { entries: rows, beforeId }) : allowed));
  const showLine = over && rows.length > 0 && line(at);
  /** Con «Mover», en su mismo día sale un botón en cada lugar donde se puede poner. */
  const tapHere = (beforeId: string | null) => {
    if (!moving?.tap || !here || !move!.canPlace(iso, { entries: rows, beforeId })) return null;
    const next = rows.find((r) => r.id === beforeId);
    return (
      <button type="button" onClick={() => move!.drop(personId, iso, { entries: rows, beforeId })} aria-label={next ? `Mover aquí: antes de ${next.title}` : `Mover aquí: de última, ${label}`} className={`col-span-full ${tapButton}`}>
        Mover aquí
      </button>
    );
  };
  return (
    <section
      ref={box}
      data-day={iso}
      data-person={personId}
      data-drop={moving ? (allowed ? 'yes' : 'no') : undefined}
      aria-label={label}
      onDragEnter={(e) => { if (move && isTaskDrag(e)) e.preventDefault(); }}
      onDragOver={(e) => { if (move && isTaskDrag(e)) { e.preventDefault(); if (!over) setOver(true); const next = spotAt(e); if (next !== at) setAt(next); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { if (!move || !isTaskDrag(e)) return; e.preventDefault(); setOver(false); move.drop(personId, iso, spot(spotAt(e))); }}
      className={`${className} transition ${moving && !allowed && !here ? 'opacity-40' : ''} ${over && allowed ? 'ring-2 ring-[#8a4dff]' : ''}`}
    >
      {children}
      {rows.map((r) => (
        <React.Fragment key={r.id}>
          {tapHere(r.id)}
          <div data-entry={r.id} className={`relative min-w-0 [&>*]:h-full ${showLine && at === r.id ? 'before:absolute before:inset-x-0 before:-top-[7px] before:h-1.5 before:rounded-full before:bg-[#8a4dff]' : ''} ${showLine && at === null && r.id === lastOpen ? 'after:absolute after:inset-x-0 after:-bottom-[7px] after:h-1.5 after:rounded-full after:bg-[#8a4dff]' : ''}`}>
            {r.node}
          </div>
        </React.Fragment>
      ))}
      {tapHere(null)}
      {after}
      {moving?.tap && allowed && (
        <button type="button" onClick={() => move!.drop(personId, iso)} aria-label={`Mover aquí: ${label}`} className={tapButton}>
          Mover aquí
        </button>
      )}
    </section>
  );
};

/** Una tarea en el calendario: ícono del trabajo, horas, nombre completo y proyecto. */
export const TaskBlock: React.FC<{
  item: WeekItem;
  tone: Tone;
  iso: string;
  personId: string | null;
  move?: MoveApi;
  onOpen?: (t: TaskItem) => void;
  notes?: TaskNote[];
  style?: React.CSSProperties;
  className?: string;
  small?: boolean;
}> = ({ item: x, tone, iso, personId, move, onOpen, notes = [], style, className = '', small }) => {
  const work = x.task ? workOf(x.task) : { icon: CheckSquare, label: 'Tarea' };
  const Icon = x.done ? Check : work.icon;
  const task = x.task;
  const movable = Boolean(task && !x.done && move?.canMove(task));
  const begin = (tap: boolean) => move!.start({ task: task!, fromId: personId, fromIso: iso, tap });
  const lifted = Boolean(task && move?.moving?.task.id === task.id);
  const project = task?.projectName || task?.clientName || '';
  return (
    <div
      data-task={x.id}
      draggable={movable}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData(DRAG_TYPE, x.id); begin(false); }}
      onDragEnd={() => move?.cancel()}
      style={{ ...style, backgroundColor: tone.soft }}
      className={`relative w-full rounded-xl ${small ? 'p-2' : 'p-2.5'} flex flex-col gap-1 transition ${movable ? 'cursor-grab active:cursor-grabbing' : ''} ${x.done ? 'opacity-75' : ''} ${lifted ? 'ring-2 ring-[#8a4dff]' : 'hover:brightness-95'} ${className}`}
    >
      <div className="flex items-center gap-2 text-xs font-bold" style={{ color: tone.text }}>
        <Icon className="w-4 h-4 shrink-0" aria-label={x.done ? 'Hecha' : work.label} />
        <span className="flex-1" />
        {movable && (
          <button type="button" onClick={() => begin(true)} aria-label={`Mover ${x.title}`} className="px-3 py-3.5 -my-3.5 underline underline-offset-2 cursor-pointer lg:pointer-fine:sr-only lg:pointer-fine:focus-visible:not-sr-only">
            Mover
          </button>
        )}
        <span className="whitespace-nowrap">{formatWorkedTime(x.hours)}</span>
      </div>
      <div
        role={task && onOpen ? 'button' : undefined}
        tabIndex={task && onOpen ? 0 : undefined}
        onClick={() => task && onOpen?.(task)}
        onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && task && onOpen) { e.preventDefault(); onOpen(task); } }}
        className={`flex-1 flex flex-col gap-1 text-left ${task && onOpen ? 'cursor-pointer' : ''}`}
      >
        <span className={`${small ? 'text-xs' : 'text-sm'} font-semibold leading-snug text-[#0f172a] break-words`}>{x.title}</span>
        {project && <span className="text-xs text-[#475569] break-words">{project}</span>}
        {task?.spreadEvenly && !x.done && <span className="text-xs font-semibold text-[#475569]">{iso ? 'Un poco cada día, todo el mes' : 'Todo el mes'}</span>}
        {notes.map((n) => <span key={n.text} className={`text-xs font-semibold break-words ${n.late ? 'text-[#b91c1c]' : n.plain ? 'text-[#475569]' : 'text-[#92400e]'}`}>{n.text}</span>)}
      </div>
    </div>
  );
};

/** Mientras se mueve con «Mover»: qué se está moviendo y cómo dejarlo. */
export const MovingBar: React.FC<{ move: MoveApi; toPeople?: boolean }> = ({ move, toPeople }) =>
  move.moving?.tap ? (
    <div role="status" className="fixed z-40 top-20 lg:top-auto lg:bottom-20 left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[520px] rounded-2xl bg-white border border-[#ddd6fe] shadow-lg p-3 pl-4 flex items-center gap-3 text-sm text-[#0f172a]">
      <span className="flex-1 min-w-0">Moviendo <strong>«{move.moving.task.title}»</strong>. Toca «Mover aquí» donde la quieras{toPeople ? ', en el día de la persona' : ''}.</span>
      <button type="button" onClick={move.cancel} className="shrink-0 h-11 px-3 rounded-xl font-semibold text-[#501f92] hover:bg-[#ede9fe] cursor-pointer">Cancelar</button>
    </div>
  ) : null;
