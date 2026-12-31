/**
 * Pruebas de cifras de dinero (§35.14). Script plano con asserts:
 *   npx tsx src/utils/formatters.test.ts
 */
import { formatMillions, isOutOfExpectedRange, formatClock } from './formatters';
import { parseDecimalText } from '../components/taskflow/ui/MoneyInput';

let passed = 0;
let failed = 0;
const check = (name: string, cond: boolean, detail?: unknown) => {
  if (cond) passed++;
  else { failed++; console.error('✗', name, detail ?? ''); }
};
// toLocaleString usa espacio duro en algunos entornos; normalizamos
const n = (s: string) => s.replace(/ /g, ' ');

// Resúmenes en «X millones»
check('meta anual', n(formatMillions(2_600_000_000)) === '2.600 millones', formatMillions(2_600_000_000));
check('meta del mes', n(formatMillions(216_666_667)) === '216,7 millones', formatMillions(216_666_667));
check('con COP', n(formatMillions(2_600_000_000, { cop: true })) === '2.600 millones COP');
check('negativo', n(formatMillions(-142_811_229)) === '−142,8 millones', formatMillions(-142_811_229));
check('menos de un millón va en pesos', n(formatMillions(810_000)) === '$810.000', formatMillions(810_000));
check('cero', n(formatMillions(0)) === '$0');
check('NaN no rompe', n(formatMillions(NaN)) === '$0');

check('un millón en singular', n(formatMillions(1_020_000)) === '1 millón', formatMillions(1_020_000));
check('1,5 millones en plural', n(formatMillions(1_500_000)) === '1,5 millones', formatMillions(1_500_000));
check('redondea antes de elegir formato', n(formatMillions(999_999.6)) === '1 millón', formatMillions(999_999.6));
check('−0,4 no queda con signo', n(formatMillions(-0.4)) === '$0', formatMillions(-0.4));

// Tasas y otras monedas: decimal con coma o punto, sin puntos de miles
check('tasa con punto', parseDecimalText('4150.25').value === 4150.25);
check('tasa con coma', parseDecimalText('4150,25').value === 4150.25);
check('USD con punto', parseDecimalText('29.99').value === 29.99);
check('máximo dos decimales', parseDecimalText('3.14159').value === 3.14);
check('vacío', parseDecimalText('').value === undefined);

// Fuera de rango: menos de la mitad o más del doble de lo esperado
const mes = 216_666_667;
check('$810.000 vs meta del mes → pedir confirmar', isOutOfExpectedRange(810_000, mes));
check('216 mil millones vs meta del mes → pedir confirmar', isOutOfExpectedRange(216_666_000_000, mes));
check('valor razonable no pide confirmar', !isOutOfExpectedRange(250_000_000, mes));
check('sin valor esperado no pide confirmar', !isOutOfExpectedRange(810_000, undefined));
check('valor vacío no pide confirmar', !isOutOfExpectedRange(0, mes));

check('reloj antes y después de una hora', formatClock(725) === '12:05' && formatClock(3725) === '1:02:05');

console.log(`${passed} ok, ${failed} fallaron`);
if (failed) process.exit(1);
