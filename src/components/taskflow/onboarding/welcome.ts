import { useEffect, useState } from 'react';
import type { UserItem } from '../types';

/**
 * «Bienvenida a ECO» (§36.6, lanzamiento del 18 Dic 2026).
 * Orden al ingresar: cambio de contraseña (si aplica) → Bienvenida → Mi Día → guía (§36).
 *
 * Regla: la bienvenida sale si `welcomeCompletedAt` está vacío o es anterior a `welcomeLaunchAt`
 * de la organización. El administrador del sistema (system_admin) no la vuelve a ver cuando se
 * lanza para el equipo: solo la ve si nunca la ha hecho.
 *
 * Prototipo: `welcomeLaunchAt` y lo que cada persona responde se guardan en este navegador para
 * que sobrevivan a una recarga. Producción: `org.welcome_launch_at` y `users.welcome_completed_at`
 * (más `hobbies`, `personal_dream` y `pet_names`) en el backend.
 */

export type WelcomeAnswers = Pick<UserItem, 'hobbies' | 'personalDream' | 'petNames'>;
type WelcomeProfile = WelcomeAnswers & { welcomeCompletedAt?: string | null };

const LAUNCH_KEY = 'eco_welcome_launch_at';
const LAUNCH_EVENT = 'eco:welcome-launch';
const profileKey = (userId: string) => `eco_welcome_profile_${userId}`;

export function getWelcomeLaunchAt(): string | null {
  try {
    return localStorage.getItem(LAUNCH_KEY);
  } catch {
    return null;
  }
}

/** «Lanzar bienvenida al equipo»: solo system_admin (la UI lo restringe; en producción, el backend). */
export function launchWelcome(): string {
  const at = new Date().toISOString();
  try {
    localStorage.setItem(LAUNCH_KEY, at);
  } catch {
    /* sin almacenamiento */
  }
  window.dispatchEvent(new CustomEvent(LAUNCH_EVENT));
  return at;
}

/** Fecha del último lanzamiento, siempre al día (también si se lanza desde otra pantalla). */
export function useWelcomeLaunchAt(): string | null {
  const [at, setAt] = useState<string | null>(() => getWelcomeLaunchAt());
  useEffect(() => {
    const on = () => setAt(getWelcomeLaunchAt());
    window.addEventListener(LAUNCH_EVENT, on);
    return () => window.removeEventListener(LAUNCH_EVENT, on);
  }, []);
  return at;
}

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

export function needsWelcome(user: UserItem, launchAt: string | null): boolean {
  if (!user.welcomeCompletedAt) return true;
  if (!launchAt || user.accessLevel === 'system_admin') return false;
  return new Date(user.welcomeCompletedAt).getTime() < new Date(launchAt).getTime();
}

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
