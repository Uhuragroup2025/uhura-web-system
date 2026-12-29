import { buildTaskFromLog, isOpenProject, myOpenTasks, projectFromQuery, searchLogTasks, similarTasks, taskMonth } from './manualLogSearch';
import { teamLoggedHours } from '../tasks/taskEngine';
import type { ProjectSummaryItem, TaskItem, UserItem } from '../types';

let failed = 0;
const assert = (ok: boolean, msg: string) => {
  if (ok) console.log(`  ✓ ${msg}`);
  else { failed++; console.error(`  ✗ ${msg}`); }
};

const task = (p: Partial<TaskItem>) => ({ id: p.title, status: 'To Do', completed: false, consumedSeconds: 0, dueDate: '2026-12-30', ...p }) as TaskItem;
const project = (p: Partial<ProjectSummaryItem>) => ({ id: p.name, status: 'Activo', ...p }) as ProjectSummaryItem;

const fee = project({ id: 'p1', name: 'Fee Creatividad', clientName: 'Cristar', deliverables: [{ id: 'd1', name: 'Diseño' }] as ProjectSummaryItem['deliverables'] });
const old = project({ id: 'p2', name: 'Campaña', clientName: 'Cristar', status: 'Cerrado' });
const gerencia = project({ id: 'p3', name: 'Gerencia', clientName: 'UHURA', nonBillable: true });
const projects = [fee, old, gerencia];
const projectOf = (t: TaskItem) => projects.find((p) => p.id === t.projectId);

const mio = task({ title: 'Diseño de piezas', projectId: 'p1', projectName: 'Fee Creatividad', clientName: 'Cristar', assigneeIds: ['me'] });
const ajeno = task({ title: 'Revisión de copys', projectId: 'p1', projectName: 'Fee Creatividad', clientName: 'Cristar', assigneeIds: ['x'] });
const terminado = task({ title: 'Brief', projectId: 'p1', projectName: 'Fee Creatividad', clientName: 'Cristar', assigneeIds: ['x'], completed: true });
const cerrado = task({ title: 'Artes', projectId: 'p2', projectName: 'Campaña', clientName: 'Cristar', assigneeIds: ['x'] });
const archivado = task({ title: 'Viejo', projectName: 'Fee Creatividad', clientName: 'Cristar', isArchived: true });
const empezado = task({ title: 'Reporte', assigneeIds: ['me'], consumedSeconds: 60, dueDate: '2027-01-30' });
const all = [mio, terminado, ajeno, cerrado, archivado, empezado];
const isMine = (t: TaskItem) => (t.assigneeIds || []).includes('me');

console.log('=== Cargar horas: búsqueda y tarea nueva ===');
assert(myOpenTasks(all, isMine).map((t) => t.title).join() === 'Reporte,Diseño de piezas', 'sin buscar: solo las propias, primero las empezadas');
const byClient = searchLogTasks(all, 'cristar', isMine, projectOf);
assert(byClient.mine.length === 1 && byClient.mine[0] === mio, 'buscar por cliente: las propias aparte');
assert(byClient.others.map((t) => t.title).join() === 'Revisión de copys,Brief', 'las otras: terminadas al final, sin proyectos cerrados ni archivadas');
assert(searchLogTasks(all, 'REVISION cristar', isMine, projectOf).others.length === 1, 'sin tildes ni mayúsculas y con varias palabras');
assert(searchLogTasks(all, '  ', isMine, projectOf).others.length === 0, 'búsqueda vacía no trae tareas de otros');
assert(projectFromQuery(projects, 'gerencia')?.id === 'p3', 'la búsqueda nombra un solo proyecto');
assert(projectFromQuery(projects, 'cristar') === undefined, 'si hay varios proyectos no elige por la persona');
assert(!isOpenProject(old) && isOpenProject(fee), 'proyecto cerrado no recibe tareas nuevas');
assert(similarTasks('Revision copys', [mio, ajeno])[0] === ajeno, 'avisa si ya hay una tarea parecida');
assert(similarTasks('Reunión con proveedores', [mio, ajeno]).length === 0, 'no avisa si no se parece');
assert(similarTasks('Diseño de logo nuevo', [mio]).length === 0, 'una sola palabra en común no basta');

assert(taskMonth(task({ title: 'x', cycleKey: '2026-12' })) === 'Diciembre 2026' && taskMonth(mio) === '', 'el mes solo sale en las tareas de fee');

const user = { id: 'me', name: 'Ana Prueba', initials: 'AP', avatarBg: 'bg-x', officialRole: 'CEO' } as unknown as UserItem;
const nueva = buildTaskFromLog({ title: ' Seguimiento ', project: fee, deliverableId: 'd1', user, durationSeconds: 5400, logDate: '2026-12-22', todayIso: '2026-12-28' });
assert(nueva.title === 'Seguimiento' && nueva.assignee.id === 'me' && nueva.deliverableId === 'd1', 'la tarea nueva queda a nombre de quien carga y en su entregable');
assert(nueva.budgetedHours === 1.5 && nueva.consumedSeconds === 0, 'horas estimadas = tiempo cargado; el registro suma lo ejecutado aparte');
assert(nueva.scheduledDate === '2026-12-22' && nueva.categoryType === 'client', 'cuenta en la fecha del trabajo');
assert(buildTaskFromLog({ title: 'x', project: gerencia, user, durationSeconds: 60, logDate: '2026-12-28', todayIso: '2026-12-28' }).categoryType === 'internal', 'proyecto interno = tarea interna');

const copia = (mes: string, done: boolean) => task({ title: 'Copys de la parrilla', cycleKey: mes, completed: done, projectId: 'p1', clientName: 'Cristar', assigneeIds: ['x'] });
const copias = [copia('2026-10', true), copia('2026-11', false), copia('2026-12', true)];
assert(searchLogTasks(copias, 'copys', isMine, projectOf, '2026-12').others.map((t) => t.cycleKey).join() === '2026-11,2026-12', 'no ofrece copias terminadas de meses cerrados');
assert(similarTasks('Copys parrilla', copias, '2026-12')[0].cycleKey === '2026-11', 'la parecida abierta va antes que la terminada');

const log = (seconds: number, support: boolean) => ({ durationSeconds: seconds, isAdHocSupport: support }) as unknown as NonNullable<TaskItem['timeLogs']>[number];
assert(teamLoggedHours({ consumedSeconds: 7200, timeLogs: [log(3600, false), log(3600, true)] }) === 1, 'el apoyo no le baja lo pendiente al responsable');
assert(teamLoggedHours({ consumedSeconds: 7200 }) === 2, 'sin registros, cuenta todo lo consumido');

console.log(failed ? `\n${failed} fallaron` : '\nTodo bien');
if (failed) process.exit(1);
