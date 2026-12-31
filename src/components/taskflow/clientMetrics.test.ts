/**
 * Pruebas de las cifras de la ficha del cliente (§27):
 *   npx tsx src/components/taskflow/clientMetrics.test.ts
 */
import { computeClientMetrics } from './clientMetrics';
import type { AlegraInvoice } from './billing/alegraBilling';
import type { ProjectAlerts } from './health/projectAlerts';
import type { ClientProfile, ProjectSummaryItem } from './types';

let failed = 0;
const check = (name: string, cond: boolean, detail?: unknown) => {
  if (!cond) { failed++; console.error('✗', name, detail ?? ''); }
};
const client = { id: 'c1', name: 'Cliente', status: 'active', taxEntities: [], contacts: [] } as unknown as ClientProfile;
const prj = (id: string, extra: Partial<ProjectSummaryItem> = {}) =>
  ({ id, name: id, clientId: 'c1', clientName: 'Cliente', projectType: 'fixed_project', status: 'Activo', isKickedOff: true, ...extra }) as unknown as ProjectSummaryItem;
const ok: ProjectAlerts = { started: true, attention: null, plan: [] };
const risk: ProjectAlerts = { started: true, attention: { level: 'risk', text: 'El cliente debe «X»', kind: 'inputs' }, plan: [] };

const list = [prj('a', { soldValueCOP: 100 }), prj('b'), prj('sin-iniciar', { isKickedOff: false })];
const m = computeClientMetrics(client, list, undefined, (p) => (p.id === 'a' ? risk : ok));
const row = (id: string) => m.rows.find((r) => r.id === id);

check('la fila dice por qué está en riesgo', row('a')?.trafficLight === 'rojo' && row('a')?.healthNote === 'El cliente debe «X»');
check('un proyecto que va bien sale en verde y sin frase', row('b')?.trafficLight === 'verde' && !row('b')?.healthNote);
check('por iniciar no tiene salud', row('sin-iniciar')?.trafficLight === null);
check('valor vendido: solo los que lo tienen', m.soldValueCOP === 100 && m.soldProjectsCount === 1);
check('sin valor vendido lo dice', row('b')?.quotedValueCOP === 'Por definir');
check('el valor de la fila es el mismo de la cifra', row('a')?.quotedValueCOP === '$100');
check('en riesgo baja la salud de la cuenta', m.health === 'En riesgo', m.health);
check('cartera sigue sin datos', m.dims.find((d) => d.key === 'cartera')?.status === 'sin_datos');
const none = computeClientMetrics(client, [prj('a')]);
check('sin alertas no se inventa la salud', none.rows[0].trafficLight === null && none.health === 'Sin datos');
const sample = computeClientMetrics(client, [prj('prj-battsaver-1')]);
check('el proyecto de ejemplo trae el valor de su facturación', sample.soldValueCOP === 45000000, sample.soldValueCOP);

// Cartera (§59.2): vencido sin pagar ÷ facturado con IVA; 100 menos el doble del porcentaje, como en producción
const inv = (id: string, extra: Partial<AlegraInvoice>): AlegraInvoice =>
  ({ id, number: id, kind: 'invoice', issueDate: '2026-01-01', dueDate: '2026-02-01', nit: '1', alegraClientName: 'x', subtotal: 100, tax: 19, total: 119, currency: 'COP', status: 'paid', paid: 119, concept: '', ...extra });
const carteraOf = (list: AlegraInvoice[]) => computeClientMetrics(client, [], undefined, undefined, list).dims.find((d) => d.key === 'cartera')!;
const paid = Array.from({ length: 24 }, (_, i) => inv(`p${i}`, {}));
check('sin mora: 100 y verde', carteraOf(paid).score === 100 && carteraOf(paid).status === 'verde');
const small = carteraOf([...paid, inv('v', { status: 'open', paid: 0 })]);
check('4 % vencido: 92 y atención', small.score === 92 && small.status === 'amarillo', small);
const big = carteraOf([inv('p', {}), inv('v', { status: 'open', paid: 0 })]);
check('la mitad vencida: 0 y riesgo', big.score === 0 && big.status === 'rojo', big);
check('una vencida ya pagada no es mora', carteraOf([inv('a', { status: 'open', paid: 119 })]).status === 'verde');
check('abierta que no ha vencido no es mora', carteraOf([inv('a', { status: 'open', paid: 0, dueDate: '2099-01-01' })]).status === 'verde');
check('anuladas no cuentan', carteraOf([inv('a', { status: 'void', paid: 0 })]).status === 'sin_datos');

if (failed) { console.error(`${failed} fallaron`); process.exit(1); }
console.log('Cifras del cliente: todo bien');
