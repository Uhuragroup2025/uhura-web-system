import { strict as assert } from 'node:assert';
import { groupByNeed, lateText, namedTasks, personNeeds, teamPhrase } from './teamNeeds';
import { periodPhrase } from './periodPhrase';

const late = (id: string, due: string, missingHours: number, overdue = false) => ({ id, due, missingHours, overdue });

// Vencidas siempre; lo que no alcanza, solo si se entrega en estos días
assert.deepEqual(personNeeds({ late: [late('a', '2026-12-20', 2, true), late('b', '2026-12-31', 1), late('c', '2027-01-20', 1)] as never }, { firstIso: '2026-12-29', lastIso: '2027-01-01', overdue: 1, over: 0 }), ['1 tarea vencida', '1 tarea no le alcanza']);
assert.deepEqual(personNeeds({ late: [] }, { firstIso: '2026-12-29', lastIso: '2027-01-01', overdue: 0, over: 1.5 }), ['1 h 30 min de más']);
assert.deepEqual(personNeeds({ late: [] }, { firstIso: '2026-12-29', lastIso: '2027-01-01', overdue: 0, over: 0 }), []);

// Semana siguiente: lo que se entregaba antes no se repite
assert.deepEqual(personNeeds({ late: [late('b', '2026-12-31', 1), late('c', '2027-01-06', 1)] as never }, { firstIso: '2027-01-04', lastIso: '2027-01-08', overdue: 0, over: 0 }), ['1 tarea no le alcanza']);

// Se entrega en festivo o fin de semana: no le faltan horas, le falta un día (§58.4)
const off = { ...late('f', '2027-01-01', 2), dayOff: true };
assert.deepEqual(personNeeds({ late: [off, late('b', '2026-12-31', 1)] as never }, { firstIso: '2026-12-31', lastIso: '2027-01-01', overdue: 0, over: 0 }), ['1 tarea no le alcanza', '1 tarea se entrega en festivo']);
assert.match(lateText(off, '2026-12-31'), /^Se entrega .*, que es festivo$/);
assert.match(lateText({ ...off, due: '2027-01-09' }, '2026-12-31'), /que es fin de semana$/);
assert.match(lateText(late('b', '2027-01-06', 1), '2026-12-31'), /^No alcanza para .*: faltan 1 h$/);

const p = (name: string, over: Partial<Parameters<typeof groupByNeed>[0][number]> = {}) => ({ name, needs: [], busy: false, free: 10, away: false, ...over });
const g = groupByNeed([p('Ana'), p('Beto', { away: true, free: 0 }), p('Caro', { busy: true, free: 8 }), p('Dani', { needs: ['x'], busy: true }), p('Eva', { busy: true, free: 2 }), p('Fer', { free: 30 }), p('Gabo', { needs: ['x', 'y'] })]);
assert.deepEqual(g.help.map((x) => x.name), ['Gabo', 'Dani']);
assert.deepEqual(g.working.map((x) => x.name), ['Eva', 'Caro']);
assert.deepEqual(g.idle.map((x) => x.name), ['Fer', 'Ana', 'Beto']);

assert.equal(teamPhrase(0), 'El equipo va bien');
assert.equal(teamPhrase(1), '1 persona necesita ayuda');
assert.equal(teamPhrase(3), '3 personas necesitan ayuda');
assert.equal(namedTasks([]), '');
assert.equal(namedTasks(['A']), '«A»');
assert.equal(namedTasks(['A', 'B', 'C']), '«A» y 2 más');

const n = { logged: 2, pending: 10, free: 9.2, over: 0 };
assert.equal(periodPhrase('Esta semana', n), 'Esta semana tienes 12 h: 2 h cargadas y 10 h por hacer. Te quedan 9 h 12 min libres.');
assert.equal(periodPhrase('Esta semana', { ...n, logged: 0 }, 'other'), 'Esta semana tiene 10 h por hacer. Le quedan 9 h 12 min libres.');
assert.equal(periodPhrase('Esta semana', { ...n, logged: 0, pending: 0 }), 'Esta semana no tienes tareas. Te quedan 9 h 12 min libres.');
assert.equal(periodPhrase('Esta semana', { ...n, pending: 0, free: 0 }), 'Esta semana llevas 2 h cargadas y nada por hacer. Ya no te cabe más.');
assert.equal(periodPhrase('Esta semana', { ...n, free: 0, over: 3 }), 'Esta semana tienes 12 h: 2 h cargadas y 10 h por hacer. Son 3 h más que tu jornada: habla con tu líder para mover o repartir.');
assert.equal(periodPhrase('Este mes', { ...n, pending: 0, free: 0, closed: true }), 'Este mes llevas 2 h cargadas y nada por hacer.');
assert.equal(periodPhrase('Esta semana', { ...n, logged: 0, pending: 0, free: 0, away: true }), 'Esta semana no tienes tareas. No tienes días disponibles en lo que queda.');

console.log('teamNeeds: ok');
