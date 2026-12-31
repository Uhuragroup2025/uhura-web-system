/** Prueba: npx tsx src/components/taskflow/schedule/capacityPeriod.test.ts */
import { monthOffsetOfWeek, monthWeekdaysOf, periodName, weekOffsetOfDay, weekOffsetOfMonth } from './capacityPeriod';

let fails = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? '✓' : '✗'} ${name}`); if (!ok) fails++; };
const T = '2026-12-29';

const jan = monthWeekdaysOf(T, 1);
check('enero va del 1 al 29, de lunes a viernes', jan[0] === '2027-01-01' && jan[jan.length - 1] === '2027-01-29' && jan.length === 21);
check('desde un 31 no se salta febrero', monthWeekdaysOf('2027-01-31', 1)[0] === '2027-02-01');
check('esta semana abre este mes, aunque termine en enero', monthOffsetOfWeek(T, 0) === 0);
check('la semana del 4 de enero abre enero', monthOffsetOfWeek(T, 1) === 1);
check('la semana del 1 de febrero abre febrero', monthOffsetOfWeek(T, 5) === 2);
check('enero abre la semana del 4, y diciembre, esta', weekOffsetOfMonth(T, 1) === 1 && weekOffsetOfMonth(T, 0) === 0);
check('un día abre su semana', weekOffsetOfDay(T, '2027-01-01') === 0 && weekOffsetOfDay(T, '2027-01-06') === 1 && weekOffsetOfDay(T, '2027-01-29') === 4);
check('nombres del mes', periodName('month', 0, monthWeekdaysOf(T, 0), T).title === 'Diciembre 2026' && periodName('month', 1, jan, T).when === 'En enero');
const w = periodName('week', 1, ['2027-01-04', '2027-01-08'], T);
check('nombres de la semana', w.title === 'Próxima semana' && w.when === 'La próxima semana' && w.dates === '4 al 8 ene');
check('fechas cortas', periodName('week', 0, ['2026-12-28', '2027-01-01'], T).dates === '28 dic al 1 ene' && periodName('today', 0, [], T).dates === 'martes 29 dic');

if (fails) { console.log(`${fails} fallaron`); process.exit(1); }
console.log('Todo bien');
