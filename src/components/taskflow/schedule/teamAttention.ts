/**
 * «Requiere tu atención» antes de que se venza (§57.4, 30 Dic 2026).
 *
 * - Avisa desde 3 días hábiles antes de la entrega.
 * - Cada quien ve lo suyo y lo de su equipo: las personas que lo tienen como «Líder directo» en su perfil. No hay
 *   nombres escritos en el código: si entra alguien nuevo con ese líder, aparece solo.
 * - Lo que no alcanza por el plan se dice desde 7 días antes, y la lista es de quien organiza el trabajo: al colaborador
 *   no le llega un problema de carga que no puede resolver.
 * - Un líder o Comercial responde por lo suyo: sus tareas no le salen a Dirección (30 Dic 2026).
 */
import type { TaskItem, UserItem } from '../types';
import { taskScheduleDate } from '../auth/taskVisibility';
import { calculateBusinessDays } from '../health/projectHealthEngine';
import { inReview, isBlockedTask } from './dayBlocks';

export const DUE_SOON_DAYS = 3;
/** Días calendario antes de la entrega en que Mi Día dice que una tarea no alcanza (§57.4). */
export const PLAN_NOTICE_DAYS = 7;

export const planNoticeInSight = (due: string, todayIso: string): boolean =>
  Date.parse(`${due.slice(0, 10)}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`) <= PLAN_NOTICE_DAYS * 86400000;

/** «Por ajustar en los próximos días»: para quien puede mover fechas o reasignar. */
export const seesPlanNotices = (accessLevel?: string | null): boolean => accessLevel !== 'collaborator';

/** Responden por su propio trabajo: sus tareas no van a la atención de su líder directo. */
const OWN_WORK_LEVELS = ['leader', 'commercial'];

/** ¿`person` tiene a `leaderId` como líder directo y sus tareas le salen? */
export const reportsTo = (person: (Pick<UserItem, 'id' | 'leaderId' | 'reportsTo'> & { accessLevel?: string }) | null | undefined, leaderId?: string | null): boolean =>
  Boolean(person && leaderId && person.id !== leaderId && !OWN_WORK_LEVELS.includes(person.accessLevel || '') && (person.leaderId === leaderId || person.reportsTo === leaderId));

export const directReports = (users: UserItem[], leaderId?: string | null): UserItem[] =>
  users.filter((u) => (!u.status || u.status.toLowerCase() === 'active') && reportsTo(u, leaderId));

/** Días hábiles que faltan si se entrega dentro del aviso; null si ya venció, falta más, o no depende de quien la hace. */
export function dueSoonDays(t: TaskItem, todayIso: string): number | null {
  if (t.completed || t.isArchived || t.status === 'Done' || inReview(t) || isBlockedTask(t)) return null;
  const due = taskScheduleDate(t)?.slice(0, 10);
  if (!due || due < todayIso) return null;
  const left = calculateBusinessDays(todayIso, due);
  return left <= DUE_SOON_DAYS ? left : null;
}

/** «Vence hoy», «Vence mañana» o «Vence el lunes». */
export const dueSoonText = (due: string, todayIso: string, near: (iso: string, today: string) => string): string => {
  const days = Math.round((Date.parse(`${due.slice(0, 10)}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
  return days === 0 ? 'Vence hoy' : days === 1 ? 'Vence mañana' : `Vence ${near(due.slice(0, 10), todayIso)}`;
};
