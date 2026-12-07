/**
 * Compensación en la ficha de la persona (30 Nov 2026, §34.33).
 * La ven y la editan solo quienes tienen el permiso aparte `canViewCompensation` (Dirección y Administración).
 * Ser administrador del sistema no lo da. Salario base por vigencia + tipo de contrato → costo empresa y costo hora.
 *   Costo empresa = salario × (1 + factor prestacional del tipo).
 *   Costo hora = costo empresa ÷ 150 h productivas (85 % de 176 h).
 * En el prototipo no hay salarios cargados: se registran desde aquí.
 */
import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { MoneyInput } from '../ui/MoneyInput';
import type { UserItem, UserCompensationHistoryEntry } from '../types';
import { CONTRACT_TYPE_LABEL, DEFAULT_BENEFIT_FACTOR, COST_PRODUCTIVE_HOURS_PER_MONTH, hourlyCostFromMonthly, type ContractType } from '../costRules';

const money = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

interface Props {
  user: UserItem;
  viewer?: UserItem | null;
  onUpdateUser?: (u: UserItem) => void;
}

export const CompensationCard: React.FC<Props> = ({ user, viewer, onUpdateUser }) => {
  const [salary, setSalary] = useState('');
  const [type, setType] = useState<ContractType>('nomina_colombia');
  const [from, setFrom] = useState(() => new Date().toISOString().slice(0, 10));
  if (!viewer?.canViewCompensation) return null;

  const history = [...(user.compensationHistory || [])].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const current = history.find((h) => !h.effectiveTo) || history[0];
  const factorOf = (t?: ContractType) => (t ? DEFAULT_BENEFIT_FACTOR[t] : null);
  const costOf = (h: UserCompensationHistoryEntry) => h.baseSalaryCop * (1 + (h.benefitFactor || 0));
  const draftFactor = factorOf(type);

  const save = () => {
    const value = Number(salary);
    if (!onUpdateUser || !(value > 0) || draftFactor === null) return;
    const closed = (user.compensationHistory || []).map((h) => (h.effectiveTo ? h : { ...h, effectiveTo: from }));
    onUpdateUser({
      ...user,
      compensationHistory: [
        ...closed,
        {
          id: `comp-${Date.now()}`,
          userId: user.id,
          effectiveFrom: from,
          effectiveTo: null,
          baseSalaryCop: value,
          benefitFactor: draftFactor,
          contractType: type,
          changeReason: history.length ? 'Ajuste' : 'Ingreso inicial',
          approvedByUserId: viewer.id
        }
      ]
    });
    setSalary('');
  };

  return (
    <section className="bg-white rounded-2xl border border-[#e2e8f0] p-5 space-y-3" aria-label="Compensación">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-bold text-[#0f172a] flex items-center gap-1.5"><Lock className="w-4 h-4 text-[#501f92]" /> Compensación</h2>
        <span className="text-[11px] text-[#64748b]">Solo Dirección y Administración (permiso aparte)</span>
      </div>
      {current ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">Salario base</span><strong>{money(current.baseSalaryCop)}</strong></div>
          <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">{current.contractType ? CONTRACT_TYPE_LABEL[current.contractType] : 'Tipo'}</span><strong>Factor {Math.round((current.benefitFactor || 0) * 100)} %</strong></div>
          <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">Costo empresa al mes</span><strong>{money(costOf(current))}</strong></div>
          <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]"><span className="block text-[10px] text-[#64748b]">Costo hora (÷ {COST_PRODUCTIVE_HOURS_PER_MONTH} h)</span><strong>{money(hourlyCostFromMonthly(costOf(current)))}</strong></div>
        </div>
      ) : (
        <p className="text-xs text-[#94a3b8]">Sin salario registrado.</p>
      )}
      {onUpdateUser && (
        <div className="flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-1">Salario base (COP)
            {/* Pesos con los puntos que se ponen solos (§35.14) */}
            <MoneyInput value={salary ? Number(salary) : undefined} onValueChange={(v) => setSalary(v === undefined ? '' : String(v))} placeholder="3.500.000" className="h-8 px-2 rounded-lg border border-[#cbd5e1] w-36" />
          </label>
          <label className="flex flex-col gap-1">Tipo
            <select value={type} onChange={(e) => setType(e.target.value as ContractType)} className="h-8 px-2 rounded-lg border border-[#cbd5e1]">
              {(Object.keys(CONTRACT_TYPE_LABEL) as ContractType[]).map((t) => (
                <option key={t} value={t}>{CONTRACT_TYPE_LABEL[t]}{factorOf(t) === null ? ' (factor por confirmar)' : ` · ${Math.round((factorOf(t) || 0) * 100)} %`}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">Vigente desde
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 px-2 rounded-lg border border-[#cbd5e1]" />
          </label>
          <button type="button" onClick={save} disabled={!(Number(salary) > 0) || draftFactor === null} className="h-8 px-3 rounded-lg bg-[#501f92] text-white font-semibold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">Registrar</button>
          {draftFactor === null && <span className="text-[11px] text-[#b45309]">Falta el factor de prestación de servicios (Administración).</span>}
        </div>
      )}
      {history.length > 1 && (
        <ul className="text-[11px] text-[#64748b] space-y-0.5">
          {history.map((h) => (
            <li key={h.id}>{h.effectiveFrom}{h.effectiveTo ? ` → ${h.effectiveTo}` : ' → vigente'} · {money(h.baseSalaryCop)} · {h.contractType ? CONTRACT_TYPE_LABEL[h.contractType] : ''}</li>
          ))}
        </ul>
      )}
    </section>
  );
};
