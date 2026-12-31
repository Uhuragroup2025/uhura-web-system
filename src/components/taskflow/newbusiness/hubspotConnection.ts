import { useSyncExternalStore } from 'react';

/**
 * ¿ECO tiene HubSpot conectado? (prototipo)
 *
 * En producción sale de la integración: hay credencial válida de la app privada de HubSpot.
 * En el prototipo se cambia desde el Simulador QA para probar los dos flujos:
 *  - Conectado: primero «Crear negocios en HubSpot»; «Marcar como ganada» solo después de crearlos.
 *  - No conectado (si falla la credencial): solo «Marcar como ganada» (modo manual, §12.4).
 * Por defecto, conectado, como producción.
 */
const STORAGE_KEY = 'eco:hubspot-connected';
const EVENT = 'eco:hubspot-connection';

// Producción ya tiene HubSpot conectado (4 Dic 2026): el prototipo arranca conectado.
// Si se apaga en el Simulador QA, dura mientras la pestaña esté abierta: así nadie se queda sin ver la etapa (30 Dic 2026).
const read = (): boolean => {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
};

export function setHubSpotConnected(connected: boolean) {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, String(connected));
  } catch {
    /* sin almacenamiento: el cambio dura hasta recargar */
  }
  current = connected;
  window.dispatchEvent(new Event(EVENT));
}

let current = typeof window !== 'undefined' ? read() : true;

const subscribe = (onChange: () => void) => {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
};

export function useHubSpotConnected(): boolean {
  return useSyncExternalStore(subscribe, () => current, () => true);
}
