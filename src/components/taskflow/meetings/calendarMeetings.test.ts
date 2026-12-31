import assert from 'node:assert/strict';
import type { ProjectSummaryItem, TimeLog, UserItem } from '../types';
import { dayRoom, planPersonAgenda } from '../schedule/personalAgenda';
import { asksProject, choosesProject, correctProject, knownMeetings, meetingLabel, meetingMoment, meetingToRing, meetingsByDay, meetingsOfDay, needsProject, startsIn, suggestProject, withMeetingTime, withProject } from './calendarMeetings';
import { moveMeetingLogs, myMeetingsOn, type TeamMeeting } from './teamMeetings';

const MON = '2027-01-18';
const m = (over: Partial<TeamMeeting>): TeamMeeting => ({ id: 'm', title: 'Yamaha: seguimiento', projectId: 'p', projectName: 'P', clientName: 'C', participantIds: ['a', 'b', 'c'], startDate: MON, time: '09:00', durationMinutes: 60, repeat: 'weekly', ...over });
const all = () => true;
const dayOf = (l: TimeLog) => l.date;
const users = [{ id: 'a' }, { id: 'b' }] as UserItem[];
const log = (meetingId: string, hours: number) => ({ id: `l-${meetingId}`, meetingId, userId: 'a', date: MON, durationSeconds: hours * 3600 }) as TimeLog;
const near = (a: number | undefined, b: number) => assert.ok(Math.abs((a ?? -1) - b) < 0.01, `${a} ≠ ${b}`);

// Espacio del día: las reuniones usan primero el 20 % libre
near(dayRoom(8, 0.8, 0), 6.4);
near(dayRoom(8, 0.8, 1), 6.4);
near(dayRoom(8, 0.8, 3), 5);
near(dayRoom(8, 1, 1), 7); // elegida a mano: la jornada completa, menos la reunión
near(dayRoom(0, 0.8, 2), 0);
near(dayRoom(8, 0.8, 12), 0);

// La agenda pasa al día siguiente lo que ya no cabe
const task = { id: 't', hours: 8, start: MON, due: '2027-01-20' };
const plan = (hours: number, logged = 0, workedToday = 0) => planPersonAgenda([task], { capacityOf: () => 8, todayIso: MON, workedToday, meetingsOn: (d) => (d === MON ? { hours, logged } : undefined) });
near(plan(1).byDay.get(MON), 6.4);
near(plan(3).byDay.get(MON), 5);
near(plan(3).byDay.get('2027-01-19'), 3);
// Al registrar la reunión no se descuenta dos veces
near(plan(3, 3, 3).byDay.get(MON), 5);
near(plan(3, 3, 4).byDay.get(MON), 4);
assert.equal(plan(3, 3, 3).spentToday, 0);

// Solo de quien conectó, por hora
const list = [m({ id: 'tarde', time: '15:00' }), m({ id: 'temprano' })];
const days = meetingsByDay(list, (id) => id === 'a', MON, '2027-01-31');
assert.deepEqual(meetingsOfDay(days, 'a', MON).map((x) => x.id), ['temprano', 'tarde']);
assert.deepEqual(meetingsOfDay(days, 'b', MON), []);
assert.deepEqual(meetingsOfDay(days, undefined, MON), []);
assert.equal(meetingsOfDay(days, 'a', '2027-01-25').length, 2);

// Sin aceptar no sale ni ocupa; a los demás sí
const waiting = meetingsByDay([m({ fromCalendar: true, notAcceptedIds: ['a'] })], all, MON, MON);
assert.equal(meetingsOfDay(waiting, 'a', MON).length, 0);
assert.equal(meetingsOfDay(waiting, 'b', MON).length, 1);
assert.equal(myMeetingsOn([m({ notAcceptedIds: ['a'] })], 'a', MON).length, 0);
assert.equal(withMeetingTime(users, waiting, [], MON, dayOf)[0].meetingDays, undefined);

// Tiempo por persona; las que se cruzan no se cuentan dos veces; lo registrado cuenta con lo que duró
const time = (ms: TeamMeeting[], logs: TimeLog[] = []) => withMeetingTime(users, meetingsByDay(ms, all, MON, MON), logs, MON, dayOf)[0].meetingDays?.[MON];
near(time(list)!.hours, 2);
near(time([m({ id: 'x' }), m({ id: 'y', time: '09:30' })])!.hours, 1.5);
near(time(list, [log('temprano', 1.5)])!.hours, 2.5);
near(time(list, [log('temprano', 1.5)])!.logged, 1.5);
assert.equal(withMeetingTime(users, new Map(), [], MON, dayOf)[0], users[0]);
assert.equal(withMeetingTime([{ ...users[0], meetingDays: { [MON]: { hours: 1, logged: 0 } } }], new Map(), [], MON, dayOf)[0].meetingDays, undefined); // desconectó

// Sin proyecto: pregunta solo a quien organiza
const open = m({ fromCalendar: true, projectId: '', organizerId: 'a' });
assert.ok(needsProject(open) && asksProject(open, 'a') && !asksProject(open, 'b'));
// La creó el cliente, o quien organiza no conectó su calendario: cualquiera que la aceptó
const outside = { ...open, organizerId: undefined, notAcceptedIds: ['c'] };
assert.deepEqual(['a', 'b', 'c', 'z'].map((id) => asksProject(outside, id)), [true, true, false, false]);
assert.equal(asksProject(knownMeetings([open], (id) => id !== 'a')[0], 'b'), true);
assert.equal(asksProject(knownMeetings([open], all)[0], 'b'), false);
assert.ok(!needsProject({ ...open, isPrivate: true }) && !needsProject(withProject(open, null)));
const project = { id: 'p2', name: 'Tienda Online BattSaver', clientName: 'Rock and Ride S.A.S.', projectType: 'fixed_project' } as ProjectSummaryItem;
const set = withProject(open, project);
assert.ok(set.projectId === 'p2' && set.forClient && !needsProject(set));
assert.equal(withProject(open, project, { id: 'd1', name: 'Tienda' }).deliverableId, 'd1');
const extra = withProject({ ...set, deliverableId: 'dic' }, project, { id: 'ene', name: 'Enero' });
assert.deepEqual([extra.deliverableId, extra.otherDeliverableIds], ['dic', ['ene']]);
assert.equal(withProject({ ...open, projectId: 'otro', deliverableId: 'viejo' }, project).deliverableId, undefined);
assert.equal(withProject(open, { ...project, projectType: 'internal_non_billable' } as ProjectSummaryItem).forClient, false);

// Se eligió mal: queda solo el nuevo y las horas ya cargadas pasan con la reunión
const wrong = { ...withProject(open, project, { id: 'd1', name: 'Tienda' }), otherDeliverableIds: ['viejo'] };
const right = correctProject(wrong, { ...project, id: 'p3', name: 'Fee', clientName: 'Yamaha' }, { id: 'd2', name: 'Parrilla' });
assert.deepEqual([right.projectId, right.deliverableId, right.otherDeliverableIds], ['p3', 'd2', undefined]);
const sameProject = correctProject(wrong, project, { id: 'd2', name: 'Otro' });
assert.deepEqual([sameProject.deliverableId, sameProject.otherDeliverableIds], ['d2', undefined]);
const none = correctProject(wrong, null);
assert.ok(!none.projectId && none.noProject && !asksProject(none, 'a') && choosesProject(none, 'a') && !choosesProject(none, 'b'));
const movedLogs = moveMeetingLogs([log('m', 1), log('otra', 2)], [right]);
assert.deepEqual([movedLogs[0].projectName, movedLogs[0].clientName, movedLogs[0].categoryType, movedLogs[0].durationSeconds], ['Fee', 'Yamaha', 'client', 3600]);
assert.equal(movedLogs[1].projectName, undefined);

// Propuesta por el nombre: solo si hay uno claro
const yam = (id: string, name: string) => ({ id, name, clientName: 'INCOLMOTOS YAMAHA S.A.' }) as ProjectSummaryItem;
assert.equal(suggestProject('BattSaver: avance de la tienda', [project, yam('y', 'Fee Yamaha')])?.id, 'p2');
assert.equal(suggestProject('Yamaha: seguimiento', [yam('y1', 'Fee mensual'), yam('y2', 'Campaña R15')]), null);
assert.equal(suggestProject('Yamaha R15 campaña', [yam('y1', 'Fee mensual'), yam('y2', 'Campaña R15')])?.id, 'y2');
assert.equal(suggestProject('Almuerzo', [project]), null);

// Quién ve el nombre
assert.equal(meetingLabel({ ...open, isPrivate: true }, 'a'), 'Ocupado');
assert.equal(meetingLabel(open, 'b'), open.title);
assert.equal(meetingLabel(open, 'z'), 'Ocupado');
assert.equal(meetingLabel(m({}), 'z'), 'Yamaha: seguimiento');
assert.equal(meetingLabel(m({ participantIds: ['a', 'b'] }), 'z'), 'Reunión');

// «Unirse» resalta desde 10 minutos antes
const at = (h: number, min: number) => meetingMoment({ time: '09:00', durationMinutes: 60 }, new Date(2027, 0, 18, h, min));
assert.deepEqual([at(8, 49), at(8, 50), at(9, 59), at(10, 0)], ['later', 'now', 'now', 'past']);
assert.equal(meetingMoment({ durationMinutes: 30 }, new Date()), 'later');

// Al empezar (§63.8): qué dice la fila y desde cuándo avisa
const clock = (h: number, min: number) => new Date(2027, 0, 18, h, min);
const says = (h: number, min: number) => startsIn({ time: '09:00', durationMinutes: 60 }, clock(h, min));
assert.deepEqual([says(8, 49), says(8, 55), says(9, 0), says(9, 3), says(9, 30), says(10, 1)], ['', 'Empieza en 5 min', 'Empieza ahora', 'Empezó hace 3 min', '', '']);
const rings = (h: number, min: number, over: Partial<TeamMeeting> = {}) => Boolean(meetingToRing([m(over)], clock(h, min)));
assert.deepEqual([rings(8, 58), rings(8, 59), rings(9, 5), rings(9, 6)], [false, true, true, false]);
assert.equal(rings(9, 0, { isPrivate: true }), false);
// Dos a la misma hora: la segunda también avisa
assert.equal(meetingToRing([m({ id: 'uno' }), m({ id: 'dos' })], clock(9, 0), (x) => x.id === 'uno')?.id, 'dos');
// «No fui»: deja de ocupar su día, no el de los demás
const missedBy = meetingsByDay([m({})], all, MON, MON, (user) => user === 'a');
assert.equal(meetingsOfDay(missedBy, 'a', MON).length, 0);
assert.equal(meetingsOfDay(missedBy, 'b', MON).length, 1);

assert.equal(knownMeetings([open, m({})], () => false).length, 1);
assert.equal(knownMeetings([open, m({ isDeleted: true })], () => true).length, 1);
console.log('calendarMeetings: ok');
