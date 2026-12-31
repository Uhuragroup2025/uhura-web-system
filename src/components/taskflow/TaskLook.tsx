/**
 * Cómo se ve una tarea en ECO (§46): lo mismo en Mi Día, Capacidad y la atención.
 * - El ÍCONO dice qué tipo de trabajo es (sale del rol de la tarea).
 * - El COLOR dice de qué proyecto es. El rojo no se usa como color de proyecto: es solo para lo vencido o bloqueado.
 */
import React from 'react';
import {
  CheckSquare, ChevronRight, ClipboardList, Code2, Compass, Handshake, Lightbulb, MessageCircle, Palette, PenLine, Play, ScanEye, Target, TrendingUp, type LucideIcon
} from 'lucide-react';
import type { TaskItem } from './types';

const WORK: { match: RegExp; icon: LucideIcon; label: string }[] = [
  { match: /front-?end|dev|desarroll/i, icon: Code2, label: 'Desarrollo' },
  { match: /creative strategy|estrateg/i, icon: Lightbulb, label: 'Estrategia creativa' },
  { match: /design|diseñ/i, icon: Palette, label: 'Diseño' },
  { match: /community/i, icon: MessageCircle, label: 'Comunidad' },
  { match: /content|copy|contenid/i, icon: PenLine, label: 'Contenido' },
  { match: /traffick?er|growth|digiops|pauta/i, icon: TrendingUp, label: 'Pauta y crecimiento' },
  { match: /client relationship|relación con clientes/i, icon: Handshake, label: 'Relación con el cliente' },
  { match: /comercial/i, icon: Target, label: 'Comercial' },
  { match: /administrativ|finan/i, icon: ClipboardList, label: 'Administrativo' },
  { match: /product|pm\b|lead/i, icon: Compass, label: 'Producto' }
];

/** Tipo de trabajo de la tarea: su rol cotizado o, si no tiene, el de quien la hace. */
export const workOf = (task: Pick<TaskItem, 'budgetedRole' | 'assignee'>): { icon: LucideIcon; label: string } =>
  WORK.find((w) => w.match.test(task.budgetedRole || task.assignee?.role || '')) || { icon: CheckSquare, label: 'Tarea' };

export interface Tone { soft: string; line: string; text: string }

const TONES: Tone[] = [
  { soft: '#ede9fe', line: '#8a4dff', text: '#501f92' }, // morado
  { soft: '#cffafe', line: '#06b6d4', text: '#0e7490' }, // cian
  { soft: '#ecfccb', line: '#84cc16', text: '#4d7c0f' }, // lima
  { soft: '#dbeafe', line: '#3b82f6', text: '#1d4ed8' }, // azul
  { soft: '#fce7f3', line: '#ec4899', text: '#be185d' }, // rosa
  { soft: '#fef3c7', line: '#f59e0b', text: '#b45309' }, // ámbar
  { soft: '#ccfbf1', line: '#14b8a6', text: '#0f766e' }, // verde azulado
  { soft: '#e2e8f0', line: '#64748b', text: '#334155' } // gris
];

const projectName = (t: Partial<TaskItem>) => (t.projectName || t.board || t.clientName || '').trim();

/**
 * Color de cada proyecto. Sale de la lista completa de proyectos con tareas, en orden alfabético, para que sea
 * el mismo en todas las pantallas. En producción el color se guarda en el proyecto.
 */
export const makeProjectTones = (allTasks: TaskItem[]) => {
  const names = Array.from(new Set(allTasks.map(projectName).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'es'));
  const byName = new Map(names.map((n, i) => [n, TONES[i % TONES.length]]));
  return (t: Partial<TaskItem>): Tone => byName.get(projectName(t)) || TONES[TONES.length - 1];
};

/** Cuadro con el ícono. Sin `tone`, gris. */
export const Tile: React.FC<{ icon: LucideIcon; label?: string; tone?: Pick<Tone, 'soft' | 'text'>; className?: string }> = ({ icon: Icon, label, tone, className = '' }) => (
  <span
    title={label}
    className={`w-10 h-10 shrink-0 rounded-xl flex items-center justify-center ${className}`}
    style={{ backgroundColor: tone?.soft || '#f1f5f9', color: tone?.text || '#475569' }}
  >
    <Icon className="w-5 h-5" aria-hidden="true" />
  </span>
);

export const TaskTile: React.FC<{ task: TaskItem; tone: Tone; review?: boolean }> = ({ task, tone, review }) => {
  const work = workOf(task);
  return <Tile icon={review ? ScanEye : work.icon} label={review ? 'Revisión' : work.label} tone={tone} />;
};

/** Grupo con su título: nombre, total a la derecha y las filas dentro de una tarjeta. Sin ícono: lo distingue el tamaño (§61). */
export const Group: React.FC<{
  title: string;
  total?: string;
  hint?: string;
  /** Secundario: borde punteado y fondo gris, para lo que no es obligación de hoy. */
  quiet?: boolean;
  /** Lo que toca ahora: la misma tarjeta, en lila (§51.2). `ring`: acaba de cambiar y resalta. */
  accent?: boolean;
  ring?: boolean;
  testId?: string;
  children: React.ReactNode;
}> = ({ title, total, hint, quiet, accent, ring, testId, children }) => (
  <section aria-label={title} data-testid={testId} className="space-y-3">
    <div className="flex items-baseline gap-2.5 px-1">
      <div className="flex-1 min-w-0">
        <h3 className={`text-lg leading-6 font-semibold tracking-tight ${accent ? 'text-[#501f92]' : 'text-[#0f172a]'}`}>{title}</h3>
        {hint && <p className="text-sm text-[#475569]">{hint}</p>}
      </div>
      {total && <span className="shrink-0 text-sm text-[#475569]">{total}</span>}
    </div>
    <ul className={`rounded-2xl border divide-y ${ring ? 'ring-2 ring-[#8a4dff] animate-in fade-in slide-in-from-bottom-2 duration-300 ' : ''}${accent ? 'border-[#ddd6fe] bg-[#f5f3ff]' : quiet ? 'border-dashed border-[#cbd5e1] bg-[#f8fafc] divide-[#e2e8f0]' : 'border-[#e2e8f0] bg-white divide-[#f1f5f9]'}`}>{children}</ul>
  </section>
);

/** Fila de Mi Día y Capacidad: ícono, nombre completo, una línea de contexto, cuánto dura y una sola acción. */
export const Row: React.FC<{
  tile: React.ReactNode;
  title: string;
  meta?: React.ReactNode;
  duration?: React.ReactNode;
  onOpen?: () => void;
  action?: React.ReactNode;
  /** La acción termina en un botón con fondo: queda alineada con el margen de la tarjeta. */
  solidAction?: boolean;
  muted?: boolean;
  /** Toda la fila abre algo y no hay otra acción: una flecha en lugar de una palabra (§61). */
  chevron?: boolean;
  /** Acción pequeña (el botón redondo): se queda al lado también en celular. */
  inlineAction?: boolean;
  /** Un solo renglón de contexto; lo que no cabe se lee al abrir. */
  oneLine?: boolean;
  /** Qué hace la fila, para los lectores de pantalla. */
  label?: string;
}> = ({ tile, title, meta, duration, onOpen, action, solidAction, muted, chevron, inlineAction, oneLine, label }) => (
  <li className={`flex ${inlineAction ? '' : 'flex-wrap sm:flex-nowrap'} items-center gap-x-3 gap-y-2 px-4 py-3.5 sm:px-5`}>
    <button type="button" onClick={onOpen} aria-label={label} className={`flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left cursor-pointer group ${action && !inlineAction ? 'basis-full sm:basis-0' : ''}`}>
      {tile}
      <span className="flex-1 min-w-0">
        <span className={`block text-[15px] leading-5 font-medium group-hover:text-[#501f92] ${muted ? 'text-[#475569]' : 'text-[#0f172a]'}`}>{title}</span>
        {meta && <span className={`block text-[13px] leading-[18px] text-[#5b6779] mt-0.5 ${oneLine ? 'truncate' : ''}`}>{meta}</span>}
      </span>
      {duration && <span className="shrink-0 text-[13px] text-[#5b6779]">{duration}</span>}
      {chevron && <ChevronRight className="w-4 h-4 shrink-0 text-[#94a3b8] group-hover:text-[#501f92]" aria-hidden="true" />}
    </button>
    {/* En celular la acción va debajo del texto, alineada con él, para no partir el nombre de la tarea */}
    {action && <span className={`sm:pl-0 shrink-0 ${inlineAction ? '' : solidAction ? 'pl-[52px]' : 'pl-10 sm:-mr-3'}`}>{action}</span>}
  </li>
);

/** Acción de una fila: siempre con palabra, sin fondo para que mande la tarea y no el botón (§51.2). */
export const RowAction: React.FC<{ onClick: () => void; label: string; children: React.ReactNode; disabled?: boolean; title?: string }> = ({ onClick, label, children, disabled, title }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    disabled={disabled}
    title={title}
    className="shrink-0 h-11 px-3 rounded-xl text-sm font-medium text-[#501f92] hover:bg-[#f5f3ff] disabled:text-[#475569] disabled:bg-transparent inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-default"
  >
    {children}
  </button>
);

/** Iniciar una tarea que no es la de «Ahora» (§61): un botón redondo, para no repetir la palabra en cada fila. */
export const PlayAction: React.FC<{ onClick: () => void; title: string; disabled?: boolean }> = ({ onClick, title, disabled }) => (
  <button type="button" onClick={onClick} disabled={disabled} aria-label={disabled ? `En curso: ${title}` : `Iniciar ${title}`} title={disabled ? 'En curso' : 'Iniciar'} className="relative w-9 h-9 rounded-full bg-[#f5f3ff] hover:bg-[#ede9fe] text-[#501f92] disabled:text-[#94a3b8] flex items-center justify-center cursor-pointer disabled:cursor-default before:absolute before:-inset-1">
    <Play className="w-3.5 h-3.5 ml-0.5 fill-current" aria-hidden="true" />
  </button>
);
