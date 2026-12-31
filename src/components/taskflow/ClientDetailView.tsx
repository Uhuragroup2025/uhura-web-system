import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClientProfile, ProjectSummaryItem, UserItem, isInternalProject } from './types';
import { GoogleChatIntegrationCard } from './integrations/GoogleChatIntegrationCard';
import { canManageGoogleChat, canViewClientIntegrations, getProjectChatMode } from './integrations/googleChat';
import { computeClientMetrics } from './clientMetrics';
import type { AccountHealth, AlertsOf, DimStatus, ProjectRow, ProjectVisibility } from './clientMetrics';
import {
  Archive, ArchiveRestore, CalendarDays, ChevronDown, ChevronRight, Edit3, FileText, FolderOpen, Globe, MoreVertical, Plus, Sparkles
} from 'lucide-react';
import { formatDate } from '../../utils/formatters';
import { todayLocalIso } from './schedule/scheduleEngine';
import { can, canArchiveClient } from './auth/permissions';
import { useAlegra, invoicesForClient, sumCop, receivableCop, invoicedCop, formatCop, formatMillions, invoicesByProject, type AlegraInvoice, type InvoiceGroup } from './billing/alegraBilling';

const HEALTH_TEXT: Record<AccountHealth, string> = { Saludable: 'text-[#15803d]', 'Atención': 'text-[#b45309]', 'En riesgo': 'text-[#b91c1c]', 'Sin datos': 'text-[#475569]' };
const CONTACT_TYPE: Record<string, string> = { operativo: 'Operativo', comercial: 'Comercial', facturacion: 'Facturación', directivo: 'Directivo' };
const LIGHT: Record<string, { label: string; color: string }> = {
  verde: { label: 'Saludable', color: 'text-[#15803d]' },
  amarillo: { label: 'Atención', color: 'text-[#b45309]' },
  rojo: { label: 'Riesgo', color: 'text-[#b91c1c]' }
};
const DIM: Record<DimStatus, { label: string; color: string }> = { ...(LIGHT as Record<'verde' | 'amarillo' | 'rojo', { label: string; color: string }>), verde: { label: 'Bien', color: 'text-[#15803d]' }, sin_datos: { label: 'Sin datos', color: 'text-[#64748b]' } };

interface ClientDetailViewProps {
  client: ClientProfile;
  projects?: ProjectSummaryItem[];
  /** Solo se listan los proyectos que la persona puede ver completos (§39.4). */
  canSeeProject?: ProjectVisibility;
  alertsOf?: AlertsOf;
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
  alertsOf,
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
  const today = todayLocalIso();
  const year = today.slice(0, 4);
  const lastYear = String(Number(year) - 1);
  const invoicedIn = (y: string) => sumCop(clientInvoices.filter((i) => i.issueDate.startsWith(y)));
  const clientReceivable = sumCop(clientInvoices, receivableCop);
  const clientOverdue = sumCop(clientInvoices.filter((i) => i.dueDate < today), receivableCop);
  const projects = canSeeProject ? allProjects.filter(canSeeProject) : allProjects;
  const [portalActive, setPortalActive] = useState(client.portalActive);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Métricas con datos reales (clientMetrics.ts): nunca se inventan valores.
  const metrics = useMemo(() => computeClientMetrics(client, allProjects, canSeeProject, alertsOf, clientInvoices), [client, allProjects, canSeeProject, alertsOf, alegra]);
  // Primero lo que está en curso; lo cerrado al final
  const projectRows = [...metrics.rows].sort((a, b) => Number(a.status === 'Cerrado') - Number(b.status === 'Cerrado'));
  // Solo los proyectos que se ven en esta ficha: así ninguna factura queda sumada arriba y sin salir en la lista
  const groups = invoicesByProject(clientInvoices, Object.fromEntries(projectRows.map((r) => [r.id, r.name])));
  const looseGroups = groups.filter((g) => g.kind !== 'project');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isMenuOpen) return;
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setIsMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [isMenuOpen]);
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

  const primaryTax = client.taxEntities?.find((t) => t.isPrimary) || client.taxEntities?.[0];
  const brands = client.commercialInfo?.brands || [];
  const clientSince = client.commercialInfo?.clientSince;
  const status = client.status === 'paused' ? 'Pausado' : client.status === 'archived' ? 'Archivado' : 'Activo';
  const btn = 'inline-flex items-center gap-2 h-9 px-3.5 rounded-xl text-sm font-medium whitespace-nowrap cursor-pointer';
  const menuItem = 'w-full px-3.5 py-2.5 text-left text-sm text-[#334155] hover:bg-[#f8fafc] flex items-center gap-2.5 cursor-pointer';
  const card = 'bg-white rounded-2xl border border-[#e2e8f0]';
  const doc = 'h-9 px-2 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer';
  const noDoc = 'h-9 px-2 inline-flex items-center gap-1.5 whitespace-nowrap text-[#64748b]';
  const fold = 'h-9 px-2 w-fit rounded-lg inline-flex items-center gap-1.5 text-sm font-medium text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer list-none [&::-webkit-details-marker]:hidden';
  const link = 'h-9 px-2 -mr-2 rounded-lg text-sm font-medium text-[#501f92] hover:bg-[#f5f3ff] cursor-pointer';

  const empty = 'px-4 sm:px-5 pb-4 text-sm text-[#475569]';
  const asideHead = (id: string, title: string, count: number, what: string) => (
    <div className="px-4 sm:px-5 pt-3 pb-1 min-h-12 flex items-center justify-between gap-3">
      <h2 id={id} className="text-base font-semibold text-[#0f172a]">{title}{count > 0 && <span className="font-normal text-[#475569]"> ({count})</span>}</h2>
      {canEditClients && <button type="button" onClick={() => onEditClient?.(client)} className={link} aria-label={`Editar ${what}`}>Editar</button>}
    </div>
  );

  const tiles: { label: string; value: string; note: React.ReactNode; tone?: 'warn' | 'late' }[] = client.isInternal ? [] : [
    {
      label: 'Por cobrar',
      value: clientInvoices.length ? formatMillions(clientReceivable) : '—',
      note: !clientInvoices.length ? 'Sin facturas en Alegra para sus NIT' : clientOverdue > 0 ? `Vencido: ${formatMillions(clientOverdue)}, con IVA` : clientReceivable > 0 ? 'Con IVA, sin vencer' : 'Todo está pagado',
      tone: clientOverdue > 0 ? 'late' : clientReceivable > 0 ? 'warn' : undefined
    },
    {
      label: `Facturado ${year}`,
      value: clientInvoices.length ? formatMillions(invoicedIn(year)) : '—',
      note: clientInvoices.length ? `Sin IVA. En ${lastYear}: ${formatMillions(invoicedIn(lastYear))}` : 'Llega de Alegra'
    },
    {
      label: 'Valor vendido',
      value: metrics.soldValueCOP > 0 ? formatMillions(metrics.soldValueCOP) : '—',
      note: metrics.hiddenCount > 0 ? 'Solo cuenta los proyectos que puedes ver' : metrics.soldProjectsCount > 0 ? `Sin IVA, en ${metrics.soldProjectsCount} ${metrics.soldProjectsCount === 1 ? 'proyecto' : 'proyectos'}` : 'Ningún proyecto tiene su valor escrito'
    },
    {
      label: 'Margen promedio',
      value: metrics.averageMargin !== null ? `${metrics.averageMargin} %` : '—',
      note: metrics.averageMargin !== null ? 'De los proyectos cerrados. Meta: 30 %' : 'Se calcula al cerrar proyectos'
    }
  ];

  const invoiceState = (inv: AlegraInvoice) => {
    if (inv.status === 'void') return 'Anulada, no suma';
    if (inv.kind === 'credit_note') return `Nota crédito · ${formatDate(inv.issueDate)}`;
    if (inv.status === 'paid') return `Pagada · ${formatDate(inv.issueDate)}`;
    const late = inv.dueDate < today;
    return <><span className={`font-medium ${late ? 'text-[#b91c1c]' : 'text-[#b45309]'}`}>Debe {formatCop(receivableCop(inv))}</span> · {late ? 'venció' : 'vence'} {formatDate(inv.dueDate)}</>;
  };
  const invoiceList = (invoices: AlegraInvoice[]) => (
    <ul className="rounded-xl border border-[#e2e8f0] divide-y divide-[#f1f5f9] bg-white">
      {invoices.map((inv) => {
        const isVoid = inv.status === 'void';
        return (
          <li key={inv.id} className={`px-3 py-2 grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_6.5rem_17rem] gap-x-4 gap-y-0.5 text-sm ${isVoid ? 'text-[#64748b]' : 'text-[#0f172a]'}`}>
            <span className="min-w-0"><span className="text-[#475569]">{inv.number}</span> · <span className={isVoid ? 'line-through' : ''}>{inv.concept}</span></span>
            <span className="text-right tabular-nums whitespace-nowrap">{formatCop(invoicedCop(inv)).replace('$-', '−$')}</span>
            <span className="col-span-2 sm:col-span-1 text-[#475569]">{invoiceState(inv)}</span>
          </li>
        );
      })}
    </ul>
  );
  const owes = (group?: InvoiceGroup) => {
    if (!group || group.receivable <= 0) return null;
    const overdue = sumCop(group.invoices.filter((i) => i.dueDate < today), receivableCop);
    // Si solo venció una parte, se dice cuánta: el total por cobrar no está todo vencido
    return { late: overdue > 0, label: overdue <= 0 ? 'Por cobrar' : overdue >= group.receivable ? 'Por cobrar, vencido' : `Por cobrar (vencido ${formatCop(overdue)})` };
  };
  const plural = (n: number) => `${n} ${n === 1 ? 'factura' : 'facturas'}`;

  /** Todo lo del proyecto junto: cómo va, sus documentos, su plata y sus facturas. */
  const projectCard = (row: ProjectRow) => {
    const full = projects.find((x) => x.id === row.id);
    const internal = isInternalProject(full) || Boolean(client.isInternal);
    const folderUrl = full?.driveFolderUrl || row.driveFolderUrl;
    const hasSow = Boolean(onViewProjectSow && sowProjectIds.includes(row.id));
    const approval = full?.clientScheduleApproval;
    const kicked = Boolean(full?.isKickedOff);
    const group = groups.find((g) => g.kind === 'project' && g.key === row.id);
    const debt = owes(group);
    const light = row.status !== 'Cerrado' && row.trafficLight ? LIGHT[row.trafficLight] : null;
    const meta = [
      full ? (full.projectType === 'fee_monthly' ? 'Fee mensual' : 'Proyecto único') : 'Anterior a ECO',
      row.brand && row.brand !== client.name ? row.brand : '',
      row.status === 'Planificación' ? 'Por iniciar' : row.status === 'Activo' ? 'En ejecución' : row.status
    ].filter(Boolean).join(' · ');
    const figures: { label: string; value: string; tone?: string }[] = [
      { label: 'Vendido', value: row.quotedValueCOP === 'Por definir' ? 'Sin valor' : row.quotedValueCOP },
      { label: 'Facturado', value: group ? formatCop(group.invoiced) : '—' },
      { label: debt?.label || 'Por cobrar', value: group ? formatCop(group.receivable) : '—', tone: debt?.late ? 'text-[#b91c1c]' : debt ? 'text-[#b45309]' : undefined },
      { label: 'Margen real', value: row.realMarginPercent !== null ? `${row.realMarginPercent} %` : row.status === 'Cerrado' ? '—' : 'Al cerrar' }
    ];
    return (
      <li key={row.id} className="px-4 sm:px-5 py-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1 basis-64">
            <h3 className="text-base font-semibold text-[#0f172a]">
              {full && onNavigateToProject
                ? <button type="button" onClick={() => onNavigateToProject(row.name)} title="Abrir el proyecto" className="text-left hover:text-[#501f92] hover:underline cursor-pointer">{row.name}</button>
                : row.name}
            </h3>
            <p className="text-sm text-[#475569] mt-0.5">
              {meta}{light && <> · <span className={`font-medium ${light.color}`}>{light.label}{row.healthNote ? `: ${row.healthNote}` : ''}</span></>}
            </p>
          </div>
          {(!internal || folderUrl) && (
            <p className="flex flex-wrap items-center gap-x-1 text-sm -mx-2 sm:mx-0" aria-label="Documentos del proyecto">
              {!internal && (hasSow
                ? <button type="button" onClick={() => onViewProjectSow?.(row.id)} title="Qué se hace, cuánto cuesta y en qué condiciones" className={doc}><FileText className="w-4 h-4" aria-hidden="true" /> SOW</button>
                : <span className={noDoc} title="No nació en New Business o falta generarlo"><FileText className="w-4 h-4" aria-hidden="true" /> Sin SOW</span>)}
              {folderUrl && <a href={folderUrl} target="_blank" rel="noopener noreferrer" title="Carpeta de Drive del proyecto" className={doc}><FolderOpen className="w-4 h-4" aria-hidden="true" /> Carpeta</a>}
              {!internal && full && row.status !== 'Cerrado' && (
                <button
                  type="button"
                  onClick={() => onNavigateToProject?.(row.name)}
                  title={approval ? `Lo aprobó ${approval.name} el ${formatDate(approval.date)}` : kicked ? 'El proyecto ya inició y el cliente no ha aprobado el cronograma' : 'Se presenta y se aprueba al iniciar el proyecto'}
                  className={approval ? doc : kicked ? `${doc} !text-[#b45309]` : `${doc} !text-[#475569]`}
                >
                  <CalendarDays className="w-4 h-4" aria-hidden="true" /> {approval ? 'Cronograma aprobado' : kicked ? 'Cronograma sin aprobar' : 'Cronograma por iniciar'}
                </button>
              )}
            </p>
          )}
        </div>
        {!internal && (
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2">
            {figures.map((f) => (
              <div key={f.label}>
                <dt className={`text-xs ${f.tone || 'text-[#475569]'}`}>{f.label}</dt>
                <dd className={`text-sm font-semibold tabular-nums ${f.tone || 'text-[#0f172a]'}`}>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {group && (
          <details className="group/box">
            <summary className={`${fold} -ml-2`}>{plural(group.invoices.length)}<ChevronDown className="w-4 h-4 transition-transform group-open/box:rotate-180" aria-hidden="true" /></summary>
            <div className="pt-2">{invoiceList(group.invoices)}</div>
          </details>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-6 right-6 z-50 px-4 py-2.5 rounded-xl bg-[#0f172a] text-white text-xs font-bold shadow-xl border border-[#334155] flex items-center gap-2 animate-in slide-in-from-top-2">
          <Sparkles className="w-4 h-4 text-[#d4ff4a]" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Ruta y acciones en la misma línea, como en el proyecto (§53.1) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#64748b] min-w-0">
          <button type="button" onClick={onBack} className="font-semibold hover:text-[#0f172a] transition-colors cursor-pointer">Clientes</button>
          <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#94a3b8]" aria-hidden="true" />
          <span className="font-semibold text-[#0f172a] truncate">{client.name}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end lg:shrink-0">
          {clientFolderUrl && (
            <a href={clientFolderUrl} target="_blank" rel="noopener noreferrer" title="Carpeta de Drive del cliente: insumos y entregables" className={`${btn} border border-[#cbd5e1] bg-white hover:border-[#501f92] text-[#0f172a]`}>
              <FolderOpen className="w-4 h-4 text-[#64748b]" aria-hidden="true" /> Ver carpeta
            </a>
          )}
          {canNewProject && (
            <button type="button" onClick={onOpenNewProject} className={`${btn} bg-[#501f92] hover:bg-[#3d1572] text-white`}>
              <Plus className="w-4 h-4" aria-hidden="true" /> Nuevo proyecto
            </button>
          )}
          {canArchive && client.status === 'archived' && (
            <button type="button" onClick={() => onArchiveClient?.(client)} className={`${btn} bg-[#501f92] hover:bg-[#3d1572] text-white`}>
              <ArchiveRestore className="w-4 h-4" aria-hidden="true" /> Reactivar cliente
            </button>
          )}
          {(canEditClients || canAdminClients || (canArchive && client.status !== 'archived')) && (
            <div className="relative" ref={menuRef}>
              <button type="button" onClick={() => setIsMenuOpen((v) => !v)} aria-label="Más opciones del cliente" aria-expanded={isMenuOpen} title="Más opciones" className="w-9 h-9 flex items-center justify-center rounded-xl bg-white text-[#475569] hover:text-[#0f172a] border border-[#cbd5e1] hover:border-[#501f92] cursor-pointer">
                <MoreVertical className="w-4 h-4" aria-hidden="true" />
              </button>
              {isMenuOpen && (
                <div className="absolute left-0 lg:left-auto lg:right-0 top-full mt-1.5 w-56 bg-white rounded-2xl shadow-xl border border-[#e2e8f0] py-1.5 z-50">
                  {canEditClients && <button type="button" className={menuItem} onClick={() => { setIsMenuOpen(false); onEditClient?.(client); }}><Edit3 className="w-4 h-4 text-[#64748b]" aria-hidden="true" /> Editar cuenta</button>}
                  {canAdminClients && <button type="button" className={menuItem} onClick={() => { setIsMenuOpen(false); handleTogglePortal(); }}><Globe className="w-4 h-4 text-[#64748b]" aria-hidden="true" /> {portalActive ? 'Quitar acceso al portal' : 'Dar acceso al portal'}</button>}
                  {canArchive && client.status !== 'archived' && <button type="button" className={menuItem} onClick={() => { setIsMenuOpen(false); onArchiveClient?.(client); }}><Archive className="w-4 h-4 text-[#64748b]" aria-hidden="true" /> Archivar cliente</button>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {client.status === 'archived' && (
        <p className="px-4 py-3 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] text-sm text-[#475569]">
          <strong className="font-semibold text-[#0f172a]">Cliente archivado.</strong> Su historial se conserva. Para crearle proyectos, reactívalo.
        </p>
      )}

      {/* Quién es y cómo va: el mismo diseño del encabezado del proyecto */}
      <section data-testid="client-header" className={`${card} p-5 sm:p-6 shadow-sm space-y-5`}>
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0f172a] tracking-tight [text-wrap:balance]">{client.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-[#475569]">
            <span className={client.status === 'active' || !client.status ? 'text-[#15803d] font-medium' : 'font-medium'}>{client.isInternal ? 'Cuenta interna de Uhura' : status}</span>
            {!client.isInternal && <span>{primaryTax ? <>NIT <span className="text-[#0f172a]">{primaryTax.nit}</span></> : 'Sin NIT'}</span>}
            {client.accountManagerName
              ? <span>Responsable de cliente: <span className="text-[#0f172a]">{client.accountManagerName}</span></span>
              : !client.isInternal && <span className="text-[#b45309]">Sin responsable de cliente</span>}
            {!client.isInternal && <span>{portalActive ? 'Portal del cliente habilitado' : 'Portal sin habilitar'}</span>}
            {clientSince && <span>Cliente desde: <span className="text-[#0f172a]">{clientSince}</span></span>}
          </p>
        </div>
        {!client.isInternal && (
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-5 border-t border-[#f1f5f9]">
            {tiles.map((t) => (
              <div key={t.label} className={`min-w-0 p-3 sm:p-4 rounded-xl border ${t.tone === 'late' ? 'border-[#fecaca] bg-[#fef2f2]' : t.tone === 'warn' ? 'border-[#fde68a] bg-[#fffbeb]' : 'border-[#e2e8f0] bg-[#f8fafc]'}`}>
                <dt className="text-xs font-semibold text-[#475569]">{t.label}</dt>
                <dd className="mt-1.5">
                  <span className="block text-lg sm:text-xl font-bold text-[#0f172a]">{t.value}</span>
                  <span className={`block mt-0.5 text-xs sm:text-sm ${t.tone === 'late' ? 'text-[#b91c1c] font-medium' : 'text-[#475569]'}`}>{t.note}</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      {/* Salud de la cuenta: el resultado y sus cuatro dimensiones, siempre a la vista */}
      <section aria-labelledby="client-health-title" data-testid="client-health" className={`${card} p-4 sm:p-5 space-y-3`}>
        <h2 id="client-health-title" className="text-base font-semibold text-[#0f172a]">
          Salud de la cuenta: <span className={HEALTH_TEXT[metrics.health]}>{metrics.health === 'Sin datos' ? 'faltan datos' : metrics.health}</span>
          {metrics.healthScore !== null && <span className="font-normal text-[#475569]"> · {metrics.healthScore} de 100</span>}
        </h2>
        <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-3 text-sm">
          {metrics.dims.map((d) => (
            <li key={d.key} className="min-w-0">
              <p className="flex items-baseline justify-between gap-2 border-b border-[#f1f5f9] pb-1">
                <span className="font-medium text-[#0f172a]">{d.title}</span>
                <span className={`font-medium whitespace-nowrap ${DIM[d.status].color}`}>{DIM[d.status].label}{d.score !== null && ` · ${d.score}`}</span>
              </p>
              <p className="mt-1 text-[#475569]">{d.note.replace(/^Sin datos: (.)/, (_, c: string) => c.toUpperCase())}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Proyectos con sus documentos y facturas juntos (§34.35 y §59.3) */}
        <section aria-labelledby="client-projects-title" data-testid="client-projects" className={`${card} xl:col-span-2 overflow-hidden`}>
          <div className="px-4 sm:px-5 pt-4 pb-3">
            <h2 id="client-projects-title" className="text-base font-semibold text-[#0f172a]">
              Proyectos{!client.isInternal && ' y facturas'}{projectRows.length > 0 && <span className="font-normal text-[#475569]"> · {[metrics.total - metrics.closed > 0 && `${metrics.total - metrics.closed} en curso`, metrics.closed > 0 && `${metrics.closed} ${metrics.closed === 1 ? 'cerrado' : 'cerrados'}`].filter(Boolean).join(', ')}</span>}
            </h2>
            {clientInvoices.length > 0 && <p className="text-sm text-[#475569]">Las facturas vienen de Alegra, desde 2025. Lo vendido y lo facturado van sin IVA; lo que falta por cobrar, con IVA.</p>}
          </div>
          {projectRows.length === 0 ? (
            <p className="px-4 sm:px-5 py-4 border-t border-[#e2e8f0] text-sm text-[#475569]">
              {metrics.hiddenCount > 0
                ? 'No eres responsable de ningún proyecto de esta cuenta. Pídele a un responsable que te agregue en Editar proyecto.'
                : 'Todavía no tiene proyectos.'}
            </p>
          ) : (
            <ul className="border-t border-[#e2e8f0] divide-y divide-[#e2e8f0]">{projectRows.map(projectCard)}</ul>
          )}
          {looseGroups.map((group) => {
            const debt = owes(group);
            const title = group.kind === 'other' ? 'Otros proyectos de este cliente' : group.kind === 'unassigned' ? 'Facturas sin proyecto' : 'Facturas anteriores a ECO';
            const hint = group.kind === 'other' ? 'De proyectos eliminados, de otro cliente o que no puedes abrir' : group.kind === 'unassigned' ? 'Administración las asigna en Integraciones › Alegra' : 'Suman al cliente, no a un proyecto';
            return (
              <details key={group.key} data-group={group.kind} className="group/box border-t border-[#e2e8f0] bg-[#f8fafc]">
                <summary className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 cursor-pointer hover:bg-[#f1f5f9] list-none [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0">
                    <span className={`flex items-center gap-1.5 text-sm font-semibold ${group.kind === 'unassigned' ? 'text-[#b45309]' : 'text-[#0f172a]'}`}>{title} ({group.invoices.length})<ChevronDown className="w-4 h-4 text-[#64748b] transition-transform group-open/box:rotate-180" aria-hidden="true" /></span>
                    <span className="block text-sm text-[#475569]">{hint}</span>
                  </span>
                  <span className="text-sm text-[#475569]">
                    Facturado <strong className="font-semibold text-[#0f172a]">{formatCop(group.invoiced)}</strong>
                    {debt && <> · {debt.label} <strong className={`font-semibold ${debt.late ? 'text-[#b91c1c]' : 'text-[#b45309]'}`}>{formatCop(group.receivable)}</strong></>}
                  </span>
                </summary>
                <div className="px-4 sm:px-5 pb-4">{invoiceList(group.invoices)}</div>
              </details>
            );
          })}
        </section>

        {/* Con quién se habla y con qué datos se factura */}
        <div className="space-y-6 min-w-0">
          <section aria-labelledby="client-contacts-title" data-testid="client-contacts" className={`${card} overflow-hidden`}>
            {asideHead('client-contacts-title', 'Contactos', client.contacts?.length || 0, 'los contactos')}
            {(client.contacts || []).length === 0 ? (
              <p className={empty}>Sin contactos.</p>
            ) : (
              <ul className="divide-y divide-[#f1f5f9]">
                {client.contacts.map((con) => (
                  <li key={con.id} className="px-4 sm:px-5 py-3 text-sm text-[#475569] space-y-0.5">
                    <p className="font-medium text-[#0f172a]">{con.name}{con.isPrimary && <span className="font-normal text-[#475569]"> · Principal</span>}</p>
                    <p>{[con.roleTitle, CONTACT_TYPE[con.contactType] || con.contactType].filter(Boolean).join(' · ')}</p>
                    {con.email && <p><a href={`mailto:${con.email}`} className="text-[#501f92] hover:underline break-all">{con.email}</a></p>}
                    {con.phone && <p><a href={`tel:${con.phone.replace(/[^+\d]/g, '')}`} className="hover:underline">{con.phone}</a></p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="client-tax-title" data-testid="client-tax" className={`${card} overflow-hidden`}>
            {asideHead('client-tax-title', 'Razones sociales', client.taxEntities?.length || 0, 'las razones sociales')}
            {(client.taxEntities || []).length === 0 ? (
              <p className={empty}>Sin razón social. Se agrega cuando se vaya a facturar.</p>
            ) : (
              <ul className="divide-y divide-[#f1f5f9]">
                {client.taxEntities.map((tax) => (
                  <li key={tax.id} className="px-4 sm:px-5 py-3 text-sm text-[#475569]">
                    <p className="font-medium text-[#0f172a]">{tax.businessName}{tax.isPrimary && <span className="font-normal text-[#475569]"> · Principal</span>}</p>
                    <p>{[`NIT ${tax.nit}`, tax.city].filter(Boolean).join(' · ')}</p>
                    <dl className="mt-2 space-y-1">
                      {([
                        ['RUT', tax.rutUrl ? <a href={tax.rutUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-[#501f92] hover:underline">Ver RUT</a> : null],
                        ['Cédula del representante', tax.legalRepresentativeId],
                        ['Correo de facturación', tax.billingEmail],
                        ['Alegra', tax.alegraContactId ? `ID ${tax.alegraContactId}` : tax.alegraCreated ? 'Creado' : null]
                      ] as [string, React.ReactNode][]).map(([label, value]) => (
                        <div key={label} className="flex flex-wrap justify-between gap-x-4">
                          <dt>{label}</dt>
                          <dd className={`break-all ${value ? 'text-[#0f172a]' : 'text-[#b45309]'}`}>{value || 'Pendiente'}</dd>
                        </div>
                      ))}
                    </dl>
                    {tax.notes && <p className="mt-2">{tax.notes}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="client-brands-title" data-testid="client-brands" className={`${card} overflow-hidden`}>
            {asideHead('client-brands-title', 'Marcas asociadas', brands.length, 'las marcas')}
            {brands.length === 0 ? <p className={empty}>Sin marcas.</p> : (
              <ul className="px-4 sm:px-5 pb-4 flex flex-wrap gap-2">
                {brands.map((brand) => <li key={brand} className="px-2.5 py-1 rounded-lg bg-[#f1f5f9] text-sm text-[#0f172a]">{brand}</li>)}
              </ul>
            )}
          </section>

          <section aria-labelledby="client-notes-title" data-testid="client-notes" className={`${card} overflow-hidden`}>
            {asideHead('client-notes-title', 'Notas y contexto', 0, 'las notas')}
            <p className={`${empty} whitespace-pre-line`}>{client.notes || 'Sin notas.'}</p>
          </section>
        </div>
      </div>

      {/* INTEGRACIONES (solo system_admin gestiona; executive consulta) */}
      {canViewClientIntegrations(currentUser?.accessLevel) && (
        <section className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#0f172a]">Integraciones</h2>
              <p className="text-sm text-[#475569]">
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
    </div>
  );
};
