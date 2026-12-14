import React, { useState, useEffect } from 'react';
import { UserItem, UserRole, UserStatus, OrbitAccessLevel, TeamAbsenceEvent } from './types';
import { GoogleCalendarIntegrationCard, CalendarSyncState, UnmatchedCalendarEvent } from './integrations/GoogleCalendarIntegrationCard';
import { UserProfileView } from './UserProfileView';
import { UserAvatar } from './UserAvatar';
import { coloniaLiveUrl, getLaunchExcluded, launchWelcome, needsWelcome, setLaunchExcluded, useLaunchExcluded, useWelcomeLaunchAt } from './onboarding/welcome';
import { isOnVacationOn } from './copilot/teamLifeEngine';
import {
  User,
  UserCheck,
  Shield,
  Mail,
  Plus,
  Search,
  ChevronDown,
  ChevronRight,
  Calendar,
  Edit2,
  Trash2,
  MoreVertical,
  Key,
  Users as UsersIcon,
  CheckCircle2,
  XCircle,
  Lock,
  Plug,
  Rocket,
  Sparkles
} from 'lucide-react';
import { ROLE_PERMISSIONS_MATRIX, canAccessModule, getUserAccessLevel } from './auth/permissions';
import { inductionProgress } from './onboarding/tourSteps';
import { userRoleLabel } from './userRoleLabel';
import { AlegraIntegrationCard } from './billing/AlegraIntegrationCard';
import type { ClientProfile, ProjectSummaryItem } from './types';

interface UsersViewProps {
  users: UserItem[];
  currentUser?: UserItem;
  onInviteUser: () => void;
  onDeleteUser?: (id: string) => void;
  onUpdateUser?: (updatedUser: UserItem) => void;
  selectedUserId?: string | null;
  onSelectUser?: (userId: string | null) => void;
  absenceEvents?: TeamAbsenceEvent[];
  onAddAbsenceEvent?: (event: TeamAbsenceEvent) => void;
  /** Para la integración con Alegra (clientes y proyectos de ECO). */
  clients?: ClientProfile[];
  projects?: ProjectSummaryItem[];
}

// Datos simulados del prototipo (sin credenciales ni URLs reales)
const INITIAL_CALENDAR_STATE: CalendarSyncState = {
  calendarLabel: 'Ausencias Uhura (corporativo)',
  status: 'active',
  lastSyncAt: '2026-11-07T07:00:00-05:00',
  lastSyncResult: 'ok',
  importedCount: 14
};
const INITIAL_UNMATCHED: UnmatchedCalendarEvent[] = [
  { id: 'gcal-unm-1', title: 'Vacaciones Juli', startDate: '2026-12-22', endDate: '2027-01-02', allDay: true, reason: 'Sin invitado del equipo' },
  { id: 'gcal-unm-2', title: 'Permiso medio día — cita médica', startDate: '2026-11-13', endDate: '2026-11-13', allDay: false, reason: 'Invitado externo a Uhura' }
];

export const UsersView: React.FC<UsersViewProps> = ({
  users,
  currentUser,
  onInviteUser,
  onDeleteUser,
  onUpdateUser,
  selectedUserId: initialSelectedUserId = null,
  onSelectUser,
  absenceEvents = [],
  onAddAbsenceEvent,
  clients = [],
  projects = []
}) => {
  // Integraciones: system_admin gestiona; executive consulta; el resto no ve la pestaña.
  const viewerLevel = currentUser ? getUserAccessLevel(currentUser) : 'collaborator';
  const canSeeIntegrations = viewerLevel === 'system_admin' || viewerLevel === 'executive';
  const canManageIntegrations = viewerLevel === 'system_admin';
  const [calendarState, setCalendarState] = useState<CalendarSyncState>(INITIAL_CALENDAR_STATE);
  const [unmatchedEvents, setUnmatchedEvents] = useState<UnmatchedCalendarEvent[]>(INITIAL_UNMATCHED);
  const handleResolveUnmatched = (eventId: string, absence: TeamAbsenceEvent | null) => {
    setUnmatchedEvents((prev) => prev.filter((e) => e.id !== eventId));
    if (absence) {
      onAddAbsenceEvent?.(absence);
      setCalendarState((prev) => ({ ...prev, importedCount: prev.importedCount + 1 }));
    }
  };
  const [selectedUserId, setSelectedUserId] = useState<string | null>(initialSelectedUserId);
  const [activeTab, setActiveTab] = useState<'directory' | 'roles' | 'integrations'>('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  // Inducción (§35): marca en Usuarios, sin bloquear el acceso. La marcan el administrador del sistema y el comité operativo.
  const [inductionFilter, setInductionFilter] = useState<'all' | 'pending' | 'done'>('all');
  const canMarkInduction = !currentUser || ['system_admin', 'executive', 'leader', 'commercial'].includes(currentUser.accessLevel || '');
  // «Bienvenida a ECO» (§36.6): solo system_admin la lanza de nuevo para todo el equipo.
  const welcomeLaunchAt = useWelcomeLaunchAt();
  // 'launch': confirmar el lanzamiento. 'edit': solo cambiar quién no cuenta en «La Colonia en vivo», sin relanzar.
  const [launchDialog, setLaunchDialog] = useState<null | 'launch' | 'edit'>(null);
  const confirmLaunchOpen = launchDialog !== null;
  const launchExcluded = useLaunchExcluded();
  const [draftExcluded, setDraftExcluded] = useState<string[]>([]);
  const openLaunchDialog = (mode: 'launch' | 'edit') => {
    setDraftExcluded(getLaunchExcluded());
    setLaunchDialog(mode);
  };
  const closeLaunchDialog = () => setLaunchDialog(null);
  // Quién puede contar en vivo: el equipo activo. Inactivos no aparecen; quien está de vacaciones sale solo.
  const liveCandidates = users.filter((u) => u.status !== 'Inactive');
  const excludedNames = users.filter((u) => launchExcluded.includes(u.id)).map((u) => u.name.split(/\s+/)[0]);
  const welcomePendingCount = users.filter((u) => u.status !== 'Inactive' && needsWelcome(u, welcomeLaunchAt)).length;
  const formatLaunch = (iso: string) =>
    new Date(iso).toLocaleString('es-CO', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

  // Sincronizar si cambia desde props
  useEffect(() => {
    if (initialSelectedUserId !== undefined) {
      setSelectedUserId(initialSelectedUserId);
    }
  }, [initialSelectedUserId]);

  const handleSelectUser = (id: string | null) => {
    setSelectedUserId(id);
    onSelectUser?.(id);
  };

  const selectedUser = users.find((u) => u.id === selectedUserId);

  // Si hay un colaborador seleccionado, renderizar su Perfil
  if (selectedUser) {
    return (
      <UserProfileView
        user={selectedUser}
        allUsers={users}
        currentUser={currentUser}
        onBack={() => handleSelectUser(null)}
        onUpdateUser={onUpdateUser}
        onDeleteUser={(id) => {
          onDeleteUser?.(id);
          handleSelectUser(null);
        }}
      />
    );
  }

  const totalUsers = users.length;
  const activeUsers = users.filter((u) => u.status === 'Active').length;
  const adminUsers = users.filter((u) => u.accessLevel === 'system_admin' || u.role === 'Admin').length;
  const invitedUsers = users.filter((u) => u.status === 'Invited').length;

  const accessLevelMeta: Record<
    OrbitAccessLevel,
    { label: string; color: string }
  > = {
    collaborator: { label: 'Colaborador', color: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]' },
    leader: { label: 'Líder de Área / PM', color: 'bg-[#f5f3ff] text-[#6d28d9] border-[#ddd6fe]' },
    client_relationship: { label: 'Client Relationship', color: 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]' },
    commercial: { label: 'Comercial', color: 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]' },
    administrative: { label: 'Administrativa / Fiscal', color: 'bg-[#f1f5f9] text-[#475569] border-[#cbd5e1]' },
    executive: { label: 'Dirección Ejecutiva', color: 'bg-[#fff7ed] text-[#c2410c] border-[#fed7aa]' },
    system_admin: { label: 'Admin de Sistema', color: 'bg-[#fdf2f8] text-[#be185d] border-[#fbcfe8]' },
    pending: { label: 'Pendiente de Asignación', color: 'bg-[#fef3c7] text-[#92400e] border-[#fde68a]' }
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'all') {
      if (u.accessLevel) {
        if (u.accessLevel !== roleFilter && u.role !== roleFilter) return false;
      } else if (u.role !== roleFilter) {
        return false;
      }
    }
    if (statusFilter !== 'all' && u.status !== statusFilter) return false;
    if (inductionFilter === 'pending' && u.inductionCompletedAt) return false;
    if (inductionFilter === 'done' && !u.inductionCompletedAt) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.jobTitle && u.jobTitle.toLowerCase().includes(q)) ||
        (u.officialRole && u.officialRole.toLowerCase().includes(q)) ||
        (u.accessLevel && u.accessLevel.toLowerCase().includes(q)) ||
        u.role.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const rolesList: { level: OrbitAccessLevel; label: string; desc: string; color: string }[] = [
    { level: 'collaborator', label: 'Colaborador', desc: 'Producción operativa, tareas asignadas, timer personal y La Colonia', color: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]' },
    { level: 'leader', label: 'Líder de Área / PM', desc: 'Gestión de proyectos, tareas de equipo, capacidad y New Business del área', color: 'bg-[#f5f3ff] text-[#6d28d9] border-[#ddd6fe]' },
    { level: 'client_relationship', label: 'Client Relationship', desc: 'Supervisión de cuentas cliente, entregables y asignaciones comerciales', color: 'bg-[#ecfdf5] text-[#047857] border-[#a7f3d0]' },
    { level: 'commercial', label: 'Comercial', desc: 'New Business, formalizaciones, cotizaciones y catálogo de servicios', color: 'bg-[#fffbeb] text-[#b45309] border-[#fde68a]' },
    { level: 'administrative', label: 'Administrativa / Fiscal', desc: 'Auditoría de horas de toda la agencia, datos fiscales y facturación', color: 'bg-[#f1f5f9] text-[#475569] border-[#cbd5e1]' },
    { level: 'executive', label: 'Dirección Ejecutiva', desc: 'Visión de negocio, excepciones críticas, autorizaciones de margen y rentabilidad', color: 'bg-[#fff7ed] text-[#c2410c] border-[#fed7aa]' },
    { level: 'system_admin', label: 'Administrador de Sistema', desc: 'Control total de la plataforma, roles, usuarios e integraciones', color: 'bg-[#fdf2f8] text-[#be185d] border-[#fbcfe8]' },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* 1. Header Estandarizado (Benchmark Clientes) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0f172a] tracking-tight">
            Equipo & Accesos
          </h1>
          {/* Resumen ejecutivo en una sola línea */}
          <div data-tour="usuarios-resumen" className="flex items-center flex-wrap gap-2 text-xs text-[#64748b] mt-1 font-medium">
            <span className="font-bold text-[#0f172a]">{totalUsers} colaboradores</span>
            <span className="text-[#cbd5e1]">·</span>
            <span className="text-emerald-700 font-semibold">{activeUsers} activos</span>
            <span className="text-[#cbd5e1]">·</span>
            <span>{adminUsers} administradores</span>
            {invitedUsers > 0 && (
              <>
                <span className="text-[#cbd5e1]">·</span>
                <span className="text-amber-700 font-semibold">{invitedUsers} invitados</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0 self-start sm:self-auto">
          {/* Tab Switcher */}
          <div data-tour="usuarios-pestanas" className="flex items-center bg-[#f1f5f9] p-1 rounded-xl text-xs font-bold shrink-0">
            <button
              onClick={() => setActiveTab('directory')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'directory'
                  ? 'bg-white text-[#0f172a] shadow-xs'
                  : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              <UsersIcon className="w-3.5 h-3.5" />
              <span>Directorio</span>
            </button>
            <button
              onClick={() => setActiveTab('roles')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                activeTab === 'roles'
                  ? 'bg-white text-[#0f172a] shadow-xs'
                  : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              <Key className="w-3.5 h-3.5" />
              <span>Matriz RBAC</span>
            </button>
            {canSeeIntegrations && (
              <button
                onClick={() => setActiveTab('integrations')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                  activeTab === 'integrations' ? 'bg-white text-[#0f172a] shadow-xs' : 'text-[#64748b] hover:text-[#0f172a]'
                }`}
              >
                <Plug className="w-3.5 h-3.5" />
                <span>Integraciones</span>
                {unmatchedEvents.length > 0 && (
                  <span className="ml-0.5 px-1.5 rounded-full bg-[#fde68a] text-[#92400e] text-[10px]">{unmatchedEvents.length}</span>
                )}
              </button>
            )}
          </div>

          {/* Lanzar la «Bienvenida a ECO» para todo el equipo: solo el administrador del sistema (§36.6) */}
          {activeTab === 'directory' && viewerLevel === 'system_admin' && (
            <button
              type="button"
              onClick={() => openLaunchDialog('launch')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#501f92] border border-[#ddd6fe] text-xs font-bold hover:bg-[#f5f3ff] shadow-2xs transition-all cursor-pointer"
            >
              <Rocket className="w-4 h-4" />
              <span>Lanzar bienvenida al equipo</span>
            </button>
          )}

          {/* Invitar personas: solo el administrador del sistema (30 Nov 2026) */}
          {activeTab === 'directory' && viewerLevel === 'system_admin' && (
            <button
              data-tour="usuarios-invitar"
              onClick={onInviteUser}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#501f92] text-white text-xs font-bold hover:bg-[#381566] shadow-2xs transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Invitar colaborador</span>
            </button>
          )}
        </div>
      </div>

      {activeTab === 'integrations' && canSeeIntegrations ? (
        <div className="space-y-4">
        <AlegraIntegrationCard clients={clients} projects={projects} canManage={canManageIntegrations} />
        <GoogleCalendarIntegrationCard
          state={calendarState}
          unmatched={unmatchedEvents}
          absenceEvents={absenceEvents}
          users={users}
          canManage={canManageIntegrations}
          onChangeState={setCalendarState}
          onResolveUnmatched={handleResolveUnmatched}
        />
        </div>
      ) : activeTab === 'directory' ? (
        <>
          {welcomeLaunchAt && viewerLevel === 'system_admin' && (
            <div className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#f5f3ff] border border-[#ede9fe] text-xs text-[#4c1d95]">
              <Rocket className="w-4 h-4 shrink-0" />
              <span>
                Bienvenida lanzada el <strong>{formatLaunch(welcomeLaunchAt)}</strong> ·{' '}
                {welcomePendingCount === 0 ? 'todo el equipo ya la hizo' : `${welcomePendingCount} ${welcomePendingCount === 1 ? 'persona la tiene pendiente' : 'personas la tienen pendiente'}`}
                {' · '}
                <button type="button" onClick={() => openLaunchDialog('edit')} className="font-semibold underline underline-offset-2 hover:text-[#501f92] cursor-pointer">
                  {excludedNames.length ? `No cuentan en vivo: ${excludedNames.join(', ')}` : 'Todos cuentan en vivo'}
                </button>
              </span>
              {/* Pantalla para proyectar en la sesión: el equipo llegando a la Colonia en vivo (§36.6) */}
              <button
                type="button"
                onClick={() => window.open(coloniaLiveUrl(), '_blank', 'noopener')}
                className="ml-auto shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#501f92] text-white text-[11.5px] font-bold hover:bg-[#381566] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Abrir «La Colonia en vivo»
              </button>
            </div>
          )}
          {/* Filter Row */}
          <div data-tour="usuarios-filtros" className="bg-white p-4 rounded-2xl border border-[#e5e7eb] shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="relative w-full sm:max-w-md">
              <Search className="w-4 h-4 text-[#9ca3af] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por nombre, correo, cargo o rol..."
                className="w-full pl-10 pr-4 py-2 bg-white border border-[#e5e7eb] rounded-xl text-sm text-[#111827] placeholder-[#9ca3af] focus:outline-none focus:ring-2 focus:ring-[#8a4dff]/30 focus:border-[#8a4dff]"
              />
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="relative w-full sm:w-auto">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="w-full sm:w-auto appearance-none bg-white border border-[#e5e7eb] text-[#374151] px-4 py-2 pr-9 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#8a4dff]"
                >
                  <option value="all">Todos los Niveles RBAC</option>
                  <option value="collaborator">Colaborador</option>
                  <option value="leader">Líder de Área / PM</option>
                  <option value="client_relationship">Client Relationship</option>
                  <option value="commercial">Comercial</option>
                  <option value="administrative">Administrativa / Fiscal</option>
                  <option value="executive">Dirección Ejecutiva</option>
                  <option value="system_admin">Administrador de Sistema</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative w-full sm:w-auto">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full sm:w-auto appearance-none bg-white border border-[#e5e7eb] text-[#374151] px-4 py-2 pr-9 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#8a4dff]"
                >
                  <option value="all">Todos los Estados</option>
                  <option value="Active">Activo</option>
                  <option value="Invited">Invitado</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              <div className="relative w-full sm:w-auto">
                <select
                  aria-label="Filtrar por inducción"
                  value={inductionFilter}
                  onChange={(e) => setInductionFilter(e.target.value as 'all' | 'pending' | 'done')}
                  className="w-full sm:w-auto appearance-none bg-white border border-[#e5e7eb] text-[#374151] px-4 py-2 pr-9 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#8a4dff]"
                >
                  <option value="all">Inducción: todas</option>
                  <option value="pending">Inducción pendiente ({users.filter((u) => u.status !== 'Inactive' && !u.inductionCompletedAt).length})</option>
                  <option value="done">Inducción completa</option>
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6b7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Users Data Table */}
          <div data-tour="usuarios-tabla" className="bg-white rounded-2xl border border-[#e5e7eb] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#f3f4f6] text-[11px] font-bold text-[#6b7280] uppercase tracking-wider bg-[#fafafa]">
                    <th className="py-3.5 px-6 font-semibold">COLABORADOR</th>
                    <th className="py-3.5 px-6 font-semibold">NIVEL RBAC / ROL</th>
                    <th className="py-3.5 px-6 font-semibold">ESTADO</th>
                    <th className="py-3.5 px-6 font-semibold">INDUCCIÓN</th>
                    <th className="py-3.5 px-6 font-semibold">LÍDER DIRECTO</th>
                    <th className="py-3.5 px-6 font-semibold">FECHA DE INGRESO</th>
                    <th className="py-3.5 px-6 font-semibold text-right">ACCIONES</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f3f4f6] text-sm">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#9ca3af] text-sm">
                        No se encontraron colaboradores con esos criterios.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => (
                      <tr
                        key={user.id}
                        onClick={() => handleSelectUser(user.id)}
                        className="hover:bg-[#f8fafc] transition-colors cursor-pointer group"
                      >
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <UserAvatar
                              user={user}
                              size="lg"
                              className="rounded-full"
                              imageClassName="rounded-full"
                              fallbackClassName="rounded-full"
                            />
                            <div>
                              <p className="font-semibold text-sm text-[#111827] group-hover:text-[#501f92] transition-colors">{user.name}</p>
                              <p className="text-xs text-[#6b7280]">
                                {user.email || <span className="italic text-[#94a3b8]">Sin correo</span>}
                              </p>
                              {userRoleLabel(user) && (
                                <p className="text-[11px] font-medium text-[#501f92] mt-0.5">{userRoleLabel(user)}</p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-4 px-6">
                          {user.accessLevel && accessLevelMeta[user.accessLevel] ? (
                            <span
                              className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium border ${accessLevelMeta[user.accessLevel].color}`}
                            >
                              {user.accessLevel === 'system_admin' && <Shield className="w-3 h-3" />}
                              <span>{accessLevelMeta[user.accessLevel].label}</span>
                            </span>
                          ) : user.role === 'Admin' ? (
                            <span className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full font-medium bg-[#faf5ff] text-[#9333ea] border border-[#f3e8ff]">
                              <Shield className="w-3 h-3" />
                              <span>Admin</span>
                            </span>
                          ) : (
                            <span className="text-xs px-2.5 py-1 rounded-full font-medium bg-[#eff6ff] text-[#2563eb]">
                              {user.role}
                            </span>
                          )}
                        </td>

                        <td className="py-4 px-6">
                          <span
                            className={`text-xs px-2.5 py-1 rounded-full font-medium inline-block ${
                              user.status === 'Active'
                                ? 'bg-[#f0fdf4] text-[#16a34a]'
                                : 'bg-[#fffbeb] text-[#d97706]'
                            }`}
                          >
                            {user.status === 'Active' ? 'Activo' : 'Invitado'}
                          </span>
                        </td>

                        <td className="py-4 px-6 text-xs" onClick={(e) => e.stopPropagation()}>
                          <span className={`block text-[10px] font-semibold mb-1 ${needsWelcome(user, welcomeLaunchAt) ? 'text-[#b45309]' : 'text-[#16a34a]'}`}>
                            {needsWelcome(user, welcomeLaunchAt)
                              ? 'Bienvenida pendiente'
                              : `Bienvenida ✓ ${user.welcomeCompletedAt ? new Date(user.welcomeCompletedAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : ''}`}
                          </span>
                          {user.inductionCompletedAt ? (
                            <span className="inline-flex flex-col gap-0.5">
                              <span className="px-2.5 py-1 rounded-full font-medium bg-[#f0fdf4] text-[#16a34a] w-fit">Completa</span>
                              <span className="text-[10px] text-[#6b7280]">{new Date(user.inductionCompletedAt).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}</span>
                              {canMarkInduction && onUpdateUser && (
                                <button type="button" onClick={() => onUpdateUser({ ...user, inductionCompletedAt: null })} className="text-[10px] text-[#64748b] underline w-fit cursor-pointer">Desmarcar</button>
                              )}
                            </span>
                          ) : (
                            <span className="inline-flex flex-col gap-1">
                              <span className="px-2.5 py-1 rounded-full font-medium bg-[#fffbeb] text-[#b45309] w-fit">Pendiente</span>
                              {(() => {
                                const p = inductionProgress(user, (view) => canAccessModule(user, view));
                                return (
                                  <span className="text-[10px] text-[#6b7280]" title={p.pending.length ? `Le faltan: ${p.pending.map((g) => g.name).join(', ')}` : undefined}>
                                    {p.done} de {p.total} guías
                                  </span>
                                );
                              })()}
                              {canMarkInduction && onUpdateUser && (
                                <button type="button" onClick={() => onUpdateUser({ ...user, inductionCompletedAt: new Date().toISOString() })} className="text-[10px] font-semibold text-[#501f92] underline w-fit cursor-pointer" aria-label={`Marcar inducción completa de ${user.name}`}>Marcar completa</button>
                              )}
                            </span>
                          )}
                        </td>

                        <td className="py-4 px-6 text-xs text-[#374151]">
                          {(() => {
                            const leaderObj = users.find(u => u.id === (user.leaderId || user.reportsTo));
                            if (leaderObj) {
                              return (
                                <div className="flex items-center gap-2">
                                  <div className={`w-6 h-6 rounded-full ${leaderObj.avatarBg} text-white flex items-center justify-center font-bold text-[10px] shrink-0`}>
                                    {leaderObj.initials}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-xs text-[#111827] truncate">{leaderObj.name}</p>
                                    <p className="text-[10px] text-[#6b7280] truncate">{userRoleLabel(leaderObj)}</p>
                                  </div>
                                </div>
                              );
                            }
                            if (user.leaderName && user.leaderName !== 'Dirección General (N/A)') {
                              return <span className="font-medium text-[#374151]">{user.leaderName}</span>;
                            }
                            return <span className="text-[#9ca3af] italic text-[11px]">Dirección General</span>;
                          })()}
                        </td>

                        <td className="py-4 px-6 text-xs text-[#6b7280]">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#9ca3af]" />
                            <span>{user.joinedDate}</span>
                          </div>
                        </td>

                        <td className="py-4 px-6 text-right">
                          <div className="flex items-center justify-end gap-2 text-[#9ca3af]">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectUser(user.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#501f92] hover:bg-[#f3e8ff] transition-colors cursor-pointer"
                              title="Ver perfil completo del colaborador"
                            >
                              <span>Ver perfil</span>
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                            {onDeleteUser && (
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteUser(user.id);
                                }}
                                className="p-1.5 hover:text-[#ef4444] hover:bg-[#fef2f2] rounded-lg transition-colors cursor-pointer"
                                title="Eliminar colaborador"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* TAB 2: MATRIZ DE ROLES & PERMISOS (RBAC) */
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0]">
            <p className="text-xs text-[#475569] leading-relaxed">
              La seguridad y navegación de ECO se rigen por la <strong>Matriz Central RBAC</strong>. Cada nivel de acceso delimita estrictamente la visibilidad en el menú lateral y las acciones autorizadas (crear, editar, aprobar o auditar).
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rolesList.map((r) => {
              const permissions = ROLE_PERMISSIONS_MATRIX[r.level] || {};
              const moduleKeys = Object.keys(permissions) as (keyof typeof permissions)[];

              return (
                <div key={r.level} className="bg-white p-5 rounded-2xl border border-[#e5e7eb] shadow-xs space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${r.color}`}>
                        {r.label}
                      </span>
                      <p className="text-xs text-[#64748b] mt-1.5 leading-snug">{r.desc}</p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#f1f5f9]">
                    <span className="text-[10px] font-bold uppercase text-[#94a3b8] tracking-wider block mb-2">
                      Módulos & Alcance Autorizado ({moduleKeys.length})
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {moduleKeys.map((mod) => {
                        const rule = permissions[mod];
                        return (
                          <span
                            key={String(mod)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#f1f5f9] text-[11px] font-medium text-[#334155]"
                          >
                            <span className="capitalize">{String(mod).replace('-', ' ')}</span>
                            {rule?.scope && (
                              <span className="text-[9px] font-bold text-[#8a4dff] uppercase">
                                ({rule.scope})
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {confirmLaunchOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-[#0f0620]/50" onClick={closeLaunchDialog}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="launch-welcome-title"
            className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-white rounded-3xl p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-11 h-11 rounded-2xl bg-[#f5f3ff] text-[#501f92] flex items-center justify-center">
              <Rocket className="w-5 h-5" />
            </div>
            {launchDialog === 'launch' ? (
              <div className="space-y-2">
                <h2 id="launch-welcome-title" className="text-lg font-bold text-[#0f172a]">¿Lanzar la bienvenida al equipo?</h2>
                <p className="text-sm text-[#475569] leading-relaxed">
                  A todas las personas, menos administración del sistema, les vuelve a salir la «Bienvenida a ECO» y la guía en su próximo ingreso, aunque ya hayan entrado.
                </p>
                <p className="text-sm text-[#475569] leading-relaxed">Lo que ya respondieron viene lleno: solo lo confirman.</p>
              </div>
            ) : (
              <h2 id="launch-welcome-title" className="text-lg font-bold text-[#0f172a]">¿Quién no cuenta en «La Colonia en vivo»?</h2>
            )}
            {/* Quién no cuenta en la pantalla en vivo: se marca una vez aquí, no el día de la sesión (§36.8) */}
            <div className="rounded-2xl border border-[#e5e7eb] p-3 space-y-2">
              {launchDialog === 'launch' && <p className="text-[13px] font-bold text-[#0f172a]">¿Alguien no cuenta en «La Colonia en vivo»?</p>}
              <p className="text-xs text-[#64748b] leading-relaxed">
                Marca a quien no estará en la sesión. Quien está de vacaciones ya queda fuera solo. Si alguien marcado igual hace su bienvenida, cuenta.
              </p>
              <ul className="max-h-56 overflow-y-auto -mx-1">
                {liveCandidates.map((u) => {
                  const vacation = isOnVacationOn(u.vacationStatus);
                  const checked = vacation || draftExcluded.includes(u.id);
                  return (
                    <li key={u.id}>
                      <label className={`flex items-center gap-2.5 px-1.5 py-1.5 rounded-lg ${vacation ? 'opacity-60' : 'hover:bg-[#f5f3ff] cursor-pointer'}`}>
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-[#501f92]"
                          checked={checked}
                          disabled={vacation}
                          onChange={() =>
                            setDraftExcluded((prev) => (prev.includes(u.id) ? prev.filter((x) => x !== u.id) : [...prev, u.id]))
                          }
                        />
                        <UserAvatar user={u} size="custom" className="w-6 h-6 shrink-0 !rounded-full" imageClassName="!rounded-full" fallbackClassName="!rounded-full !text-[9px]" />
                        <span className="min-w-0 flex-1 text-[13px] text-[#0f172a] truncate">{u.name}</span>
                        {vacation && <span className="shrink-0 text-[11px] font-semibold text-[#64748b]">🏖️ De vacaciones</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={closeLaunchDialog}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-[#475569] hover:bg-[#f1f5f9] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (launchDialog === 'launch') launchWelcome(draftExcluded);
                  else setLaunchExcluded(draftExcluded);
                  closeLaunchDialog();
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#501f92] hover:bg-[#381566] cursor-pointer"
              >
                {launchDialog === 'launch' ? (
                  <>
                    <Rocket className="w-4 h-4" />
                    Lanzar bienvenida
                  </>
                ) : (
                  'Guardar'
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
