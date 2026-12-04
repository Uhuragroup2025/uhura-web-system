/**
 * Pruebas de la moneda de cotización (§35). Script plano con asserts:
 *   npx tsx src/components/taskflow/billing/billingCurrency.test.ts
 */
import { billingValueFromRate, rateFromBillingValue, fixQuoteRates, billingCurrencyErrors, splitExchangeDifference } from './billingCurrency';
import { invoiceExchangeSplit } from './alegraBilling';

let passed = 0;
let failed = 0;
const check = (name: string, cond: boolean, detail?: unknown) => {
  if (cond) passed++;
  else { failed++; console.error('✗', name, detail ?? ''); }
};

// Valor en la otra moneda = COP ÷ tasa; y al revés
check('MXN desde la tasa', billingValueFromRate(23_000_000, 230) === 100_000);
check('sin tasa, sin valor', billingValueFromRate(23_000_000, undefined) === undefined);
check('tasa desde el valor', rateFromBillingValue(40_000_000, 10_000) === 4000);

// La tasa queda fija al guardar y conserva su fecha si no cambió
const base = { serviceId: 's1', serviceName: 'Web', modality: 'fixed_project' as const, weeksRef: 6, totalValue: 23_000_000 };
const v1 = fixQuoteRates([{ ...base, billingCurrency: 'MXN', quoteExchangeRate: 230 }], undefined, '2026-12-04T10:00:00Z');
check('v1 fija la tasa', v1[0].quoteExchangeRateFixedAt === '2026-12-04T10:00:00Z');
const v2 = fixQuoteRates([{ ...v1[0] }], v1, '2026-12-10T10:00:00Z');
check('v2 sin cambio conserva la fecha', v2[0].quoteExchangeRateFixedAt === '2026-12-04T10:00:00Z');
const v3 = fixQuoteRates([{ ...v1[0], quoteExchangeRate: 240 }], v1, '2026-12-10T10:00:00Z');
check('v3 con tasa nueva vuelve a fijar', v3[0].quoteExchangeRateFixedAt === '2026-12-10T10:00:00Z');
const cop = fixQuoteRates([{ ...base, billingCurrency: 'COP', quoteExchangeRate: 230 }], undefined, 'x');
check('COP limpia la tasa', cop[0].quoteExchangeRate === undefined && cop[0].billingCurrency === 'COP');

// Validación: en MXN/USD la tasa es obligatoria
check('falta tasa', billingCurrencyErrors([{ ...base, billingCurrency: 'USD' }], [{ id: 's1', name: 'Web' }]).length === 1);
check('con tasa, sin error', billingCurrencyErrors([{ ...base, billingCurrency: 'USD', quoteExchangeRate: 4000 }], [{ id: 's1', name: 'Web' }]).length === 0);
check('COP no pide tasa', billingCurrencyErrors([{ ...base }], [{ id: 's1', name: 'Web' }]).length === 0);

// Diferencia cambiaria: 10.000 USD cotizados a 4.000 y facturados a 4.100 → +1.000.000 aparte
const split = splitExchangeDifference(10_000, 4100, 4000);
check('operativo a la tasa cotizada', split.operationalCOP === 40_000_000, split);
check('diferencia aparte', split.differenceCOP === 1_000_000, split);
check('sin tasa cotizada todo es operativo', splitExchangeDifference(10_000, 4100, undefined).differenceCOP === 0);

// Factura de Alegra: nota crédito resta y anulada no cuenta
const inv = { id: 'i', number: 'FE-1', kind: 'invoice' as const, issueDate: '2026-12-01', dueDate: '2026-12-31', nit: '1', alegraClientName: 'X', subtotal: 100_000, tax: 0, total: 100_000, currency: 'MXN' as const, trm: 235, status: 'open' as const, paid: 0, concept: '' };
const s1 = invoiceExchangeSplit(inv, 230);
check('MXN: operativo', s1.operationalCOP === 23_000_000, s1);
check('MXN: diferencia', s1.differenceCOP === 500_000, s1);
const nc = invoiceExchangeSplit({ ...inv, kind: 'credit_note' }, 230);
check('nota crédito resta', nc.operationalCOP === -23_000_000 && nc.differenceCOP === -500_000, nc);
check('anulada no cuenta', invoiceExchangeSplit({ ...inv, status: 'void' }, 230).operationalCOP === 0);
check('COP sin diferencia', invoiceExchangeSplit({ ...inv, currency: 'COP', trm: undefined }, 230).differenceCOP === 0);

console.log(`billingCurrency: ${passed} pasaron, ${failed} fallaron`);
if (failed > 0) process.exit(1);
