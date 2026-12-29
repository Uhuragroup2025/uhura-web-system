import { commentRecipients, commentSnippet, newlyWritten, unreadThreads } from './taskComments';
import type { TaskComment, TaskItem, UserItem } from '../types';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const user = (id: string, name: string, status = 'Active') => ({ id, name, status }) as unknown as UserItem;
const msg = (id: string, content = 'Hola', authorName = 'Diego Cadavid') => ({ id, content, authorName, authorInitials: 'X', timestamp: '' }) as TaskComment;
const users = [user('d', 'Diego Cadavid'), user('l', 'Laura Gómez'), user('s', 'Sara Rivera'), user('o', 'Óscar Cerpa'), user('x', 'Ex Persona', 'Inactive')];
const task = { id: 't', assignee: { name: 'Laura Gómez' }, projectLead: { name: 'Diego Cadavid' }, messages: [] } as unknown as TaskItem;
const NEW = 'msg-1798500000000';

check('un comentario escrito ahora es nuevo', newlyWritten([msg('msg-1')], [msg('msg-1'), msg(NEW)])?.id === NEW);
check('editar o reaccionar no avisa', newlyWritten([msg(NEW)], [msg(NEW, 'editado')]) === null);
check('los de ejemplo no avisan', newlyWritten([], [msg('msg-1')]) === null);
check('la entrega ya tiene su aviso', newlyWritten([], [msg('deliv-1798500000000')]) === null);
const to = (content: string, by: string, t = task) => commentRecipients(t, { content }, users, by).join(',');
check('comenta el líder: le llega a la responsable', to('Ajusta el logo', 'd') === 'l');
check('comenta la responsable: le llega al líder', to('Listo', 'l') === 'd');
check('la mención llega aunque no esté en la tarea, con o sin tilde', to('Mira @Oscar Cerpa', 'l') === 'd,o');
check('quien ya comentó sigue la conversación', to('Listo', 'l', { ...task, messages: [msg('m', 'a', 'Sara Rivera')] }) === 'd,s');
check('a una persona inactiva no', to('@Ex Persona', 'd') === 'l');
const u = (id: string, taskId: string, userId = 'l') => ({ id, taskId, userId, author: 'Diego', text: id });
const th = unreadThreads([u('1', 'a'), u('2', 'b'), u('3', 'a'), u('4', 'c', 'd')], 'l');
check('una fila por tarea, la más reciente primero', th.map((x) => `${x.taskId}${x.count}${x.last.id}`).join(',') === 'a23,b12');
check('texto en una línea', commentSnippet('a\n\nb') === 'a b' && commentSnippet('') === 'Envió un archivo' && commentSnippet('x'.repeat(200)).length === 91);

if (fails) { console.error(`${fails} fallas`); process.exit(1); }
console.log('Todo bien');
