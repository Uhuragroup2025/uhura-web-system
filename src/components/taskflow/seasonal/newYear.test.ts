import assert from 'node:assert';
import { newYearToGreet } from './newYear';

const on = (y: number, m: number, d: number) => newYearToGreet(new Date(y, m - 1, d, 9));

assert.equal(on(2026, 12, 29), null, 'antes del 30 no sale');
assert.equal(on(2026, 12, 30), 2027, 'el 30 ya saluda el año que viene');
assert.equal(on(2026, 12, 31), 2027);
assert.equal(on(2027, 1, 1), 2027, 'en enero es el año en curso');
assert.equal(on(2027, 1, 8), 2027, 'último día');
assert.equal(on(2027, 1, 9), null);
assert.equal(on(2027, 11, 30), null, 'otro día 30 no cuenta');
assert.equal(on(2027, 12, 31), 2028, 'sirve para el próximo año sin tocar nada');
console.log('newYear: ok');
