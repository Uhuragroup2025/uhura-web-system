import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CLIENT_STATUS_LABEL, isWithClient } from './clientWait';
import { CheckSquare, FolderKanban, Plus, Search } from 'lucide-react';
import type { ProjectSummaryItem, TaskItem } from '../types';
import { getTaskStatusLabel } from './taskEngine';
import { isOpenProject, taskMonth, taskProjectName } from '../time/manualLogSearch';
import { searchEverything, searchSuggestions } from './globalSearch';

type Kind = 'all' | 'tasks' | 'projects';
type Row = { kind: 'task'; id: string; task: TaskItem } | { kind: 'project'; id: string; project: ProjectSummaryItem };

/** Con un tipo elegido hay espacio para mostrar más. */
const MORE = 20;

/**
 * Buscador de arriba (§45 y §60.1): tareas y proyectos en una sola lista. Cada resultado dice qué es, con ícono y
 * palabra; se puede ver solo un tipo; y crear la tarea que falta queda siempre a la vista.
 */
export const GlobalSearchBox: React.FC<{
  tasks: TaskItem[];
  projects: ProjectSummaryItem[];
  isMyTask?: (t: TaskItem) => boolean;
  onOpenTask: (t: TaskItem) => void;
  onOpenProject: (id: string) => void;
  onCreateTask?: (draft: { title: string; projectId?: string }) => void;
  dark?: boolean;
}> = ({ tasks, projects, isMyTask = () => false, onOpenTask, onOpenProject, onCreateTask, dark = false }) => {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind>('all');
  const [open, setOpen] = useState(false);
  /** Fila marcada con las flechas; -1 = ninguna. */
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const typed = query.trim();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, []);

  const found = useMemo(
    () => (open ? searchEverything(tasks, projects, query, isMyTask, kind === 'all' ? undefined : { projects: MORE, tasks: MORE }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, tasks, projects, query, kind]
  );
  const suggested = useMemo(
    () => (open && !typed ? searchSuggestions(tasks, projects, isMyTask) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, typed, tasks, projects]
  );
  const shown = typed ? found : suggested;
  const taskRows: Row[] = kind === 'projects' ? [] : (shown?.tasks || []).map((task) => ({ kind: 'task', id: `t-${task.id}`, task }));
  const projectRows: Row[] = kind === 'tasks' ? [] : (shown?.projects || []).map((project) => ({ kind: 'project', id: `p-${project.id}`, project }));
  // Al buscar, el proyecto va primero: es uno solo y agrupa. Sin escribir nada, primero lo que hay por hacer
  const rows = typed ? [...projectRows, ...taskRows] : [...taskRows, ...projectRows];
  const canCreate = Boolean(onCreateTask) && projects.some(isOpenProject);
  const draft = found?.draft || { title: '' };
  const more = !typed || !found ? 0 : (kind === 'projects' ? 0 : found.totalTasks - found.tasks.length) + (kind === 'tasks' ? 0 : found.totalProjects - found.projects.length);

  const close = () => { setOpen(false); setQuery(''); setKind('all'); setActive(-1); inputRef.current?.blur(); };
  const pick = (row: Row) => { close(); if (row.kind === 'task') onOpenTask(row.task); else onOpenProject(row.project.id); };
  const create = (d: { title: string; projectId?: string }) => { close(); onCreateTask?.(d); };
  const createDraft = () => create({ title: draft.title, projectId: draft.project?.id });
  const marked = active >= 0 && active < rows.length ? active : typed && rows.length ? 0 : -1;

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && rows.length) {
      e.preventDefault();
      setOpen(true);
      const next = e.key === 'ArrowDown' ? (marked + 1) % rows.length : (marked <= 0 ? rows.length : marked) - 1;
      setActive(next);
      document.getElementById(`busca-${rows[next].id}`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && open) {
      e.preventDefault();
      if (marked >= 0) pick(rows[marked]);
      else if (typed && canCreate) createDraft();
    }
  };

  const heading = (text: string) => <li role="presentation" className="px-2.5 pt-2 pb-1 text-xs font-semibold text-[#64748b]">{text}</li>;
  const renderRow = (row: Row, index: number) => {
    const isTask = row.kind === 'task';
    const Icon = isTask ? CheckSquare : FolderKanban;
    const detail = row.kind === 'task'
      ? [
          isWithClient(row.task) ? CLIENT_STATUS_LABEL : getTaskStatusLabel(row.task.status),
          taskProjectName(row.task),
          taskMonth(row.task),
          isMyTask(row.task) ? 'Es tuya' : row.task.assignee?.name && row.task.assignee.name !== '-' ? `La hace ${row.task.assignee.name.split(' ')[0]}` : 'Sin asignar'
        ]
      : [row.project.clientName, !isOpenProject(row.project) && 'Cerrado'];
    return (
      <li
        key={row.id}
        id={`busca-${row.id}`}
        role="option"
        aria-selected={index === marked}
        onClick={() => pick(row)}
        onMouseMove={() => { if (index !== marked) setActive(index); }}
        className={`flex items-center gap-3 px-2.5 py-2 rounded-xl cursor-pointer ${index === marked ? 'bg-[#f1f5f9]' : ''}`}
      >
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${isTask ? 'border border-[#cbd5e1] text-[#475569] bg-white' : 'bg-[#ede9fe] text-[#501f92]'}`}>
          <Icon className="w-4 h-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[#0f172a] line-clamp-2">{isTask ? row.task.title : row.project.name}</span>
          <span className="block text-xs text-[#475569]">{detail.filter(Boolean).join(' · ')}</span>
        </span>
        <span className="text-xs text-[#475569] shrink-0">{isTask ? 'Tarea' : 'Proyecto'}</span>
      </li>
    );
  };

  const tabs: [Kind, string, number][] = [
    ['all', 'Todo', 0],
    ['tasks', 'Tareas', found?.totalTasks || 0],
    ['projects', 'Proyectos', found?.totalProjects || 0]
  ];
  const what = kind === 'tasks' ? 'ninguna tarea' : kind === 'projects' ? 'ningún proyecto' : 'tareas ni proyectos';

  return (
    <div ref={boxRef} data-tour="buscar" className="relative flex-1 min-w-[120px] max-w-none sm:max-w-xs md:max-w-sm lg:max-w-md mx-1">
      <div className="relative">
        <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${dark ? 'text-white/50' : 'text-[#64748b]'}`} aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label="Buscar tareas o proyectos"
          aria-expanded={open}
          aria-controls="busca-lista"
          aria-activedescendant={open && marked >= 0 ? `busca-${rows[marked].id}` : undefined}
          autoComplete="off"
          placeholder="Buscar tareas o proyectos"
          value={query}
          onChange={(e) => { setQuery(e.target.value); setActive(-1); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className={`w-full h-10 pl-9 pr-3 sm:pr-14 rounded-xl text-sm focus:outline-none transition-colors ${
            dark
              ? 'bg-white/5 hover:bg-white/10 focus:bg-white/15 border border-white/10 focus:border-[#d4ff4a] text-white placeholder-white/50'
              : 'bg-[#f8fafc] hover:bg-[#f1f5f9] focus:bg-white border border-[#e2e8f0] focus:border-[#501f92] text-[#0f172a] placeholder:text-[#64748b]'
          }`}
        />
        <kbd className={`hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono px-1.5 py-0.5 rounded pointer-events-none ${dark ? 'text-white/50 bg-white/5 border border-white/10' : 'text-[#64748b] bg-white border border-[#e2e8f0]'}`}>⌘K</kbd>
      </div>

      {open && (
        <div data-testid="search-results" className="fixed left-3 right-3 top-[62px] sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-[32rem] sm:max-w-[calc(100vw-2rem)] bg-white rounded-2xl shadow-xl border border-[#e2e8f0] z-50 overflow-hidden text-left">
          <div role="group" aria-label="Qué buscar" className="m-2 p-1 flex rounded-xl bg-[#f1f5f9]">
            {tabs.map(([key, text, count]) => (
              <button
                key={key}
                type="button"
                aria-pressed={kind === key}
                onClick={() => { setKind(key); setActive(-1); inputRef.current?.focus(); }}
                className={`flex-1 min-h-9 px-2 rounded-lg text-sm cursor-pointer transition-colors ${kind === key ? 'bg-white text-[#501f92] font-semibold shadow-2xs' : 'text-[#475569] hover:text-[#0f172a]'}`}
              >
                {text}{typed && key !== 'all' ? ` ${count}` : ''}
              </button>
            ))}
          </div>

          <ul id="busca-lista" role="listbox" aria-label="Resultados" className="max-h-[52vh] overflow-y-auto px-2 pb-2">
            {!typed && taskRows.length > 0 && heading('Lo tuyo por hacer')}
            {(typed ? projectRows : taskRows).map((r, i) => renderRow(r, i))}
            {!typed && projectRows.length > 0 && heading('Tus proyectos')}
            {(typed ? taskRows : projectRows).map((r, i) => renderRow(r, (typed ? projectRows : taskRows).length + i))}
          </ul>
          {rows.length === 0 && (
            <p className="px-4 pb-4 text-sm text-[#475569]">
              {typed ? `No encontramos ${what} con «${typed}».` : 'Escribe el nombre de una tarea, un proyecto o un cliente.'}
              {typed && kind !== 'projects' && !canCreate && ' Si falta una tarea, pídesela a tu líder.'}
            </p>
          )}
          {more > 0 && <p className="px-4 pb-3 text-xs text-[#475569]">Hay {more} más. {kind === 'all' ? 'Elige «Tareas» o «Proyectos», o escribe' : 'Escribe'} algo más.</p>}

          {canCreate && (
            <div className="p-2 border-t border-[#e2e8f0]">
              <button type="button" onClick={createDraft} className="w-full min-h-11 px-2.5 py-2 rounded-xl text-sm font-semibold text-left flex items-center gap-3 text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer">
                <span className="w-9 h-9 rounded-xl bg-[#501f92] text-white flex items-center justify-center shrink-0"><Plus className="w-4 h-4" aria-hidden="true" /></span>
                <span className="min-w-0 break-words">
                  {draft.project ? `Crear tarea en ${draft.project.name}` : draft.title ? `Crear tarea «${draft.title}»` : 'Crear una tarea nueva'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
