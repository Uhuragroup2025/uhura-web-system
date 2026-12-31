import assert from 'node:assert/strict';
import type { TaskItem, TeamAbsenceEvent, UserItem } from '../types';
import { getTaskRelation, makePersonMatcher, taskReviewers } from '../auth/taskVisibility';
import { isInTask } from '../auth/permissions';
import { coverFrom, reviewerGap } from './reviewerCover';

const user = (id: string, name: string, p: Partial<UserItem> = {}) => ({ id, name, initials: id, avatarBg: 'bg', status: 'Active', accessLevel: 'collaborator', ...p } as UserItem);
const dir = user('dir', 'Dora Dirección', { accessLevel: 'executive' });
const com = user('com', 'Carla Comercial', { accessLevel: 'commercial', leaderId: 'dir', officialRole: 'Commercial' as UserItem['officialRole'] });
const lead = user('lead', 'Luz Líder', { accessLevel: 'leader', leaderId: 'dir' });
const dev = user('dev', 'Omar Dev', { leaderId: 'lead' });
const users = [dir, com, lead, dev];
const ref = (u: UserItem) => ({ name: u.name, initials: u.id, avatarBg: 'bg' });
const away = (u: UserItem, startDate: string, endDate: string, p: Partial<TeamAbsenceEvent> = {}) => ({ id: `a-${u.id}`, userId: u.id, startDate, endDate, allDay: true, status: 'active', ...p } as TeamAbsenceEvent);
const task = (p: Partial<TaskItem> = {}) => ({ id: 't', title: 'T', status: 'To Do', completed: false, assignee: ref(dev), projectLead: ref(com), dueDate: '2027-01-05', ...p } as TaskItem);
const today = '2026-12-30';
const absences = [away(com, '2026-12-22', '2027-01-06')];
const gapOf = (t: TaskItem, a = absences, day = today) => reviewerGap(t, { users, absences: a, today: day });
const names = (t: TaskItem, day: string) => taskReviewers(t, day).map((r) => r?.name);

// ── Cuándo avisa ──
assert.equal(gapOf(task({ dueDate: '2027-01-29' })), null, 'se entrega cuando ya volvió');
assert.equal(gapOf(task({ requiresReview: false })), null, 'nadie la revisa');
assert.equal(gapOf(task({ status: 'Done', completed: true })), null);
assert.ok(gapOf(task()), 'se entrega mientras no está');
assert.ok(gapOf(task({ dueDate: '2026-12-28' })), 'vencida: se revisará hoy');
assert.ok(gapOf(task({ dueDate: '2027-01-29', status: 'Review' })), 'se entregó antes: espera revisión hoy');
assert.ok(gapOf(task({ dueDate: '2027-02-10' }), [away(com, '2027-02-08', '2027-02-12')]), 'la ausencia es más adelante');
assert.equal(gapOf(task(), [away(com, '2027-01-05', '2027-01-05', { allDay: false })]), null, 'permiso de unas horas');
assert.equal(gapOf(task(), [away(com, '2026-12-22', '2027-01-06', { status: 'cancelled' })]), null);
assert.equal(gapOf(task({ reviewers: [ref(com), ref(lead)] })), null, 'otra persona que revisa sí está');

// ── A quién sugiere ──
assert.equal(gapOf(task())!.substitute?.name, dir.name, 'el líder del proyecto es quien no está: su líder directo');
assert.equal(gapOf(task({ projectLead: ref(lead), reviewers: [ref(com)] }))!.substitute?.name, lead.name, 'primero el líder del proyecto');
assert.equal(gapOf(task({ projectLead: ref(dev), reviewers: [ref(com)] }))!.substitute?.name, dir.name, 'nunca quien la hace');
assert.equal(gapOf(task({ projectLead: ref(lead), reviewers: [ref(com)], collaborators: [ref(lead)] }))!.substitute?.name, dir.name, 'tampoco quien colabora');
assert.equal(gapOf(task(), [...absences, away(dir, '2027-01-04', '2027-01-08')])!.substitute, null, 'nadie disponible ese día');

// ── Reemplaza y vuelve sola ──
const gap = gapOf(task())!;
assert.equal(gap.until, '2027-01-06');
const covered = task({ reviewCover: coverFrom(gap, ref(dir)) });
assert.deepEqual(names(covered, today), [dir.name]);
assert.equal(gapOf(covered), null, 'ya no avisa');
const inReview = { ...covered, status: 'Review' } as TaskItem;
assert.deepEqual(names(inReview, '2027-01-06'), [dir.name]);
assert.deepEqual(names(inReview, '2027-01-07'), [com.name], 'volvió: le toca a ella');
assert.deepEqual(names({ ...covered, dueDate: '2027-01-29' } as TaskItem, today), [com.name], 'la entrega se corrió a después del regreso');
// A quien reemplaza le sale para revisar; a quien no está, no
const relation = (t: TaskItem, u: UserItem, day: string) => getTaskRelation(t, u, makePersonMatcher(u, users), day);
assert.equal(relation(inReview, dir, '2027-01-04'), 'reviewer');
assert.equal(relation(inReview, com, '2027-01-04'), null);
assert.equal(relation(inReview, com, '2027-01-07'), 'reviewer');
assert.ok(isInTask(dir, covered), 'puede abrir la tarea');
// Con dos personas que revisan, solo cambia la que no está
const two = task({ reviewers: [ref(com), ref(lead)], reviewCover: { person: ref(dir), forNames: [com.name], until: '2027-01-06' } });
assert.deepEqual(names(two, today), [dir.name, lead.name]);
// Dos ausentes: hasta que vuelva la primera
assert.equal(gapOf(task({ reviewers: [ref(com), ref(lead)] }), [...absences, away(lead, '2027-01-04', '2027-01-08')])!.until, '2027-01-06');

console.log('reviewerCover: ok');
