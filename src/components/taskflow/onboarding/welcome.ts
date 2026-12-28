import type { UserItem } from '../types';

/**
 * «Bienvenida a ECO» (§36.6, §42.6).
 * Orden al ingresar: cambio de contraseña (si aplica) → Bienvenida → Mi Día → guía (§36).
 *
 * Regla: sale sola la primera vez que la persona entra, si `welcomeCompletedAt` está vacío. No se lanza para todo
 * el equipo: eso fue una sola vez, en el lanzamiento del 18 Dic 2026.
 *
 * Prototipo: lo que cada persona responde se guarda en este navegador para que sobreviva a una recarga.
 * Producción: `users.welcome_completed_at` (más `hobbies`, `personal_dream` y `pet_names`) en el backend.
 */

export type WelcomeAnswers = Pick<UserItem, 'hobbies' | 'personalDream' | 'petNames'>;
type WelcomeProfile = WelcomeAnswers & { welcomeCompletedAt?: string | null };

const profileKey = (userId: string) => `eco_welcome_profile_${userId}`;

function readProfile(userId: string): WelcomeProfile | null {
  try {
    const raw = localStorage.getItem(profileKey(userId));
    return raw ? (JSON.parse(raw) as WelcomeProfile) : null;
  } catch {
    return null;
  }
}

/** Guarda lo que la persona respondió y la fecha en que terminó la bienvenida. */
export function saveWelcomeProfile(userId: string, profile: WelcomeProfile) {
  try {
    localStorage.setItem(profileKey(userId), JSON.stringify(profile));
  } catch {
    /* sin almacenamiento: queda solo en la sesión */
  }
}

/** La persona con lo que respondió en la bienvenida (si lo hizo en este navegador). */
export function withWelcomeProfile<T extends UserItem>(user: T): T {
  const saved = readProfile(user.id);
  return saved ? { ...user, ...saved } : user;
}

export const needsWelcome = (user: UserItem) => !user.welcomeCompletedAt;

const daysSince = (iso: string | null | undefined, now: Date) => (iso ? (now.getTime() - new Date(iso).getTime()) / 86400000 : Infinity);

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
/** Fecha de ingreso como la muestra el prototipo: «28 Dic 2026». En producción es una fecha. */
export const joinedLabel = (d: Date) => `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const joinedIso = (text?: string) => {
  const m = /^(\d{1,2}) ([A-Za-z]{3})[a-z]* (\d{4})$/.exec((text || '').trim());
  const month = m ? MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase()) : -1;
  return m && month >= 0 ? new Date(Number(m[3]), month, Number(m[1])).toISOString() : null;
};

/**
 * «Llegó {persona}» en el Radar del equipo: durante 7 días desde que hizo la bienvenida, si ingresó a Uhura hace menos
 * de 60. Se mira la fecha de ingreso y no la de creación del usuario: el equipo que ya estaba tiene usuarios recientes.
 */
export const isNewArrival = (user: UserItem, now = new Date()) =>
  user.status !== 'Inactive' && daysSince(joinedIso(user.joinedDate), now) <= 60 && daysSince(user.welcomeCompletedAt, now) <= 7;

/**
 * Gustos sugeridos en la pantalla de pasatiempos: palabras cortas con tono Gen Z; el resto lo escribe cada persona.
 * Los deportes (Fútbol, Gym, Tennis) van repartidos, no seguidos. El emoji es solo visual: se guarda el nombre.
 */
export const SUGGESTED_HOBBY_OPTIONS: Array<{ name: string; emoji: string }> = [
  { name: 'K-dramas', emoji: '📺' },
  { name: 'Fútbol', emoji: '⚽' },
  { name: 'Anime', emoji: '🍥' },
  { name: 'Conciertos', emoji: '🎤' },
  { name: 'Gym', emoji: '💪' },
  { name: 'Gaming', emoji: '🎮' },
  { name: 'Viajar', emoji: '✈️' },
  { name: 'Leer', emoji: '📚' },
  { name: 'Tennis', emoji: '🎾' },
  { name: 'Playa', emoji: '🏖️' },
  { name: 'Podcasts', emoji: '🎧' },
  { name: 'Café', emoji: '☕' }
];
export const SUGGESTED_HOBBIES = SUGGESTED_HOBBY_OPTIONS.map((o) => o.name);

const norm = (s: string) => s.trim().toLocaleLowerCase('es-CO');

export const sameHobby = (a: string, b: string) => norm(a) === norm(b);

/** Emoji de un gusto sugerido (también si la persona lo escribe igual, p. ej. «playa»); vacío si no es sugerido. */
export const hobbyEmoji = (hobby: string) => SUGGESTED_HOBBY_OPTIONS.find((o) => sameHobby(o.name, hobby))?.emoji || '';

/**
 * Los gustos se guardan como un solo texto separado por comas (`users.hobbies`).
 * Una coma dentro de paréntesis no separa: «viajar (pulseras, collares)» es un solo gusto.
 */
export function splitHobbies(text: string | undefined): string[] {
  const items: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of text || '') {
    if (ch === '(') depth += 1;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      items.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  items.push(current);
  const out: string[] = [];
  for (const raw of items) {
    const item = raw.trim();
    if (item && !out.some((o) => sameHobby(o, item))) out.push(item);
  }
  return out;
}

export const joinHobbies = (items: string[]) => items.join(', ');

/** ECO reacciona al primer gusto elegido, en la pantalla del propósito. Uhura puede ajustar los textos. */
const HOBBY_REACTIONS: Record<string, string> = {
  'k-dramas': '¿Fan de los K-dramas? 📺 Yo también, sin spoilers.',
  'fútbol': '¿Fútbol? ⚽ Ya tenemos tema para el lunes.',
  anime: '¿Anime? 🍥 Tenemos que hablar de eso.',
  conciertos: '¿Conciertos? 🎤 Avísame del próximo.',
  gym: '¿Gym? 💪 Yo también entreno: cargando horas.',
  gaming: '¿Gaming? 🎮 Respeto total.',
  viajar: '¿Viajar? ✈️ Llévame en la maleta.',
  leer: '¿Leer? 📚 Me caes muy bien.',
  tennis: '¿Tennis? 🎾 Buen saque.',
  playa: '¿Playa? 🏖️ Yo también sueño con vacaciones.',
  podcasts: '¿Podcasts? 🎧 Pásame tu favorito.',
  'café': '¿Café? ☕ Somos dos.'
};

export function ecoReaction(hobby: string | undefined): string | null {
  const h = hobby?.trim();
  if (!h) return null;
  const key = norm(h);
  return HOBBY_REACTIONS[key] || `¿${h}? Me encanta saberlo.`;
}
