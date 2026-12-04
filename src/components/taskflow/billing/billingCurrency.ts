/**
 * Moneda de cotización y facturación (§35 · propuesta de Ana, 4 Dic 2026).
 *
 * - El precio oficial de cada servicio es en COP: con él se mide la rentabilidad.
 * - Informativo: la moneda en que se factura (COP/MXN/USD), el valor en esa moneda y la tasa con la que
 *   se cotizó (COP por 1 unidad), fija al guardar la cotización.
 * - Cuando llega de Alegra una factura en otra moneda, lo facturado «operativo» se valora a la tasa
 *   cotizada y la diferencia frente a la TRM de la factura se muestra aparte (diferencia cambiaria),
 *   para que no se confunda con el margen operativo.
 */
import type { ServiceCommercialItem } from '../types';

const round = (value: number, decimals: number) => {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
};

/** Valor en la moneda de facturación = COP ÷ tasa. */
export const billingValueFromRate = (copValue: number, rate?: number): number | undefined =>
  rate && rate > 0 && copValue > 0 ? round(copValue / rate, 2) : undefined;

/** Tasa implícita = COP ÷ valor en la otra moneda (cuando Comercial escribe el valor en MXN/USD). */
export const rateFromBillingValue = (copValue: number, billingValue?: number): number | undefined =>
  billingValue && billingValue > 0 && copValue > 0 ? round(copValue / billingValue, 4) : undefined;

/**
 * Al guardar una versión de la cotización: la tasa queda fija con su fecha. Si la tasa no cambió frente a la
 * versión anterior, se conserva la fecha original; si cambió (o es nueva), se fija ahora.
 */
export function fixQuoteRates(
  items: ServiceCommercialItem[],
  previous: ServiceCommercialItem[] | undefined,
  nowIso: string
): ServiceCommercialItem[] {
  return items.map((item) => {
    if (!item.billingCurrency || item.billingCurrency === 'COP') {
      return { ...item, billingCurrency: 'COP', billingValue: undefined, quoteExchangeRate: undefined, quoteExchangeRateFixedAt: undefined };
    }
    const prev = previous?.find((p) => p.serviceId === item.serviceId);
    const unchanged = prev && prev.billingCurrency === item.billingCurrency && prev.quoteExchangeRate === item.quoteExchangeRate && prev.quoteExchangeRateFixedAt;
    return { ...item, quoteExchangeRateFixedAt: unchanged ? prev!.quoteExchangeRateFixedAt : nowIso };
  });
}

/** Errores de validación de la moneda de facturación (se suman a validateCommercialStructure). */
export function billingCurrencyErrors(items: ServiceCommercialItem[], services: { id: string; name: string }[]): string[] {
  return services.flatMap((s) => {
    const item = items.find((ci) => ci.serviceId === s.id);
    if (!item || !item.billingCurrency || item.billingCurrency === 'COP') return [];
    return item.quoteExchangeRate && item.quoteExchangeRate > 0 ? [] : [`Falta la tasa con la que se cotizó en ${item.billingCurrency} para "${s.name}".`];
  });
}

/**
 * Factura en otra moneda frente a la tasa cotizada del proyecto.
 * - operativo: monto en la otra moneda × tasa cotizada (lo que entra al margen).
 * - diferencia: monto × (TRM de la factura − tasa cotizada). Positiva = ganancia cambiaria.
 * Sin tasa cotizada (o factura en COP), todo es operativo y la diferencia es 0.
 */
export function splitExchangeDifference(
  amountInCurrency: number,
  invoiceRate: number | undefined,
  quotedRate: number | undefined
): { operationalCOP: number; differenceCOP: number } {
  const invoiceCOP = invoiceRate && invoiceRate > 0 ? amountInCurrency * invoiceRate : amountInCurrency;
  if (!quotedRate || quotedRate <= 0 || !invoiceRate || invoiceRate <= 0) return { operationalCOP: round(invoiceCOP, 0), differenceCOP: 0 };
  const operationalCOP = amountInCurrency * quotedRate;
  return { operationalCOP: round(operationalCOP, 0), differenceCOP: round(invoiceCOP - operationalCOP, 0) };
}
