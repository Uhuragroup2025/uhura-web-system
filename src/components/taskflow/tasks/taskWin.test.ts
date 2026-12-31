import assert from 'node:assert/strict';
import type { TaskItem } from '../types';
import { approvalTitle, approvedFirstTime, wasDoneOn, winDetail, winTitle } from './taskWin';

const T = '2026-12-30';
const task = (id: string, extra: Partial<TaskItem> = {}) =>
  ({ id, title: id, projectName: 'P', status: 'To Do', completed: false, ...extra }) as TaskItem;
const done = { status: 'Done' as const, completed: true };
const paola = { name: 'Paola Monsalve' } as never;

// Entregada
const sent = task('a', { status: 'Review', reviewer: paola });
assert.equal(winTitle(sent), 'Entregaste «a»');
assert.equal(winDetail(sent, [sent]), 'Paola ya la puede revisar.');
assert.equal(winDetail({ ...sent, reviewers: [paola, { name: 'Diego Cadavid' } as never] }, []), 'Paola y Diego ya la pueden revisar.');
assert.equal(winDetail(sent, [sent], 'Paola Monsalve'), 'Quedó en revisión.');
const d = { frente: 'Diseño', deliverableId: 'd1' };
assert.equal(winDetail({ ...sent, ...d }, [{ ...sent, ...d }, task('b', { ...d, ...done })]), 'Era la última de «Diseño». Paola ya la puede revisar.');

// Terminada
const fin = task('a', { ...done, ...d });
assert.equal(winTitle(fin), 'Terminaste «a»');
assert.equal(winDetail(fin, [fin, task('b', { ...d, ...done })]), 'Con esto quedó listo el entregable «Diseño».');
assert.equal(winDetail(fin, [fin, task('b', { ...d, status: 'Review' })]), '', 'otra en revisión: el entregable no está listo');
assert.equal(winDetail(fin, [fin]), '', 'una sola tarea no celebra el entregable');
assert.equal(winDetail(fin, [fin, task('b', { ...d, ...done, isArchived: true })]), '', 'las archivadas no cuentan');
const juan = task('b', { dependsOnTaskIds: ['a'], assignee: { name: 'Juan Díaz' } as never });
assert.equal(winDetail(fin, [fin, juan]), 'Juan ya puede empezar «b».');
assert.equal(winDetail(fin, [fin, juan], 'Juan Díaz'), 'Ya puedes empezar «b».');
assert.equal(winDetail(fin, [fin, juan, { ...juan, id: 'c' }]), 'Ya se pueden empezar 2 tareas que la esperaban.');
assert.equal(winDetail(fin, [fin, { ...juan, dependsOnTaskIds: ['a', 'z'] }, task('z')]), '', 'todavía espera a otra');

// A la primera
assert.equal(approvedFirstTime(task('a')), true);
assert.equal(approvedFirstTime(task('a', { reworks: [{}] as never })), false);
assert.equal(approvedFirstTime(task('a', { deliverables: [{ status: 'changes_requested' }] as never })), false);
assert.equal(approvalTitle('Paola Monsalve', 'Banners', true), 'Paola aprobó «Banners» a la primera');
assert.equal(approvalTitle('Paola Monsalve', 'Banners', false), 'Paola aprobó «Banners»');

// Lo que terminó hoy
const at = (day: string) => [{ type: 'status_change', newValue: 'Review', timestamp: day }] as never;
assert.equal(wasDoneOn(task('a', { status: 'Review', activityLog: at(T) }), T), true);
assert.equal(wasDoneOn(task('a', { status: 'In Progress', activityLog: at(T) }), T), false, 'devuelta: ya no cuenta');
assert.equal(wasDoneOn(task('a', { ...done, completedAt: T, activityLog: at('2026-12-29') }), T), false, 'aprobada hoy, entregada ayer');
assert.equal(wasDoneOn(task('a', { ...done, completedAt: T }), T), true);
assert.equal(wasDoneOn(task('a', done), T), false, 'sin fecha no se inventa');
console.log('ok taskWin');
