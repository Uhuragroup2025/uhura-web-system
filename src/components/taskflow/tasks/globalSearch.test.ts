/** Prueba plana del buscador de arriba (§45): npx tsx src/components/taskflow/tasks/globalSearch.test.ts */
import type { ProjectSummaryItem, TaskItem } from '../types';
import { MAX_TASKS, searchEverything, searchSuggestions } from './globalSearch';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'ok' : 'FALLA'} · ${name}`); if (!ok) failed++; };

const project = (id: string, name: string, clientName: string, status = 'Activo') => ({ id, name, clientName, status }) as unknown as ProjectSummaryItem;
const task = (id: string, title: string, extra: Partial<TaskItem> = {}) =>
  ({ id, title, status: 'To Do', completed: false, projectName: 'Tienda', clientName: 'Rock', assignee: { name: 'Laura Gómez' }, ...extra }) as unknown as TaskItem;

const projects = [
  project('p1', 'Tienda Online', 'Rock and Ride'),
  project('p2', 'Gestión administrativa', 'UHURA Group'),
  project('p3', 'Fee Yamaha', 'Yamaha'),
  project('p4', 'Landing Yamaha', 'Yamaha', 'Cerrado'),
  project('p5', 'Tienda vieja', 'Rock and Ride', 'Archivado')
];
const mine = (t: TaskItem) => t.assignee?.name === 'Ana';
const find = (q: string, tasks: TaskItem[] = []) => searchEverything(tasks, projects, q, mine);

check('vacío no busca nada', find('  ').totalTasks === 0 && find('  ').projects.length === 0);
check('encuentra el proyecto sin tildes ni mayúsculas', find('GESTION admin').projects[0]?.id === 'p2');
check('encuentra el proyecto por su cliente', find('yamaha').totalProjects === 2);
check('el proyecto cerrado va después del abierto', find('yamaha').projects.map((p) => p.id).join() === 'p3,p4');
check('un proyecto archivado no sale', !find('tienda').projects.some((p) => p.id === 'p5'));
check('si es un solo proyecto, la tarea nueva va ahí y sin título', find('gestion').draft.project?.id === 'p2' && find('gestion').draft.title === '');
check('si no es un proyecto, lo escrito es el título', find(' Reunión con el contador ').draft.title === 'Reunión con el contador' && !find('Reunión con el contador').draft.project);
check('no propone crear en un proyecto cerrado', find('landing').draft.project === undefined);

const tasks = [
  task('t1', 'Banners', { status: 'Done', completed: true, dueDate: '2026-12-01' }),
  task('t2', 'Banners de Navidad', { dueDate: '2026-12-20' }),
  task('t3', 'Banners del blog', { dueDate: '2026-12-30', assignee: { name: 'Ana' } as TaskItem['assignee'] }),
  task('t4', 'Banners archivados', { isArchived: true })
];
check('propias, después otras y al final las terminadas', find('banners', tasks).tasks.map((t) => t.id).join() === 't3,t2,t1');
check('encuentra por la persona que la hace', find('laura navidad', tasks).tasks.map((t) => t.id).join() === 't2');
const many = Array.from({ length: 12 }, (_, i) => task(`m${i}`, `Pieza ${i}`));
check('muestra un máximo y dice cuántas hay', find('pieza', many).tasks.length === MAX_TASKS && find('pieza', many).totalTasks === 12);
check('con un tipo elegido muestra más', searchEverything(many, projects, 'pieza', mine, { projects: 20, tasks: 20 }).tasks.length === 12);
const before = searchSuggestions([task('s1', 'Informe', { dueDate: '2027-01-08', projectId: 'p3', assignee: { name: 'Ana' } as TaskItem['assignee'] }), task('s2', 'Ajena'), task('s3', 'Pauta', { dueDate: '2027-01-05', projectId: 'p1', assignee: { name: 'Ana' } as TaskItem['assignee'] })], projects, mine);
check('antes de escribir: lo propio por fecha y sus proyectos', before.tasks.map((t) => t.id).join() === 's3,s1' && before.projects.map((p) => p.id).join() === 'p1,p3');
check('sin tareas propias, los proyectos abiertos', searchSuggestions([], projects, mine).projects.map((p) => p.id).join() === 'p1,p2,p3');

console.log(failed ? `\n${failed} fallaron` : '\nTodo bien');
if (failed) process.exit(1);
