/**
 * Buscador de arriba (§45, 28 Dic 2026): encuentra tareas y proyectos, y si la tarea no existe deja crearla ahí mismo.
 *
 * - Solo busca en lo que la persona puede ver (§39.4): quien llama pasa las tareas y los proyectos ya filtrados.
 * - Todas las palabras deben estar, sin importar tildes, mayúsculas ni el orden.
 * - Primero lo que sirve para trabajar: lo abierto antes que lo terminado y lo propio antes que lo de otros.
 */
import type { ProjectSummaryItem, TaskItem } from '../types';
import { isFinishedTask, isOpenProject, normalizeText, taskProjectName } from '../time/manualLogSearch';

export const MAX_PROJECTS = 4;
export const MAX_TASKS = 8;

export interface GlobalSearchResult {
  projects: ProjectSummaryItem[];
  tasks: TaskItem[];
  /** Cuántos coinciden en total: si hay más de los que se muestran, se avisa. */
  totalProjects: number;
  totalTasks: number;
  /**
   * Cómo empieza la tarea nueva. Si lo buscado es un solo proyecto abierto, la tarea va en ese proyecto y sin título;
   * si no nombra ningún proyecto, lo escrito es el título.
   */
  draft: { title: string; project?: ProjectSummaryItem };
}

export function searchEverything(
  tasks: TaskItem[],
  projects: ProjectSummaryItem[],
  query: string,
  isMine: (t: TaskItem) => boolean
): GlobalSearchResult {
  const terms = normalizeText(query).split(' ').filter(Boolean);
  if (terms.length === 0) return { projects: [], tasks: [], totalProjects: 0, totalTasks: 0, draft: { title: '' } };

  const has = (...parts: (string | null | undefined)[]) => {
    const text = normalizeText(parts.filter(Boolean).join(' '));
    return terms.every((w) => text.includes(w));
  };
  const hitsIn = (name: string) => terms.filter((w) => normalizeText(name).includes(w)).length;

  const foundProjects = projects
    .filter((p) => p.status !== 'Archivado' && has(p.name, p.clientName, p.brand, p.code))
    .sort((a, b) => Number(isOpenProject(b)) - Number(isOpenProject(a)) || hitsIn(b.name) - hitsIn(a.name) || a.name.localeCompare(b.name));

  const foundTasks = tasks
    .filter((t) => !t.isArchived && has(t.title, t.clientName, taskProjectName(t), t.frente, t.assignee?.name))
    .sort((a, b) => {
      const done = Number(isFinishedTask(a)) - Number(isFinishedTask(b));
      if (done) return done;
      const byName = hitsIn(b.title) - hitsIn(a.title) || Number(isMine(b)) - Number(isMine(a));
      if (byName) return byName;
      const byDate = (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
      return isFinishedTask(a) ? -byDate : byDate;
    });

  const open = foundProjects.filter(isOpenProject);
  return {
    projects: foundProjects.slice(0, MAX_PROJECTS),
    tasks: foundTasks.slice(0, MAX_TASKS),
    totalProjects: foundProjects.length,
    totalTasks: foundTasks.length,
    draft: open.length === 1 ? { title: '', project: open[0] } : { title: open.length ? '' : query.trim() }
  };
}
