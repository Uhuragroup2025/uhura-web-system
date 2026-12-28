import React, { useState, useEffect, useRef } from 'react';
import { Bell, Menu, X, LogOut, ShieldAlert, Sparkles, Check, ChevronDown, ExternalLink, Clock, Play, Pause, Square, Building2, Search, ArrowRight, PanelLeftClose, PanelLeftOpen, User, Edit3, Plus, Volume2, VolumeX } from 'lucide-react';
import { formatWorkedTime } from '../../utils/formatters';
import { isNotificationSoundOn, playNotificationSound, setNotificationSoundOn } from './notificationSound';
import { SessionClosedOverlay, requestLogout } from './auth/SessionClosedOverlay';
import { orbitOperationalAlerts } from './mockData';
import { ActiveTimerState, TaskItem, TimeLog, UserItem } from './types';
import { UserAvatar } from './UserAvatar';
import { userRoleLabel } from './userRoleLabel';
/** Nivel de acceso en español (30 Nov 2026; antes «LEADER», «CLIENT_RELATIONSHIP»…). */
const ACCESS_LEVEL_LABEL_ES: Record<string, string> = { leader: 'Líder', collaborator: 'Colaborador', commercial: 'Comercial', client_relationship: 'Relación con clientes', administrative: 'Administrativo', executive: 'Dirección', system_admin: 'Admin. del sistema', pending: 'Pendiente' };

export function formatHeaderTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

interface TaskflowHeaderProps {
  currentViewTitle?: string;
  currentViewSection?: string;           // Grupo del menú (Operación, Comercial…) para la ruta
  onToggleMobileMenu?: () => void;
  onSelectAlert?: (alertId: string) => void;
  activeTimer?: ActiveTimerState | null;
  onPauseResumeTimer?: () => void;
  onStopTimer?: () => void;
  onOpenTaskDetail?: (taskId: string) => void;
  tasks?: TaskItem[];
  onSelectTask?: (task: TaskItem) => void;
  loggedHoursToday?: number;
  targetDayHours?: number;
  onNavigateToDashboard?: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebarCollapse?: () => void;
  currentUser?: UserItem;
  isDarkTheme?: boolean;
  alerts?: typeof orbitOperationalAlerts;
  onUpdateAlerts?: React.Dispatch<React.SetStateAction<typeof orbitOperationalAlerts>>;
  onOpenMyProfile?: () => void;
  /** Abre la guía de bienvenida (§36). */
  onStartTour?: () => void;
  /** Avance de la inducción: guías terminadas de las que le tocan (§36.9). */
  inductionProgress?: { done: number; total: number; pending: { key: string; name: string }[]; complete: boolean };
  /** Abre una guía que le falta, en su pantalla. */
  onOpenPendingGuide?: (key: string) => void;
  /** Nombre del módulo abierto, si tiene guía propia (§36.7). */
  moduleGuideLabel?: string;
  /** Abre la guía del módulo abierto. */
  onStartModuleGuide?: () => void;
  todayTimeLogs?: TimeLog[];
  onOpenManualLog?: () => void;
  onNavigateToCapacity?: () => void;
}

export const TaskflowHeader: React.FC<TaskflowHeaderProps> = ({
  currentViewTitle = 'Dashboard ejecutivo',
  currentViewSection,
  onToggleMobileMenu,
  onSelectAlert,
  activeTimer,
  onPauseResumeTimer,
  onStopTimer,
  onOpenTaskDetail,
  tasks = [],
  onSelectTask,
  loggedHoursToday = 3.5,
  targetDayHours = 8.0,
  onNavigateToDashboard,
  sidebarCollapsed = false,
  onToggleSidebarCollapse,
  currentUser,
  isDarkTheme = false,
  alerts,
  onUpdateAlerts,
  onOpenMyProfile,
  onStartTour,
  inductionProgress,
  onOpenPendingGuide,
  moduleGuideLabel,
  onStartModuleGuide,
  todayTimeLogs = [],
  onOpenManualLog,
  onNavigateToCapacity
}) => {
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [dailyProgressOpen, setDailyProgressOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [internalAlerts, setInternalAlerts] = useState(orbitOperationalAlerts);
  const allAlerts = alerts ?? internalAlerts;
  const setActiveAlerts = onUpdateAlerts ?? setInternalAlerts;
  // Cada quien ve sus avisos: los que tienen destinatario solo le llegan a esa persona (27 Nov 2026)
  const isMine = (a: (typeof allAlerts)[number]) => !a.recipientUserIds?.length || (!!currentUser?.id && a.recipientUserIds.includes(currentUser.id));
  const activeAlerts = allAlerts.filter(isMine);

  // Global Search State
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dailyProgressRef = useRef<HTMLDivElement>(null);
  const alertsContainerRef = useRef<HTMLDivElement>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  const unreadCount = activeAlerts.filter((a) => !a.read).length;

  // Sonido leve cuando llega una notificación nueva (no suena con las que ya estaban al abrir ECO)
  const [soundOn, setSoundOn] = useState(isNotificationSoundOn);
  const seenAlertIds = useRef<Set<string>>(new Set(activeAlerts.map((a) => a.id)));
  useEffect(() => {
    const fresh = activeAlerts.filter((a) => !seenAlertIds.current.has(a.id));
    fresh.forEach((a) => seenAlertIds.current.add(a.id));
    if (fresh.some((a) => !a.read)) playNotificationSound();
  }, [activeAlerts]);

  // Keyboard shortcut: Cmd+K or Ctrl+K to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
        setDailyProgressOpen(false);
        setAlertsOpen(false);
        setProfileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close search and popovers on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (searchContainerRef.current && !searchContainerRef.current.contains(target)) {
        setIsSearchOpen(false);
      }
      if (dailyProgressRef.current && !dailyProgressRef.current.contains(target)) {
        setDailyProgressOpen(false);
      }
      if (alertsContainerRef.current && !alertsContainerRef.current.contains(target)) {
        setAlertsOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const markAllAsRead = () => {
    setActiveAlerts((prev) => prev.map((a) => (isMine(a) ? { ...a, read: true } : a)));
  };

  const handleDismissAlert = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveAlerts((prev) => prev.filter((a) => a.id !== id));
  };

  // Filter tasks for global search
  const matchingTasks = globalSearchQuery.trim()
    ? tasks.filter((t) => {
        if (t.isArchived) return false;
        const q = globalSearchQuery.toLowerCase();
        return (
          t.title.toLowerCase().includes(q) ||
          (t.clientName && t.clientName.toLowerCase().includes(q)) ||
          (t.projectName && t.projectName.toLowerCase().includes(q)) ||
          t.board.toLowerCase().includes(q) ||
          t.assignee.name.toLowerCase().includes(q)
        );
      }).slice(0, 8)
    : [];

  const handleSelectSearchResult = (task: TaskItem) => {
    setIsSearchOpen(false);
    setGlobalSearchQuery('');
    if (onSelectTask) {
      onSelectTask(task);
    } else if (onOpenTaskDetail) {
      onOpenTaskDetail(task.id);
    }
  };

  const dailyPercent = Math.min(100, Math.round((loggedHoursToday / targetDayHours) * 100));
  const remainingHours = Math.max(0, targetDayHours - loggedHoursToday);

  return (
    <header className={`${isDarkTheme ? 'bg-[#0a0418]/90 backdrop-blur-md border-b border-[#8a4dff]/20 text-white' : 'bg-white border-b border-[#e5e7eb] text-[#0f172a]'} px-3 sm:px-5 py-2.5 flex items-center justify-between sticky top-0 z-30 shadow-2xs gap-2 sm:gap-3 transition-colors duration-300`}>
      {/* Left: Mobile Menu Trigger + View Title (on XL) */}
      <div className="flex items-center gap-2 shrink-0">
        {onToggleMobileMenu && (
          <button
            onClick={onToggleMobileMenu}
            className={`lg:hidden p-1.5 rounded-xl transition-colors cursor-pointer ${isDarkTheme ? 'text-white/70 hover:bg-white/10 hover:text-white' : 'text-[#6b7280] hover:bg-[#f3f4f6] hover:text-[#111827]'}`}
            aria-label="Abrir menú de navegación"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Ruta (grupo › vista). El título grande vive en el encabezado de cada pantalla. */}
        <nav aria-label="Ruta" className={`hidden xl:flex items-center gap-1.5 text-sm whitespace-nowrap ${isDarkTheme ? 'text-white/70' : 'text-[#64748b]'}`}>
          {currentViewSection && (
            <>
              <span>{currentViewSection}</span>
              <span aria-hidden="true" className={isDarkTheme ? 'text-white/40' : 'text-[#cbd5e1]'}>›</span>
            </>
          )}
          <span aria-current="page" className={`font-semibold ${isDarkTheme ? 'text-white' : 'text-[#0f172a]'}`}>{currentViewTitle}</span>
        </nav>
      </div>

      {/* Center: Global Task Search Bar */}
      <div ref={searchContainerRef} data-tour="buscar" className="relative flex-1 min-w-[120px] max-w-none sm:max-w-xs md:max-w-sm lg:max-w-md mx-1">
        <div className="relative">
          <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${isDarkTheme ? 'text-white/40' : 'text-[#94a3b8]'}`} />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Buscar..."
            value={globalSearchQuery}
            onChange={(e) => {
              setGlobalSearchQuery(e.target.value);
              setIsSearchOpen(true);
            }}
            onFocus={() => setIsSearchOpen(true)}
            className={`w-full ${isDarkTheme ? 'bg-white/5 hover:bg-white/10 focus:bg-white/15 border border-white/10 focus:border-[#d4ff4a] text-white placeholder-white/40' : 'bg-[#f8fafc] hover:bg-[#f1f5f9] focus:bg-white border border-[#e2e8f0] focus:border-[#501f92] text-[#0f172a] placeholder:text-[#7C8AA0]'} pl-8 pr-9 sm:pr-14 py-1.5 rounded-xl text-xs focus:outline-none transition-all`}
          />
          <kbd className={`hidden sm:inline-block absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono px-1.5 py-0.5 rounded shadow-2xs pointer-events-none ${isDarkTheme ? 'text-white/40 bg-white/5 border border-white/10' : 'text-[#94a3b8] bg-white border border-[#e2e8f0]'}`}>
            ⌘K
          </kbd>
        </div>

        {/* Global Search Results Dropdown */}
        {isSearchOpen && globalSearchQuery.trim().length > 0 && (
          <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl shadow-xl border border-[#e2e8f0] z-50 overflow-hidden animate-in fade-in zoom-in-95">
            <div className="p-2.5 bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between text-[11px] text-[#64748b]">
              <span className="font-semibold">Resultados de búsqueda ({matchingTasks.length})</span>
              <span className="text-[10px]">Presiona Esc para cerrar</span>
            </div>

            <div className="max-h-80 overflow-y-auto divide-y divide-[#f1f5f9]">
              {matchingTasks.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#94a3b8]">
                  No se encontraron tareas que coincidan con &ldquo;{globalSearchQuery}&rdquo;
                </div>
              ) : (
                matchingTasks.map((task) => {
                  const consumedHours = ((task.consumedSeconds || 0) / 3600).toFixed(1);
                  const budgetedHours = (task.budgetedHours || 1).toFixed(1);
                  return (
                    <div
                      key={task.id}
                      onClick={() => handleSelectSearchResult(task)}
                      className="p-3 hover:bg-[#f8fafc] transition-colors cursor-pointer flex items-center justify-between gap-3 group"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-[10px] text-[#64748b]">
                          <span className="font-semibold text-[#2563eb] truncate max-w-[120px]">
                            {task.clientName || 'Uhura'}
                          </span>
                          <span>›</span>
                          <span className="truncate max-w-[140px]">{task.projectName || task.board}</span>
                        </div>
                        <p className="text-xs font-bold text-[#0f172a] group-hover:text-[#501f92] transition-colors truncate">
                          {task.title}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="text-[11px] font-mono text-[#64748b]">
                          {consumedHours}/{budgetedHours}h
                        </span>

                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            task.status === 'Done'
                              ? 'bg-[#ecfdf5] text-[#166534]'
                              : task.status === 'In Progress'
                              ? 'bg-[#fff7ed] text-[#c2410c]'
                              : 'bg-[#f1f5f9] text-[#475569]'
                          }`}
                        >
                          {task.status === 'Done'
                            ? 'Listo'
                            : task.status === 'In Progress'
                            ? 'En Proceso'
                            : 'Por Hacer'}
                        </span>

                        <ArrowRight className="w-3.5 h-3.5 text-[#94a3b8] group-hover:text-[#501f92] group-hover:translate-x-0.5 transition-all" />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right Controls: Daily Progress Capsule (Opción A), Active Timer Badge, Notifications, User */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Cápsula de Tiempos de Hoy */}
        <div ref={dailyProgressRef} className="sm:relative shrink-0">
          <button
            data-tour="hoy"
            onClick={() => setDailyProgressOpen(!dailyProgressOpen)}
            className="flex items-center gap-2.5 px-3 py-1.5 rounded-2xl bg-[#f8fafc] hover:bg-[#f1f5f9] border border-[#e2e8f0] hover:border-[#cbd5e1] shadow-2xs transition-all cursor-pointer shrink-0"
            title="Ver tiempos registrados hoy"
          >
            <span className="text-[11px] font-bold text-[#64748b] uppercase tracking-wider leading-none">
              Hoy
            </span>
            <div className="hidden sm:block w-14 h-1.5 bg-[#e2e8f0] rounded-full overflow-hidden">
              <div
                style={{ width: `${dailyPercent}%` }}
                className="h-full bg-[#501f92] rounded-full transition-all duration-300"
              />
            </div>
            <span className="text-xs font-mono font-bold text-[#0f172a] leading-none whitespace-nowrap">
              {formatWorkedTime(loggedHoursToday)}
            </span>
          </button>

          {/* Daily Activity Popover */}
          {dailyProgressOpen && (() => {
            const groupedToday = new Map<string, { taskId: string; title: string; hours: number }>();
            todayTimeLogs.forEach((l) => {
              const key = l.taskId || l.taskTitle || l.id;
              const prev = groupedToday.get(key);
              const hrs = (l.durationSeconds || 0) / 3600;
              const matched = tasks.find(
                (t) => t.id === l.taskId || t.title.toLowerCase() === (l.taskTitle || '').toLowerCase()
              );
              groupedToday.set(key, {
                taskId: matched?.id || l.taskId,
                title: matched?.title || l.taskTitle || 'Registro de tiempo',
                hours: (prev?.hours || 0) + hrs
              });
            });
            const todayEntries = Array.from(groupedToday.values());

            return (
              <div className="absolute left-3 right-3 top-full mt-2 sm:left-auto sm:right-0 sm:top-auto sm:w-80 bg-white rounded-2xl shadow-xl border border-[#e2e8f0] z-50 p-4 animate-in fade-in zoom-in-95 space-y-3">
                <div className="flex items-center justify-between border-b border-[#f1f5f9] pb-2.5">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#501f92]" />
                    <h4 className="text-xs font-bold text-[#0f172a]">Tiempos de hoy</h4>
                  </div>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-[#f2ecfb] text-[#501f92]">
                    {formatWorkedTime(loggedHoursToday)}
                  </span>
                </div>

                {todayEntries.length === 0 ? (
                  <p className="text-xs text-[#94a3b8] py-3 text-center bg-[#f8fafc] rounded-xl border border-[#f1f5f9]">
                    Aún no has registrado tiempo hoy.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                    {todayEntries.map((entry) => (
                      <button
                        key={entry.taskId}
                        type="button"
                        onClick={() => {
                          setDailyProgressOpen(false);
                          if (onOpenTaskDetail && entry.taskId) {
                            onOpenTaskDetail(entry.taskId);
                          }
                        }}
                        className="w-full p-2 rounded-xl bg-[#f8fafc] hover:bg-[#f2ecfb]/60 border border-[#e2e8f0] hover:border-[#8a4dff]/40 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer group"
                      >
                        <span className="text-xs font-semibold text-[#0f172a] group-hover:text-[#501f92] truncate">
                          {entry.title}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-[#501f92] bg-white px-2 py-0.5 rounded-lg border border-[#e2e8f0] shrink-0">
                          {formatWorkedTime(entry.hours)}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="pt-1 space-y-1.5">
                  {onOpenManualLog && (
                    <button
                      type="button"
                      onClick={() => {
                        setDailyProgressOpen(false);
                        onOpenManualLog();
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-[#501f92] hover:bg-[#381566] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Cargar tiempo</span>
                    </button>
                  )}

                  {(onNavigateToCapacity || onNavigateToDashboard) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onNavigateToCapacity) {
                          onNavigateToCapacity();
                        } else if (onNavigateToDashboard) {
                          onNavigateToDashboard();
                        }
                        setDailyProgressOpen(false);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#501f92] border border-[#e2e8f0] text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Ver mis tiempos en Capacidad</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
        {/* Active Timer Capsule (Clean & Integrated) */}
        {activeTimer && (
          <div className="flex items-center bg-[#f8fafc] border border-[#501f92]/30 px-3 py-1.5 rounded-2xl shadow-xs gap-2.5 animate-in fade-in zoom-in-95">
            <span className="relative flex h-2 w-2">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  activeTimer.isPaused ? 'bg-[#f59e0b]' : 'bg-[#501f92]'
                }`}
              />
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  activeTimer.isPaused ? 'bg-[#f59e0b]' : 'bg-[#501f92]'
                }`}
              />
            </span>

            <button
              onClick={() => onOpenTaskDetail && onOpenTaskDetail(activeTimer.taskId)}
              className="text-left hidden lg:block hover:underline cursor-pointer"
            >
              <p className="text-[10px] font-bold uppercase text-[#501f92] leading-none truncate max-w-[140px]">
                {activeTimer.clientName}
              </p>
              <p className="text-xs font-bold text-[#0f172a] truncate max-w-[150px] leading-tight">
                {activeTimer.taskTitle}
              </p>
            </button>

            <span className="font-mono text-xs font-bold text-[#501f92] bg-[#f2ecfb] px-2 py-0.5 rounded-lg border border-[#8a4dff]/20">
              {formatHeaderTime(activeTimer.elapsedSeconds)}
            </span>

            <div className="flex items-center gap-1">
              {onPauseResumeTimer && (
                <button
                  onClick={onPauseResumeTimer}
                  className={`p-1.5 rounded-lg cursor-pointer shadow-xs transition-colors flex items-center gap-1 text-xs font-bold ${
                    activeTimer.isPaused
                      ? 'bg-[#10b981] hover:bg-[#059669] text-white'
                      : 'bg-[#f59e0b] hover:bg-[#d97706] text-white'
                  }`}
                  title={activeTimer.isPaused ? 'Reanudar timer' : 'Pausar timer'}
                  aria-label={activeTimer.isPaused ? 'Reanudar timer' : 'Pausar timer'}
                >
                  {activeTimer.isPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                    </>
                  )}
                </button>
              )}
              <button
                onClick={onStopTimer}
                className="p-1.5 rounded-lg bg-[#dc2626] hover:bg-[#b91c1c] text-white cursor-pointer shadow-xs transition-colors flex items-center gap-1 text-xs font-bold"
                title="Detener y registrar tiempo"
                aria-label="Detener timer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            </div>
          </div>
        )}

        {/* Operational Alerts Bell Dropdown */}
        <div ref={alertsContainerRef} className="sm:relative">
          <button
            onClick={() => {
              const nextOpen = !alertsOpen;
              setAlertsOpen(nextOpen);
              if (nextOpen && unreadCount > 0) {
                markAllAsRead();
              }
            }}
            className="p-2 rounded-xl text-[#6b7280] hover:bg-[#f3f4f6] hover:text-[#111827] transition-colors relative cursor-pointer"
            aria-label="Ver alertas operativas"
            data-tour="alertas"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#ef4444] ring-2 ring-white" />
            )}
          </button>

          {alertsOpen && (
            <div className="absolute left-3 right-3 top-full mt-2 sm:left-auto sm:right-0 sm:top-auto sm:w-96 bg-white rounded-2xl shadow-xl border border-[#e5e7eb] z-50 overflow-hidden animate-in fade-in zoom-in-95">
              <div className="p-3.5 bg-[#f9fafb] border-b border-[#e5e7eb] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#501f92]" />
                  <h4 className="font-bold text-xs text-[#111827]">Alertas Operativas & Desvíos</h4>
                  <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-[#fee2e2] text-[#dc2626]">
                    {unreadCount}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const next = !soundOn;
                    setSoundOn(next);
                    setNotificationSoundOn(next);
                    if (next) playNotificationSound(true);
                  }}
                  className="text-[11px] text-[#64748b] hover:text-[#501f92] font-semibold flex items-center gap-1 cursor-pointer"
                  aria-pressed={soundOn}
                  title={soundOn ? 'Suena un tono leve cuando llega una notificación. Clic para silenciar.' : 'Sin sonido. Clic para activarlo.'}
                >
                  {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                  <span>{soundOn ? 'Sonido' : 'Silencio'}</span>
                </button>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllAsRead}
                    className="text-[11px] text-[#501f92] hover:underline font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>Leídas</span>
                  </button>
                )}
                </div>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-[#f3f4f6]">
                {activeAlerts.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#9ca3af]">
                    No hay alertas activas en este momento
                  </div>
                ) : (
                  activeAlerts.map((alert) => (
                    <div
                      key={alert.id}
                      onClick={() => {
                        if (alert.taskId && onOpenTaskDetail && tasks.some((t) => t.id === alert.taskId)) onOpenTaskDetail(alert.taskId);
                        else if (onSelectAlert) onSelectAlert(alert.id);
                        setAlertsOpen(false);
                      }}
                      className={`p-3.5 hover:bg-[#f9fafb] transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                        !alert.read ? 'bg-[#faf5ff]/40' : ''
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              alert.severity === 'critical'
                                ? 'bg-[#ef4444]'
                                : alert.severity === 'high'
                                ? 'bg-[#f59e0b]'
                                : 'bg-[#3b82f6]'
                            }`}
                          />
                          <p className="text-xs font-bold text-[#111827]">{alert.title}</p>
                        </div>
                        <p className="text-[11px] text-[#6b7280] line-clamp-2 leading-relaxed">
                          {alert.description}
                        </p>
                        <p className="text-[10px] text-[#9ca3af]">{alert.timeAgo}</p>
                      </div>

                      <button
                        onClick={(e) => handleDismissAlert(alert.id, e)}
                        className="text-[#9ca3af] hover:text-[#4b5563] p-1 rounded-lg hover:bg-[#e5e7eb] cursor-pointer"
                        title="Descartar"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Identity Badge & Personal Profile Menu */}
        <div ref={profileMenuRef} className="relative pl-2 sm:pl-3 border-l border-[#e5e7eb] shrink-0">
          <button
            type="button"
            onClick={() => setProfileMenuOpen((prev) => !prev)}
            data-tour="perfil"
            className="flex items-center gap-2 rounded-xl p-1 hover:bg-[#f8fafc] transition-colors cursor-pointer group"
            title="Ver o editar mi perfil"
          >
            <UserAvatar
              user={currentUser}
              size="md"
              className="ring-2 ring-[#8a4dff]/20 group-hover:ring-[#501f92]/50 rounded-full transition-all"
              imageClassName="rounded-full"
              fallbackClassName="rounded-full"
            />
            <div className="hidden xl:block text-left">
              <p className="text-xs font-bold text-[#111827] leading-tight whitespace-nowrap">
                {currentUser?.name || 'Paola (Lead PM)'}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10px] text-[#6b7280] font-medium leading-tight whitespace-nowrap">
                  {userRoleLabel(currentUser)}
                </span>
                <span className="text-[9px] px-1.5 py-0.2 rounded-full font-semibold uppercase tracking-wider bg-[#f3e8ff] text-[#6b21a8]">
                  {ACCESS_LEVEL_LABEL_ES[currentUser?.accessLevel || 'leader'] || currentUser?.accessLevel}
                </span>
              </div>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#94a3b8] group-hover:text-[#501f92] transition-colors hidden sm:block" />
          </button>

          {profileMenuOpen && (
            <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-xl border border-[#e2e8f0] z-50 overflow-hidden animate-in fade-in zoom-in-95">
              <div className="p-3.5 bg-[#f8fafc] border-b border-[#f1f5f9] flex items-center gap-2.5">
                <UserAvatar user={currentUser} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#0f172a] truncate">
                    {currentUser?.name || 'Paola (Lead PM)'}
                  </p>
                  <p className="text-[11px] text-[#64748b] truncate">
                    {currentUser?.email || 'paola@uhuragroup.com'}
                  </p>
                </div>
              </div>

              <div className="p-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    if (onOpenMyProfile) onOpenMyProfile();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold text-[#0f172a] hover:bg-[#f5f3ff] hover:text-[#501f92] transition-colors flex items-center justify-between cursor-pointer group"
                >
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-[#501f92]" />
                    <span>Ver o editar mi perfil</span>
                  </div>
                  <Edit3 className="w-3.5 h-3.5 text-[#94a3b8] group-hover:text-[#501f92]" />
                </button>
                {inductionProgress && !inductionProgress.complete && inductionProgress.pending.length > 0 && (
                  <div className="mx-1 my-1.5 px-3 py-2.5 rounded-xl bg-[#f5f3ff] border border-[#e9e0ff]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#0f172a]">Tu inducción</span>
                      <span className="text-[11px] font-semibold text-[#501f92]">
                        {inductionProgress.done} de {inductionProgress.total} guías
                      </span>
                    </div>
                    <div
                      className="mt-1.5 h-1.5 rounded-full bg-white overflow-hidden"
                      role="progressbar"
                      aria-label="Avance de tu inducción"
                      aria-valuemin={0}
                      aria-valuemax={inductionProgress.total}
                      aria-valuenow={inductionProgress.done}
                    >
                      <div
                        className="h-full rounded-full bg-[#501f92]"
                        style={{ width: `${Math.round((inductionProgress.done / Math.max(1, inductionProgress.total)) * 100)}%` }}
                      />
                    </div>
                    <p className="mt-2 text-[11px] text-[#4b5563]">Te faltan:</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {inductionProgress.pending.map((g) => (
                        <button
                          key={g.key}
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            onOpenPendingGuide?.(g.key);
                          }}
                          className="min-h-[32px] px-2.5 rounded-full bg-white border border-[#d8ccf5] text-[11px] font-semibold text-[#501f92] hover:bg-[#501f92] hover:text-white transition-colors cursor-pointer"
                          aria-label={`Ver la guía de ${g.name}`}
                        >
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {onStartModuleGuide && moduleGuideLabel && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onStartModuleGuide();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold text-[#0f172a] hover:bg-[#f5f3ff] hover:text-[#501f92] transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-[#501f92]" />
                    <span>Ver la guía de {moduleGuideLabel}</span>
                  </button>
                )}
                {onStartTour && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onStartTour();
                    }}
                    className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold text-[#0f172a] hover:bg-[#f5f3ff] hover:text-[#501f92] transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-[#501f92]" />
                    <span>{onStartModuleGuide && moduleGuideLabel ? 'Guía de bienvenida de ECO' : 'Ver la guía de ECO'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    requestLogout();
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-left text-xs font-bold text-[#dc2626] hover:bg-[#fef2f2] transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Cerrar sesión</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      <SessionClosedOverlay />
    </header>
  );
};

