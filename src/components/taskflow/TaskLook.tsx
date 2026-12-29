/**
 * Cómo se ve una tarea en ECO (§46): lo mismo en Mi Día, Capacidad y la atención.
 * - El ÍCONO dice qué tipo de trabajo es (sale del rol de la tarea).
 * - El COLOR dice de qué proyecto es. El rojo no se usa como color de proyecto: es solo para lo vencido o bloqueado.
 */
import React from 'react';
import {
  CheckSquare, ClipboardList, Code2, Compass, Handshake, Lightbulb, MessageCircle, Palette, PenLine, ScanEye, Target, TrendingUp, type LucideIcon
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

/** Grupo con su título: ícono, nombre, total a la derecha y las filas dentro de una tarjeta. */
export const Group: React.FC<{
  icon: LucideIcon;
  title: string;
  total?: string;
  hint?: string;
  /** Secundario: borde punteado y fondo gris, para lo que no es obligación de hoy. */
  quiet?: boolean;
  testId?: string;
  children: React.ReactNode;
}> = ({ icon: Icon, title, total, hint, quiet, testId, children }) => (
  <section aria-label={title} data-testid={testId} className="space-y-2.5">
    <div className="flex items-start gap-2.5">
      <Icon className="w-5 h-5 mt-0.5 shrink-0 text-[#64748b]" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <h3 className="text-base font-semibold text-[#0f172a]">{title}</h3>
        {hint && <p className="text-sm text-[#475569]">{hint}</p>}
      </div>
      {total && <span className="shrink-0 text-sm text-[#475569]">{total}</span>}
    </div>
    <ul className={`rounded-2xl border divide-y ${quiet ? 'border-dashed border-[#cbd5e1] bg-[#f8fafc] divide-[#e2e8f0]' : 'border-[#e2e8f0] bg-white divide-[#f1f5f9]'}`}>{children}</ul>
  </section>
);

/** Fila de Mi Día y Capacidad: ícono, nombre completo, una línea de contexto, cuánto dura y una sola acción. */
export const Row: React.FC<{
  tile: React.ReactNode;
  title: string;
  meta?: React.ReactNode;
  duration?: string;
  onOpen?: () => void;
  action?: React.ReactNode;
  muted?: boolean;
}> = ({ tile, title, meta, duration, onOpen, action, muted }) => (
  <li className="flex flex-wrap sm:flex-nowrap items-center gap-x-3 gap-y-2 p-3 sm:px-5">
    <button type="button" onClick={onOpen} className={`flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left cursor-pointer group ${action ? 'basis-full sm:basis-0' : ''}`}>
      {tile}
      <span className="flex-1 min-w-0">
        <span className={`block text-sm font-medium group-hover:text-[#501f92] ${muted ? 'text-[#475569]' : 'text-[#0f172a]'}`}>{title}</span>
        {meta && <span className="block text-sm text-[#475569] mt-0.5">{meta}</span>}
      </span>
      {duration && <span className="shrink-0 text-sm text-[#475569]">{duration}</span>}
    </button>
    {/* En celular la acción va debajo del texto, alineada con él, para no partir el nombre de la tarea */}
    {action && <span className="pl-10 sm:pl-0 sm:-mr-3 shrink-0">{action}</span>}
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
