/**
 * Integración con Alegra (Usuarios › Integraciones, solo administración). Prototipo, 1 Dic 2026 (§34.35).
 * Estado de la conexión, «Sincronizar ahora» y la lista «Por conciliar»: NIT de Alegra sin cliente en ECO y
 * facturas sin código de proyecto. Administración los une a mano; nunca se crean clientes duplicados solos.
 */
import React, { useMemo, useState } from 'react';
import { RefreshCw, Link2, FileWarning, CheckCircle2, PlugZap } from 'lucide-react';
import type { ClientProfile } from '../types';
import type { ProjectSummaryItem } from '../ProjectsView';
import {
  useAlegra, alegraStore, allInvoices, clientForNit, pendingReconciliation, invoicedCop, formatCop, ECO_BILLING_LIVE_FROM
} from './alegraBilling';

interface Props {
  clients: ClientProfile[];
  projects: ProjectSummaryItem[];
  canManage: boolean;
}

export const AlegraIntegrationCard: React.FC<Props> = ({ clients, projects, canManage }) => {
  const s = useAlegra();
  const invs = allInvoices(s);
  const pending = useMemo(() => pendingReconciliation(clients, s), [clients, s]);
  const linkedClients = new Set(invs.map((i) => clientForNit(clients, i.nit, s)?.id).filter(Boolean)).size;
  const [pickClient, setPickClient] = useState<Record<string, string>>({});
  const [pickProject, setPickProject] = useState<Record<string, string>>({});
  const last = new Date(s.lastSyncIso);
  const lastTxt = `${last.toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })}, ${last.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' })}`;
  const projectsOf = (nit: string) => {
    const c = clientForNit(clients, nit, s);
    return projects.filter((p) => !c || p.clientName === c.name);
  };

  return (
    <section className="bg-white rounded-2xl border border-[#e2e8f0] p-5 space-y-4" aria-label="Integración con Alegra">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="p-2 rounded-xl bg-[#ecfdf5] text-[#047857]"><PlugZap className="w-4 h-4" /></span>
          <div>
            <h3 className="text-sm font-bold text-[#0f172a]">Alegra · facturación</h3>
            <p className="text-xs text-[#64748b]">
              {s.connected ? <>Conectado (solo lectura) · última sincronización: <strong className="text-[#0f172a]">{lastTxt}</strong> · se sincroniza cada día</> : 'Sin conectar: faltan las credenciales de Administración'}
            </p>
            <p className="text-[11px] text-[#94a3b8] mt-0.5">
              {linkedClients} clientes unidos por NIT · {invs.length} documentos 2025–2026 · facturado sin IVA; anuladas no cuentan y las notas crédito restan
            </p>
          </div>
        </div>
        {canManage && (
          <button type="button" onClick={alegraStore.syncNow} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-[#cbd5e1] text-xs font-semibold text-[#334155] hover:bg-[#f8fafc] cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Sincronizar ahora
          </button>
        )}
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider flex items-center gap-1.5">
          <FileWarning className="w-3.5 h-3.5 text-[#d97706]" /> Por conciliar ({pending.clients.length + pending.invoices.length})
        </h4>
        {pending.clients.length + pending.invoices.length === 0 && (
          <p className="text-xs text-[#059669] flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5" /> Todo cruzado: cada factura tiene cliente y proyecto.</p>
        )}

        {pending.clients.map((row) => (
          <div key={row.nit} className="p-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              <strong className="text-[#0f172a]">{row.name}</strong> · NIT {row.nit} · {row.count} factura{row.count === 1 ? '' : 's'} ({formatCop(row.total)})
              <span className="block text-[11px] text-[#92400e]">Este NIT no está en ningún cliente de ECO.</span>
            </span>
            {canManage && (
              <span className="flex items-center gap-1.5">
                <select aria-label={`Unir ${row.name} con un cliente de ECO`} value={pickClient[row.nit] || ''} onChange={(e) => setPickClient({ ...pickClient, [row.nit]: e.target.value })} className="h-8 px-2 rounded-lg border border-[#e2e8f0] bg-white">
                  <option value="">Unir con el cliente…</option>
                  {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button type="button" disabled={!pickClient[row.nit]} onClick={() => alegraStore.linkClient(row.nit, pickClient[row.nit])} className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#501f92] text-white font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                  <Link2 className="w-3.5 h-3.5" /> Unir
                </button>
              </span>
            )}
          </div>
        ))}

        {pending.invoices.map((inv) => (
          <div key={inv.id} className="p-3 rounded-xl border border-[#fde68a] bg-[#fffbeb] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>
              <strong className="text-[#0f172a]">{inv.number}</strong> · {inv.alegraClientName} · {inv.issueDate} · {formatCop(invoicedCop(inv))}
              <span className="block text-[11px] text-[#92400e]">Sin código de proyecto (desde {ECO_BILLING_LIVE_FROM} toda factura debe tenerlo): «{inv.concept}».</span>
            </span>
            {canManage && (
              <span className="flex items-center gap-1.5">
                <select aria-label={`Proyecto de la factura ${inv.number}`} value={pickProject[inv.id] || ''} onChange={(e) => setPickProject({ ...pickProject, [inv.id]: e.target.value })} className="h-8 px-2 rounded-lg border border-[#e2e8f0] bg-white max-w-[220px]">
                  <option value="">Asignar al proyecto…</option>
                  {projectsOf(inv.nit).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <button type="button" disabled={!pickProject[inv.id]} onClick={() => alegraStore.assignProject(inv.id, pickProject[inv.id])} className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#501f92] text-white font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                  Asignar
                </button>
              </span>
            )}
          </div>
        ))}
      </div>
    </section>
  );
};
