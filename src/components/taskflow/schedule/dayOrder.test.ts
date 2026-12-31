import { applyDayOrder, layoutDay, placeInDay, type DayEntry, type DayOrder } from './dayOrder';

let fails = 0;
const check = (name: string, ok: boolean) => { if (!ok) { fails++; console.error('✗', name); } else console.log('✓', name); };
const m = (id: string, time: string, hours = 1): DayEntry => ({ id, kind: 'meeting', title: id, hours, time });
const t = (id: string, hours = 2, done = false): DayEntry => ({ id, kind: 'task', title: id, hours, done });
const ids = (l: DayEntry[]) => l.map((x) => x.id).join();
const later = { isToday: false, now: '15:00' };
const redo = (ms: DayEntry[], ts: DayEntry[], o?: DayOrder) => layoutDay(ms, applyDayOrder(ts, (x) => x.id, o), o);

const twelve = m('m12', '12:00');
const day = layoutDay([twelve], [t('ideas')]);
check('sin tocar nada, primero las reuniones', ids(day) === 'm12,ideas');

const up = placeInDay(day, t('ideas'), 'm12', later);
check('una tarea se puede poner antes de la reunión de las 12', up.ok && !up.same && up.fits && up.next?.id === 'm12');
check('y así queda guardada', up.ok && ids(redo([twelve], [t('ideas')], up.order)) === 'ideas,m12');
const back = up.ok ? placeInDay(redo([twelve], [t('ideas')], up.order), t('ideas'), null, later) : null;
check('se puede devolver a después', Boolean(back?.ok && ids(redo([twelve], [t('ideas')], back.order)) === 'm12,ideas'));

const eight = placeInDay(layoutDay([m('m8', '08:00')], [t('a')]), t('a'), 'm8', later);
check('antes de una reunión de las 8 no se puede', !eight.ok && eight.reason === 'day-start');
const chain = placeInDay(layoutDay([m('m8', '08:00'), m('m9', '09:00')], [t('a')]), t('a'), 'm9', later);
check('entre dos reuniones seguidas tampoco', !chain.ok && chain.reason === 'no-gap');
const gap = placeInDay(layoutDay([m('m8', '08:00'), m('m11', '11:00')], [t('a')]), t('a'), 'm11', later);
check('entre las 9 y las 11 sí', gap.ok && gap.fits && gap.prev?.id === 'm8');
const gone = placeInDay(day, t('ideas'), 'm12', { isToday: true, now: '12:05' });
check('hoy, antes de una reunión que ya empezó no', !gone.ok && gone.reason === 'started');
const tight = placeInDay(day, t('ideas'), 'm12', { isToday: true, now: '11:55' });
check('hoy, si faltan 5 minutos tampoco', !tight.ok && tight.reason === 'no-gap');
const big = placeInDay(layoutDay([twelve], [t('b', 6)]), t('b', 6), 'm12', later);
check('si no cabe completa se puede, y lo dice', big.ok && !big.fits);

const three = [t('a'), t('b'), t('c')];
const swap = placeInDay(layoutDay([], three), t('c'), 'a', later);
check('también se ordena entre tareas', swap.ok && swap.next?.id === 'a' && ids(redo([], three, swap.order)) === 'c,a,b');
check('una tarea nueva conserva su puesto', swap.ok && ids(redo([], [t('urgente'), ...three], swap.order)) === 'urgente,c,a,b');
check('soltarla donde estaba no cambia nada', (() => { const r = placeInDay(layoutDay([twelve], three), t('b'), 'b', later); return r.ok && r.same; })());
check('soltarla de última cuando ya era la última tampoco', (() => { const r = placeInDay(layoutDay([twelve], three), t('c'), null, later); return r.ok && r.same; })());
check('lo terminado queda al final', ids(redo([twelve], [t('a'), t('z', 1, true)], up.ok ? up.order : undefined)) === 'm12,a,z');
const moved = up.ok ? redo([m('m12', '10:00'), m('m15', '15:00')], [t('ideas')], up.order) : [];
check('si cambia la hora de la reunión, las reuniones siguen en su orden', ids(moved) === 'm12,ideas,m15');
check('si la reunión se cancela, la tarea sigue ahí', up.ok && ids(redo([], [t('ideas')], up.order)) === 'ideas');
const two = placeInDay(layoutDay([twelve], [t('a'), t('b')]), t('b'), 'm12', later);
check('la que va antes de la reunión sube también en Mi Día', two.ok && applyDayOrder(['a', 'b'], (x) => x, two.order).join() === 'b,a');

if (fails) process.exit(1);
