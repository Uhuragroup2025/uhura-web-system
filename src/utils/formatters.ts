/**
 * Utilidades de formateo para ECO (moneda, números, fechas)
 * Centralizadas para evitar dependencias de módulos financieros retirados.
 */

export function formatCurrency(
  value: number = 0,
  currency: 'COP' | 'USD' = 'COP'
): string {
  const safeValue = typeof value === 'number' && !isNaN(value) ? value : 0;
  if (currency === 'USD') {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 0
    }).format(safeValue);
  }
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(safeValue);
}

// Alias de retrocompatibilidad
export const formatFinancialCurrency = formatCurrency;

/**
 * Cifras de dinero en resúmenes (regla «Cifras de dinero», §35.14, 7 Dic 2026):
 * - Desde un millón se leen en millones, como se habla de ellas: 2.600.000.000 → «2.600 millones»,
 *   216.666.667 → «216,7 millones», −142.811.229 → «−142,8 millones». Máximo un decimal.
 * - Por debajo de un millón, en pesos completos («$810.000»), para que un valor fuera de escala se note.
 * - `cop: true` agrega « COP» (p. ej. la meta anual).
 * El detalle (una factura, un salario, el valor de una cotización) se sigue mostrando en pesos completos.
 */
export function formatMillions(value: number = 0, opts: { cop?: boolean } = {}): string {
  const safe = typeof value === 'number' && !isNaN(value) ? value : 0;
  const abs = Math.round(Math.abs(safe));
  const suffix = opts.cop ? ' COP' : '';
  const sign = safe < 0 && abs > 0 ? '−' : '';
  if (abs < 1_000_000) return `${sign}$${abs.toLocaleString('es-CO')}${suffix}`;
  const millions = (abs / 1_000_000).toLocaleString('es-CO', { maximumFractionDigits: 1 });
  return `${sign}${millions} ${millions === '1' ? 'millón' : 'millones'}${suffix}`;
}

/**
 * ¿El valor se sale de lo esperado? (menos de la mitad o más del doble). Se usa para pedir
 * confirmación antes de guardar una cifra de dinero (§35.14). Sin valor esperado, no avisa.
 */
export function isOutOfExpectedRange(value: number, expected: number | undefined | null): boolean {
  if (!expected || expected <= 0 || !(value > 0)) return false;
  return value < expected / 2 || value > expected * 2;
}

export function formatHours(hours: number = 0): string {
  const safe = typeof hours === 'number' && !isNaN(hours) ? hours : 0;
  return `${safe}h`;
}

/**
 * Tiempo trabajado (§41.9, 23 Dic 2026): se lee en horas y minutos, nunca en decimales de hora.
 * 0,14 h → «8 min» · 1,42 h → «1 h 25 min» · 8 h → «8 h». Con algo de tiempo pero sin llegar al minuto: «menos de 1 min».
 * Es para lo que una persona cargó o le queda. Los totales de proyecto, Matriz y Finanzas siguen en decimales.
 */
export function formatWorkedTime(hours: number = 0): string {
  const safe = typeof hours === 'number' && isFinite(hours) ? Math.max(0, hours) : 0;
  const totalMin = Math.round(safe * 60);
  if (totalMin === 0) return safe > 0 ? 'menos de 1 min' : '0 min';
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m} min`;
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}

const MONTHS_ES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

/**
 * Fecha para mostrar en pantalla: «2026-Ago-15» (año-mes abreviado-día; decisión de Uhura, ronda 2).
 * - Solo formatea fechas reales (ISO «YYYY-MM-DD…»), en día civil, sin corrimientos de zona horaria.
 * - Un texto que no es ISO (datos heredados como «16 Ago 2026») se muestra tal cual.
 * - Sin fecha → «Sin fecha» (o el texto que se indique). Nunca inventa una fecha.
 */
export function formatDate(value?: string | null, empty = 'Sin fecha'): string {
  if (!value) return empty;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) {
    // Datos heredados «2 nov. 2026», «02 Nov 2026» o «16 Ago 2026 a las 14:30» → mismo formato.
    const legacy = /^(\d{1,2})\s+([a-zA-ZáéíóúÁÉÍÓÚ]{3})[a-zA-Z.]*\s+(?:de\s+)?(\d{4})(.*)$/.exec(value.trim());
    const idx = legacy ? MONTHS_ES.findIndex((mo) => mo.toLowerCase() === legacy[2].toLowerCase()) : -1;
    return legacy && idx >= 0 ? `${legacy[3]}-${MONTHS_ES[idx]}-${legacy[1].padStart(2, '0')}${legacy[4]}` : value;
  }
  const month = MONTHS_ES[Number(m[2]) - 1];
  if (!month) return value;
  return `${m[1]}-${month}-${m[3]}`;
}

/** «18 Dic»: para listas cortas donde el año ya se lee arriba (ventana de fechas del proyecto, §52). */
export const formatDayMonth = (iso: string): string => `${Number(iso.slice(8, 10))} ${MONTHS_ES[Number(iso.slice(5, 7)) - 1] || ''}`;

/**
 * Fecha cercana, como se dice hablando (§46): dentro de los próximos 7 días, «el jueves 31»; si no, la fecha de siempre.
 * Es para Mi Día y Mi semana. Las tablas y los reportes siguen con `formatDate`.
 */
export function formatNearDate(iso: string, todayIso: string): string {
  const days = Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${todayIso}T00:00:00Z`)) / 86400000);
  if (!(days >= 0 && days <= 7)) return formatDate(iso);
  const names = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  return `el ${names[new Date(`${iso}T12:00:00`).getDay()]} ${Number(iso.slice(8, 10))}`;
}

/** Reloj del cronómetro: «12:05» y, desde una hora, «1:02:05». */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return `${h > 0 ? `${h}:` : ''}${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** Cómo llamar a alguien en un aviso: su primer nombre, o los dos primeros si hay otra persona que se llama igual. */
export function callName(name: string, everyone: { name: string }[]): string {
  const [first, second] = name.trim().split(/\s+/);
  const repeated = everyone.some((u) => u.name !== name && u.name.trim().split(/\s+/)[0] === first);
  return repeated && second ? `${first} ${second}` : first;
}

/** Rango «2026-Ago-15 → 2026-Dic-31»; si falta un extremo, «Sin fecha» en ese lado. */
export function formatDateRange(from?: string | null, to?: string | null, empty = 'Sin fecha'): string {
  return `${formatDate(from, empty)} → ${formatDate(to, empty)}`;
}
