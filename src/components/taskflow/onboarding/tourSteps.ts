import type { OrbitAccessLevel } from '../types';

/**
 * Guía de bienvenida (§36, 11 Dic 2026).
 * La primera vez que alguien entra a ECO, la mascota ECO le muestra las partes reales de la pantalla.
 * Es corta (7 pasos, QA de diseño 12 Dic 2026): Mi Día y Tareas. Cada módulo tiene su propia guía (§36.7).
 * La inducción queda completa cuando la persona termina esta guía y la de cada módulo al que tiene acceso
 * (§36.9, decisión de Uhura del 14 Dic 2026). Saltarla no bloquea nada.
 */
export interface TourStep {
  id: string;
  /** Valor de `data-tour` del elemento a resaltar en escritorio. Sin target: burbuja centrada. */
  target?: string;
  /** Alternativa en móvil (barra inferior), cuando el target de escritorio no está visible. */
  mobileTarget?: string;
  title: string;
  body: string;
}

const firstName = (name?: string) => (name || '').trim().split(/\s+/)[0] || '';

export function buildTourSteps(
  user: { name?: string; accessLevel?: OrbitAccessLevel },
  canModule?: (module: string) => boolean
): TourStep[] {
  const hello = firstName(user.name);

  const steps: TourStep[] = [
    {
      id: 'bienvenida',
      title: hello ? `¡Hola, ${hello}! Soy ECO` : '¡Hola! Soy ECO',
      body: 'Te muestro ECO en un minuto. Puedes saltar la guía cuando quieras y retomarla desde tu foto, arriba a la derecha.'
    },
    {
      id: 'mi-dia',
      target: 'nav-mi-dia',
      mobileTarget: 'm-mi-dia',
      title: 'Mi Día',
      body: 'Aquí empieza tu día. Todo lo tuyo, en orden: lo urgente, lo de hoy y cómo vas.'
    },
    {
      id: 'atencion',
      target: 'midia-atencion',
      title: '¿Qué requiere mi atención?',
      body: 'Lo que no puede esperar: insumos que frenan una entrega, tareas vencidas o que no te caben. Cada tarjeta trae el botón para resolverlo.'
    },
    {
      id: 'hoy',
      target: 'midia-hoy',
      title: '¿Qué tengo que hacer hoy?',
      body: 'Tus tareas con fecha de hoy. Dale «Iniciar» y el timer cuenta el tiempo por ti.'
    },
    {
      id: 'como-voy',
      target: 'midia-como-voy',
      title: '¿Cómo voy?',
      body: 'Carga tus horas y, al terminar, dale «Cerrar mi día». La meta es registrar al menos el 80 % de tu jornada. Arriba, en «HOY», siempre ves cuántas llevas.'
    },
    {
      id: 'tareas',
      target: 'nav-tareas',
      mobileTarget: 'm-tareas',
      title: 'Tareas',
      body: 'Todas tus tareas, no solo las de hoy. Desde la tarea entregas tu trabajo o lo apruebas si te toca revisar.'
    }
  ];

  steps.push({
    id: 'listo',
    target: 'perfil',
    title: '¡Listo, ya conoces Mi Día!',
    body: inductionClosingBody(canModule ? requiredGuides(canModule).length - 1 : 0)
  });

  return steps;
}

/** Último paso de la guía de Mi Día: cuántas guías de módulo le faltan para completar la inducción (§36.9). */
function inductionClosingBody(modules: number): string {
  if (modules <= 0) return 'Tu inducción queda completa. Para repasar, la guía está en tu foto, arriba a la derecha.';
  const cuantos = modules === 1 ? 'el otro módulo que tienes' : `los otros ${modules} módulos que tienes`;
  return `La primera vez que entres a ${cuantos}, te muestro cómo funciona, igual que aquí. Tu inducción queda completa cuando termines todas las guías. En tu foto ves cuáles te faltan.`;
}

/** Saltar la guía se recuerda por persona en este navegador (preferencia de interfaz, no dato de negocio). */
export const tourSkippedKey = (userId: string) => `orbit_tour_skipped_${userId}`;

// ── Guías por módulo (§36.7, 12 Dic 2026) ──
/**
 * Cada módulo tiene su propia guía, con el mismo detalle que la de Mi Día: la primera vez que la
 * persona entra al módulo, ECO le muestra sus partes reales. Los pasos cuyo elemento no está en
 * pantalla (por nivel de acceso o porque la lista está vacía) se saltan solos.
 */
export interface ModuleGuide {
  /** Nombre del módulo, como en el menú. */
  name: string;
  steps: TourStep[];
}

const MODULE_GUIDES = {
  proyectos: {
    name: 'Proyectos',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Proyectos',
        body: 'Aquí están los proyectos en los que participas (o los de tu equipo, si lideras): cómo van, cuántas horas llevan y qué falta por entregar.'
      },
      {
        id: 'filtros',
        target: 'proyectos-filtros',
        title: 'Buscar y filtrar',
        body: 'Busca por proyecto, cliente o marca. Filtra por estado, por tipo (fee mensual, proyecto único o interno) o por cliente. «En riesgo / atención» deja solo los que necesitan una mirada.'
      },
      {
        id: 'nuevo',
        target: 'proyectos-nuevo',
        title: 'Nuevo proyecto',
        body: 'Abre el formulario para crear un proyecto. Lo ven líderes, Comercial y el administrador del sistema.'
      },
      {
        id: 'lista',
        target: 'proyectos-lista',
        title: 'Cada tarjeta es un proyecto',
        body: 'Tipo, estado, cliente y horas consumidas contra las vendidas. La barra se pone ámbar sobre el 85 % y roja si pasa del 100 %. Toca la tarjeta para ver entregables y tareas.'
      }
    ]
  },
  tareas: {
    name: 'Tareas',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Tareas',
        body: 'Todas tus tareas en un solo lugar, no solo las de hoy. Desde aquí corres el timer, cargas horas y entregas o apruebas trabajo.'
      },
      {
        id: 'modo',
        target: 'tareas-modo',
        title: 'Mis tareas, Siguiendo y Equipo',
        body: '«Mis tareas» son las que tienes a cargo o te toca revisar. «Siguiendo», las que sigues para estar al tanto. «Equipo» aparece si lideras proyectos: ahí ves las tareas de tu gente.'
      },
      {
        id: 'nueva',
        target: 'tareas-nueva',
        title: 'Nueva tarea',
        body: 'Crea una tarea dentro de un proyecto y asígnala.'
      },
      {
        id: 'buscar',
        target: 'tareas-buscar',
        title: 'Buscar',
        body: 'Encuentra una tarea por su nombre, el cliente o el proyecto.'
      },
      {
        id: 'estados',
        target: 'tareas-estados',
        title: 'Estados y proyecto',
        body: 'Filtra por Activas, En revisión o Completadas, y por proyecto. Las completadas hace más de 7 días solo salen en «Completadas».'
      },
      {
        id: 'lista',
        target: 'tareas-lista',
        title: 'Tu lista, en orden',
        body: 'Primero lo vencido, luego lo urgente de hoy y mañana. En cada fila inicias, pausas o detienes el timer, ves tus horas y abres el detalle para entregar o aprobar.'
      }
    ]
  },
  capacidad: {
    name: 'Capacidad',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Capacidad',
        body: 'Cuántas horas tienes (o tiene el equipo) y cuántas ya están comprometidas, para planear sin sobrecargar a nadie. Planeamos al 80 % de la jornada.'
      },
      {
        id: 'controles',
        target: 'capacidad-controles',
        title: 'Qué estás mirando',
        body: 'Cambia entre «Mi Capacidad» y «Organización» (si lideras o diriges), y entre Hoy, Semana y Mes. Con las flechas ves las semanas siguientes, para saber quién tiene espacio antes de asignar.'
      },
      {
        id: 'kpis',
        target: 'capacidad-kpis',
        title: 'Los números clave',
        body: 'Horas asignadas contra las disponibles, lo que todavía se puede planear y cuánto llevas registrado frente a la meta del 80 % de la jornada.'
      },
      {
        id: 'detalle',
        target: 'capacidad-detalle',
        title: 'La carga en detalle',
        body: 'En «Mi Capacidad», lo planeado contra lo hecho de cada día: toca un día para ver sus tareas y tiempos. En «Organización», una tarjeta por persona para ver quién está sobrecargado o tiene espacio.'
      },
      {
        id: 'proyectos',
        target: 'capacidad-proyectos',
        title: 'Dónde se va tu tiempo',
        body: 'Cómo se reparten tus horas planeadas entre proyectos y clientes.'
      },
      {
        id: 'sin-asignar',
        target: 'capacidad-sin-asignar',
        title: 'Horas sin asignar',
        body: 'Trabajo vendido en tareas abiertas que todavía no tiene responsable, agrupado por rol. No le suma carga a nadie hasta que se asigna.'
      }
    ]
  },
  finanzas: {
    name: 'Dirección y Finanzas',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Dirección y Finanzas',
        body: 'La foto del negocio: la meta del año, lo facturado mes a mes (viene de Alegra) y la rentabilidad por proyecto.'
      },
      {
        id: 'metas',
        target: 'finanzas-metas',
        title: 'La meta del año',
        body: 'La meta de ventas del año. La de cada mes sale sola (la anual ÷ 12) y se puede ajustar mes a mes.'
      },
      {
        id: 'meses',
        target: 'finanzas-meses',
        title: 'Mes a mes',
        body: 'Cada mes con su cumplimiento en verde, ámbar o rojo. Toca un mes para ver su detalle.'
      },
      {
        id: 'mes',
        target: 'finanzas-mes',
        title: 'El mes y el año',
        body: 'Lo facturado del mes contra su meta y la diferencia. A la derecha, el acumulado del año.'
      },
      {
        id: 'alegra',
        target: 'finanzas-alegra',
        title: 'Alegra',
        body: 'El cumplimiento se mide sobre lo facturado en Alegra. Aquí ves facturado, vendido, por cobrar y por conciliar.'
      },
      {
        id: 'margen',
        target: 'finanzas-margen',
        title: 'Margen por proyecto',
        body: 'Lo facturado sin IVA menos el costo de las horas registradas. Nunca muestra el costo de una persona.'
      },
      {
        id: 'clientes',
        target: 'finanzas-clientes',
        title: 'Clientes más activos',
        body: 'Los clientes con más horas, del mes o acumulado. Toca uno para abrir su ficha.'
      },
      {
        id: 'semaforo',
        target: 'finanzas-semaforo',
        title: 'Semáforo de consumo',
        body: 'Horas usadas contra las vendidas en cada proyecto: normal, alerta desde el 80 % y excedido desde el 100 %.'
      }
    ]
  },
  usuarios: {
    name: 'Equipo & Accesos',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Equipo & Accesos',
        body: 'Quién está en ECO, con qué nivel de acceso y quién tiene la inducción pendiente.'
      },
      {
        id: 'resumen',
        target: 'usuarios-resumen',
        title: 'El equipo en cifras',
        body: 'Cuántos colaboradores hay, cuántos están activos, cuántos administran y cuántos están invitados.'
      },
      {
        id: 'pestanas',
        target: 'usuarios-pestanas',
        title: 'Directorio, Matriz e Integraciones',
        body: 'El directorio de personas, lo que puede hacer cada nivel de acceso y, para administración del sistema, las conexiones con Alegra y Google Calendar.'
      },
      {
        id: 'invitar',
        target: 'usuarios-invitar',
        title: 'Invitar colaborador',
        body: 'Invita a alguien nuevo a ECO con su nivel de acceso.'
      },
      {
        id: 'filtros',
        target: 'usuarios-filtros',
        title: 'Buscar y filtrar',
        body: 'Busca por nombre, correo, cargo o rol, y filtra por nivel, estado o inducción pendiente.'
      },
      {
        id: 'tabla',
        target: 'usuarios-tabla',
        title: 'El directorio',
        body: 'Una fila por persona con su nivel, estado, inducción y líder directo. Toca una fila para abrir su perfil.'
      }
    ]
  },
  licencias: {
    name: 'Licencias',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Licencias',
        body: 'Las licencias y suscripciones de software que usa Uhura. Son costo directo de operación.'
      },
      {
        id: 'encabezado',
        target: 'licencias-nuevo',
        title: 'Nueva licencia',
        body: 'Registra una suscripción. Su costo mensual se reparte entre los proyectos activos que la usan.'
      },
      {
        id: 'buscar',
        target: 'licencias-buscar',
        title: 'Buscar',
        body: 'Por aplicación, plan o área.'
      },
      {
        id: 'tabla',
        target: 'licencias-tabla',
        title: 'Las licencias',
        body: 'Cupos usados, frecuencia, costo mensual y renovación. Las que se renuevan en menos de 15 días salen en ámbar.'
      }
    ]
  },
  hardware: {
    name: 'Hardware',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Hardware',
        body: 'Los equipos físicos de Uhura (laptops, cámaras…). Su depreciación es costo directo de operación.'
      },
      {
        id: 'encabezado',
        target: 'hardware-nuevo',
        title: 'Nuevo equipo',
        body: 'Registra un equipo con su valor de compra. Su depreciación se carga a los servicios y proyectos que lo usan.'
      },
      {
        id: 'buscar',
        target: 'hardware-buscar',
        title: 'Buscar',
        body: 'Por nombre, tipo, marca, serial o colaborador.'
      },
      {
        id: 'tabla',
        target: 'hardware-tabla',
        title: 'Los equipos',
        body: 'A quién está asignado (o «Compartido»), valor de compra, depreciación del mes, garantía y estado. Las garantías vencidas salen en rojo.'
      }
    ]
  },
  'new-business': {
    name: 'New Business',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona New Business',
        body: 'Aquí un negocio pasa de HubSpot a proyecto: Comercial lo trae, los líderes arman el alcance, se cotiza y, cuando se gana, se vuelve proyecto.'
      },
      {
        id: 'nuevo',
        target: 'nb-nuevo',
        title: 'Nuevo negocio',
        body: 'Busca la empresa en HubSpot y trae el negocio. Si no aparece, «Crear sin HubSpot» lo crea a mano.'
      },
      {
        id: 'pipeline',
        target: 'nb-pipeline',
        title: 'Cómo va el embudo',
        body: 'Cuántos negocios hay por dimensionar, en scoping, esperando respuesta del cliente y ganados. El alcance se entrega en unas 36 horas hábiles.'
      },
      {
        id: 'filtros',
        target: 'nb-filtros',
        title: 'Buscar y filtrar',
        body: 'Busca por empresa, propuesta o contacto. Elige entre Todas, En Scoping o Ganadas, y míralos en tabla o en tarjetas.'
      },
      {
        id: 'lista',
        target: 'nb-lista',
        title: 'Los negocios',
        body: 'Cada negocio con su estado, el tiempo que queda para el alcance y la próxima acción. Ábrelo para trabajar el alcance y la cotización.'
      }
    ]
  },
  clientes: {
    name: 'Clientes',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Clientes',
        body: 'La ficha de cada cliente: contactos, razones sociales, marcas, proyectos y cómo va la cuenta.'
      },
      {
        id: 'resumen',
        target: 'clientes-resumen',
        title: 'La cartera en cifras',
        body: 'Cuántas cuentas hay, cuántas activas o pausadas, cuántos proyectos y cuántas cuentas están en riesgo.'
      },
      {
        id: 'nueva',
        target: 'clientes-nueva',
        title: 'Nueva cuenta',
        body: 'Crea un cliente nuevo con sus datos de contacto.'
      },
      {
        id: 'filtros',
        target: 'clientes-filtros',
        title: 'Buscar y filtrar',
        body: 'Busca por cliente, NIT, marca o contacto, y filtra por estado o por la salud de la cuenta.'
      },
      {
        id: 'lista',
        target: 'clientes-lista',
        title: 'Las cuentas',
        body: 'Una tarjeta por cliente con su estado, salud, contacto principal, proyectos y marcas. Tócala para abrir su ficha.'
      }
    ]
  },
  'plantillas-producto': {
    name: 'Servicios',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona Servicios',
        body: 'El catálogo de servicios de Uhura: plantillas con entregables, tareas y horas por rol, que sirven de base para cotizar.'
      },
      {
        id: 'ayuda',
        target: 'servicios-ayuda',
        title: '¿Cómo funciona?',
        body: 'Explica el camino: del catálogo a New Business, donde se hace una copia para el negocio, y de ahí a la cotización, sin tocar la plantilla original.'
      },
      {
        id: 'filtros',
        target: 'servicios-filtros',
        title: 'Buscar y filtrar',
        body: 'Busca una plantilla, un entregable o una tarea, y filtra por categoría o estado.'
      },
      {
        id: 'lista',
        target: 'servicios-lista',
        title: 'Las plantillas',
        body: 'Cada una con su categoría, versión, horas, entregables y tareas. «Usar en New Business» la copia a la cotización de un negocio.'
      }
    ]
  },
  'la-colonia': {
    name: 'La Colonia',
    steps: [
      {
        id: 'intro',
        title: 'Así funciona La Colonia',
        body: 'El espacio del equipo: cumpleaños, aniversarios, gustos y mascotas, y juegos para compartir.'
      },
      {
        id: 'filtros',
        target: 'colonia-filtros',
        title: 'Cumpleaños y aniversarios',
        body: 'Filtra para ver quién cumple años o aniversario en Uhura este mes.'
      },
      {
        id: 'jugar',
        target: 'colonia-jugar',
        title: 'Jugar en La Colonia',
        body: 'Minijuegos, rankings y retos entre compañeros.'
      },
      {
        id: 'racha',
        target: 'colonia-racha',
        title: 'Racha del equipo',
        body: 'Días seguidos en que todo el equipo registró al menos el 80 % de su jornada. Nunca dice quién falta, y puedes aplaudir a quien lleva una buena racha.'
      },
      {
        id: 'fichas',
        target: 'colonia-fichas',
        title: 'Las fichas',
        body: 'Una tarjeta por persona con su cumpleaños, desde cuándo está en Uhura, lo que le gusta y sus mascotas. La tuya dice «Tú».'
      }
    ]
  }
} satisfies Record<string, ModuleGuide>;

export type ModuleGuideView = keyof typeof MODULE_GUIDES;

export const isModuleGuideView = (view: string): view is ModuleGuideView => view in MODULE_GUIDES;

/** Guía del módulo abierto, con la etiqueta de la burbuja («Guía · Proyectos»). */
export function buildModuleGuide(view: string): (ModuleGuide & { label: string }) | null {
  if (!isModuleGuideView(view)) return null;
  const guide: ModuleGuide = MODULE_GUIDES[view];
  return { ...guide, label: `Guía · ${guide.name}` };
}

/** Guía de módulo vista (terminada o saltada): preferencia por persona en este navegador. */
export const moduleGuideSeenKey = (userId: string, view: string) => `orbit_guide_seen_${userId}_${view}`;

export function hasSeenModuleGuide(userId: string, view: string): boolean {
  try {
    return localStorage.getItem(moduleGuideSeenKey(userId, view)) === '1';
  } catch {
    return false;
  }
}

export function markModuleGuideSeen(userId: string, view: string) {
  try {
    localStorage.setItem(moduleGuideSeenKey(userId, view), '1');
  } catch {
    /* sin almacenamiento: la guía vuelve a salir la próxima vez */
  }
}

// ── Inducción completa = todas las guías de la persona (§36.9, decisión de Uhura del 14 Dic 2026) ──
/** Clave de la guía de Mi Día en `guidesCompleted`. */
export const WELCOME_GUIDE_KEY = 'mi-dia';

/**
 * Guías que la persona tiene que terminar para completar la inducción: la de Mi Día y la de cada módulo
 * al que tiene acceso según su nivel (los mismos que ve en el menú).
 */
export function requiredGuides(canAccess: (view: string) => boolean): string[] {
  const modules = (Object.keys(MODULE_GUIDES) as ModuleGuideView[]).filter((view) => canAccess(view));
  return [WELCOME_GUIDE_KEY, ...modules];
}

/** Nombre de una guía para mostrarlo («Mi Día», «Proyectos»…). */
export const guideName = (key: string) =>
  key === WELCOME_GUIDE_KEY ? 'Mi Día' : isModuleGuideView(key) ? MODULE_GUIDES[key].name : key;

export interface InductionProgress {
  done: number;
  total: number;
  /** Guías que le faltan, en el orden del menú. */
  pending: { key: string; name: string }[];
  complete: boolean;
}

/** Avance de la inducción. Quien ya tenía la inducción completa (regla anterior o marcada por el comité) sigue completa. */
export function inductionProgress(
  user: { guidesCompleted?: Record<string, string>; inductionCompletedAt?: string | null },
  canAccess: (view: string) => boolean
): InductionProgress {
  const required = requiredGuides(canAccess);
  const doneMap = user.guidesCompleted || {};
  const pending = required.filter((key) => !doneMap[key]).map((key) => ({ key, name: guideName(key) }));
  const complete = Boolean(user.inductionCompletedAt) || pending.length === 0;
  return {
    done: complete ? required.length : required.length - pending.length,
    total: required.length,
    pending: complete ? [] : pending,
    complete
  };
}
