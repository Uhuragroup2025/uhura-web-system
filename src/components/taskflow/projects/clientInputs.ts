/**
 * Insumos del cliente (§57.6, 30 Dic 2026): las notas de seguimiento quedan todas, con fecha y autor, y los que están
 * por resolver salen en las alertas del proyecto desde 5 días hábiles antes de su fecha.
 */
import type { DependencyFollowUp, ProjectDependency, ProjectSummaryItem } from '../types';
import { calculateBusinessDays } from '../health/projectHealthEngine';

export const INPUT_NOTICE_DAYS = 5;

/** De la más reciente a la más antigua. Una nota guardada antes de tener historial cuenta como la primera. */
export function followUpsOf(dep: ProjectDependency): DependencyFollowUp[] {
  if (dep.followUps?.length) return [...dep.followUps].sort((a, b) => b.at.localeCompare(a.at));
  return dep.followUpNotes ? [{ id: `${dep.id}-nota`, at: dep.lastFollowUpAt || dep.updatedAt || dep.requestedAt, byName: dep.followUpOwnerName, note: dep.followUpNotes }] : [];
}

const patch = (project: ProjectSummaryItem, depId: string, change: (d: ProjectDependency) => Partial<ProjectDependency>): ProjectSummaryItem => ({
  ...project,
  dependencies: (project.dependencies || []).map((d) => (d.id === depId ? { ...d, ...change(d), updatedAt: new Date().toISOString() } : d))
});

export const withFollowUp = (project: ProjectSummaryItem, depId: string, note: string, byName?: string, at = new Date().toISOString()): ProjectSummaryItem =>
  patch(project, depId, (d) => ({
    followUps: [{ id: `nota-${at}`, at, byName, note: note.trim() }, ...followUpsOf(d)],
    followUpNotes: note.trim(),
    lastFollowUpAt: at
  }));

export const withReceived = (project: ProjectSummaryItem, depId: string, at = new Date().toISOString()): ProjectSummaryItem =>
  patch(project, depId, () => ({ status: 'received', receivedAt: at, completedAt: at }));

export interface OpenInput { dep: ProjectDependency; daysLate: number; daysLeft: number }

/** Pendientes vencidos o que se necesitan pronto: primero el más atrasado. */
export function openInputs(project: Pick<ProjectSummaryItem, 'dependencies'>, todayIso: string): OpenInput[] {
  return (project.dependencies || [])
    .filter((d) => d.status === 'pending' && d.expectedDate)
    .map((dep) => {
      const due = dep.expectedDate.slice(0, 10);
      return { dep, daysLate: due < todayIso ? calculateBusinessDays(due, todayIso) : 0, daysLeft: due >= todayIso ? calculateBusinessDays(todayIso, due) : 0 };
    })
    .filter((x) => x.daysLate > 0 || x.daysLeft <= INPUT_NOTICE_DAYS)
    .sort((a, b) => b.daysLate - a.daysLate || Number(b.dep.blocking) - Number(a.dep.blocking) || a.daysLeft - b.daysLeft);
}
