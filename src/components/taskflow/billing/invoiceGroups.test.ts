/**
 * Pruebas de las facturas de un cliente repartidas por proyecto (§34.35):
 *   npx tsx src/components/taskflow/billing/invoiceGroups.test.ts
 */
import { invoicesByProject, sumCop } from './alegraBilling';
import type { AlegraInvoice } from './alegraBilling';

let failed = 0;
const check = (name: string, cond: boolean, detail?: unknown) => {
  if (!cond) { failed++; console.error('✗', name, detail ?? ''); }
};
const inv = (id: string, issueDate: string, projectCode: string | undefined, extra: Partial<AlegraInvoice> = {}): AlegraInvoice => ({
  id, number: id, kind: 'invoice', issueDate, dueDate: issueDate, nit: '1', alegraClientName: 'X', subtotal: 100, tax: 19, total: 119,
  currency: 'COP', status: 'paid', paid: 119, projectCode, concept: id, ...extra
});

const list = [
  inv('vieja', '2025-06-10', undefined),
  inv('a1', '2026-10-01', 'a'),
  inv('b1', '2026-11-01', 'b', { status: 'open', paid: 19 }),
  inv('a-anulada', '2026-10-02', 'a', { status: 'void' }),
  inv('a-nota', '2026-10-05', 'a', { kind: 'credit_note', subtotal: 40 }),
  inv('suelta', '2026-11-20', undefined),
  inv('oculta', '2026-12-01', 'privado')
];
const groups = invoicesByProject(list, { a: 'Tienda', b: 'Fee' });

check('un grupo por proyecto, luego lo demás en orden', groups.map((g) => g.key).join() === 'b,a,other,unassigned,before_eco', groups.map((g) => g.key));
check('cada factura sale una sola vez', groups.flatMap((g) => g.invoices).length === list.length);
check('la suma de los grupos es la del cliente', groups.reduce((a, g) => a + g.invoiced, 0) === sumCop(list));
const a = groups.find((g) => g.key === 'a');
check('la anulada no suma y la nota crédito resta', a?.invoiced === 60, a?.invoiced);
check('dentro del proyecto, la más reciente primero', a?.invoices[0].id === 'a-nota');
check('por cobrar del proyecto', groups[0].receivable === 100, groups[0].receivable);
check('un proyecto que la persona no ve no muestra su nombre', groups.find((g) => g.kind === 'other')?.projectName === undefined);
check('sin facturas no hay grupos', invoicesByProject([], {}).length === 0);

if (failed) { console.error(`${failed} fallaron`); process.exit(1); }
console.log('Facturas por proyecto: todo bien');
