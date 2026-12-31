/** Saludo de Año Nuevo en Mi Día (§21.1): cuándo sale y si la persona ya lo cerró. */

/** Del 30 de diciembre al 8 de enero: quienes cierran el año y quienes vuelven en la primera semana. */
export function newYearToGreet(d: Date = new Date()): number | null {
  if (d.getMonth() === 11 && d.getDate() >= 30) return d.getFullYear() + 1;
  if (d.getMonth() === 0 && d.getDate() <= 8) return d.getFullYear();
  return null;
}

type Step = 'visto' | 'cerrado';
const key = (year: number, userId: string) => `eco_feliz_${year}_${userId}`;

export function readNewYearStep(year: number, userId: string): Step | null {
  try {
    const v = localStorage.getItem(key(year, userId));
    return v === 'visto' || v === 'cerrado' ? v : null;
  } catch {
    return null;
  }
}

export function saveNewYearStep(year: number, userId: string, step: Step) {
  try {
    localStorage.setItem(key(year, userId), step);
  } catch {
    /* sin almacenamiento: el saludo vuelve a salir al recargar */
  }
}
