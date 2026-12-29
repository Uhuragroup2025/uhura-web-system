import { canAskFocus, shouldConfirmTimer } from './focusPrompt';
import type { TaskItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const task = (extra: Partial<TaskItem> = {}) => ({ id: 't', status: 'To Do', completed: false, ...extra }) as TaskItem;
const mine = { isMine: true };

check('tarea propia por hacer: pregunta', canAskFocus(task(), mine));
check('con el cronómetro en otra tarea: pregunta', canAskFocus(task({ status: 'In Progress' }), { isMine: true, activeTaskId: 'otra' }));
check('si ya corre en esta: no', !canAskFocus(task(), { isMine: true, activeTaskId: 't' }));
check('si no es suya: no', !canAskFocus(task(), { isMine: false }));
check('entregada, terminada o bloqueada: no', !canAskFocus(task({ status: 'Review' }), mine) && !canAskFocus(task({ completed: true }), mine) && !canAskFocus(task({ isBlocked: true }), mine));
check('sin tarea abierta: no', !canAskFocus(undefined, mine));
check('a las 2 horas confirma', shouldConfirmTimer(7200, false) && !shouldConfirmTimer(7199, false));
check('si dijo «sí, sigo», vuelve en otras 2 horas', !shouldConfirmTimer(9000, false, 7200) && shouldConfirmTimer(14400, false, 7200));
check('en pausa no pregunta', !shouldConfirmTimer(9000, true));

if (fails) { console.error(`${fails} fallas`); process.exit(1); }
console.log('Todo bien');
