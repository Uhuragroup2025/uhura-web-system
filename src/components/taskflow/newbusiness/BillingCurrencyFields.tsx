import React from 'react';
import type { BillingCurrency, ServiceCommercialItem } from '../types';
import { billingValueFromRate, rateFromBillingValue } from '../billing/billingCurrency';

/**
 * Moneda de facturación de un servicio (§35, propuesta de Ana · 4 Dic 2026).
 * El precio oficial es siempre en COP: con él se mide la rentabilidad. Estos campos son informativos:
 * en qué moneda se factura, el valor en esa moneda y la tasa con la que se cotizó (queda fija al guardar).
 */
export function BillingCurrencyFields({
  item,
  copValue,
  unitLabel,
  disabled,
  showErrors,
  onChange
}: {
  item: ServiceCommercialItem;
  /** Valor oficial en COP en la misma unidad que el campo de arriba (total o mensual). */
  copValue: number;
  unitLabel: 'total' | 'mensual';
  disabled?: boolean;
  showErrors?: boolean;
  onChange: (patch: Partial<ServiceCommercialItem>) => void;
}) {
  const currency: BillingCurrency = item.billingCurrency || 'COP';
  const rate = item.quoteExchangeRate;
  const missingRate = currency !== 'COP' && !(rate && rate > 0);

  // Dos piezas para la fila del servicio (5 Dic 2026): el selector estrecho va al lado del valor y,
  // solo con MXN/USD, la tasa y el valor en esa moneda van debajo ocupando toda la fila (md:col-span-2).
  return (
    <>
    <div className="space-y-1 min-w-0" role="group" aria-label={`Facturación de ${item.serviceName}`}>
      <label htmlFor={`billing-${item.serviceId}`} className="font-semibold text-[#475569] block text-xs">Se factura en</label>
      <select
        id={`billing-${item.serviceId}`}
        aria-label={`Moneda de facturación de ${item.serviceName}`}
        disabled={disabled}
        value={currency}
        onChange={(event) => {
          const next = event.target.value as BillingCurrency;
          if (next === 'COP') onChange({ billingCurrency: 'COP', billingValue: undefined, quoteExchangeRate: undefined, quoteExchangeRateFixedAt: undefined });
          else onChange({ billingCurrency: next, billingValue: billingValueFromRate(copValue, item.quoteExchangeRate) });
        }}
        className="w-full p-2.5 rounded-xl border border-[#cbd5e1] bg-white text-sm font-bold text-[#501f92] focus:ring-2 focus:ring-[#501f92] disabled:opacity-70 cursor-pointer"
      >
        <option value="COP">COP</option>
        <option value="MXN">MXN</option>
        <option value="USD">USD</option>
      </select>
    </div>
      {currency !== 'COP' && (
        <div className="md:col-span-2 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-semibold text-[#475569] block">Tasa de la cotización (COP por 1 {currency}) <span className="text-red-500">*</span></span>
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={disabled}
              aria-label={`Tasa de la cotización de ${item.serviceName}`}
              value={rate ?? ''}
              onChange={(event) => {
                const nextRate = event.target.value === '' ? undefined : Number(event.target.value);
                onChange({ quoteExchangeRate: nextRate, billingValue: billingValueFromRate(copValue, nextRate) });
              }}
              className={`w-full p-2 rounded-lg border bg-white font-bold ${showErrors && missingRate ? 'border-[#dc2626] ring-1 ring-[#fecaca]' : 'border-[#cbd5e1]'}`}
            />
          </label>
          <label className="space-y-1 block">
            <span className="font-semibold text-[#475569] block">Valor {unitLabel} en {currency}</span>
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={disabled}
              aria-label={`Valor en ${currency} de ${item.serviceName}`}
              value={item.billingValue ?? ''}
              onChange={(event) => {
                const nextValue = event.target.value === '' ? undefined : Number(event.target.value);
                onChange({ billingValue: nextValue, quoteExchangeRate: rateFromBillingValue(copValue, nextValue) ?? item.quoteExchangeRate });
              }}
              className="w-full p-2 rounded-lg border border-[#cbd5e1] bg-white font-bold"
            />
          </label>
          <p className="sm:col-span-2 text-[11px] text-[#64748b]">
            Informativo. La rentabilidad se mide con el valor en COP. La tasa queda fija al guardar la cotización: cuando llegue la factura de Alegra, la diferencia cambiaria sale aparte y no se mezcla con el margen.
            {item.quoteExchangeRateFixedAt && <> Tasa fijada el {new Date(item.quoteExchangeRateFixedAt).toLocaleDateString('es-CO')}.</>}
          </p>
          {showErrors && missingRate && <p role="alert" className="sm:col-span-2 text-[11px] font-semibold text-[#dc2626]">Falta la tasa con la que se cotizó en {currency}.</p>}
        </div>
      )}
    </>
  );
}
