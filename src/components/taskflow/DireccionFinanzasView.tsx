import React, { useState, useMemo, useEffect } from 'react';
import {
  TrendingUp,
  Users,
  Briefcase,
  DollarSign,
  ChevronRight,
  ArrowRight,
  Target,
  Sparkles,
  Repeat,
  CheckCircle2,
  Layers,
  Filter,
  Check,
  Calendar,
  Building2,
  PlugZap,
  Info,
  Clock,
  ExternalLink,
  ShieldAlert,
  BarChart2,
  CheckCircle,
  AlertCircle,
  RotateCcw
} from 'lucide-react';
import {
  NewBusinessOpportunity,
  ClientProfile,
  TaskItem,
  TimeLog,
  UserItem,
  OrbitView
} from './types';
import { formatHours, isOutOfExpectedRange } from '../../utils/formatters';
import { MoneyInput } from './ui/MoneyInput';
import { can } from './auth/permissions';
import { COMPANY_INVOICED_BY_MONTH, useAlegra, pendingReconciliation, allInvoices, receivableCop, sumCop, formatMillions, projectMargins, hourlyCostAt } from './billing/alegraBilling';
import { leaderRoleCoverage, coverageAlerts, lastMonths, ROLE_COVERAGE_THRESHOLD_HOURS } from './billing/roleCoverage';
import { roleFit } from './projects/teamFromTasks';
import { areaForRole } from './newbusiness/teamCandidates';
import { getUserAccessLevel } from './auth/permissions';

/** Meses de ensayo de los indicadores de rentabilidad (§35): enero 2027, mientras el equipo termina la inducción. */
const PROFITABILITY_TRIAL_MONTHS = ['2027-01'];
const AREA_LABEL: Record<string, string> = { producto: 'Producto Digital', creativo: 'Creativo', growth: 'Growth', otra: 'Otros roles' };

interface DireccionFinanzasViewProps {
  opportunities?: NewBusinessOpportunity[];
  clients?: ClientProfile[];
  tasks?: TaskItem[];
  timeLogs?: TimeLog[];
  currentUser?: UserItem;
  /** Personas con su historial de compensación: solo para el margen agregado (nunca se muestra el costo por persona). */
  users?: UserItem[];
  onNavigateToView?: (view: OrbitView, targetId?: string | null) => void;
  onSelectOpportunity?: (oppId: string) => void;
}

// Resuelve el mes actual en curso (ej. 2026-11)
const getCurrentMonthKey = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
};

export const DireccionFinanzasView: React.FC<DireccionFinanzasViewProps> = ({
  opportunities = [],
  clients = [],
  tasks = [],
  timeLogs = [],
  currentUser,
  users = [],
  onNavigateToView,
  onSelectOpportunity
}) => {
  // 1. Selector de mes: por defecto SIEMPRE abre en el mes en curso (ej: Noviembre 2026)
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());

  // 2. META ANUAL DE DIRECCIÓN (recalcula automáticamente la meta mensual: annualTargetCOP / 12)
  const [annualTargetCOP, setAnnualTargetCOP] = useState<number>(4200000000); // $4.200M COP al año
  const [isEditingAnnualTarget, setIsEditingAnnualTarget] = useState<boolean>(false);
  // Se escribe en pesos, con los puntos que se ponen solos (§35.14). Antes era en millones sin decirlo:
  // «216.666» guardaba 216 mil millones.
  const [targetInputCOP, setTargetInputCOP] = useState<number | undefined>(4200000000);
  const [confirmAnnualOutOfRange, setConfirmAnnualOutOfRange] = useState(false);

  // Meta mensual calculada automáticamente
  const monthlyTargetCOP = useMemo(() => {
    return Math.round(annualTargetCOP / 12);
  }, [annualTargetCOP]);


  // Meta de un mes ajustada a mano («Ajustar la meta de {mes}», como en producción). Se escribe en pesos (§35.14).
  const [manualMonthTargets, setManualMonthTargets] = useState<Record<string, number>>({});
  const [isEditingMonthTarget, setIsEditingMonthTarget] = useState(false);
  const [monthTargetInputCOP, setMonthTargetInputCOP] = useState<number | undefined>(undefined);
  const [confirmMonthTargetOutOfRange, setConfirmMonthTargetOutOfRange] = useState(false);
  const targetFor = (key: string) => manualMonthTargets[key] ?? monthlyTargetCOP;

  // Al cambiar de mes se cierra el editor: lo escrito para un mes no puede guardarse en otro
  useEffect(() => {
    setIsEditingMonthTarget(false);
    setConfirmMonthTargetOutOfRange(false);
  }, [selectedMonth]);

  // Modo de visualización de horas en Clientes: del mes seleccionado vs acumulado total
  const [hoursScopeMode, setHoursScopeMode] = useState<'month' | 'lifetime'>('month');

  // Filtro semafórico para el bloque de proyectos
  const [trafficFilter, setTrafficFilter] = useState<'todos' | 'verde' | 'amarillo' | 'rojo'>('todos');

  // CÁLCULO: VENDIDO / CERRADO EN EL MES SELECCIONADO (Negocios ganadas en New Business)
  const wonOpps = useMemo(() => {
    return opportunities.filter((o) => {
      if (o.status !== 'won') return false;
      const currentMonth = getCurrentMonthKey();
      if (selectedMonth === currentMonth) return true;
      if (o.updatedAt && o.updatedAt.startsWith(selectedMonth)) return true;
      if (o.createdAt && o.createdAt.startsWith(selectedMonth)) return true;
      return false;
    });
  }, [opportunities, selectedMonth]);

  // Suma de valor total de cotizaciones ganadas en New Business para el mes seleccionado
  const soldFromNewBusinessCOP = useMemo(() => {
    return wonOpps.reduce((sum, o) => {
      const q = o.quotes?.[0];
      const val =
        q?.totalQuotedValueCOP ||
        q?.totalQuotedValue ||
        q?.commercialEstimatedContractValue ||
        q?.commercialTotalOneOff ||
        (q?.commercialTotalMonthlyFee ? q.commercialTotalMonthlyFee * 12 : 0) ||
        0;
      return sum + (typeof val === 'number' ? val : 0);
    }, 0);
  }, [wonOpps]);

  // BASE RECURRENTE ACTIVA (Fees Mensuales en Curso de Clientes)
  const monthlyActiveFeesCOP = useMemo(() => {
    const billedFromClients = clients.reduce((sum, c) => {
      const billedVal = c.billedCOP ? parseFloat(c.billedCOP.replace(/[^0-9]/g, '')) : 0;
      return sum + (billedVal > 0 ? billedVal : 0);
    }, 0);
    return billedFromClients > 0 ? billedFromClients : 165000000; // $165M COP en fees base
  }, [clients]);

  // TOTAL COMERCIAL CALCULADO POR ECO PARA EL MES SELECCIONADO
  // Cumplimiento sobre lo FACTURADO en Alegra (Dirección, 30 Nov 2026: así se liquidan comisiones). Lo vendido
  // (New Business ganado + fees activos) se muestra aparte como indicador.
  const computedCommercialForSelectedMonthCOP = useMemo(() => COMPANY_INVOICED_BY_MONTH[selectedMonth] ?? 0, [selectedMonth]);
  const soldIndicatorThisMonthCOP = soldFromNewBusinessCOP + monthlyActiveFeesCOP;
  const alegra = useAlegra();
  const alegraPending = useMemo(() => pendingReconciliation(clients, alegra), [clients, alegra]);
  const receivableTotalCOP = useMemo(() => sumCop(allInvoices(alegra), receivableCop), [alegra]);
  // Margen agregado por proyecto y total (§34.33): Comercial lo ve; el costo por persona no se muestra a nadie aquí
  const marginRows = useMemo(() => projectMargins(tasks, timeLogs, users, alegra), [tasks, timeLogs, users, alegra]);
  const marginTotals = useMemo(() => {
    const invoiced = marginRows.reduce((a, r) => a + r.invoiced, 0);
    const cost = marginRows.reduce((a, r) => a + r.hoursCost, 0);
    const hours = marginRows.reduce((a, r) => a + r.hours, 0);
    const noCost = marginRows.reduce((a, r) => a + r.hoursWithoutCost, 0);
    return { invoiced, noCost, hours, pct: invoiced > 0 && hours - noCost > 0 ? Math.round(((invoiced - cost) / invoiced) * 100) : null };
  }, [marginRows]);

  // Matriz rol cotizado vs. ejecutado (§35): horas de líderes en tareas de otro rol, por área del rol cotizado
  const coverageMonths = useMemo(() => lastMonths(selectedMonth, 3), [selectedMonth]);
  const coverageCells = useMemo(() => leaderRoleCoverage(tasks as TaskItem[], timeLogs as any, users, {
    isLeader: (u) => getUserAccessLevel(u) === 'leader',
    roleFit,
    areaForRole: (role) => areaForRole(role),
    hourlyCost: (u, date) => hourlyCostAt(u, date)
  }), [tasks, timeLogs, users]);
  const coverageAlertRows = useMemo(() => coverageAlerts(coverageCells, selectedMonth), [coverageCells, selectedMonth]);
  const coverageAreas = useMemo(() => [...new Set(coverageCells.filter((c) => coverageMonths.includes(c.month)).map((c) => c.area))], [coverageCells, coverageMonths]);
  // El costo por área puede revelar el salario de una persona: solo Dirección, Administración y el administrador del sistema
  const canSeeCoverageCost = !currentUser || ['executive', 'administrative', 'system_admin'].includes(getUserAccessLevel(currentUser));
  const isTrialMonth = PROFITABILITY_TRIAL_MONTHS.includes(selectedMonth);

  // TOTAL COMERCIAL EFECTIVO (Si Dirección aplicó ajuste manual, tiene precedencia para salvar el delay con contabilidad)
  // El facturado siempre viene de Alegra: no se ajusta a mano (como en producción)
  const effectiveCommercialThisMonthCOP = computedCommercialForSelectedMonthCOP;

  // Meta del mes seleccionado: la ajustada a mano o 1/12 de la meta anual
  const isMonthTargetAdjusted = manualMonthTargets[selectedMonth] !== undefined;
  const selectedMonthTargetCOP = targetFor(selectedMonth);

  // Porcentaje de avance del mes seleccionado vs meta del mes
  const targetProgressPercent = Math.min(
    100,
    Math.round((effectiveCommercialThisMonthCOP / selectedMonthTargetCOP) * 100)
  );

  // MODELO DE 12 MESES HISTÓRICOS
  const currentKey = getCurrentMonthKey();
  const monthsData = useMemo(() => {
    const rawMonths = [
      // Facturado por mes (Alegra, sin IVA)
      ...['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'].map((label, i) => {
        const key = `2026-${String(i + 1).padStart(2, '0')}`;
        return { key, label, value: COMPANY_INVOICED_BY_MONTH[key] ?? 0, closed: key < getCurrentMonthKey(), future: key > getCurrentMonthKey() };
      })
    ];

    return rawMonths.map((m) => {
      const isCur = m.key === currentKey;
      const isFut = m.key > currentKey;
      // Facturado de Alegra; la meta de cada mes puede estar ajustada a mano
      const finalValue = m.value;
      const pct = Math.round((finalValue / targetFor(m.key)) * 100);
      let status: 'verde' | 'amarillo' | 'rojo' | 'futuro' = 'verde';
      if (isFut) status = 'futuro';
      else if (pct >= 100) status = 'verde';
      else if (pct >= 90) status = 'amarillo';
      else status = 'rojo';
      return { ...m, value: finalValue, pct, status, current: isCur, future: isFut };
    });
  }, [monthlyTargetCOP, currentKey, manualMonthTargets]);

  // CÁLCULO ANUAL ACUMULADO (YTD: Meses transcurridos hasta el mes actual)
  const ytdMetrics = useMemo(() => {
    const elapsedMonthsList = monthsData.filter((m) => !m.future);
    const elapsedCount = elapsedMonthsList.length || 11;
    // Suma la meta de cada mes transcurrido (respeta los meses ajustados a mano)
    const ytdTargetExpected = elapsedMonthsList.length
      ? elapsedMonthsList.reduce((sum, m) => sum + targetFor(m.key), 0)
      : monthlyTargetCOP * elapsedCount;
    const ytdSoldTotal = elapsedMonthsList.reduce((sum, m) => sum + m.value, 0);
    const ytdProgressPercent = Math.round((ytdSoldTotal / ytdTargetExpected) * 100);
    const fullYearProgressPercent = Math.round((ytdSoldTotal / annualTargetCOP) * 100);

    return {
      elapsedCount,
      ytdTargetExpected,
      ytdSoldTotal,
      ytdProgressPercent,
      fullYearProgressPercent
    };
  }, [monthsData, monthlyTargetCOP, annualTargetCOP, manualMonthTargets]);

  // Guardar una cifra que se sale de lo esperado (menos de la mitad o más del doble) pide confirmar (§35.14).
  const annualOutOfRange = isOutOfExpectedRange(targetInputCOP ?? 0, annualTargetCOP);
  const handleSaveAnnualTarget = () => {
    const val = targetInputCOP ?? 0;
    if (!(val > 0)) return;
    if (annualOutOfRange && !confirmAnnualOutOfRange) { setConfirmAnnualOutOfRange(true); return; }
    setAnnualTargetCOP(Math.round(val));
    setIsEditingAnnualTarget(false);
    setConfirmAnnualOutOfRange(false);
  };

  // Ajustar la meta de un mes: se compara con la meta base (anual ÷ 12) y pide confirmar si se aleja mucho (§35.14)
  const monthTargetOutOfRange = isOutOfExpectedRange(monthTargetInputCOP ?? 0, monthlyTargetCOP);
  const handleSaveMonthTarget = () => {
    const val = monthTargetInputCOP ?? 0;
    if (!(val > 0)) return;
    if (monthTargetOutOfRange && !confirmMonthTargetOutOfRange) { setConfirmMonthTargetOutOfRange(true); return; }
    setManualMonthTargets((prev) => ({ ...prev, [selectedMonth]: Math.round(val) }));
    setIsEditingMonthTarget(false);
    setConfirmMonthTargetOutOfRange(false);
  };
  const handleResetMonthTarget = () => {
    setManualMonthTargets((prev) => {
      const copy = { ...prev };
      delete copy[selectedMonth];
      return copy;
    });
  };


  // TOP CLIENTES ACTIVOS (Con soporte para horas del mes seleccionado o histórico acumulado)
  const topActiveClients = useMemo(() => {
    const clientMap = new Map<string, { id?: string; name: string; hours: number; taskCount: number }>();

    if (hoursScopeMode === 'month') {
      const monthLogs = (timeLogs || []).filter((tl) => tl.date && tl.date.startsWith(selectedMonth));
      
      monthLogs.forEach((tl) => {
        const task = tasks.find((t) => t.id === tl.taskId);
        const clientName = task?.clientName || 'Uhura Group';
        const clientObj = clients.find((c) => c.name.toLowerCase() === clientName.toLowerCase());
        const existing = clientMap.get(clientName) || {
          id: clientObj?.id || task?.clientId,
          name: clientName,
          hours: 0,
          taskCount: 0
        };
        existing.hours += ((tl.durationSeconds ?? (tl as any).seconds) || 0) / 3600;
        clientMap.set(clientName, existing);
      });

      tasks.forEach((t) => {
        const clientName = t.clientName || 'Uhura Group';
        if (clientMap.has(clientName)) {
          const item = clientMap.get(clientName)!;
          item.taskCount += 1;
        }
      });
    }

    if (clientMap.size === 0 || hoursScopeMode === 'lifetime') {
      clientMap.clear();
      tasks.forEach((t) => {
        const clientName = t.clientName || 'Uhura Group';
        const clientObj = clients.find((c) => c.name.toLowerCase() === clientName.toLowerCase());
        const existing = clientMap.get(clientName) || {
          id: clientObj?.id || t.clientId,
          name: clientName,
          hours: 0,
          taskCount: 0
        };
        existing.hours += (t.consumedSeconds || 0) / 3600;
        existing.taskCount += 1;
        clientMap.set(clientName, existing);
      });
    }

    return Array.from(clientMap.values())
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 5);
  }, [tasks, timeLogs, selectedMonth, hoursScopeMode, clients]);

  // PROYECTOS · SEMÁFORO DE CONSUMO (FUENTE ÚNICA DE SALUD OPERATIVA)
  const projectHealthList = useMemo(() => {
    const prjMap = new Map<
      string,
      { id: string; name: string; clientName: string; budgeted: number; consumed: number; overdueCount: number }
    >();

    const todayStr = new Date().toISOString().split('T')[0];

    tasks.forEach((t) => {
      const key = t.projectName || t.projectId || 'Proyecto General';
      const existing = prjMap.get(key) || {
        id: t.projectId || key,
        name: key,
        clientName: t.clientName || 'Cliente Activo',
        budgeted: 0,
        consumed: 0,
        overdueCount: 0
      };
      existing.budgeted += t.budgetedHours || 0;
      existing.consumed += (t.consumedSeconds || 0) / 3600;
      if (t.dueDate && t.dueDate < todayStr && t.status !== 'Done') {
        existing.overdueCount += 1;
      }
      prjMap.set(key, existing);
    });

    return Array.from(prjMap.values()).map((p) => {
      const pct = p.budgeted > 0 ? Math.round((p.consumed / p.budgeted) * 100) : 0;
      let status: 'verde' | 'amarillo' | 'rojo' = 'verde';
      if (pct >= 100) status = 'rojo';
      else if (pct >= 80) status = 'amarillo';
      return { ...p, percent: pct, status };
    });
  }, [tasks]);

  const filteredProjects = useMemo(() => {
    if (trafficFilter === 'todos') return projectHealthList;
    return projectHealthList.filter((p) => p.status === trafficFilter);
  }, [projectHealthList, trafficFilter]);

  const trafficCounts = useMemo(() => {
    const verde = projectHealthList.filter((p) => p.status === 'verde').length;
    const amarillo = projectHealthList.filter((p) => p.status === 'amarillo').length;
    const rojo = projectHealthList.filter((p) => p.status === 'rojo').length;
    return { verde, amarillo, rojo };
  }, [projectHealthList]);

  // Formato de nombre legible para el mes seleccionado
  const selectedMonthReadable = useMemo(() => {
    const found = monthsData.find((m) => m.key === selectedMonth);
    return found ? `${found.label} 2026` : selectedMonth;
  }, [selectedMonth, monthsData]);
  const selectedMonthShort = (monthsData.find((m) => m.key === selectedMonth)?.label || selectedMonth).toLowerCase();
  // Ajustar metas (anual o de un mes): solo quien puede editar Dirección y Finanzas
  const canEditFinanzas = !currentUser || can(currentUser, 'edit', 'direccion-finanzas');

  // Handlers para navegación con feedback visual
  const handleClientClick = (client: { id?: string; name: string }) => {
    if (!onNavigateToView) return;
    if (client.id) {
      onNavigateToView('clientes', client.id);
    } else {
      // Buscar por nombre si no tiene id directo
      const matched = clients.find((c) => c.name.toLowerCase() === client.name.toLowerCase());
      onNavigateToView('clientes', matched?.id || null);
    }
  };

  const handleProjectClick = (prj: { id: string; name: string }) => {
    if (!onNavigateToView) return;
    onNavigateToView('proyectos', prj.id);
  };

  return (
    <div className="space-y-5 sm:space-y-6 animate-in fade-in duration-200">
      {/* 1. HEADER LIMPIO: TÍTULO Y BADGE (Sin descripción larga ni dropdown duplicado) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#f1f5f9]">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-2xl bg-[#501f92]/10 text-[#501f92] flex items-center justify-center font-bold shrink-0">
            <TrendingUp className="w-5 h-5 text-[#501f92]" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0f172a] tracking-tight">
              Dirección y Finanzas
            </h1>
          </div>
        </div>
      </div>

      {/* 2. BLOQUE 1: PANEL COMERCIAL (META ANUAL + TIRA DE MESES + CONTRASTE MES VS YTD) */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-6 shadow-xs space-y-5">
        {/* Cabecera del Bloque: Título y Configuración de Meta Anual */}
        <div data-tour="finanzas-metas" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#f1f5f9]">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-[#501f92]/10 text-[#501f92] shrink-0">
              <Target className="w-5 h-5" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-[#0f172a] tracking-tight">
                  Metas & Cumplimiento Comercial
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#faf8ff] text-[#501f92] border border-[#e9d5ff]">
                  Meta Anual: {formatMillions(annualTargetCOP, { cop: true })}
                </span>
              </div>
              <span className="text-xs text-[#64748b]">
                Meta mensual recalculada automáticamente ({formatMillions(monthlyTargetCOP)}/mes)
              </span>
            </div>
          </div>

          {/* AJUSTE DE META ANUAL */}
          <div className="flex items-center gap-2">
            {isEditingAnnualTarget ? (
              <div className="flex flex-col gap-1 bg-[#f8fafc] p-1.5 rounded-xl border border-[#cbd5e1]">
                <label className="text-[10px] font-semibold text-[#64748b] pl-1" htmlFor="df-meta-anual">Meta anual (pesos COP)</label>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[#64748b] pl-1 font-bold">$</span>
                  <MoneyInput
                    id="df-meta-anual"
                    value={targetInputCOP}
                    onValueChange={(v) => { setTargetInputCOP(v); setConfirmAnnualOutOfRange(false); }}
                    className="w-36 text-xs font-bold text-[#0f172a] bg-white border border-[#e2e8f0] rounded-lg px-2 py-1 outline-hidden focus:border-[#501f92]"
                    placeholder="2.600.000.000"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleSaveAnnualTarget}
                    disabled={!((targetInputCOP ?? 0) > 0)}
                    className="px-2.5 py-1 bg-[#501f92] hover:bg-[#3d1672] text-white text-xs font-bold rounded-lg cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {confirmAnnualOutOfRange ? 'Sí, guardar' : 'Guardar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsEditingAnnualTarget(false); setConfirmAnnualOutOfRange(false); }}
                    className="px-2 py-1 text-[#64748b] hover:text-[#0f172a] text-xs cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                {(targetInputCOP ?? 0) > 0 && (
                  <span className="text-[10px] text-[#64748b] pl-1">= {formatMillions(targetInputCOP ?? 0, { cop: true })} · {formatMillions(Math.round((targetInputCOP ?? 0) / 12))} al mes</span>
                )}
                {confirmAnnualOutOfRange && (
                  <span role="alert" className="text-[10px] font-semibold text-[#b45309] pl-1">
                    Es muy distinta a la meta actual ({formatMillions(annualTargetCOP, { cop: true })}). ¿La guardamos así?
                  </span>
                )}
              </div>
            ) : (!currentUser || can(currentUser, 'edit', 'direccion-finanzas')) && (
              // Ajustar la meta anual: solo quien puede editar Dirección y Finanzas (30 Nov 2026)
              <button
                type="button"
                onClick={() => {
                  setTargetInputCOP(annualTargetCOP);
                  setConfirmAnnualOutOfRange(false);
                  setIsEditingAnnualTarget(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#501f92] bg-[#501f92]/10 hover:bg-[#501f92]/15 rounded-xl transition-colors cursor-pointer"
                title="Ajustar la meta anual de Uhura. El sistema recalcula la meta para cada mes automáticamente."
              >
                <span>Ajustar meta anual</span>
              </button>
            )}
          </div>
        </div>

        {/* TIRA DE 12 MESES HISTÓRICOS (RESPONSIVE: 4 COLS EN MOBILE, 6 EN TABLET, 12 EN DESKTOP) */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs mb-2">
            <span className="font-bold text-[#334155] flex items-center gap-1.5">
              <span>Auditoría Mes a Mes (2026)</span>
              <span className="text-[11px] font-normal text-[#64748b]">· Clic en cualquier mes para consultarlo</span>
            </span>
            <span className="text-[11px] text-[#501f92] font-semibold">
              Meta mensual base: {formatMillions(monthlyTargetCOP)}
            </span>
          </div>

          <div data-tour="finanzas-meses" className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
            {monthsData.map((m) => {
              const isSelected = m.key === selectedMonth;
              const isSuccess = m.status === 'verde';
              const isWarning = m.status === 'amarillo';

              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setSelectedMonth(m.key)}
                  className={`p-2 rounded-xl text-center border transition-all cursor-pointer relative ${
                    isSelected
                      ? 'border-[#501f92] ring-2 ring-[#501f92]/20 bg-[#faf8ff] shadow-xs'
                      : 'border-[#f1f5f9] bg-[#f8fafc] hover:bg-white hover:border-[#cbd5e1]'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1">
                    <span className={`block text-[11px] font-bold ${isSelected ? 'text-[#501f92]' : 'text-[#475569]'}`}>
                      {m.label}
                    </span>
                    {m.current && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#501f92]" title="Mes actual" />
                    )}
                  </div>
                  
                  {m.future ? (
                    <span className="block text-[9px] text-[#94a3b8] font-mono mt-0.5">
                      Proy
                    </span>
                  ) : (
                    <span
                      className={`inline-block text-[9px] font-black px-1 rounded mt-0.5 ${
                        isSuccess
                          ? 'bg-[#d1fae5] text-[#065f46]'
                          : isWarning
                          ? 'bg-[#fef3c7] text-[#92400e]'
                          : 'bg-[#fee2e2] text-[#991b1b]'
                      }`}
                    >
                      {m.pct}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* CONTRASTE: MES SELECCIONADO VS AÑO ACUMULADO (YTD) */}
        <div data-tour="finanzas-mes" className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 pt-1">
          {/* PANEL A: MES SELECCIONADO (7 cols) */}
          <div className="lg:col-span-7 p-4 sm:p-5 rounded-2xl bg-[#faf8ff] border border-[#f0e6ff] flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-bold text-[#501f92] uppercase tracking-wider flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Resultado de {selectedMonthReadable}</span>
                  </span>
                  {selectedMonth === currentKey && (
                    <span className="text-[9px] font-black px-1.5 py-0.2 rounded-full bg-[#501f92] text-white">
                      Mes en curso
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                      effectiveCommercialThisMonthCOP >= selectedMonthTargetCOP
                        ? 'bg-[#d1fae5] text-[#065f46]'
                        : 'bg-[#fee2e2] text-[#991b1b]'
                    }`}
                  >
                    {effectiveCommercialThisMonthCOP >= selectedMonthTargetCOP ? 'Meta Superada' : 'Por Debajo de Meta'}
                  </span>
                </div>
              </div>

              {/* 3 TARJETAS DE RESULTADO */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 my-3">
                {/* 1. Facturado del mes: viene de Alegra y no se edita a mano (como en producción) */}
                <div className="p-3 bg-white rounded-xl border border-[#e9d5ff]/60 relative">
                  <span className="text-[10px] font-semibold text-[#64748b] block">Facturado del mes (Alegra)</span>
                  <div className="text-base sm:text-lg font-black text-[#501f92] tracking-tight mt-0.5">
                    {formatMillions(effectiveCommercialThisMonthCOP)}
                  </div>
                  <span className="text-[9px] text-[#8a4dff] block mt-0.5 truncate">Sincronizado de Alegra</span>
                </div>

                {/* 2. Meta del Mes */}
                <div className="p-3 bg-white rounded-xl border border-[#e9d5ff]/60">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-[#64748b] block">Meta del Mes</span>
                  </div>
                  <div className="text-base sm:text-lg font-black text-[#0f172a] tracking-tight mt-0.5">
                    {formatMillions(selectedMonthTargetCOP)}
                  </div>
                  <span className="text-[9px] text-[#64748b] block mt-0.5 truncate">
                    {isMonthTargetAdjusted ? 'Ajustada a mano' : '1/12 de Meta Anual'}
                  </span>
                </div>

                {/* 3. Diferencia */}
                <div className="p-3 bg-white rounded-xl border border-[#e9d5ff]/60">
                  <span className="text-[10px] font-semibold text-[#64748b] block">Diferencia</span>
                  <div
                    className={`text-base sm:text-lg font-black tracking-tight mt-0.5 ${
                      effectiveCommercialThisMonthCOP >= selectedMonthTargetCOP ? 'text-[#059669]' : 'text-[#dc2626]'
                    }`}
                  >
                    {effectiveCommercialThisMonthCOP >= selectedMonthTargetCOP ? '+' : ''}
                    {formatMillions(effectiveCommercialThisMonthCOP - selectedMonthTargetCOP)}
                  </div>
                  <span className="text-[9px] text-[#64748b] block mt-0.5 truncate">
                    {effectiveCommercialThisMonthCOP >= selectedMonthTargetCOP ? 'Superávit comercial' : 'Faltante para meta'}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-[#334155]">Cumplimiento de {selectedMonthReadable}</span>
                <span className="font-black text-[#501f92]">{targetProgressPercent}%</span>
              </div>
              <div className="w-full h-3 rounded-full bg-[#f1f5f9] overflow-hidden p-0.5">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    targetProgressPercent >= 100
                      ? 'bg-[#10b981]'
                      : targetProgressPercent >= 90
                      ? 'bg-[#501f92]'
                      : 'bg-[#ef4444]'
                  }`}
                  style={{ width: `${Math.min(100, targetProgressPercent)}%` }}
                />
              </div>
              <span className="text-[10px] text-[#64748b] mt-1.5 block">
                Comprende {formatMillions(soldFromNewBusinessCOP)} en New Business ganado + {formatMillions(monthlyActiveFeesCOP)} en base de fees mensuales.
              </span>
              {/* «Ajustar la meta de {mes}» al final del panel, como en producción. En pesos con puntos (§35.14) */}
              {canEditFinanzas && (isEditingMonthTarget ? (
                <div className="mt-3 p-2 rounded-xl bg-white border border-[#e9d5ff]/60 flex flex-wrap items-center gap-1.5">
                  <label htmlFor="df-meta-mes" className="basis-full text-[10px] font-semibold text-[#64748b]">Meta de {selectedMonthShort} (pesos COP)</label>
                  <span className="text-xs text-[#64748b] font-bold">$</span>
                  <MoneyInput
                    id="df-meta-mes"
                    aria-label={`Meta de ${selectedMonthShort} en pesos COP`}
                    value={monthTargetInputCOP}
                    onValueChange={(v) => { setMonthTargetInputCOP(v); setConfirmMonthTargetOutOfRange(false); }}
                    className="w-36 text-xs font-bold text-[#0f172a] bg-[#f8fafc] border border-[#cbd5e1] rounded-lg px-2 py-1 outline-hidden focus:border-[#501f92]"
                    placeholder="216.666.667"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={handleSaveMonthTarget}
                    disabled={!((monthTargetInputCOP ?? 0) > 0)}
                    className="px-2.5 py-1 bg-[#501f92] hover:bg-[#3d1672] text-white text-xs font-bold rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {confirmMonthTargetOutOfRange ? 'Sí, guardar' : 'Guardar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsEditingMonthTarget(false); setConfirmMonthTargetOutOfRange(false); }}
                    className="px-2 py-1 text-[#64748b] hover:text-[#0f172a] text-xs cursor-pointer"
                  >
                    ✕
                  </button>
                  {monthTargetInputCOP !== undefined && (
                    <span className="basis-full text-[10px] text-[#64748b]">= {formatMillions(monthTargetInputCOP, { cop: true })}</span>
                  )}
                  {confirmMonthTargetOutOfRange && (
                    <span role="alert" className="basis-full text-[10px] font-semibold text-[#b45309]">
                      Es muy distinta a la meta base del mes ({formatMillions(monthlyTargetCOP, { cop: true })}). ¿La guardamos así?
                    </span>
                  )}
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setMonthTargetInputCOP(selectedMonthTargetCOP);
                      setConfirmMonthTargetOutOfRange(false);
                      setIsEditingMonthTarget(true);
                    }}
                    className="font-semibold text-[#501f92] hover:underline cursor-pointer"
                  >
                    Ajustar la meta de {selectedMonthShort}
                  </button>
                  {isMonthTargetAdjusted && (
                    <button
                      type="button"
                      onClick={handleResetMonthTarget}
                      className="text-[#501f92] hover:underline flex items-center gap-1 cursor-pointer"
                      title="Volver a 1/12 de la meta anual"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Volver a la meta base</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* PANEL B: AÑO ACUMULADO YTD (5 cols) */}
          <div className="lg:col-span-5 p-4 sm:p-5 rounded-2xl bg-white border border-[#e2e8f0] shadow-2xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-bold text-[#64748b] uppercase tracking-wider flex items-center gap-1.5">
                  <BarChart2 className="w-3.5 h-3.5 text-[#501f92]" />
                  <span>Año Acumulado YTD</span>
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e0e7ff] text-[#3730a3]">
                  {ytdMetrics.elapsedCount} meses transcurridos
                </span>
              </div>

              <div className="space-y-2 my-2">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#f8fafc] border border-[#f1f5f9]">
                  <span className="text-xs text-[#64748b]">Total acumulado facturado:</span>
                  <strong className="text-xs sm:text-sm font-black text-[#0f172a] font-mono">
                    {formatMillions(ytdMetrics.ytdSoldTotal)}
                  </strong>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#f8fafc] border border-[#f1f5f9]">
                  <span className="text-xs text-[#64748b]">Meta esperada a la fecha:</span>
                  <strong className="text-xs sm:text-sm font-bold text-[#64748b] font-mono">
                    {formatMillions(ytdMetrics.ytdTargetExpected)}
                  </strong>
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-semibold text-[#334155]">Cumplimiento YTD a la fecha</span>
                <span className="font-black text-[#10b981]">{ytdMetrics.ytdProgressPercent}%</span>
              </div>
              <div className="w-full h-3 rounded-full bg-[#f1f5f9] overflow-hidden p-0.5">
                <div
                  className="h-full rounded-full bg-[#10b981] transition-all duration-500"
                  style={{ width: `${Math.min(100, ytdMetrics.ytdProgressPercent)}%` }}
                />
              </div>
              <span className="text-[10px] text-[#64748b] mt-1.5 block">
                {ytdMetrics.ytdProgressPercent >= 100
                  ? 'El año va sobrecumpliendo la meta acumulada esperada.'
                  : 'El acumulado anual está dentro del margen de recuperación comercial.'}
              </span>
            </div>
          </div>
        </div>

        {/* ALEGRA: facturado, vendido como indicador, por cobrar y por conciliar (1 Dic 2026, §34.35) */}
        <div data-tour="finanzas-alegra" className="p-3.5 sm:p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <PlugZap className="w-4 h-4 text-[#047857]" />
            <span className="text-xs font-bold text-[#0f172a]">Alegra · el cumplimiento se mide sobre lo facturado</span>
            <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-[#ecfdf5] text-[#047857] uppercase">Conectado</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="p-2.5 rounded-xl bg-white border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">Facturado {selectedMonthReadable}</span><strong className="text-[#0f172a]">{formatMillions(computedCommercialForSelectedMonthCOP)}</strong></div>
            <div className="p-2.5 rounded-xl bg-white border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">Vendido {selectedMonthReadable} (indicador)</span><strong className="text-[#0f172a]">{formatMillions(soldIndicatorThisMonthCOP)}</strong></div>
            <div className="p-2.5 rounded-xl bg-white border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">Por cobrar (con IVA)</span><strong className="text-[#0f172a]">{formatMillions(receivableTotalCOP)}</strong></div>
            <button type="button" onClick={() => onNavigateToView?.('usuarios' as OrbitView)} className="p-2.5 rounded-xl bg-white border border-[#fde68a] text-left cursor-pointer hover:bg-[#fffbeb]" title="Usuarios › Integraciones › Alegra">
              <span className="block text-[10px] text-[#92400e]">Por conciliar</span><strong className="text-[#92400e]">{alegraPending.clients.length + alegraPending.invoices.length}</strong>
            </button>
          </div>
          <p className="text-[10.5px] text-[#94a3b8]">Facturado sin IVA; anuladas no cuentan y las notas crédito restan. Las comisiones se liquidan sobre lo facturado.</p>
        </div>

        {/* MARGEN AGREGADO (§34.33): facturado − costo de las horas registradas. Sin costo por persona. */}
        <div data-tour="finanzas-margen" className="p-3.5 sm:p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2" aria-label="Margen agregado">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#0f172a] flex items-center gap-2 flex-wrap">Margen agregado por proyecto (desde que ECO está en uso)
              {isTrialMonth && <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] uppercase" title="Enero es mes de ensayo de los indicadores de rentabilidad: sirven para ajustar, no para evaluar.">Mes de ensayo</span>}
            </span>
            <span className="text-xs font-bold text-[#0f172a]">Total: {marginTotals.pct === null ? '—' : `${marginTotals.pct} %`}{marginTotals.noCost > 0 && marginTotals.pct !== null ? ' (parcial)' : ''}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[10px] text-[#64748b]">
                  <th className="py-1 pr-2 font-semibold">Proyecto</th>
                  <th className="py-1 pr-2 font-semibold text-right">Facturado</th>
                  <th className="py-1 pr-2 font-semibold text-right">Horas</th>
                  <th className="py-1 font-semibold text-right">Margen</th>
                </tr>
              </thead>
              <tbody>
                {marginRows.map((r) => (
                  <tr key={r.projectId} className="border-t border-[#e2e8f0]">
                    <td className="py-1.5 pr-2 text-[#0f172a]">{r.projectName}</td>
                    <td className="py-1.5 pr-2 text-right font-mono">{formatMillions(r.invoiced)}</td>
                    <td className="py-1.5 pr-2 text-right font-mono">{Math.round(r.hours)} h</td>
                    <td className={`py-1.5 text-right font-bold ${r.marginPct === null ? 'text-[#94a3b8]' : r.marginPct < 25 ? 'text-[#dc2626]' : 'text-[#047857]'}`}>
                      {r.marginPct === null ? 'Sin costos' : `${r.marginPct} %`}{r.marginPct !== null && r.hoursWithoutCost > 0 ? ' (parcial)' : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {marginRows.some((r) => r.exchangeDifference !== 0) && (
            <p className="text-[11px] text-[#475569]" aria-label="Diferencia cambiaria">
              Diferencia cambiaria (aparte del margen): {marginRows.filter((r) => r.exchangeDifference !== 0).map((r) => `${r.projectName} ${r.exchangeDifference > 0 ? '+' : '−'}${formatMillions(Math.abs(r.exchangeDifference))}`).join(' · ')}
            </p>
          )}
          <p className="text-[10.5px] text-[#94a3b8]">
            Margen = facturado sin IVA − costo de las horas registradas. Lo facturado en USD o MXN se valora a la tasa con la que se cotizó; la diferencia frente a la tasa de la factura se muestra aparte. El costo de cada hora sale del salario que Administración registra en la ficha de la persona (÷ 150 h); aquí no se muestra el costo de nadie. «Sin costos»: todavía no hay salarios registrados para quienes trabajaron en el proyecto. «Parcial»: algunas horas aún no tienen costo.
          </p>
        </div>

        {/* ROL COTIZADO VS. ROL EJECUTADO (§35): líderes que cubren tareas de otro rol, por área */}
        <div className="p-3.5 sm:p-4 rounded-2xl bg-[#f8fafc] border border-[#e2e8f0] space-y-2" aria-label="Rol cotizado vs. rol ejecutado">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#0f172a] flex items-center gap-2 flex-wrap">Líderes cubriendo otro rol · por área del rol cotizado
              {isTrialMonth && <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-[#fef3c7] text-[#92400e] uppercase">Mes de ensayo</span>}
            </span>
            <span className="text-[10.5px] text-[#64748b]">Alerta: más de {ROLE_COVERAGE_THRESHOLD_HOURS} h al mes, dos meses seguidos</span>
          </div>
          {coverageAlertRows.map((a) => (
            <p key={a.area} role="alert" className="text-[11px] font-semibold rounded-lg px-2.5 py-1.5 bg-[#fffbeb] border border-[#fde68a] text-[#92400e]">
              ⚠️ {AREA_LABEL[a.area] || a.area}: {a.hours.map((h) => `${Math.round(h)} h`).join(' y ')} en los últimos dos meses. Revisar si se contrata o se apoya con externos.
            </p>
          ))}
          {coverageAreas.length === 0 ? (
            <p className="text-[11px] text-[#64748b]">En estos meses ningún líder registró horas en tareas de otro rol.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[10px] text-[#64748b]">
                    <th className="py-1 pr-2 font-semibold">Área del rol cotizado</th>
                    {coverageMonths.map((m) => <th key={m} className="py-1 pr-2 font-semibold text-right">{['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m.slice(5, 7)) - 1]} {m.slice(2, 4)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {coverageAreas.map((area) => (
                    <tr key={area} className="border-t border-[#e2e8f0]">
                      <td className="py-1.5 pr-2 text-[#0f172a]">{AREA_LABEL[area] || area}</td>
                      {coverageMonths.map((m) => {
                        const cell = coverageCells.find((c) => c.month === m && c.area === area);
                        const over = (cell?.hours || 0) > ROLE_COVERAGE_THRESHOLD_HOURS;
                        return (
                          <td key={m} className={`py-1.5 pr-2 text-right font-mono ${over ? 'text-[#b45309] font-bold' : ''}`}
                            title={cell ? Object.entries(cell.roles).map(([r, h]) => `${r}: ${Math.round(h * 10) / 10} h`).join('\n') : undefined}>
                            {cell ? `${Math.round(cell.hours * 10) / 10} h` : '—'}
                            {cell && canSeeCoverageCost && <span className="block text-[10px] text-[#64748b] font-normal">{cell.cost > 0 ? `${formatMillions(cell.cost)}${cell.hoursWithoutCost > 0 ? ' (parcial)' : ''}` : 'Sin salario registrado'}</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[10.5px] text-[#94a3b8]">
            Horas que los líderes registraron en tareas cotizadas para un rol que no es el suyo ni afín («cubre rol»). Se agrupan por el área del rol cotizado, que es donde faltaría gente.{canSeeCoverageCost ? ' El costo sale del salario de cada líder (÷ 150 h).' : ' El costo lo ven Dirección y Administración.'}
          </p>
        </div>
      </div>

      {/* 3. FILA DE 2 COLUMNAS: TOP CLIENTES (CLICKEABLE) Y PROYECTOS SEMÁFORO (CLICKEABLE) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
        {/* BLOQUE 2: TOP CLIENTES ACTIVOS (5 cols) - CLICKEABLE */}
        <div data-tour="finanzas-clientes" className="lg:col-span-5 bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#f1f5f9] mb-4">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-xl bg-[#10b981]/10 text-[#10b981] shrink-0">
                  <Users className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#0f172a]">Top Clientes Activos</h3>
                  <span className="text-[11px] text-[#64748b]">Clic en cualquier cliente para ver su ficha</span>
                </div>
              </div>

              {/* Selector de Horas: del mes vs acumulado histórico */}
              <div className="flex items-center gap-1 bg-[#f8fafc] p-1 rounded-xl border border-[#e2e8f0]">
                <button
                  type="button"
                  onClick={() => setHoursScopeMode('month')}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    hoursScopeMode === 'month' ? 'bg-white shadow-2xs text-[#501f92]' : 'text-[#64748b]'
                  }`}
                  title="Muestra las horas invertidas por el equipo en el mes seleccionado"
                >
                  En {selectedMonthReadable.split(' ')[0]}
                </button>
                <button
                  type="button"
                  onClick={() => setHoursScopeMode('lifetime')}
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
                    hoursScopeMode === 'lifetime' ? 'bg-white shadow-2xs text-[#501f92]' : 'text-[#64748b]'
                  }`}
                  title="Muestra el histórico acumulado total de horas"
                >
                  Acumulado
                </button>
              </div>
            </div>

            {/* LISTA DE CLIENTES CLICKEABLES */}
            <div className="space-y-2.5">
              {topActiveClients.map((c, idx) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => handleClientClick(c)}
                  className="w-full text-left flex items-center justify-between p-3 rounded-2xl bg-[#f8fafc] hover:bg-[#faf8ff] border border-[#f1f5f9] hover:border-[#8a4dff]/40 hover:shadow-2xs active:scale-[0.99] transition-all cursor-pointer group"
                  title={`Ver ficha completa y proyectos de ${c.name}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-white border border-[#e2e8f0] text-[#64748b] text-[11px] font-black flex items-center justify-center shadow-2xs shrink-0 group-hover:border-[#501f92] group-hover:text-[#501f92]">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#0f172a] truncate group-hover:text-[#501f92] flex items-center gap-1.5">
                        <span className="truncate">{c.name}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#94a3b8] opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <div className="text-[10px] text-[#64748b]">{c.taskCount} tareas ejecutadas</div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <div className="text-sm font-black text-[#501f92] font-mono">
                      {Math.round(c.hours * 10) / 10}h
                    </div>
                    <div className="text-[10px] text-[#64748b]">
                      {hoursScopeMode === 'month' ? `en ${selectedMonthReadable.split(' ')[0]}` : 'totales'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#f1f5f9] mt-4 text-[11px] text-[#64748b] flex items-center justify-between">
            <span>Dedicación concentrada:</span>
            <strong className="text-[#0f172a]">
              {Math.round(topActiveClients.reduce((s, c) => s + c.hours, 0))}h {hoursScopeMode === 'month' ? `en ${selectedMonthReadable.split(' ')[0]}` : 'totales'}
            </strong>
          </div>
        </div>

        {/* BLOQUE 3: PROYECTOS · SEMÁFORO DE CONSUMO (7 cols) - CLICKEABLE */}
        <div data-tour="finanzas-semaforo" className="lg:col-span-7 bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-[#f1f5f9] mb-4">
              <div className="flex items-center gap-2">
                <span className="p-1.5 rounded-xl bg-[#8a4dff]/10 text-[#8a4dff] shrink-0">
                  <Layers className="w-4 h-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-[#0f172a]">Proyectos · Semáforo de Consumo</h3>
                  <span className="text-[11px] text-[#64748b]">Clic en cualquier proyecto para ver sus tareas</span>
                </div>
              </div>

              {/* Filtros Semafóricos */}
              <div className="flex flex-wrap items-center gap-1 bg-[#f8fafc] p-1 rounded-xl border border-[#e2e8f0]">
                <button
                  type="button"
                  onClick={() => setTrafficFilter('todos')}
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    trafficFilter === 'todos' ? 'bg-white shadow-2xs text-[#0f172a]' : 'text-[#64748b]'
                  }`}
                >
                  Todos ({projectHealthList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTrafficFilter('verde')}
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    trafficFilter === 'verde' ? 'bg-white shadow-2xs text-[#059669]' : 'text-[#059669]'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]" />
                  Normal ({trafficCounts.verde})
                </button>
                <button
                  type="button"
                  onClick={() => setTrafficFilter('amarillo')}
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    trafficFilter === 'amarillo' ? 'bg-white shadow-2xs text-[#d97706]' : 'text-[#d97706]'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#f59e0b]" />
                  Alerta ({trafficCounts.amarillo})
                </button>
                <button
                  type="button"
                  onClick={() => setTrafficFilter('rojo')}
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 ${
                    trafficFilter === 'rojo' ? 'bg-white shadow-2xs text-[#dc2626]' : 'text-[#dc2626]'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-[#ef4444]" />
                  Excedido ({trafficCounts.rojo})
                </button>
              </div>
            </div>

            {/* LISTA DE PROYECTOS CLICKEABLES */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredProjects.slice(0, 6).map((prj) => {
                const isOverBudget = prj.status === 'rojo';
                return (
                  <button
                    key={prj.name}
                    type="button"
                    onClick={() => handleProjectClick(prj)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer group active:scale-[0.99] ${
                      isOverBudget
                        ? 'border-[#fecaca] bg-[#fff5f5] hover:border-[#dc2626]'
                        : prj.status === 'amarillo'
                        ? 'border-[#fde68a] bg-[#fffdf5] hover:border-[#d97706]'
                        : 'border-[#f1f5f9] bg-[#f8fafc] hover:border-[#8a4dff]/40 hover:bg-white hover:shadow-2xs'
                    }`}
                    title={`Ver tablero operativo y tareas de ${prj.name}`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-bold text-[#0f172a] truncate group-hover:text-[#501f92] flex items-center gap-1">
                          <span className="truncate">{prj.name}</span>
                          <ExternalLink className="w-3 h-3 text-[#94a3b8] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </div>
                        <div className="text-[10px] text-[#64748b] truncate">{prj.clientName}</div>
                      </div>
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full shrink-0 ${
                          prj.status === 'verde'
                            ? 'bg-[#d1fae5] text-[#065f46]'
                            : prj.status === 'amarillo'
                            ? 'bg-[#fef3c7] text-[#92400e]'
                            : 'bg-[#fee2e2] text-[#991b1b]'
                        }`}
                      >
                        {prj.percent}%
                      </span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[#e2e8f0] overflow-hidden my-2">
                      <div
                        className={`h-full rounded-full ${
                          prj.status === 'verde'
                            ? 'bg-[#10b981]'
                            : prj.status === 'amarillo'
                            ? 'bg-[#f59e0b]'
                            : 'bg-[#ef4444]'
                        }`}
                        style={{ width: `${Math.min(100, prj.percent)}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-[#64748b]">
                      <span>Horas: {Math.round(prj.consumed)}h / {Math.round(prj.budgeted)}h</span>
                      {prj.overdueCount > 0 ? (
                        <span className="text-[#dc2626] font-bold">
                          {prj.overdueCount} vencida{prj.overdueCount !== 1 ? 's' : ''}
                        </span>
                      ) : (
                        <span className="text-[#059669] font-medium">Al día</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-[#f1f5f9] mt-4 flex items-center justify-between text-[11px] text-[#64748b]">
            <span>Control de bolsa operativa:</span>
            <span className="font-bold text-[#0f172a]">
              {trafficCounts.rojo > 0
                ? `${trafficCounts.rojo} proyecto(s) con sobrecosto de bolsa`
                : '100% de proyectos dentro de horas presupuestadas'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
