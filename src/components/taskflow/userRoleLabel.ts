/**
 * Rol de una persona tal como se muestra en ECO (28 Nov 2026).
 *
 * Una persona, un rol en todas las pantallas: encabezado, Capacidad, tareas, proyectos, Usuarios, La Colonia…
 * Antes cada pantalla leía un campo distinto (cargo, rol oficial o rol profesional) y, como no coincidían,
 * Esmeralda salía «Digital Content Specialist» arriba y «Content Creator» en Capacidad.
 *
 * Regla: el rol oficial del catálogo (el que se cotiza). Si tiene varios, unidos con « / ». Si no tiene rol
 * cotizable (Dirección, Administración), su rol interno. El perfil guarda los tres campos iguales.
 * BACKEND (Indunova): un solo campo de rol para mostrar; ver §34.28.
 */
import type { UserItem } from './types';

type RoleSource = Partial<Pick<UserItem, 'officialRole' | 'officialRoles' | 'professionalRole' | 'professionalRoles' | 'jobTitle' | 'role'>>;

export const userRoleLabel = (u?: RoleSource | null, fallback = ''): string => {
  if (!u) return fallback;
  const many = (u.officialRoles && u.officialRoles.length > 1 ? u.officialRoles : u.professionalRoles && u.professionalRoles.length > 1 ? u.professionalRoles : null);
  if (many) return many.join(' / ');
  // «Member», «Admin» y «Viewer» son el acceso inicial de una persona invitada, no su rol
  const role = ['Member', 'Admin', 'Viewer'].includes(String(u.role)) ? fallback || 'Rol por definir' : u.role;
  return String(u.officialRole || u.professionalRole || u.jobTitle || role || fallback);
};
