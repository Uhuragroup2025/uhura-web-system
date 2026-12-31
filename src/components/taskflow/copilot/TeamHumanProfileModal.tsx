import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Search,
  Award,
  Calendar,
  Smile,
  Edit3,
  Star,
  Users,
  Sparkles,
  Gift,
  Check,
  MapPin,
  Heart,
  ChevronRight,
  User,
  PartyPopper,
  Filter,
  Lock
} from 'lucide-react';
import { UserItem } from '../types';
import { UserAvatar } from '../UserAvatar';
import { userRoleLabel } from '../userRoleLabel';
import { isOnVacationOn } from './teamLifeEngine';
import { callName } from '../../../utils/formatters';

interface TeamHumanProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: UserItem[];
  selectedUserId?: string;
  onUpdateUser?: (updatedUser: UserItem) => void;
  currentUser?: UserItem;
  singleUserMode?: boolean;
}

/**
 * Calcula la edad en años en runtime a partir de la fecha de nacimiento (ISO 'YYYY-MM-DD').
 * Regla de Gobernanza de ECO: La edad NO se persiste como dato estático.
 */
function calculateAgeFromBirthDate(birthDate?: string): number | null {
  if (!birthDate) return null;
  const parts = birthDate.split('-');
  if (parts.length < 3) return null;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  if (isNaN(year) || isNaN(month) || isNaN(day)) return null;

  const today = new Date();
  let age = today.getFullYear() - year;
  const m = today.getMonth() - month;
  if (m < 0 || (m === 0 && today.getDate() < day)) {
    age--;
  }
  return age > 0 ? age : null;
}

/**
 * Formatea una fecha ISO 'YYYY-MM-DD' a formato legible '10 de May'
 */
function formatBirthDateHuman(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length < 3) return dateStr;
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  if (monthIdx >= 0 && monthIdx < 12 && !isNaN(day)) {
    return `${day} de ${months[monthIdx]}`;
  }
  return dateStr;
}

/**
 * Extrae mes y día numérico de una fecha ISO 'YYYY-MM-DD'
 */
function parseMonthAndDay(dateStr?: string): { month: number; day: number } | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-');
  if (parts.length < 3) return null;
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (isNaN(month) || isNaN(day)) return null;
  return { month, day };
}

/**
 * Calcula días restantes hasta el próximo aniversario o cumpleaños anual relativo a fecha de referencia.
 * Permite ordenar cronológicamente de forma precisa los eventos anuales del equipo.
 */
function getAnnualEventInfo(
  dateStr?: string,
  refDate: Date = new Date(2026, 8, 16) // Fecha base simulada canónica de ECO (16 Sep 2026)
): {
  days: number;
  isToday: boolean;
  badgeText: string;
  isThisMonth: boolean;
  month: number;
  day: number;
  formattedDate: string;
} | null {
  const md = parseMonthAndDay(dateStr);
  if (!md) return null;

  const { month, day } = md;
  const currentYear = refDate.getFullYear();
  const currentMonth = refDate.getMonth() + 1; // 1-12
  const currentDay = refDate.getDate();

  const formattedDate = formatBirthDateHuman(dateStr!);

  if (month === currentMonth && day === currentDay) {
    return {
      days: 0,
      isToday: true,
      badgeText: '¡Hoy!',
      isThisMonth: true,
      month,
      day,
      formattedDate
    };
  }

  let nextDate = new Date(currentYear, month - 1, day);
  if (nextDate.getTime() < refDate.getTime() && (nextDate.getDate() !== currentDay || nextDate.getMonth() + 1 !== currentMonth)) {
    // Ya ocurrió este año, calcular para el siguiente año
    nextDate = new Date(currentYear + 1, month - 1, day);
  }

  const diffTime = nextDate.getTime() - refDate.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  const isThisMonth = month === currentMonth;

  let badgeText = `En ${diffDays}d`;
  if (diffDays === 1) badgeText = 'Mañana';
  else if (diffDays <= 7) badgeText = `En ${diffDays} días`;
  else if (isThisMonth) badgeText = 'Este mes';

  return {
    days: diffDays,
    isToday: false,
    badgeText,
    isThisMonth,
    month,
    day,
    formattedDate
  };
}

export const TeamHumanProfileModal: React.FC<TeamHumanProfileModalProps> = ({
  isOpen,
  onClose,
  users,
  selectedUserId,
  onUpdateUser,
  currentUser,
  singleUserMode = false
}) => {
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'all' | 'birthdays' | 'anniversaries'>('all');
  const [timeScope, setTimeScope] = useState<'all' | 'upcoming' | 'this_month'>('all');
  const [activeUserId, setActiveUserId] = useState<string>(
    selectedUserId || currentUser?.id || users[0]?.id || 'u-8'
  );

  // Modo edición de perfil
  const [isEditing, setIsEditing] = useState(false);
  const [editHobbies, setEditHobbies] = useState('');
  const [editPersonalDream, setEditPersonalDream] = useState('');
  const [editPetNames, setEditPetNames] = useState('');
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);

  // Sincronizar selección cuando cambia externamente
  useEffect(() => {
    const id = selectedUserId || currentUser?.id;
    if (id) {
      setActiveUserId(id);
      setIsEditing(false);
    }
  }, [selectedUserId, currentUser?.id, isOpen]);

  const activeUser = useMemo(() => {
    return users.find((u) => u.id === activeUserId) || users[0];
  }, [users, activeUserId]);

  const activeUserAge = useMemo(() => {
    return calculateAgeFromBirthDate(activeUser?.birthDate);
  }, [activeUser?.birthDate]);

  // Permisos: Solo el colaborador dueño de la ficha puede editar su propio perfil (pasatiempos, propósito y mascotas).
  // La edición de otros perfiles es exclusiva del Administrador desde Equipo & Accesos.
  const isSelf = Boolean(currentUser && activeUser && currentUser.id === activeUser.id);
  const canEdit = isSelf;

  // Al iniciar edición, precargar datos de la persona seleccionada
  const handleStartEdit = () => {
    if (!activeUser || !canEdit) return;
    setEditHobbies(activeUser.hobbies || '');
    setEditPersonalDream(activeUser.personalDream || '');
    setEditPetNames(activeUser.petNames || '');
    setIsEditing(true);
    setSaveSuccessNotice(null);
  };

  // Guardar cambios en el perfil (actualiza la fuente canónica de la app)
  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeUser || !canEdit) return;

    const updatedUser: UserItem = {
      ...activeUser,
      hobbies: editHobbies.trim() || undefined,
      personalDream: editPersonalDream.trim() || undefined,
      // Mascotas (12 Dic 2026): campo nuevo para producción; lo llena la bienvenida y se edita aquí.
      petNames: editPetNames.trim() || undefined
    };

    if (onUpdateUser) {
      onUpdateUser(updatedUser);
    }

    setIsEditing(false);
    setSaveSuccessNotice(`¡Tu perfil se actualizó con éxito!`);
    setTimeout(() => {
      setSaveSuccessNotice(null);
    }, 4000);
  };

  // Enriquecer usuarios con proximidad de fechas anuales
  const usersWithMetrics = useMemo(() => {
    return users.map((u) => {
      const bdayInfo = getAnnualEventInfo(u.birthDate);
      const anniInfo = getAnnualEventInfo(u.anniversaryDate);
      return {
        ...u,
        bdayInfo,
        anniInfo
      };
    });
  }, [users]);

  // Contadores para pestañas (todos los 19 colaboradores tienen fechas de cumple y aniversario)
  const counts = useMemo(() => {
    const totalBirthdays = usersWithMetrics.filter((u) => !!u.bdayInfo).length;
    const totalAnniversaries = usersWithMetrics.filter((u) => !!u.anniInfo).length;
    const upcomingBdays = usersWithMetrics.filter((u) => u.bdayInfo && (u.bdayInfo.isToday || u.bdayInfo.days <= 60)).length;
    const upcomingAnnis = usersWithMetrics.filter((u) => u.anniInfo && (u.anniInfo.isToday || u.anniInfo.days <= 60)).length;

    return {
      all: users.length,
      birthdays: totalBirthdays,
      anniversaries: totalAnniversaries,
      upcomingBdays,
      upcomingAnnis
    };
  }, [usersWithMetrics, users.length]);

  // Lista filtrada y ordenada según el filtro seleccionado
  const filteredUsers = useMemo(() => {
    let list = [...usersWithMetrics];

    // 1. Filtrado por texto de búsqueda
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (u) =>
          u.name.toLowerCase().includes(q) ||
          (u.jobTitle && u.jobTitle.toLowerCase().includes(q)) ||
          (u.department && u.department.toLowerCase().includes(q)) ||
          (u.city && u.city.toLowerCase().includes(q)) ||
          (u.hobbies && u.hobbies.toLowerCase().includes(q))
      );
    }

    // 2. Filtro por categoría principal
    if (activeFilter === 'birthdays') {
      // Filtrar a quienes tienen fecha de cumpleaños registrada
      list = list.filter((u) => !!u.bdayInfo);

      // Sub-filtro temporal si se selecciona ventana específica
      if (timeScope === 'upcoming') {
        list = list.filter((u) => u.bdayInfo && (u.bdayInfo.isToday || u.bdayInfo.days <= 60));
      } else if (timeScope === 'this_month') {
        list = list.filter((u) => u.bdayInfo && u.bdayInfo.isThisMonth);
      }

      // Ordenar por cercanía cronológica del próximo cumpleaños
      list.sort((a, b) => (a.bdayInfo?.days ?? 999) - (b.bdayInfo?.days ?? 999));
    } else if (activeFilter === 'anniversaries') {
      // Filtrar a quienes tienen fecha de aniversario registrada
      list = list.filter((u) => !!u.anniInfo);

      // Sub-filtro temporal si se selecciona ventana específica
      if (timeScope === 'upcoming') {
        list = list.filter((u) => u.anniInfo && (u.anniInfo.isToday || u.anniInfo.days <= 60));
      } else if (timeScope === 'this_month') {
        list = list.filter((u) => u.anniInfo && u.anniInfo.isThisMonth);
      }

      // Ordenar por cercanía cronológica del próximo aniversario
      list.sort((a, b) => (a.anniInfo?.days ?? 999) - (b.anniInfo?.days ?? 999));
    }

    return list;
  }, [usersWithMetrics, search, activeFilter, timeScope]);

  // Sincronizar usuario activo cuando la lista filtrada cambia y el seleccionado ya no está
  useEffect(() => {
    if (filteredUsers.length > 0) {
      const exists = filteredUsers.some((u) => u.id === activeUserId);
      if (!exists) {
        setActiveUserId(filteredUsers[0].id);
        setIsEditing(false);
      }
    }
  }, [filteredUsers, activeUserId]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200 select-none font-sans"
      onClick={onClose}
    >
      <div
        className={`bg-white w-full ${singleUserMode ? 'max-w-2xl' : 'max-w-4xl'} rounded-2xl shadow-2xl border border-[#e2e8f0] flex flex-col max-h-[92vh] overflow-hidden animate-in zoom-in-95 duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* HEADER */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-[#2e1859] via-[#501f92] to-[#7c3aed] text-white flex items-center justify-between shrink-0 relative overflow-hidden">
          <div className="flex items-center gap-3 z-10">
            <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white">
              {singleUserMode ? <User className="w-5 h-5 text-[#d4ff4a]" /> : <Users className="w-5 h-5 text-[#d4ff4a]" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-bold">
                  {!singleUserMode ? 'La Colonia Uhureña' : isSelf ? 'Mi Perfil' : `Ficha de ${callName(activeUser?.name || '', users)}`}
                </h3>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-white/20 text-white px-2 py-0.5 rounded-full">
                  Cultura Uhura
                </span>
              </div>
              <p className="text-xs text-white/80 mt-0.5">
                {singleUserMode && isSelf
                  ? 'Edita tus pasatiempos, tu propósito y tus mascotas, y consulta tus vacaciones sincronizadas con Calendar.'
                  : singleUserMode
                  ? 'Sus pasatiempos, fechas y propósito.'
                  : 'Conoce la dimensión humana de la colonia: pasatiempos, fechas y aspiraciones.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 z-10">
            {/* Atajo directo para ver/editar mi propio perfil (solo en vista de directorio) */}
            {!singleUserMode && currentUser && (
              <button
                onClick={() => {
                  setActiveUserId(currentUser.id);
                  setActiveFilter('all');
                  setSearch('');
                  setIsEditing(false);
                }}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  activeUserId === currentUser.id
                    ? 'bg-[#d4ff4a] text-[#0f172a] border-[#d4ff4a]'
                    : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                }`}
                title="Ir a mi perfil"
              >
                <User className="w-3.5 h-3.5" />
                <span>Mi Perfil</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Cerrar modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Decorative background glow */}
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-[#d4ff4a]/10 rounded-full blur-2xl pointer-events-none" />
        </div>

        {/* NOTIFICACIÓN DE GUARDADO EXITOSO */}
        {saveSuccessNotice && (
          <div className="bg-[#ecfdf5] border-b border-[#a7f3d0] px-5 py-2.5 flex items-center justify-between text-xs text-[#065f46] animate-in fade-in duration-200">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 text-[#10b981]" />
              <span className="font-semibold">{saveSuccessNotice}</span>
            </div>
            <button
              onClick={() => setSaveSuccessNotice(null)}
              className="text-[#059669] hover:text-[#047857] text-[11px] font-bold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {/* BODY (TWO COLUMNS OR SINGLE USER) */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden bg-[#fafafa]">
          {/* LEFT COLUMN: TEAM MEMBERS LIST & FILTERS (Hidden in singleUserMode) */}
          {!singleUserMode && (
          <div className="w-full md:w-84 border-r border-[#e2e8f0] bg-white flex flex-col shrink-0">
            {/* Search & Main Filter Tabs */}
            <div className="p-3.5 border-b border-[#f1f5f9] space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#94a3b8] absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Buscar compañero, cargo o gustos..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-[#f8fafc] border border-[#e2e8f0] rounded-xl text-xs text-[#0f172a] placeholder:text-[#7C8AA0] focus:outline-[#7c3aed]"
                />
                {search && (
                  <button
                    onClick={() => setSearch('')}
                    className="absolute right-2.5 top-2.5 text-[#94a3b8] hover:text-[#0f172a] text-xs cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>

              {/* Main Category Tabs: Todos (19) | Cumpleaños (19) | Aniversarios (19) */}
              <div className="grid grid-cols-3 gap-1 bg-[#f1f5f9] p-1 rounded-xl text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter('all');
                    setIsEditing(false);
                  }}
                  className={`py-1.5 px-2 rounded-lg font-bold text-center transition-all cursor-pointer ${
                    activeFilter === 'all'
                      ? 'bg-white text-[#501f92] shadow-2xs'
                      : 'text-[#64748b] hover:text-[#0f172a]'
                  }`}
                >
                  Todos ({counts.all})
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter('birthdays');
                    setIsEditing(false);
                  }}
                  className={`py-1.5 px-1.5 rounded-lg font-bold text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    activeFilter === 'birthdays'
                      ? 'bg-white text-[#db2777] shadow-2xs'
                      : 'text-[#64748b] hover:text-[#0f172a]'
                  }`}
                  title="Ver fechas de cumpleaños de todos los colaboradores"
                >
                  <span>🎂 Cumples</span>
                  <span className="text-[10px] bg-[#fdf2f8] text-[#db2777] px-1 rounded-full font-black">
                    {counts.birthdays}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveFilter('anniversaries');
                    setIsEditing(false);
                  }}
                  className={`py-1.5 px-1.5 rounded-lg font-bold text-center transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    activeFilter === 'anniversaries'
                      ? 'bg-white text-[#7c3aed] shadow-2xs'
                      : 'text-[#64748b] hover:text-[#0f172a]'
                  }`}
                  title="Ver aniversarios de trabajo en Uhura"
                >
                  <span>🎉 Aniversarios</span>
                  <span className="text-[10px] bg-[#f5f3ff] text-[#7c3aed] px-1 rounded-full font-black">
                    {counts.anniversaries}
                  </span>
                </button>
              </div>

              {/* Sub-filtro temporal explicativo cuando está en Cumpleaños o Aniversarios */}
              {activeFilter !== 'all' && (
                <div className="flex items-center justify-between pt-1 text-[11px] text-[#64748b] border-t border-[#f8fafc]">
                  <span className="text-[10px] font-semibold text-[#64748b] flex items-center gap-1">
                    <Filter className="w-3 h-3 text-[#7c3aed]" />
                    Mostrar:
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTimeScope('all')}
                      className={`px-2 py-0.5 rounded-lg font-semibold text-[10px] cursor-pointer transition-colors ${
                        timeScope === 'all'
                          ? 'bg-[#f5f3ff] text-[#501f92] ring-1 ring-inset ring-[#501f92]'
                          : 'bg-[#f8fafc] text-[#64748b] hover:bg-[#e2e8f0]'
                      }`}
                    >
                      Todo el año ({activeFilter === 'birthdays' ? counts.birthdays : counts.anniversaries})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimeScope('upcoming')}
                      className={`px-2 py-0.5 rounded-lg font-semibold text-[10px] cursor-pointer transition-colors ${
                        timeScope === 'upcoming'
                          ? 'bg-[#f5f3ff] text-[#501f92] ring-1 ring-inset ring-[#501f92]'
                          : 'bg-[#f8fafc] text-[#64748b] hover:bg-[#e2e8f0]'
                      }`}
                    >
                      Próximos 60d ({activeFilter === 'birthdays' ? counts.upcomingBdays : counts.upcomingAnnis})
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Members Scroll List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#f8fafc] p-2 space-y-1">
              {filteredUsers.map((user) => {
                const isSelected = user.id === activeUser?.id;

                // Badge descriptivo según pestaña activa
                let dynamicBadge: React.ReactNode = null;
                if (activeFilter === 'birthdays') {
                  const bday = user.bdayInfo;
                  if (bday) {
                    dynamicBadge = (
                      <div className="text-right shrink-0">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                            bday.isToday
                              ? 'bg-[#fdf2f8] text-[#db2777] border border-[#fbcfe8] animate-pulse'
                              : 'bg-[#fdf2f8] text-[#db2777]'
                          }`}
                        >
                          <span>🎂 {user.birthDateFormatted}</span>
                          <span className="opacity-75">· {bday.badgeText}</span>
                        </span>
                      </div>
                    );
                  }
                } else if (activeFilter === 'anniversaries') {
                  const anni = user.anniInfo;
                  if (anni) {
                    dynamicBadge = (
                      <div className="text-right shrink-0">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                            anni.isToday
                              ? 'bg-[#f5f3ff] text-[#7c3aed] border border-[#ddd6fe] animate-pulse'
                              : 'bg-[#f5f3ff] text-[#7c3aed]'
                          }`}
                        >
                          <span>🎉 {user.anniversaryYears ? `${user.anniversaryYears}a` : 'Ingreso'}</span>
                          <span className="opacity-75">· {anni.badgeText}</span>
                        </span>
                      </div>
                    );
                  }
                } else if (user.city) {
                  dynamicBadge = (
                    <span className="text-[10px] font-medium text-[#64748b] bg-[#f8fafc] px-2 py-0.5 rounded-lg shrink-0">
                      {user.city}
                    </span>
                  );
                }

                return (
                  <button
                    key={user.id}
                    onClick={() => {
                      setActiveUserId(user.id);
                      setIsEditing(false);
                    }}
                    className={`w-full text-left p-2.5 rounded-2xl flex items-center justify-between gap-2.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#f5f3ff] border border-[#ddd6fe] shadow-2xs'
                        : 'hover:bg-[#f8fafc] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar user={user} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-bold text-[#0f172a] truncate">
                            {user.name}
                          </p>
                          {currentUser?.id === user.id && (
                            <span className="text-[9px] bg-[#d4ff4a] text-[#0f172a] px-1 rounded font-black">
                              Tú
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#64748b] truncate">
                          {userRoleLabel(user)}
                        </p>
                      </div>
                    </div>

                    {dynamicBadge}
                  </button>
                );
              })}

              {filteredUsers.length === 0 && (
                <div className="p-6 text-center text-[#64748b] text-xs space-y-2">
                  <p>No se encontraron colaboradores con este criterio.</p>
                  {timeScope !== 'all' && (
                    <button
                      onClick={() => setTimeScope('all')}
                      className="text-[11px] font-bold text-[#7c3aed] hover:underline cursor-pointer"
                    >
                      Ver todo el año ({users.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
          )}

          {/* RIGHT COLUMN: DETAILED HUMAN PROFILE (READ / EDIT MODE) */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {activeUser ? (
              <>
                {/* Profile Card Header */}
                <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <UserAvatar user={activeUser} size="2xl" />
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-lg font-black text-[#0f172a]">
                          {activeUser.name}
                        </h2>
                        {currentUser?.id === activeUser.id && (
                          <span className="text-[10px] font-bold bg-[#f5f3ff] text-[#501f92] border border-[#ddd6fe] px-2 py-0.5 rounded-full">
                            Tu Perfil
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-[#64748b] mt-0.5">
                        {userRoleLabel(activeUser)} • {activeUser.department || 'Uhura Group'}
                        {activeUser.city ? ` • 📍 ${activeUser.city}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* CTA Editar / Cancelar */}
                  {!isEditing ? (
                    canEdit ? (
                      <button
                        type="button"
                        onClick={handleStartEdit}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-[#501f92] hover:text-white bg-[#f5f3ff] hover:bg-[#501f92] border border-[#ddd6fe] hover:border-[#501f92] transition-all cursor-pointer self-start sm:self-auto shadow-2xs"
                        title="Editar mis pasatiempos, mi propósito y mis mascotas"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar mi perfil</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-[#64748b] bg-[#f8fafc] border border-[#e2e8f0]">
                        <Lock className="w-3.5 h-3.5 text-[#94a3b8]" />
                        <span>Solo lectura</span>
                      </div>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] border border-[#e2e8f0] transition-colors cursor-pointer self-start sm:self-auto"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancelar edición</span>
                    </button>
                  )}
                </div>

                {/* FORMULARIO DE EDICIÓN O VISTA DE DETALLE */}
                {isEditing ? (
                  <form
                    onSubmit={handleSaveProfile}
                    className="bg-white p-5 sm:p-6 rounded-2xl border border-[#cbd5e1] shadow-sm space-y-4 animate-in fade-in duration-150"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-[#f1f5f9]">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#7c3aed]" />
                        <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                          Editando Mi Perfil
                        </h4>
                      </div>
                      <span className="text-[11px] text-[#64748b]">
                        Actualiza tus pasatiempos, tu propósito y tus mascotas
                      </span>
                    </div>

                    {/* Pasatiempos e intereses */}
                    <div className="text-xs space-y-1">
                      <label className="font-bold text-[#334155] block">
                        ⚽ Pasatiempos e intereses (lo que te gusta)
                      </label>
                      <textarea
                        rows={3}
                        placeholder="Comparte qué te gusta hacer en tu tiempo libre (música, cine, deportes, gastronomía, naturaleza, hobbies...)"
                        value={editHobbies}
                        onChange={(e) => setEditHobbies(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-xs focus:outline-[#7c3aed] bg-[#f8fafc] leading-relaxed text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal"
                      />
                    </div>

                    {/* Mi propósito (antes «sueño»): conecta a cada persona con el propósito de Uhura */}
                    <div className="text-xs space-y-1">
                      <label className="font-bold text-[#334155] block">
                        ⭐ Mi propósito y/o sueño es…
                      </label>
                      <textarea
                        rows={2}
                        placeholder="¿Qué te mueve? Cuéntanos tu propósito (Ej: crear experiencias que le simplifiquen la vida a la gente…)"
                        value={editPersonalDream}
                        onChange={(e) => setEditPersonalDream(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-xs focus:outline-[#7c3aed] bg-[#f8fafc] leading-relaxed text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal"
                      />
                    </div>

                    {/* Mascotas (12 Dic 2026): la misma respuesta de la «Bienvenida a ECO»; vacío = no tiene */}
                    <div className="text-xs space-y-1">
                      <label htmlFor="ficha-pet-names" className="font-bold text-[#334155] block">
                        🐾 Mascotas
                      </label>
                      <input
                        id="ficha-pet-names"
                        type="text"
                        maxLength={200}
                        placeholder="Sus nombres. Ej.: Luna (gata) y Toby (perro). Déjalo vacío si no tienes."
                        value={editPetNames}
                        onChange={(e) => setEditPetNames(e.target.value)}
                        className="w-full p-2.5 rounded-xl border border-[#cbd5e1] text-xs focus:outline-[#7c3aed] bg-[#f8fafc] text-[#0f172a] placeholder:text-[#7C8AA0] placeholder:font-normal"
                      />
                    </div>

                    {/* Vacaciones (Sincronizadas con Calendar) */}
                    <div className="p-3.5 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-[#ecfdf5] text-[#059669] flex items-center justify-center shrink-0">
                          <Calendar className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-[#0f172a]">
                            🏖️ Vacaciones
                          </p>
                          <p className="text-[11px] text-[#64748b]">
                            {isOnVacationOn(activeUser.vacationStatus)
                              ? `Programadas: ${activeUser.vacationStatus?.startDate || 'En curso'} → ${activeUser.vacationStatus?.returnDate || 'Por confirmar'}`
                              : 'Sin vacaciones programadas actualmente'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#ede9fe] text-[#501f92] shrink-0">
                        Sincronizado con Calendar
                      </span>
                    </div>

                    {/* Botones de acción */}
                    <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#f1f5f9]">
                      <button
                        type="button"
                        onClick={() => setIsEditing(false)}
                        className="px-4 py-2 rounded-xl text-xs font-semibold text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs font-bold bg-[#501f92] hover:bg-[#381566] text-white cursor-pointer shadow-xs transition-colors"
                      >
                        <Check className="w-4 h-4" />
                        <span>Guardar cambios</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  /* VISTA DE DETALLE EN MODO LECTURA */
                  <div className="space-y-4">
                    {/* KEY DATES STRIP */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Birthday Card */}
                      <div
                        className={`p-4 rounded-2xl bg-white border transition-all ${
                          activeFilter === 'birthdays'
                            ? 'border-[#db2777] ring-2 ring-[#fbcfe8] bg-[#fdf2f8]/40 shadow-xs'
                            : 'border-[#fbcfe8] shadow-xs'
                        } flex items-center gap-3.5`}
                      >
                        <div className="w-11 h-11 rounded-2xl bg-[#fdf2f8] text-[#db2777] flex items-center justify-center shrink-0">
                          <Gift className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-[#be185d] uppercase tracking-wider block">
                            Cumpleaños
                          </span>
                          <p className="text-sm font-black text-[#0f172a]">
                            {activeUser.birthDateFormatted || 'Aún no registrado'}
                            {activeUserAge ? ` · ${activeUserAge} años` : ''}
                          </p>
                          <span className="text-[11px] text-[#64748b] block">
                            {activeUser.birthDate ? `Fecha: ${activeUser.birthDate}` : 'Fecha no configurada'}
                          </span>
                        </div>
                      </div>

                      {/* Work Anniversary Card */}
                      <div
                        className={`p-4 rounded-2xl bg-white border transition-all ${
                          activeFilter === 'anniversaries'
                            ? 'border-[#7c3aed] ring-2 ring-[#ddd6fe] bg-[#f5f3ff]/40 shadow-xs'
                            : 'border-[#ddd6fe] shadow-xs'
                        } flex items-center gap-3.5`}
                      >
                        <div className="w-11 h-11 rounded-2xl bg-[#f5f3ff] text-[#7c3aed] flex items-center justify-center shrink-0">
                          <Award className="w-5 h-5" />
                        </div>
                        <div>
                          <span className="text-[10px] font-bold text-[#7c3aed] uppercase tracking-wider block">
                            Aniversario en Uhura
                          </span>
                          <p className="text-sm font-black text-[#0f172a]">
                            {activeUser.anniversaryYears
                              ? `Celebra ${activeUser.anniversaryYears} ${activeUser.anniversaryYears === 1 ? 'año' : 'años'} con nosotros`
                              : 'Miembro del equipo'}
                          </p>
                          <span className="text-[11px] text-[#64748b] block">
                            Ingresó: {activeUser.joinedDate || activeUser.anniversaryDate || 'Fecha pendiente'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* DETAILED CARDS */}
                    <div className="bg-white p-5 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-4">
                      {/* 1. Pasatiempos y Hobbies (Reales declarados) */}
                      <div className="flex items-start gap-3.5">
                        <div className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#059669] flex items-center justify-center shrink-0 mt-0.5">
                          <Smile className="w-4 h-4" />
                        </div>
                        <div className="flex-1">
                          <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                            Pasatiempos e Intereses
                          </h4>
                          {activeUser.hobbies ? (
                            <p className="text-xs text-[#334155] leading-relaxed mt-1">
                              {activeUser.hobbies}
                            </p>
                          ) : (
                            <p className="text-xs text-[#94a3b8] italic mt-1">
                              Aún no registrado — Haz clic en "Editar ficha" para registrar tus intereses.
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="border-t border-[#f1f5f9]" />

                      {/* 2. Su propósito (real o vacío elegante, sin inventar) */}
                      <div className="flex items-start gap-3.5">
                        <div className="w-9 h-9 rounded-xl bg-[#f5f3ff] text-[#7c3aed] flex items-center justify-center shrink-0 mt-0.5">
                          <Star className="w-4 h-4" />
                        </div>
                        <div className="flex-1">
                          <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                            {isSelf ? 'Mi propósito y/o sueño es…' : 'Su propósito y/o sueño'}
                          </h4>
                          {activeUser.personalDream ? (
                            <p className="text-xs text-[#334155] leading-relaxed mt-1 font-medium italic">
                              "{activeUser.personalDream}"
                            </p>
                          ) : (
                            <p className="text-xs text-[#94a3b8] leading-relaxed mt-1 italic">
                              {isSelf ? 'Aún no registrado — Cuéntanos qué te mueve 💜' : 'Aún no lo ha contado'}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* 3. Vacaciones (Sincronizado con Calendar) */}
                      <div className="border-t border-[#f1f5f9]" />
                      <div className="flex items-start justify-between gap-3.5">
                        <div className="flex items-start gap-3.5">
                          <div className="w-9 h-9 rounded-xl bg-[#ecfdf5] text-[#059669] flex items-center justify-center shrink-0 mt-0.5">
                            <Calendar className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                              Vacaciones
                            </h4>
                            <p className="text-xs text-[#334155] leading-relaxed mt-1">
                              {isOnVacationOn(activeUser.vacationStatus)
                                ? `En vacaciones · Del ${activeUser.vacationStatus?.startDate || 'En curso'} al ${activeUser.vacationStatus?.returnDate || 'Por confirmar'}`
                                : 'Sin vacaciones programadas'}
                            </p>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#f5f3ff] text-[#501f92] border border-[#ddd6fe] shrink-0">
                          Sincronizado con Calendar
                        </span>
                      </div>

                      {/* 4. Mascotas: se ven cuando existen. En la ficha propia vacía, una invitación a contarlas. */}
                      {(activeUser.petNames || isSelf) && (
                        <>
                          <div className="border-t border-[#f1f5f9]" />
                          <div className="flex items-start gap-3.5">
                            <div className="w-9 h-9 rounded-xl bg-[#f1f5f9] text-[#475569] flex items-center justify-center shrink-0 mt-0.5 text-base">
                              🐾
                            </div>
                            <div className="flex-1">
                              <h4 className="text-xs font-bold text-[#0f172a] uppercase tracking-wider">
                                Mascotas
                              </h4>
                              {activeUser.petNames ? (
                                <p className="text-xs text-[#334155] leading-relaxed mt-1">{activeUser.petNames}</p>
                              ) : (
                                <p className="text-xs text-[#94a3b8] leading-relaxed mt-1">
                                  Aún no registradas. Si tienes, cuéntanos cómo se llaman en «Editar mi perfil» 🐾
                                </p>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="p-8 text-center text-[#64748b]">
                Selecciona un colaborador para consultar su ficha.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
