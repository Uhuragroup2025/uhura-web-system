import React, { useState, useMemo } from 'react';
import { ClientProfile, ClientProjectHistoryItem, ClientTaxEntity, ClientContact, ProjectSummaryItem, UserItem, isInternalProject } from './types';
import { GoogleChatIntegrationCard } from './integrations/GoogleChatIntegrationCard';
import { canManageGoogleChat, canViewClientIntegrations, getProjectChatMode } from './integrations/googleChat';
import { ClientRadarChart } from './ClientRadarChart';
import { computeClientMetrics, HEALTH_STYLE, DIM_DOT } from './clientMetrics';
import type { ProjectVisibility } from './clientMetrics';
import {
  Building2,
  ChevronRight,
  ArrowLeft,
  Globe,
  Edit3,
  CheckCircle2,
  AlertCircle,
  Clock,
  Briefcase,
  TrendingUp,
  DollarSign,
  User,
  Mail,
  Phone,
  Calendar,
  Sparkles,
  ExternalLink,
  ShieldCheck,
  Plus,
  AlertTriangle,
  FileCheck,
  Percent,
  Check,
  FileText,
  Star,
  Tag,
  FolderOpen,
  Archive,
  ArchiveRestore
} from 'lucide-react';
import { can, canArchiveClient } from './auth/permissions';
import { useAlegra, invoicesForClient, sumCop, receivableCop, invoicedCop, formatCop, formatMillions, ECO_BILLING_LIVE_FROM } from './billing/alegraBilling';

interface ClientDetailViewProps {
  client: ClientProfile;
  projects?: ProjectSummaryItem[];
  /** Solo se listan los proyectos que la persona puede ver completos (§39.4). */
  canSeeProject?: ProjectVisibility;
  onBack: () => void;
  onNavigateToDashboard?: () => void;
  onNavigateToProject?: (projectName: string) => void;
  onViewProjectSow?: (projectId: string) => void;
  sowProjectIds?: string[];
  onOpenNewProject?: () => void;
  onEditClient?: (client: ClientProfile) => void;
  onUpdateClient?: (client: ClientProfile) => void;
  /** Abre la confirmación para archivar o reactivar (§41.7). */
  onArchiveClient?: (client: ClientProfile) => void;
  currentUser?: UserItem;
}

export const ClientDetailView: React.FC<ClientDetailViewProps> = ({
  client,
  projects: allProjects = [],
  canSeeProject,
  onBack,
  onNavigateToDashboard,
  onNavigateToProject,
  onViewProjectSow,
  sowProjectIds = [],
  onOpenNewProject,
  onEditClient,
  onUpdateClient,
  onArchiveClient,
  currentUser
}) => {
  // Permisos (30 Nov 2026): crear proyectos `proyectos:create`; editar cuenta, NITs y contactos `clientes:edit`;
  // portal del cliente: administración (`clientes:administer`)
  const canNewProject = client.status !== 'archived' && Boolean(onOpenNewProject) && (!currentUser || can(currentUser, 'create', 'proyectos'));
  const canEditClients = !currentUser || can(currentUser, 'edit', 'clientes');
  const canArchive = Boolean(onArchiveClient) && canArchiveClient(currentUser, client);
  const canAdminClients = !currentUser || can(currentUser, 'administer', 'clientes');
  // Facturación desde Alegra, unida por los NIT del cliente
  const alegra = useAlegra();
  const clientInvoices = invoicesForClient([client], client.id, alegra);
  const invoiced2025 = sumCop(clientInvoices.filter((i) => i.issueDate.startsWith('2025')));
  const invoiced2026 = sumCop(clientInvoices.filter((i) => i.issueDate.startsWith('2026')));
  const clientReceivable = sumCop(clientInvoices, receivableCop);
  const projects = canSeeProject ? allProjects.filter(canSeeProject) : allProjects;
  const projectNameById: Record<string, string> = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  const [portalActive, setPortalActive] = useState(client.portalActive);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Métricas con datos reales (clientMetrics.ts): nunca se inventan valores.
  const metrics = useMemo(() => computeClientMetrics(client, allProjects, canSeeProject), [client, allProjects, canSeeProject]);
  const effectiveProjects = metrics.rows;
  // Carpeta de Drive del cliente (§37.11): la suya o, si no tiene, la del proyecto más reciente con carpeta
  const clientFolderUrl = client.driveFolderUrl || projects.find((p) => p.driveFolderUrl)?.driveFolderUrl || null;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleTogglePortal = () => {
    const nextState = !portalActive;
    setPortalActive(nextState);
    if (onUpdateClient) {
      onUpdateClient({
        ...client,
        portalActive: nextState
      });
    }
    showToast(nextState ? `Acceso a portal habilitado para ${client.name}` : `Acceso a portal deshabilitado`);
  };

  // Primary tax entity & contact
  const primaryTax = client.taxEntities?.find((t) => t.isPrimary) || client.taxEntities?.[0];
  const primaryContact = client.contacts?.find((c) => c.isPrimary) || client.contacts?.[0];

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return { label: 'Activo · En Operación', bg: 'bg-[#ecfdf5]', text: 'text-[#065f46]', dot: 'bg-[#10b981]' };
      case 'paused':
        return { label: 'Pausado · Conserva Histórico', bg: 'bg-[#fffbeb]', text: 'text-[#92400e]', dot: 'bg-[#f59e0b]' };
      case 'archived':
        return { label: 'Archivado · Histórico', bg: 'bg-[#f1f5f9]', text: 'text-[#475569]', dot: 'bg-[#94a3b8]' };
      default:
        return { label: 'Activo', bg: 'bg-[#ecfdf5]', text: 'text-[#065f46]', dot: 'bg-[#10b981]' };
    }
  };

  const statusInfo = getStatusBadge(client.status || 'active');

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[#0f172a] text-white text-xs font-bold shadow-xl border border-[#334155] flex items-center gap-2 animate-in slide-in-from-top-2">
          <Sparkles className="w-4 h-4 text-[#d4ff4a]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Breadcrumb Estandarizado */}
      <div className="flex items-center gap-2 text-xs text-[#64748b]">
        <button
          onClick={onBack}
          className="font-semibold text-[#64748b] hover:text-[#0f172a] transition-colors cursor-pointer"
        >
          Clientes
        </button>
        <ChevronRight className="w-3.5 h-3.5 text-[#94a3b8]" />
        <span className="font-bold text-[#0f172a] truncate max-w-xs sm:max-w-md">{client.name}</span>
      </div>

      {/* Main Header Title Row with Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0f172a] tracking-tight">
              {client.name}
            </h1>
            {client.isInternal && (
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-[#f2ecfb] text-[#501f92] border border-[#8a4dff]/20">
                Cliente Interno Uhura Group
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5 mt-1.5 text-xs text-[#64748b]">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg font-bold text-[11px] ${statusInfo.bg} ${statusInfo.text}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${statusInfo.dot}`} />
              {statusInfo.label}
            </span>
            <span>•</span>
            <span className="font-mono text-[#334155]">
              {primaryTax ? `NIT: ${primaryTax.nit}` : 'Sin NIT fiscal asignado'}
            </span>
            {client.accountManagerName && (
              <>
                <span>•</span>
                <span className="font-medium text-[#475569]">
                  Responsable de cliente: <strong>{client.accountManagerName}</strong>
                </span>
              </>
            )}
            <span>•</span>
            <span
              className={`inline-flex items-center gap-1.5 font-bold ${HEALTH_STYLE[metrics.health].text}`}
              title="Salud calculada con las dimensiones que tienen datos (rentabilidad, cartera, cumplimiento y recurrencia)."
            >
              <span className={`w-2 h-2 rounded-full ${HEALTH_STYLE[metrics.health].dot}`} />
              {metrics.health === 'Sin datos' ? 'Salud: sin datos suficientes' : metrics.health}
            </span>
          </div>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
          {clientFolderUrl && (
            <a
              href={clientFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#faf5ff] border border-[#cbd5e1] hover:border-[#501f92] text-[#501f92] text-xs font-bold transition-all"
              title="Carpeta de Drive del cliente: insumos y entregables"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Ver carpeta</span>
            </a>
          )}
          {/* NUEVO PROYECTO (Primary CTA) */}
          {canNewProject && <button
            onClick={onOpenNewProject}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#501f92] hover:bg-[#381566] disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nuevo proyecto</span>
          </button>}

          {/* Portal Toggle Button: administración del sistema */}
          {canAdminClients && <button
            onClick={handleTogglePortal}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
              portalActive
                ? 'bg-[#ecfdf5] hover:bg-[#d1fae5] text-[#065f46] border-[#a7f3d0]'
                : 'bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#64748b] border-[#e2e8f0]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{portalActive ? 'Portal Habilitado' : 'Habilitar Portal'}</span>
          </button>}

          {/* Edit Client */}
          {canEditClients && <button
            onClick={() => {
              if (onEditClient) onEditClient(client);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#f8fafc] text-[#334155] border border-[#e2e8f0] text-xs font-bold shadow-2xs transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-[#64748b]" />
            <span>Editar cuenta</span>
          </button>}

          {/* Archivar o reactivar (§41.7) */}
          {canArchive && (client.status === 'archived' ? (
            <button
              type="button"
              onClick={() => onArchiveClient?.(client)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <ArchiveRestore className="w-4 h-4" />
              <span>Reactivar cliente</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onArchiveClient?.(client)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#f8fafc] text-[#334155] border border-[#e2e8f0] text-xs font-bold shadow-2xs transition-colors cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5 text-[#64748b]" />
              <span>Archivar cliente</span>
            </button>
          ))}

          {/* Volver */}
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-[#f8fafc] text-[#334155] border border-[#e2e8f0] text-xs font-bold shadow-2xs transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#64748b]" />
            <span>Volver</span>
          </button>
        </div>
      </div>

      {client.status === 'archived' && (
        <p className="px-4 py-3 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] text-xs text-[#475569]">
          <strong className="text-[#0f172a]">Cliente archivado.</strong> Su historial se conserva. Para crearle proyectos, reactívalo.
        </p>
      )}

      {/* 4 KPIs calculados con datos reales (clientMetrics.ts) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-1">
          <span className="text-[11px] font-bold tracking-wider uppercase text-[#64748b]">Proyectos</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-[#0f172a]">{metrics.total}</div>
          <p className="text-xs text-[#64748b]">{metrics.active} activos • {metrics.closed} cerrados</p>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-1">
          <span className="text-[11px] font-bold tracking-wider uppercase text-[#64748b]">Valor vendido</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-[#0f172a]">{metrics.soldValueCOP > 0 ? '$' + metrics.soldValueCOP.toLocaleString('es-CO') : '—'}</div>
          <p className="text-xs text-[#64748b]">{metrics.soldProjectsCount > 0 ? `COP en ${metrics.soldProjectsCount} proyecto${metrics.soldProjectsCount === 1 ? '' : 's'} de ECO` : 'Sin valor vendido registrado'}</p>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-1">
          <span className="text-[11px] font-bold tracking-wider uppercase text-[#64748b]">Margen promedio</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-[#0f172a]">{metrics.averageMargin !== null ? `${metrics.averageMargin} %` : '—'}</div>
          <p className="text-xs text-[#64748b]">{metrics.averageMargin !== null ? 'De los proyectos cerrados' : 'Se calcula al cerrar proyectos'}</p>
        </div>
        <div className="p-5 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-1">
          <span className="text-[11px] font-bold tracking-wider uppercase text-[#64748b]">Facturado 2026 (Alegra)</span>
          <div className="text-2xl sm:text-3xl font-extrabold text-[#0f172a]">{clientInvoices.length ? formatMillions(invoiced2026) : '—'}</div>
          <p className="text-xs text-[#64748b]">{clientInvoices.length ? <>2025: {formatMillions(invoiced2025)} · Por cobrar: <strong className="text-[#0f172a]">{formatMillions(clientReceivable)}</strong></> : 'Sin facturas en Alegra para sus NIT'}</p>
        </div>
      </div>

      {/* Facturas de Alegra del cliente (1 Dic 2026, §34.35): unidas por NIT; sin IVA; anuladas no cuentan */}
      {clientInvoices.length > 0 && (
        <section className="bg-white rounded-2xl border border-[#e2e8f0] p-5 space-y-3" aria-label="Facturas en Alegra">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-bold text-sm text-[#0f172a]">Facturación en Alegra · 2025–2026</h3>
            <span className="text-[11px] text-[#64748b]">Unidas por NIT · valores sin IVA · notas crédito restan</span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#e2e8f0]">
            <table className="w-full text-xs">
              <thead className="bg-[#f8fafc] text-[#64748b] text-left">
                <tr>
                  <th className="px-3 py-2 font-semibold">Factura</th>
                  <th className="px-3 py-2 font-semibold">Fecha</th>
                  <th className="px-3 py-2 font-semibold">Concepto</th>
                  <th className="px-3 py-2 font-semibold">Proyecto</th>
                  <th className="px-3 py-2 font-semibold text-right">Facturado</th>
                  <th className="px-3 py-2 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f9]">
                {[...clientInvoices].sort((a, b) => b.issueDate.localeCompare(a.issueDate)).map((inv) => (
                  <tr key={inv.id} className={inv.status === 'void' ? 'text-[#94a3b8] line-through' : ''}>
                    <td className="px-3 py-2 font-mono">{inv.number}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{inv.issueDate}</td>
                    <td className="px-3 py-2">{inv.concept}</td>
                    <td className="px-3 py-2">{inv.projectCode ? (projectNameById[inv.projectCode] || inv.projectCode) : inv.issueDate >= ECO_BILLING_LIVE_FROM ? <span className="text-[#b45309] font-semibold">Por conciliar</span> : <span className="text-[#94a3b8]">Histórico</span>}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCop(invoicedCop(inv))}</td>
                    <td className="px-3 py-2">{inv.status === 'void' ? 'Anulada' : inv.kind === 'credit_note' ? 'Nota crédito' : inv.status === 'paid' ? 'Pagada' : `Por cobrar · vence ${inv.dueDate}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* SECCIÓN ESTRUCTURAL CORE: RAZONES SOCIALES (NITs) & DIRECTORIO DE CONTACTOS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Bloque 1: Razones Sociales / Facturación */}
        <div className="p-6 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#f1f5f9]">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#501f92]" />
              <div>
                <h3 className="font-bold text-sm text-[#0f172a]">Razones Sociales / Facturación ({client.taxEntities?.length || 0})</h3>
                <p className="text-[11px] text-[#64748b]">Multi-NIT para facturación y contratos contables</p>
              </div>
            </div>
            {canEditClients && <button
              onClick={() => onEditClient && onEditClient(client)}
              className="text-xs font-bold text-[#501f92] hover:underline cursor-pointer"
            >
              Gestionar NITs
            </button>}
          </div>

          {(!client.taxEntities || client.taxEntities.length === 0) ? (
            <div className="p-4 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-[#64748b] text-xs">
              <p className="font-medium text-[#0f172a]">Sin razones sociales registradas</p>
              <p className="text-[11px] mt-0.5">La cuenta opera con normalidad. Puedes vincular el NIT fiscal cuando se emita facturación.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {client.taxEntities.map((tax) => (
                <div
                  key={tax.id}
                  className={`p-3.5 rounded-xl border text-xs transition-colors ${
                    tax.isPrimary
                      ? 'bg-[#faf5ff] border-[#8a4dff]/40 shadow-xs'
                      : 'bg-[#f8fafc] border-[#e2e8f0]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm text-[#0f172a]">{tax.nit}</span>
                      {tax.isPrimary && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#501f92] text-white">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          Principal
                        </span>
                      )}
                    </div>
                    {tax.city && (
                      <span className="text-[11px] text-[#64748b] font-medium">{tax.city}</span>
                    )}
                  </div>
                  <div className="font-semibold text-[#334155]">{tax.businessName}</div>
                  {tax.notes && (
                    <div className="text-[11px] text-[#64748b] mt-1 pt-1 border-t border-[#e2e8f0]/60">
                      {tax.notes}
                    </div>
                  )}
                  <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#475569]">
                    <div><dt className="font-semibold">RUT actualizado</dt><dd>{tax.rutUrl ? <a href={tax.rutUrl} target="_blank" rel="noreferrer" className="text-[#501f92] underline">Ver RUT</a> : 'Pendiente'}</dd></div>
                    <div><dt className="font-semibold">Cédula del representante legal</dt><dd>{tax.legalRepresentativeId || 'Pendiente'}</dd></div>
                    <div><dt className="font-semibold">Correo de facturación</dt><dd>{tax.billingEmail || 'Pendiente'}</dd></div>
                    <div><dt className="font-semibold">Creado en Alegra</dt><dd>{tax.alegraCreated ? 'Sí' : 'Pendiente'}</dd></div>
                  </dl>
                  {tax.alegraContactId && (
                    <div className="text-[10px] font-mono text-[#501f92] mt-1">
                      ID Alegra: {tax.alegraContactId}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bloque 2: Directorio de Contactos Tipificados */}
        <div className="p-6 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#f1f5f9]">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-[#501f92]" />
              <div>
                <h3 className="font-bold text-sm text-[#0f172a]">Directorio de Contactos ({client.contacts?.length || 0})</h3>
                <p className="text-[11px] text-[#64748b]">Contactos tipificados: operativo, comercial, facturación y directivo</p>
              </div>
            </div>
            {canEditClients && <button
              onClick={() => onEditClient && onEditClient(client)}
              className="text-xs font-bold text-[#501f92] hover:underline cursor-pointer"
            >
              Gestionar Contactos
            </button>}
          </div>

          {(!client.contacts || client.contacts.length === 0) ? (
            <div className="p-4 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-[#64748b] text-xs">
              <p className="font-medium text-[#0f172a]">Sin contactos vinculados</p>
              <p className="text-[11px] mt-0.5">Agrega interlocutores de la cuenta para coordinar aprobaciones y entregables.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {client.contacts.map((con) => (
                <div
                  key={con.id}
                  className={`p-3.5 rounded-xl border text-xs transition-colors ${
                    con.isPrimary
                      ? 'bg-[#faf5ff] border-[#8a4dff]/40 shadow-xs'
                      : 'bg-[#f8fafc] border-[#e2e8f0]'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#0f172a]">{con.name}</span>
                      {con.isPrimary && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-lg bg-[#501f92] text-white">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          Principal
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-lg bg-[#e2e8f0] text-[#334155]">
                      {con.contactType}
                    </span>
                  </div>
                  {con.roleTitle && (
                    <div className="text-[11px] text-[#64748b] font-medium mb-1.5">{con.roleTitle}</div>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#475569] pt-1 border-t border-[#e2e8f0]/60">
                    {con.email && (
                      <span className="flex items-center gap-1 font-mono text-[#501f92]">
                        <Mail className="w-3 h-3 text-[#64748b]" />
                        {con.email}
                      </span>
                    )}
                    {con.phone && (
                      <span className="flex items-center gap-1 font-mono">
                        <Phone className="w-3 h-3 text-[#64748b]" />
                        {con.phone}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* INTEGRACIONES (solo system_admin gestiona; executive consulta) */}
      {canViewClientIntegrations(currentUser?.accessLevel) && (
        <section className="bg-white rounded-2xl border border-[#e2e8f0] shadow-2xs p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-sm text-[#0f172a]">Integraciones</h3>
              <p className="text-[11px] text-[#64748b]">
                Espacio de Google Chat del cliente. Cada proyecto decide si lo activa (por defecto no envía).
                {(() => {
                  const inheriting = projects.filter(
                    (p) => (p.clientId === client.id || p.clientName === client.name) && getProjectChatMode(p) === 'inherit_client'
                  ).length;
                  return inheriting > 0 ? ` ${inheriting} proyecto(s) la tienen activada.` : '';
                })()}
              </p>
            </div>
          </div>
          <GoogleChatIntegrationCard
            config={client.googleChat}
            canManage={canManageGoogleChat(currentUser?.accessLevel)}
            showMask={canManageGoogleChat(currentUser?.accessLevel)}
            contextLabel={`los proyectos de ${client.name}`}
            userName={currentUser?.name || 'Sistema'}
            onChange={(next) => onUpdateClient?.({ ...client, googleChat: next ? { ...next, isDefaultForProjects: true } : null })}
          />
        </section>
      )}

      {/* HEALTH DIAGNOSTIC EXPLANATION SECTION */}
      <div className="p-5 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#501f92]" />
            <h3 className="font-bold text-sm text-[#0f172a]">Diagnóstico de Salud de Cuenta</h3>
          </div>
          <span className="text-xs text-[#64748b]">Desglose de 4 dimensiones operativas</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {metrics.dims.map((d) => (
            <div key={d.key} className="p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#334155]">{d.title}</span>
                <span className="flex items-center gap-1.5">
                  {d.score !== null && <span className="font-mono text-[11px] text-[#475569]">{d.score}</span>}
                  <span className={`w-2.5 h-2.5 rounded-full ${DIM_DOT[d.status]}`} aria-label={d.status === 'sin_datos' ? 'Sin datos' : d.status} />
                </span>
              </div>
              <p className="text-[11px] text-[#64748b] leading-relaxed">{d.note}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 3 Columns Section: Radar, Marcas, Contexto */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Column 1: Comportamiento Radar Chart (5 cols) */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="font-bold text-base text-[#0f172a]">Modelo de Salud de Cuenta</h3>
              <p className="text-[11px] text-[#64748b]">4 Dimensiones clave</p>
            </div>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-[#f2ecfb] text-[#501f92] border border-[#8a4dff]/20">
              Salud: {metrics.healthScore !== null ? `${metrics.healthScore}/100` : 'sin datos'}
            </span>
          </div>

          <div className="flex-1 flex items-center justify-center py-2">
            {metrics.dims.every((d) => d.score !== null) ? (
              <ClientRadarChart
                scores={{
                  rentabilidad: metrics.dims[0].score as number,
                  cartera: metrics.dims[1].score as number,
                  cumplimiento: metrics.dims[2].score as number,
                  relacion: metrics.dims[3].score as number,
                  recurrencia: metrics.dims[3].score as number
                }}
                size={280}
              />
            ) : (
              <div className="text-center text-[#64748b] py-12 text-xs px-4">
                El radar aparece cuando las 4 dimensiones tienen datos. Hoy faltan:{' '}
                {metrics.dims.filter((d) => d.score === null).map((d) => d.title.toLowerCase()).join(', ')}.
              </div>
            )}
          </div>

          <div className="text-center pt-2 border-t border-[#f1f5f9]">
            <span className="text-[11px] text-[#64748b]">
              Rentabilidad · Cartera · Cumplimiento · Recurrencia / Relación
            </span>
          </div>
        </div>

        {/* Column 2: Marcas Asociadas (4 cols) */}
        <div className="lg:col-span-4 p-6 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#f1f5f9]">
            <h3 className="font-bold text-base text-[#0f172a]">
              Marcas Asociadas ({client.commercialInfo?.brands?.length || 0})
            </h3>
          </div>

          <div className="space-y-2">
            {client.commercialInfo?.brands && client.commercialInfo.brands.length > 0 ? (
              client.commercialInfo.brands.map((brand, idx) => (
                <div
                  key={`brand-${idx}`}
                  className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between hover:border-[#8a4dff]/40 transition-colors"
                >
                  <span className="font-bold text-xs text-[#0f172a]">{brand}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#f2ecfb] text-[#501f92]">
                    Activa
                  </span>
                </div>
              ))
            ) : (
              <div className="p-4 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-[#64748b] text-xs">
                Sin marcas registradas
              </div>
            )}
          </div>
        </div>

        {/* Column 3: Observaciones y Contexto (3 cols) */}
        <div className="lg:col-span-3 p-6 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[#f1f5f9]">
            <h3 className="font-bold text-base text-[#0f172a]">Notas & Contexto</h3>
          </div>

          {client.notes ? (
            <p className="text-xs text-[#475569] leading-relaxed bg-[#f8fafc] p-3 rounded-xl border border-[#e2e8f0]">
              {client.notes}
            </p>
          ) : (
            <div className="p-4 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-[#64748b] text-xs">
              Sin notas adicionales registradas.
            </div>
          )}

          {client.commercialInfo?.clientSince && (
            <div className="pt-2 text-[11px] text-[#64748b]">
              Cliente desde: <strong className="text-[#0f172a]">{client.commercialInfo.clientSince}</strong>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Section: Histórico de proyectos */}
      <div className="p-6 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#f1f5f9]">
          <div>
            <h3 className="font-bold text-base text-[#0f172a]">
              Proyectos de la Cuenta ({effectiveProjects.length})
            </h3>
            <span className="text-xs text-[#64748b]">
              Presupuestos, rentabilidad y semáforo de ejecución en tiempo real
            </span>
          </div>

          {canNewProject && <button
            onClick={onOpenNewProject}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f8fafc] hover:bg-[#501f92] text-[#501f92] hover:text-white border border-[#e2e8f0] disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold transition-all cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Crear proyecto</span>
          </button>}
        </div>

        {/* Projects Table */}
        {effectiveProjects.length === 0 ? (
          <div className="p-8 rounded-xl bg-[#f8fafc] border border-dashed border-[#cbd5e1] text-center text-[#64748b] text-xs">
            <Briefcase className="w-6 h-6 mx-auto mb-2 text-[#94a3b8]" />
            {metrics.hiddenCount > 0 ? (
              <>
                <p className="font-bold text-[#0f172a]">No eres responsable de ningún proyecto de esta cuenta.</p>
                <p className="mt-1">Pídele a un responsable que te agregue en Editar proyecto.</p>
              </>
            ) : (
              <>
                <p className="font-bold text-[#0f172a]">Esta cuenta no tiene proyectos asignados aún.</p>
                <p className="mt-1">Crea un proyecto único o un fee mensual para iniciar el seguimiento de horas y entregables.</p>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2e8f0] text-[#64748b] font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-3">Proyecto</th>
                  <th className="py-3 px-3">Marca</th>
                  <th className="py-3 px-3">Estado</th>
                  <th className="py-3 px-3 text-center" title="SOW: qué se hace y cuánto cuesta (se firma al ganar). Cronograma: cuándo y con qué reglas (se aprueba en el kickoff).">Documentos</th>
                  <th className="py-3 px-3 text-right">Valor cotizado</th>
                  <th className="py-3 px-3 text-right">Margen real</th>
                  <th className="py-3 px-3 text-center">Semáforo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f1f5f9]">
                {effectiveProjects.map((prj) => (
                  <tr
                    key={prj.id}
                    onClick={() => {
                      if (onNavigateToProject) onNavigateToProject(prj.name);
                      showToast(`Proyecto seleccionado: ${prj.name}`);
                    }}
                    className="hover:bg-[#f8fafc] cursor-pointer transition-colors group"
                  >
                    {/* Proyecto */}
                    <td className="py-3.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#0f172a] group-hover:text-[#501f92] transition-colors">
                          {prj.name}
                        </span>
                        {prj.tag && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#f2ecfb] text-[#501f92]">
                            {prj.tag}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Marca */}
                    <td className="py-3.5 px-3 text-[#475569] font-medium">
                      {prj.brand}
                    </td>

                    {/* Estado */}
                    <td className="py-3.5 px-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          prj.status === 'Activo'
                            ? 'bg-[#ecfdf5] text-[#065f46]'
                            : prj.status === 'Cerrado'
                            ? 'bg-[#f1f5f9] text-[#475569]'
                            : 'bg-[#fffbeb] text-[#92400e]'
                        }`}
                      >
                        {prj.status}
                      </span>
                    </td>

                    {/* Documentos (25 Nov 2026): SOW + cronograma aprobado en el kickoff */}
                    <td className="py-3.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                      {(() => {
                        const full = projects.find((x) => x.id === prj.id);
                        const internal = isInternalProject(full);
                        const hasSow = Boolean(onViewProjectSow && sowProjectIds.includes(prj.id));
                        const approval = full?.clientScheduleApproval;
                        const kicked = Boolean(full?.isKickedOff);
                        const chip = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap';
                        const folderUrl = full?.driveFolderUrl || prj.driveFolderUrl;
                        const folderChip = folderUrl ? (
                          <a
                            href={folderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(event) => event.stopPropagation()}
                            className={`${chip} bg-white hover:bg-[#faf5ff] border-[#e2e8f0] text-[#501f92]`}
                            title="Carpeta de Drive del proyecto"
                          >
                            <FolderOpen className="w-3 h-3" /> Carpeta
                          </a>
                        ) : null;
                        if (internal) return folderChip || <span className="text-[11px] text-[#94a3b8] italic" title="Proyecto interno: sin SOW ni cronograma de cliente">—</span>;
                        return (
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            {folderChip}
                            {hasSow ? (
                              <button
                                type="button"
                                onClick={(event) => { event.stopPropagation(); onViewProjectSow?.(prj.id); }}
                                className={`${chip} bg-[#faf5ff] hover:bg-[#f3e8ff] border-[#e9d5ff] text-[#501f92] cursor-pointer`}
                                title="Ver el SOW: qué se hace, cuánto cuesta y en qué condiciones"
                              >
                                <FileText className="w-3 h-3" /> SOW
                              </button>
                            ) : (
                              <span className={`${chip} bg-[#f8fafc] border-[#e2e8f0] text-[#94a3b8]`} title="Este proyecto no tiene SOW en ECO (no nació en New Business o falta generarlo)">
                                <FileText className="w-3 h-3" /> Sin SOW
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(event) => { event.stopPropagation(); onNavigateToProject?.(prj.name); }}
                              className={`${chip} cursor-pointer ${approval ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]' : kicked ? 'bg-[#fffbeb] border-[#fde68a] text-[#92400e]' : 'bg-[#f8fafc] border-[#e2e8f0] text-[#64748b]'}`}
                              title={approval
                                ? `Cronograma aprobado por ${approval.name} el ${approval.date}. Clic para abrir el proyecto.`
                                : kicked
                                  ? 'El proyecto ya inició pero el cliente no ha aprobado el cronograma. Clic para abrir el proyecto y registrar la aprobación.'
                                  : 'El cronograma se presenta y aprueba en el kickoff («Iniciar proyecto»).'}
                            >
                              {approval ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                              {approval ? 'Cronograma' : kicked ? 'Cronograma pendiente' : 'Cronograma por iniciar'}
                            </button>
                          </div>
                        );
                      })()}
                    </td>

                    {/* Valor cotizado */}
                    <td className="py-3.5 px-3 text-right font-mono font-bold text-[#0f172a]">
                      {prj.quotedValueCOP}
                    </td>

                    {/* Margen real */}
                    <td className="py-3.5 px-3 text-right font-mono font-bold text-[#0f172a]">
                      {prj.realMarginPercent !== null ? `${prj.realMarginPercent}%` : '—'}
                    </td>

                    {/* Semáforo */}
                    <td className="py-3.5 px-3 text-center">
                      <div className="flex items-center justify-center">
                        {prj.trafficLight ? (
                          <span
                            className={`w-3 h-3 rounded-full shadow-xs ${
                              prj.trafficLight === 'verde' ? 'bg-[#10b981]' : prj.trafficLight === 'amarillo' ? 'bg-[#f59e0b]' : 'bg-[#ef4444]'
                            }`}
                            title={`Salud del proyecto: ${prj.trafficLight}`}
                          />
                        ) : (
                          <span className="text-[11px] text-[#94a3b8]" title="Sin evaluación de salud todavía">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
