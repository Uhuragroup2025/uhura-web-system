/**
 * Revisor que no está (§33.4, 30 Dic 2026).
 *
 * - ECO avisa solo si quien revisa no estará el día de la revisión: el día de la entrega o, si ya se entregó, hoy.
 * - Sugiere a otra persona, nunca a quien hace la tarea.
 * - Esa persona la reemplaza (no se suma) hasta que quien revisa vuelve; ese día le vuelve a tocar sin que nadie haga nada.
 */
import type { TaskItem, TeamAbsenceEvent, UserItem } from '../types';
import { makePersonMatcher, reviewDay, taskReviewers } from '../auth/taskVisibility';

type Reviewer = NonNullable<TaskItem['reviewer']>;

const plain = (name?: string | null) => (name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\(.*?\)/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

export interface ReviewerGap {
  /** Quienes revisan y no estarán ese día. */
  absent: Reviewer[];
  /** Último día de ausencia de quien vuelve primero: con una persona basta para revisar. */
  until: string;
  /** A quién sugiere ECO; null si no hay nadie disponible. */
  substitute: Reviewer | null;
}

/** null si no hay nada que avisar: sin revisión, terminada, o alguien que revisa sí estará. */
export function reviewerGap(task: TaskItem, { users, absences, today }: { users: UserItem[]; absences: TeamAbsenceEvent[]; today: string }): ReviewerGap | null {
  if (task.requiresReview === false || task.completed || task.status === 'Done' || task.isArchived) return null;
  const day = reviewDay(task, today);
  const reviewers = taskReviewers(task, today) as Reviewer[];
  if (!reviewers.length) return null;

  const userOf = (name?: string | null) => users.find((u) => plain(u.name) === plain(name)) || users.find((u) => makePersonMatcher(u, users)({ name: name || '' }));
  // Un permiso de unas horas no cuenta: ese día la persona sí alcanza a revisar
  const awayUntil = (userId?: string) => absences
    .filter((a) => a.userId === userId && a.status !== 'cancelled' && a.allDay !== false && a.startDate <= day && a.endDate >= day)
    .map((a) => a.endDate).sort().pop();

  const ends = reviewers.map((r) => awayUntil(userOf(r.name)?.id));
  if (ends.some((e) => !e)) return null;

  const absentUsers = reviewers.map((r) => userOf(r.name)).filter((u): u is UserItem => Boolean(u));
  const doers = [task.assignee, ...(task.collaborators || [])];
  const canCover = (u: UserItem | undefined): u is UserItem => Boolean(u)
    && (!u!.status || u!.status === 'Active')
    && !awayUntil(u!.id)
    && !absentUsers.some((a) => a.id === u!.id)
    && !(task.assigneeIds || []).includes(u!.id)
    && !(task.assigneeAllocations || []).some((a) => a.userId === u!.id)
    && !doers.some((p) => makePersonMatcher(u, users)(p));

  const roles = absentUsers.map((u) => u.officialRole).filter(Boolean);
  const substitute = [
    userOf(task.projectLead?.name), // 1. el líder del proyecto
    ...absentUsers.map((a) => users.find((u) => u.id === (a.leaderId || a.reportsTo))), // 2. su líder directo
    ...users.filter((u) => u.officialRole && roles.includes(u.officialRole)), // 3. alguien del mismo rol
    ...users.filter((u) => u.accessLevel === 'executive') // 4. Dirección
  ].find(canCover);

  return {
    absent: reviewers,
    until: (ends as string[]).sort()[0],
    substitute: substitute
      ? { name: substitute.name, initials: substitute.initials || '', avatarBg: substitute.avatarBg || 'bg-[#501f92]', role: substitute.officialRole || substitute.jobTitle, avatarUrl: substitute.avatarUrl }
      : null
  };
}

export const coverFrom = (gap: ReviewerGap, person: Reviewer): NonNullable<TaskItem['reviewCover']> =>
  ({ person, forNames: gap.absent.map((r) => r.name), until: gap.until });
