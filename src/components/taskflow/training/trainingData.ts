/**
 * Datos de ejemplo de la capacitación (§42). Los temas, los videos y el avance son inventados para probar las
 * pantallas: Uhura reemplaza los temas por los suyos. Nada de esto va a producción.
 */
import type { ProgressByVideo, TrainingEnrollment, TrainingTopic, TrainingVideo } from './trainingRules';

const sample = (id: string, title: string, minutes: number, description?: string): TrainingVideo => ({
  id, title, description, durationSeconds: minutes * 60, source: { kind: 'sample' }
});

export const INITIAL_TRAINING_TOPICS: TrainingTopic[] = [
  {
    id: 'cap-uhura', title: 'Conoce Uhura', required: true, published: true,
    description: 'Quiénes somos, cómo trabajamos y a quién acudir.',
    videos: [
      sample('cap-uhura-1', 'Te damos la bienvenida', 3, 'La historia de Uhura y lo que nos mueve.'),
      sample('cap-uhura-2', 'El equipo y quién hace qué', 5, 'Las áreas, sus líderes y cómo pedir ayuda.'),
      sample('cap-uhura-3', 'Horarios, permisos y vacaciones', 4, 'Cómo pedir un permiso y a quién avisarle.')
    ]
  },
  {
    id: 'cap-eco', title: 'Trabaja con ECO', required: true, published: true,
    description: 'Tu día, tus tareas y tus horas en la plataforma.',
    videos: [
      sample('cap-eco-1', 'Mi Día y tus tareas', 6, 'Por dónde empezar cada mañana.'),
      sample('cap-eco-2', 'Timer y registro de horas', 4, 'Cómo registrar tu tiempo sin que se te escape nada.'),
      sample('cap-eco-3', 'Entregar y pedir revisión', 5, 'De «Por hacer» a «Completada», paso a paso.')
    ]
  },
  {
    id: 'cap-clientes', title: 'Trabajo con clientes', required: true, published: true,
    description: 'De la solicitud a la entrega aprobada.',
    videos: [
      sample('cap-clientes-1', 'Cómo llega una solicitud', 4, 'Quién la recibe y qué debe traer.'),
      sample('cap-clientes-2', 'Rondas de ajustes', 5, 'Qué incluye cada ronda y cuándo se cotiza aparte.')
    ]
  },
  {
    id: 'cap-pauta', title: 'Pauta en medios', required: true, roles: ['Trafficker Media'], published: true,
    description: 'Cómo planeamos, montamos y reportamos una campaña.',
    videos: [
      sample('cap-pauta-1', 'Del brief al plan de medios', 6, 'Qué pedir antes de montar.'),
      sample('cap-pauta-2', 'Reporte de resultados', 5, 'Qué se mide y cómo se cuenta.')
    ]
  },
  {
    id: 'cap-herramientas', title: 'Herramientas del equipo', required: false, published: true,
    description: 'Para consultar cuando lo necesites.',
    videos: [
      sample('cap-herramientas-1', 'Carpetas y nombres en Drive', 3, 'Dónde va cada archivo.'),
      sample('cap-herramientas-2', 'Contraseñas seguras', 4, 'Cómo cuidar las cuentas de Uhura y de los clientes.')
    ]
  }
];

const seen = (ids: string[], at: string): ProgressByVideo =>
  Object.fromEntries(ids.map((id) => [id, { furthestSeconds: 9999, lastPosition: 0, completedAt: at }]));

/** Ejemplos de cada estado en Equipo & Accesos: terminó, en curso y sin empezar. */
export const INITIAL_TRAINING_ENROLLMENTS: Record<string, TrainingEnrollment> = {
  'u-16': { assignedAt: '2026-12-01T14:00:00Z', completedAt: '2026-12-10T20:00:00Z' },
  'u-7': { assignedAt: '2026-12-14T14:00:00Z' },
  'u-15': { assignedAt: '2026-12-21T14:00:00Z' }
};

export const INITIAL_TRAINING_PROGRESS: Record<string, ProgressByVideo> = {
  'u-16': seen(
    INITIAL_TRAINING_TOPICS.filter((t) => t.required && !t.roles).flatMap((t) => t.videos.map((v) => v.id)),
    '2026-12-10T20:00:00Z'
  ),
  'u-7': seen(['cap-uhura-1', 'cap-uhura-2', 'cap-uhura-3', 'cap-eco-1'], '2026-12-16T16:00:00Z')
};
