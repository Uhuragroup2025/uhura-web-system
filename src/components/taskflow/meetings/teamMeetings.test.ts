import assert from 'node:assert/strict';
import { buildMeetingLog, canSeeMeeting, changeFrom, hasMeetingLog, holidayShifts, lastMeetingDate, logTitle, meetingDates, meetingProblem, meetingWhen, moveOnce, myMeetingsOn, nextMeetingDate, nextPlannedDay, oneWithEach, repeatOptions, stopFrom, type TeamMeeting, meetingDeliverableId, meetingDeliverableName, meetingPlaces, withDeliverable, meetingTasks, meetingsShownIn, googleCalendarUrl } from './teamMeetings';

const base: TeamMeeting = {
  id: 'm1', title: 'Weekly', projectId: 'p', projectName: 'Rituales', clientName: 'UHURA', participantIds: ['a', 'b'],
  startDate: '2027-01-04', durationMinutes: 60, repeat: 'weekly'
};

// Cada lunes; el 11 de enero es festivo y pasa al martes 12
assert.deepEqual(meetingDates(base, '2027-01-01', '2027-01-31'), ['2027-01-04', '2027-01-12', '2027-01-18', '2027-01-25']);
assert.deepEqual(meetingDates(base, '2027-02-01', '2027-02-28'), ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22']);
assert.deepEqual(holidayShifts(base, '2027-01-05'), [{ from: '2027-01-11', to: '2027-01-12' }]);
assert.equal(nextMeetingDate(base, '2027-01-05'), '2027-01-12');
assert.equal(nextPlannedDay(base, '2027-01-05'), '2027-01-11');
// Sigue siendo la próxima el mismo martes, aunque el lunes ya pasó
assert.equal(nextMeetingDate(base, '2027-01-12'), '2027-01-12');
assert.equal(nextMeetingDate(base, '2027-01-04'), '2027-01-04');
assert.equal(lastMeetingDate(base, '2027-01-11'), '2027-01-04');
assert.equal(lastMeetingDate(base, '2027-01-03'), null);

// Hasta una fecha
assert.deepEqual(meetingDates({ ...base, until: '2027-01-20' }, '2027-01-01', '2027-03-01'), ['2027-01-04', '2027-01-12', '2027-01-18']);
assert.equal(nextMeetingDate({ ...base, until: '2027-01-20' }, '2027-01-21'), null);

// Solo esta vez: se mueve una y las demás siguen igual
const movedOnce = moveOnce(base, '2027-01-18', '2027-01-20');
assert.deepEqual(meetingDates(movedOnce, '2027-01-01', '2027-01-31'), ['2027-01-04', '2027-01-12', '2027-01-20', '2027-01-25']);
assert.deepEqual(meetingDates(moveOnce(movedOnce, '2027-01-20', '2027-01-21'), '2027-01-14', '2027-01-24'), ['2027-01-21']);
assert.equal(moveOnce(movedOnce, '2027-01-20', '2027-01-18').moved, undefined);
assert.deepEqual(meetingDates(moveOnce(base, '2027-01-18', ''), '2027-01-14', '2027-01-31'), ['2027-01-25']);
// La que el festivo corrió también se puede mover
assert.deepEqual(meetingDates(moveOnce(base, '2027-01-12', '2027-01-13'), '2027-01-05', '2027-01-17'), ['2027-01-13']);
assert.deepEqual(holidayShifts(moveOnce(base, '2027-01-12', '2027-01-13'), '2027-01-05'), []);
// Una que se mueve a otra semana aparece aunque su día original quede fuera del rango
assert.deepEqual(meetingDates(moveOnce(base, '2027-02-01', '2027-01-29'), '2027-01-26', '2027-01-31'), ['2027-01-29']);

// De ahí en adelante, los miércoles: lo que ya pasó no cambia
const wed = changeFrom(base, '2027-01-18', { startDate: '2027-01-20', repeat: 'weekly' });
assert.deepEqual(meetingDates(wed, '2027-01-01', '2027-02-05'), ['2027-01-04', '2027-01-12', '2027-01-20', '2027-01-27', '2027-02-03']);
assert.equal(meetingWhen(wed), 'Cada miércoles · 1 h');
// Otra vez a los viernes: conserva las dos etapas
const fri = changeFrom(wed, '2027-02-03', { startDate: '2027-02-05', repeat: 'weekly' });
assert.deepEqual(meetingDates(fri, '2027-01-18', '2027-02-12'), ['2027-01-20', '2027-01-27', '2027-02-05', '2027-02-12']);
// Si aún no ha pasado ninguna, no queda historial. Si el nuevo día es antes, esa semana hay una sola
assert.equal(changeFrom(base, '2027-01-04', { startDate: '2027-01-06', repeat: 'weekly' }).earlier, undefined);
assert.deepEqual(meetingDates(changeFrom(base, '2027-01-25', { startDate: '2027-01-22', repeat: 'weekly' }), '2027-01-13', '2027-01-31'), ['2027-01-18', '2027-01-22', '2027-01-29']);

// Se movió una vez y luego cambió del todo: el cambio anterior no queda suelto
assert.deepEqual(meetingDates(changeFrom(movedOnce, '2027-01-20', { startDate: '2027-01-27', repeat: 'weekly' }), '2027-01-01', '2027-02-05'), ['2027-01-04', '2027-01-12', '2027-01-27', '2027-02-03']);

// Una sola vez: se respeta el día elegido
const once: TeamMeeting = { ...base, repeat: 'once', startDate: '2027-01-11' };
assert.deepEqual(meetingDates(once, '2027-01-01', '2027-12-31'), ['2027-01-11']);
assert.equal(nextMeetingDate(once, '2027-01-12'), null);

// Un martes sí y otro no
assert.deepEqual(meetingDates({ ...base, repeat: 'biweekly', startDate: '2027-01-05' }, '2027-01-06', '2027-02-10'), ['2027-01-19', '2027-02-02']);

// Cada mes: segundo lunes; el de enero es festivo y pasa al martes 12
const monthly: TeamMeeting = { ...base, repeat: 'monthly', startDate: '2026-12-14' };
assert.deepEqual(meetingDates(monthly, '2026-12-01', '2027-03-31'), ['2026-12-14', '2027-01-12', '2027-02-08', '2027-03-08']);
// Quinto viernes = el último de cada mes
assert.deepEqual(meetingDates({ ...base, repeat: 'monthly', startDate: '2027-01-29' }, '2027-01-01', '2027-03-31'), ['2027-01-29', '2027-02-26', '2027-03-29']);

assert.deepEqual(repeatOptions('2027-01-04').map((o) => o.label), ['No se repite', 'Cada lunes', 'Un lunes sí y otro no', 'Cada mes, el primer lunes']);
assert.equal(meetingWhen({ ...base, time: '09:00' }), 'Cada lunes · 9:00 a. m. · 1 h');
assert.equal(meetingWhen({ ...once, durationMinutes: 90 }), 'Lunes 11 de enero · 1 h 30 min');

// Solo las de la persona y solo ese día
assert.equal(myMeetingsOn([base], 'a', '2027-01-18').length, 1);
assert.equal(myMeetingsOn([base], 'c', '2027-01-18').length, 0);
assert.equal(myMeetingsOn([base], 'a', '2027-01-19').length, 0);

const log = { id: 'l', taskId: 'm1', meetingId: 'm1', userId: 'a', durationSeconds: 3600, date: '2027-01-04' };
const day = (l: { date: string }) => l.date;
assert.equal(hasMeetingLog([log], 'm1', 'a', '2027-01-04', day), true);
assert.equal(hasMeetingLog([log], 'm1', 'b', '2027-01-04', day), false);
assert.equal(hasMeetingLog([log], 'm1', 'a', '2027-01-18', day), false);

const draft = { title: '', participantIds: [], startDate: '2027-01-04', time: '', durationMinutes: 60, repeat: 'weekly' as const, until: '' };
assert.equal(meetingProblem(draft), 'Falta el nombre, los participantes.');
assert.equal(meetingProblem({ ...draft, title: 'x', participantIds: ['a'], until: '2027-01-01' }), 'La fecha final no puede ser antes de la primera reunión.');
assert.equal(meetingProblem({ ...draft, title: 'x', participantIds: ['a'] }), '');

// 1 a 1: una con cada persona, y solo la ven los dos
const apart = oneWithEach({ ...base, title: '1 a 1', participantIds: ['a', 'b', 'c'] }, { id: 'a', name: 'Paola M' }, [{ id: 'a', name: 'Paola M' }, { id: 'b', name: 'Oscar C' }, { id: 'c', name: 'Laura G' }]);
assert.deepEqual(apart.map((m) => [m.title, m.participantIds]), [['1 a 1 · Paola y Oscar', ['a', 'b']], ['1 a 1 · Paola y Laura', ['a', 'c']]]);
assert.equal(new Set(apart.map((m) => m.id)).size, 2);
assert.deepEqual([canSeeMeeting(apart[0], 'b'), canSeeMeeting(apart[0], 'c')], [true, false]);
// Al preparar el mes, la que no sigue se corta ahí y conserva lo hecho
assert.deepEqual(meetingDates(stopFrom(base, '2027-02-01'), '2027-01-01', '2027-03-31'), ['2027-01-04', '2027-01-12', '2027-01-18', '2027-01-25']);

// Un cambio de día no revive al cortar: la que se pasó a febrero ya no se hace, y la que se adelantó a enero sí
const late = stopFrom(moveOnce(base, '2027-01-25', '2027-02-02'), '2027-02-01');
assert.deepEqual(meetingDates(late, '2027-01-01', '2027-03-31'), ['2027-01-04', '2027-01-12', '2027-01-18']);
const early = stopFrom(moveOnce(base, '2027-02-01', '2027-01-29'), '2027-02-01');
assert.deepEqual(meetingDates(early, '2027-01-01', '2027-03-31'), ['2027-01-04', '2027-01-12', '2027-01-18', '2027-01-25', '2027-01-29']);
// También corta la etapa anterior si iba más allá
assert.deepEqual(meetingDates(stopFrom(changeFrom(base, '2027-03-01', { startDate: '2027-03-03', repeat: 'weekly' }), '2027-01-19'), '2027-01-01', '2027-04-30'), ['2027-01-04', '2027-01-12', '2027-01-18']);

// El nombre de un 1 a 1 solo lo leen esas dos personas, también en las horas del equipo
const who = { id: 'a', name: 'Paola M' } as any;
const privateLog = buildMeetingLog(apart[0], who, 1800, '2027-01-04') as any;
assert.deepEqual(['a', 'b', 'c', undefined].map((id) => logTitle(privateLog, id)), ['1 a 1 · Paola y Oscar', '1 a 1 · Paola y Oscar', 'Reunión', 'Reunión']);
assert.equal(logTitle(buildMeetingLog({ ...base, participantIds: ['a', 'b', 'c'] }, who, 1800, '2027-01-04') as any, 'z'), 'Weekly');

// §60.4: en un cliente la ve quien ve el proyecto, aunque sean dos, y su tiempo cuenta como del cliente
const client = { ...base, participantIds: ['a', 'b'], forClient: true };
assert.equal(canSeeMeeting(client, 'z'), true);
assert.deepEqual([buildMeetingLog(client, who, 1800, '2027-01-04').categoryType, buildMeetingLog(base, who, 1800, '2027-01-04').categoryType], ['client', 'internal']);

// Va en su entregable; si se repite y el equipo lleva uno por mes, en el de ese mes
const jan = { id: 'd1', name: 'Enero 2027' }, feb = { id: 'd2', name: 'Febrero 2027' }, content = { id: 'd3', name: 'Contenido' };
assert.equal(meetingDeliverableId({ deliverableId: 'd3', deliverableName: 'Contenido' }, [content, jan], [content, jan], '2027-01'), 'd3');
assert.equal(meetingDeliverableId({}, [feb], [jan, feb], '2027-02'), 'd2');
assert.equal(meetingDeliverableId({}, [content], [content], '2027-02'), '');
assert.equal(meetingDeliverableId({ deliverableId: 'viejo', deliverableName: 'contenido' }, [content], [content], '2027-02'), 'd3');

// Al elegir otro entregable, los meses que ya pasaron conservan el suyo
const moved2 = withDeliverable({ ...base, deliverableId: 'd3', deliverableName: 'Contenido' }, { id: 'd9', name: 'Campaña' });
assert.deepEqual([moved2.deliverableId, moved2.otherDeliverableIds], ['d9', ['d3']]);
assert.equal(meetingDeliverableId(moved2, [content], [content], '2026-12'), 'd3');
assert.equal(meetingDeliverableId(moved2, [content, { id: 'd9', name: 'Campaña' }], [content], '2027-01'), 'd9');
assert.equal(withDeliverable(moved2, { id: 'd3', name: 'Contenido' }).otherDeliverableIds?.join(), 'd9');
// Dónde puede ir: uno por mes no se elige; varios, sí
const places = (p: any, day: string) => { const x = meetingPlaces(p, [], day); return [x.monthName, x.deliverables.map((d) => d.name).join()]; };
assert.deepEqual(places({ id: 'p', projectType: 'fixed_project', deliverables: [jan, content] }, '2027-01-05'), ['', 'Enero 2027,Contenido']);
assert.deepEqual(places({ id: 'p', projectType: 'fee_monthly', contractStartDate: '2027-01-04', isKickedOff: true, deliverables: [{ ...jan, monthKey: '2027-01' }, { ...feb, monthKey: '2027-02' }] }, '2027-02-10'), ['Febrero 2027', 'Febrero 2027']);

// «Crear tarea» desde la reunión propone ese mismo entregable (§56.7)
const single = { id: 'p', projectType: 'fixed_project', deliverables: [jan, content] } as any;
assert.equal(meetingDeliverableName({ ...base, deliverableId: 'd3' }, single, [], '2027-01-05'), 'Contenido');
assert.equal(meetingDeliverableName(base, single, [], '2027-01-05'), '');
const byMonths = { id: 'p', projectType: 'fee_monthly', contractStartDate: '2027-01-04', isKickedOff: true, deliverables: [{ ...jan, monthKey: '2027-01' }, { ...feb, monthKey: '2027-02' }] } as any;
assert.deepEqual(['2027-01-05', '2027-02-10'].map((d) => meetingDeliverableName({ ...base, deliverableId: 'd1' }, byMonths, [], d)), ['Enero 2027', 'Febrero 2027']);
// La reunión lista las suyas: primero lo pendiente
const from = (id: string, extra = {}) => ({ id, meetingId: 'm1', dueDate: '2027-01-08', ...extra }) as any;
assert.deepEqual(meetingTasks([from('lista', { completed: true }), from('b', { dueDate: '2027-01-09' }), from('a'), from('x', { isArchived: true }), from('otra', { meetingId: 'm2' })], 'm1').map((t) => t.id), ['a', 'b', 'lista']);

// Solo en los meses en que se hace
const oneTime = { ...base, repeat: 'once' as const, startDate: '2027-02-10', moved: undefined };
assert.deepEqual(['2027-01', '2027-02', '2027-03'].map((k) => meetingsShownIn([oneTime], base.projectId, k).length), [0, 1, 0]);
assert.equal(meetingsShownIn([oneTime], base.projectId).length, 1);

// Google Calendar: fecha, hora, repetición e invitados ya escritos
const gcal = (m: typeof base) => new URL(googleCalendarUrl(m, [{ email: 'b@ejemplo.co' }], '2027-01-01')).searchParams;
const weekly = gcal({ ...base, time: '09:00', durationMinutes: 90, until: '2027-03-31' });
assert.deepEqual([weekly.get('dates'), weekly.get('recur'), weekly.get('add'), weekly.get('ctz')], ['20270104T090000/20270104T103000', 'RRULE:FREQ=WEEKLY;BYDAY=MO;UNTIL=20270331T235959Z', 'b@ejemplo.co', 'America/Bogota']);
assert.deepEqual([gcal(oneTime).get('dates'), gcal(oneTime).get('recur')], ['20270210/20270211', null]);
assert.equal(gcal({ ...base, repeat: 'monthly', time: undefined }).get('recur'), 'RRULE:FREQ=MONTHLY;BYDAY=1MO');

console.log('teamMeetings: OK');
