/**
 * Facturación desde Alegra (prototipo, 1 Dic 2026). Reglas en BACKEND_REQUIREMENTS §34.35.
 *
 * QUÉ SE PROTOTIPA
 *   - Clientes de Alegra unidos con los de ECO por NIT (normalizado). Lo que no cruza queda «Por conciliar».
 *   - Facturas 2025–2026: número, fechas, NIT, subtotal, impuestos, total, moneda y TRM, estado, pagos y notas
 *     crédito. Las anuladas no cuentan; las notas crédito restan. USD se convierte con la TRM de la factura.
 *   - Cada factura lleva el código del proyecto de ECO. Desde que ECO está en uso, una factura sin código queda
 *     «Por conciliar». Lo anterior (histórico) cuenta para el cliente, no para un proyecto.
 *   - Facturado = subtotal (sin IVA). Por cobrar = total − pagos de las facturas abiertas.
 *
 * BACKEND (Indunova): estos datos vienen de la API de Alegra (solo lectura), sincronización diaria + «Sincronizar
 * ahora». En producción no hay datos de ejemplo: sin conexión, el stub de §17.2.
 */
import { useSyncExternalStore } from 'react';
import type { ClientProfile, TaskItem, TimeLogItem, UserItem } from '../types';
import { hourlyCostFromMonthly } from '../costRules';
import { splitExchangeDifference } from './billingCurrency';

/** Desde esta fecha las facturas deben traer el código del proyecto de ECO. */
export const ECO_BILLING_LIVE_FROM = '2026-09-01';

export type AlegraInvoiceStatus = 'open' | 'paid' | 'void';
export interface AlegraInvoice {
  id: string;
  number: string;
  kind: 'invoice' | 'credit_note';
  issueDate: string;
  dueDate: string;
  nit: string;
  alegraClientName: string;
  subtotal: number;
  tax: number;
  total: number;
  currency: 'COP' | 'USD' | 'MXN';
  /** Tasa de la fecha de la factura en COP por unidad (USD o MXN). */
  trm?: number;
  status: AlegraInvoiceStatus;
  paid: number;
  /** Código del proyecto de ECO (campo acordado con Administración). */
  projectCode?: string;
  concept: string;
}

/** Hitos de facturación acordados por proyecto (fechas de facturación). */
export interface BillingMilestone {
  projectId: string;
  label: string;
  date: string;
  amount: number;
  /** Número de la factura cuando ya se emitió. */
  invoiceNumber?: string;
}

/**
 * Tasa con la que se cotizó cada proyecto que se factura en otra moneda (§35). En producción sale del proyecto
 * (`quoteExchangeRate`, fija al guardar la cotización). Con ella, lo facturado en USD/MXN se valora a la tasa
 * cotizada para el margen y la diferencia frente a la TRM de la factura queda aparte.
 */
export const PROJECT_QUOTED_RATE: Record<string, { currency: 'USD' | 'MXN'; rate: number }> = {};

/** Valor vendido (sin IVA) de los proyectos de ejemplo; en producción viene del proyecto. */
export const PROJECT_SOLD_VALUE: Record<string, { sold: number; monthlyFee?: number; feeSince?: string }> = {
  'prj-battsaver-1': { sold: 45000000 },
  // Contrato de 6 meses (sep 2026 – feb 2027)
  'prj-yam-fee': { sold: 9500000 * 6, monthlyFee: 9500000, feeSince: '2026-09-01' }
};

const INVOICES: AlegraInvoice[] = [
  // Yamaha: histórico 2025 (antes de ECO, sin código de proyecto)
  { id: 'inv-y25-1', number: 'FE-0912', kind: 'invoice', issueDate: '2025-03-14', dueDate: '2025-04-13', nit: '890900943-1', alegraClientName: 'INCOLMOTOS YAMAHA S.A.', subtotal: 12000000, tax: 2280000, total: 14280000, currency: 'COP', status: 'paid', paid: 14280000, concept: 'Campaña lanzamiento 2025' },
  { id: 'inv-y25-2', number: 'FE-1004', kind: 'invoice', issueDate: '2025-08-29', dueDate: '2025-09-28', nit: '890900943-1', alegraClientName: 'INCOLMOTOS YAMAHA S.A.', subtotal: 15500000, tax: 2945000, total: 18445000, currency: 'COP', status: 'paid', paid: 18445000, concept: 'Rediseño de landing de producto' },
  // Yamaha: fee mensual en ECO
  { id: 'inv-y26-9', number: 'FE-1201', kind: 'invoice', issueDate: '2026-09-01', dueDate: '2026-10-01', nit: '890.900.943-1', alegraClientName: 'INCOLMOTOS YAMAHA S.A.', subtotal: 9500000, tax: 1805000, total: 11305000, currency: 'COP', status: 'paid', paid: 11305000, projectCode: 'prj-yam-fee', concept: 'Fee Contenido y Social · septiembre' },
  { id: 'inv-y26-10', number: 'FE-1245', kind: 'invoice', issueDate: '2026-10-01', dueDate: '2026-10-31', nit: '890.900.943-1', alegraClientName: 'INCOLMOTOS YAMAHA S.A.', subtotal: 9500000, tax: 1805000, total: 11305000, currency: 'COP', status: 'paid', paid: 11305000, projectCode: 'prj-yam-fee', concept: 'Fee Contenido y Social · octubre' },
  { id: 'nc-y26-10', number: 'NC-031', kind: 'credit_note', issueDate: '2026-10-30', dueDate: '2026-10-30', nit: '890.900.943-1', alegraClientName: 'INCOLMOTOS YAMAHA S.A.', subtotal: 1200000, tax: 228000, total: 1428000, currency: 'COP', status: 'paid', paid: 1428000, projectCode: 'prj-yam-fee', concept: 'Ajuste por piezas no entregadas en octubre' },
  { id: 'inv-y26-11', number: 'FE-1290', kind: 'invoice', issueDate: '2026-11-03', dueDate: '2026-12-03', nit: '890.900.943-1', alegraClientName: 'INCOLMOTOS YAMAHA S.A.', subtotal: 9500000, tax: 1805000, total: 11305000, currency: 'COP', status: 'open', paid: 0, projectCode: 'prj-yam-fee', concept: 'Fee Contenido y Social · noviembre' },
  { id: 'inv-y26-pauta', number: 'FE-1302', kind: 'invoice', issueDate: '2026-11-25', dueDate: '2026-12-25', nit: '890.900.943-1', alegraClientName: 'INCOLMOTOS YAMAHA S.A.', subtotal: 3400000, tax: 646000, total: 4046000, currency: 'COP', status: 'open', paid: 0, concept: 'Pauta adicional Navidad' },
  // Rock and Ride: histórico 2025 y proyecto BattSaver en ECO
  { id: 'inv-r25-1', number: 'FE-0977', kind: 'invoice', issueDate: '2025-06-10', dueDate: '2025-07-10', nit: '901442890', alegraClientName: 'ROCK AND RIDE SAS', subtotal: 8000000, tax: 1520000, total: 9520000, currency: 'COP', status: 'paid', paid: 9520000, concept: 'Auditoría de sitio web' },
  { id: 'inv-r26-void', number: 'FE-1281', kind: 'invoice', issueDate: '2026-11-04', dueDate: '2026-12-04', nit: '901.442.890-1', alegraClientName: 'ROCK AND RIDE SAS', subtotal: 18000000, tax: 3420000, total: 21420000, currency: 'COP', status: 'void', paid: 0, projectCode: 'prj-battsaver-1', concept: 'Anticipo 40 % (anulada: NIT mal escrito)' },
  { id: 'inv-r26-1', number: 'FE-1282', kind: 'invoice', issueDate: '2026-11-05', dueDate: '2026-12-05', nit: '901.442.890-1', alegraClientName: 'ROCK AND RIDE SAS', subtotal: 18000000, tax: 3420000, total: 21420000, currency: 'COP', status: 'paid', paid: 21420000, projectCode: 'prj-battsaver-1', concept: 'Tienda Online BattSaver · anticipo 40 %' },
  // Cliente que está en Alegra y no en ECO (NIT sin cruce)
  { id: 'inv-da-1', number: 'FE-1260', kind: 'invoice', issueDate: '2026-10-20', dueDate: '2026-11-19', nit: '900.123.456-7', alegraClientName: 'DISTRIBUIDORA ANDINA S.A.S.', subtotal: 6200000, tax: 1178000, total: 7378000, currency: 'COP', status: 'open', paid: 0, concept: 'Consultoría SEO' },
  { id: 'inv-da-2', number: 'FE-1299', kind: 'invoice', issueDate: '2026-11-20', dueDate: '2026-12-20', nit: '900.123.456-7', alegraClientName: 'DISTRIBUIDORA ANDINA S.A.S.', subtotal: 1500, tax: 0, total: 1500, currency: 'USD', trm: 4012.5, status: 'open', paid: 0, concept: 'Licencias de herramientas (USD)' }
];

export const BILLING_MILESTONES: BillingMilestone[] = [
  { projectId: 'prj-battsaver-1', label: 'Anticipo 40 %', date: '2026-11-05', amount: 18000000, invoiceNumber: 'FE-1282' },
  { projectId: 'prj-battsaver-1', label: 'Diseño de la tienda aprobado · 30 %', date: '2026-12-04', amount: 13500000 },
  { projectId: 'prj-battsaver-1', label: 'Tienda publicada · 30 %', date: '2026-12-18', amount: 13500000 },
  { projectId: 'prj-yam-fee', label: 'Fee de septiembre', date: '2026-09-01', amount: 9500000, invoiceNumber: 'FE-1201' },
  { projectId: 'prj-yam-fee', label: 'Fee de octubre', date: '2026-10-01', amount: 9500000, invoiceNumber: 'FE-1245' },
  { projectId: 'prj-yam-fee', label: 'Fee de noviembre', date: '2026-11-01', amount: 9500000, invoiceNumber: 'FE-1290' },
  { projectId: 'prj-yam-fee', label: 'Fee de diciembre', date: '2026-12-01', amount: 9500000 },
  { projectId: 'prj-yam-fee', label: 'Fee de enero', date: '2027-01-01', amount: 9500000 },
  { projectId: 'prj-yam-fee', label: 'Fee de febrero', date: '2027-02-01', amount: 9500000 }
];

/**
 * Facturado de toda Uhura por mes (resumen de Alegra, sin IVA). En el prototipo es el histórico de ejemplo;
 * en producción es la suma de las facturas sincronizadas.
 */
export const COMPANY_INVOICED_BY_MONTH: Record<string, number> = {
  '2026-01': 352000000, '2026-02': 318000000, '2026-03': 402000000, '2026-04': 341000000,
  '2026-05': 287000000, '2026-06': 366000000, '2026-07': 418000000, '2026-08': 309000000,
  '2026-09': 312000000, '2026-10': 347000000, '2026-11': 329000000, '2026-12': 0
};

// ── Estado compartido (conexión, última sincronización y lo que Administración concilia a mano) ──
interface AlegraState {
  connected: boolean;
  lastSyncIso: string;
  /** NIT normalizado → id del cliente de ECO (unido a mano desde «Por conciliar»). */
  manualClientLinks: Record<string, string>;
  /** id de factura → código del proyecto (asignado a mano). */
  manualProjectCodes: Record<string, string>;
}
let state: AlegraState = { connected: true, lastSyncIso: '2026-12-01T06:00:00-05:00', manualClientLinks: {}, manualProjectCodes: {} };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export const alegraStore = {
  get: () => state,
  subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l); },
  syncNow: () => { state = { ...state, lastSyncIso: new Date().toISOString() }; emit(); },
  linkClient: (nit: string, clientId: string) => { state = { ...state, manualClientLinks: { ...state.manualClientLinks, [normalizeNit(nit)]: clientId } }; emit(); },
  assignProject: (invoiceId: string, projectCode: string) => { state = { ...state, manualProjectCodes: { ...state.manualProjectCodes, [invoiceId]: projectCode } }; emit(); }
};
export const useAlegra = () => useSyncExternalStore(alegraStore.subscribe, alegraStore.get);

// ── Reglas ──
/** NIT sin puntos, guiones, espacios ni dígito de verificación. */
export const normalizeNit = (nit: string): string => {
  const raw = (nit || '').trim();
  const base = raw.includes('-') ? raw.slice(0, raw.lastIndexOf('-')) : raw;
  return base.replace(/\D/g, '');
};

export const allInvoices = (s: AlegraState = state): AlegraInvoice[] =>
  INVOICES.map((inv) => (s.manualProjectCodes[inv.id] ? { ...inv, projectCode: s.manualProjectCodes[inv.id] } : inv));

/** Facturado (sin IVA) en COP: anuladas 0, notas crédito restan, USD/MXN × la tasa de la factura. */
export const invoicedCop = (inv: AlegraInvoice): number => {
  if (inv.status === 'void') return 0;
  const cop = inv.currency !== 'COP' ? inv.subtotal * (inv.trm || 0) : inv.subtotal;
  return inv.kind === 'credit_note' ? -cop : cop;
};

/**
 * Facturado separado en operativo (a la tasa cotizada, entra al margen) y diferencia cambiaria (aparte).
 * Facturas en COP o sin tasa cotizada: todo es operativo.
 */
export const invoiceExchangeSplit = (inv: AlegraInvoice, quotedRate?: number): { operationalCOP: number; differenceCOP: number } => {
  if (inv.status === 'void') return { operationalCOP: 0, differenceCOP: 0 };
  const sign = inv.kind === 'credit_note' ? -1 : 1;
  if (inv.currency === 'COP') return { operationalCOP: sign * inv.subtotal, differenceCOP: 0 };
  const split = splitExchangeDifference(inv.subtotal, inv.trm, quotedRate);
  return { operationalCOP: sign * split.operationalCOP, differenceCOP: sign * split.differenceCOP };
};

/** Por cobrar (con IVA) en COP: facturas abiertas, total − pagos. */
export const receivableCop = (inv: AlegraInvoice): number => {
  if (inv.status !== 'open' || inv.kind === 'credit_note') return 0;
  const pending = Math.max(0, inv.total - inv.paid);
  return inv.currency !== 'COP' ? pending * (inv.trm || 0) : pending;
};

/** Cliente de ECO para un NIT (por sus razones sociales o por la unión manual). */
export const clientForNit = (clients: ClientProfile[], nit: string, s: AlegraState = state): ClientProfile | undefined => {
  const n = normalizeNit(nit);
  const manual = s.manualClientLinks[n];
  if (manual) return clients.find((c) => c.id === manual);
  return clients.find((c) => (c.taxEntities || []).some((t) => normalizeNit(t.nit) === n) || normalizeNit(c.nit || '') === n);
};

export const sumCop = (list: AlegraInvoice[], fn: (i: AlegraInvoice) => number = invoicedCop) => list.reduce((a, i) => a + fn(i), 0);

/** Facturas de un cliente de ECO (todas sus razones sociales). */
export const invoicesForClient = (clients: ClientProfile[], clientId: string, s: AlegraState = state) =>
  allInvoices(s).filter((inv) => clientForNit(clients, inv.nit, s)?.id === clientId);

export const invoicesForProject = (projectId: string, s: AlegraState = state) =>
  allInvoices(s).filter((inv) => inv.projectCode === projectId);

/** Facturas de un cliente repartidas por proyecto (§34.35). Cada factura queda en un solo grupo. */
export interface InvoiceGroup {
  key: string;
  /** project: con proyecto · other: de un proyecto que la persona no ve · unassigned: falta asignarla · before_eco: anterior a ECO */
  kind: 'project' | 'other' | 'unassigned' | 'before_eco';
  projectName?: string;
  invoices: AlegraInvoice[];
  invoiced: number;
  receivable: number;
}
const GROUP_ORDER: InvoiceGroup['kind'][] = ['project', 'other', 'unassigned', 'before_eco'];

export const invoicesByProject = (invoices: AlegraInvoice[], projectNameById: Record<string, string>): InvoiceGroup[] => {
  const groups = new Map<string, InvoiceGroup>();
  [...invoices].sort((a, b) => b.issueDate.localeCompare(a.issueDate)).forEach((inv) => {
    const name = inv.projectCode ? projectNameById[inv.projectCode] : undefined;
    const kind = name ? 'project' : inv.projectCode ? 'other' : inv.issueDate >= ECO_BILLING_LIVE_FROM ? 'unassigned' : 'before_eco';
    const key = kind === 'project' ? inv.projectCode! : kind;
    const group = groups.get(key) || { key, kind, projectName: name, invoices: [], invoiced: 0, receivable: 0 };
    group.invoices.push(inv);
    group.invoiced += invoicedCop(inv);
    group.receivable += receivableCop(inv);
    groups.set(key, group);
  });
  // Entre proyectos, primero el de la factura más reciente (orden de llegada)
  return Array.from(groups.values()).sort((a, b) => GROUP_ORDER.indexOf(a.kind) - GROUP_ORDER.indexOf(b.kind));
};

/** Cartera del cliente: lo que falta por pagar de facturas ya vencidas, frente a todo lo facturado. Los dos con IVA (§59.2). */
export const overdueShare = (invoices: AlegraInvoice[], todayIso: string): { count: number; overdue: number; pct: number } => {
  const counted = invoices.filter((i) => i.status !== 'void');
  const total = sumCop(counted, (i) => (i.subtotal ? invoicedCop(i) * (i.total / i.subtotal) : 0));
  const overdue = sumCop(counted.filter((i) => i.dueDate < todayIso), receivableCop);
  return { count: counted.length, overdue, pct: total > 0 ? Math.round((overdue / total) * 100) : 0 };
};

/** Lo que queda por conciliar: NIT sin cliente en ECO y facturas desde que ECO está en uso sin proyecto. */
export const pendingReconciliation = (clients: ClientProfile[], s: AlegraState = state) => {
  const invs = allInvoices(s);
  const byNit = new Map<string, { nit: string; name: string; count: number; total: number }>();
  invs.filter((inv) => !clientForNit(clients, inv.nit, s)).forEach((inv) => {
    const n = normalizeNit(inv.nit);
    const row = byNit.get(n) || { nit: inv.nit, name: inv.alegraClientName, count: 0, total: 0 };
    row.count += 1; row.total += invoicedCop(inv);
    byNit.set(n, row);
  });
  const noProject = invs.filter((inv) => inv.status !== 'void' && inv.issueDate >= ECO_BILLING_LIVE_FROM && !inv.projectCode && clientForNit(clients, inv.nit, s));
  return { clients: Array.from(byNit.values()), invoices: noProject };
};

export const formatCop = (n: number) =>
  `$${Math.round(n).toLocaleString('es-CO')}`;
// Un solo formato de cifras en millones en todo ECO (§35.14): vive en utils/formatters.
export { formatMillions } from '../../../utils/formatters';

// ── Margen agregado (Dirección y Finanzas, §34.33). Comercial ve el margen por proyecto y en total, nunca el costo
// por persona. Margen = facturado sin IVA − costo de las horas registradas. Costo de cada hora = costo empresa de
// la persona vigente en la fecha del registro (salario × (1 + factor)) ÷ 150 h. Las horas de personas sin
// salario registrado no tienen costo: se muestran aparte y el margen queda «parcial».
export interface ProjectMarginRow {
  projectId: string;
  projectName: string;
  invoiced: number;
  hoursCost: number;
  hours: number;
  hoursWithoutCost: number;
  marginPct: number | null;
  /** Diferencia cambiaria (facturas en USD/MXN frente a la tasa cotizada). No entra en el margen. */
  exchangeDifference: number;
}

/** Costo por hora de la persona vigente en la fecha (salario × (1 + factor) ÷ 150 h); null sin salario. */
export const hourlyCostAt = (user: UserItem | undefined, date: string): number | null => {
  const entry = (user?.compensationHistory || []).find(
    (h) => h.effectiveFrom <= date && (!h.effectiveTo || date < h.effectiveTo)
  );
  return entry ? hourlyCostFromMonthly(entry.baseSalaryCop * (1 + (entry.benefitFactor || 0))) : null;
};

export function projectMargins(
  tasks: TaskItem[],
  timeLogs: TimeLogItem[],
  users: UserItem[],
  s: AlegraState = state
): ProjectMarginRow[] {
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const userById = new Map(users.map((u) => [u.id, u]));
  return Object.keys(PROJECT_SOLD_VALUE).map((projectId) => {
    let hours = 0;
    let hoursWithoutCost = 0;
    let hoursCost = 0;
    // Registros de la lista general y los guardados en cada tarea, sin duplicar
    const seen = new Set<string>();
    const allLogs = [...timeLogs, ...tasks.flatMap((t) => (t.timeLogs || []) as TimeLogItem[])].filter((l) => !seen.has(l.id) && Boolean(seen.add(l.id)));
    allLogs.forEach((log) => {
      if (log.isDeleted || log.date < ECO_BILLING_LIVE_FROM) return;
      const task = taskById.get(log.taskId);
      if (!task || task.projectId !== projectId) return;
      const h = log.durationSeconds / 3600;
      hours += h;
      const rate = hourlyCostAt(log.userId ? userById.get(log.userId) : undefined, log.date);
      if (rate === null) hoursWithoutCost += h;
      else hoursCost += h * rate;
    });
    // Lo facturado en otra moneda entra al margen a la tasa cotizada; la diferencia cambiaria va aparte (§35)
    const quotedRate = PROJECT_QUOTED_RATE[projectId]?.rate;
    const splits = invoicesForProject(projectId, s).map((inv) => invoiceExchangeSplit(inv, quotedRate));
    const invoiced = splits.reduce((a, x) => a + x.operationalCOP, 0);
    const exchangeDifference = splits.reduce((a, x) => a + x.differenceCOP, 0);
    const projectName = tasks.find((t) => t.projectId === projectId)?.projectName || projectId;
    const costed = hours - hoursWithoutCost > 0;
    return {
      projectId,
      projectName,
      invoiced,
      hoursCost,
      hours,
      hoursWithoutCost,
      exchangeDifference,
      marginPct: invoiced > 0 && costed ? Math.round(((invoiced - hoursCost) / invoiced) * 100) : null
    };
  });
}
