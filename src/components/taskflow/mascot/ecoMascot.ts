import ecoThumbsUp from '../../../assets/images/eco/eco-thumbs-up.webp';
import ecoCelebrating from '../../../assets/images/eco/eco-celebrating.webp';
import ecoSurprised from '../../../assets/images/eco/eco-surprised.webp';
import ecoWorried from '../../../assets/images/eco/eco-worried.webp';
import ecoSad from '../../../assets/images/eco/eco-sad.webp';
import ecoThinking from '../../../assets/images/eco/eco-thinking.webp';
import ecoFocus from '../../../assets/images/eco/eco-focus.webp';
import ecoCoffee from '../../../assets/images/eco/eco-coffee.webp';

/**
 * Personaje ECO: una imagen por emoción.
 * La emoción la decide buckyEngine según el día de la persona. Siempre con el buzo morado:
 * la apariencia de Navidad se retiró el 30 Dic 2026 (§21).
 */
export type EcoEmotion =
  | 'ok'          // pulgar arriba: todo en orden (estado base)
  | 'celebrating' // día completo, tarea terminada
  | 'surprised'   // algo requiere atención ya (desvío de horas, revisión urgente)
  | 'worried'     // carga alta o tareas vencidas propias
  | 'sad'         // solo transitorio (al apagarla, despedidas); nunca como castigo
  | 'thinking'    // sin nada agendado hoy: «¿qué adelantamos?»
  | 'focus'       // cronómetro corriendo
  | 'coffee';     // pausa activa / descanso sugerido

export const ECO_EMOTION_IMAGES: Record<EcoEmotion, string> = {
  ok: ecoThumbsUp,
  celebrating: ecoCelebrating,
  surprised: ecoSurprised,
  worried: ecoWorried,
  sad: ecoSad,
  thinking: ecoThinking,
  focus: ecoFocus,
  coffee: ecoCoffee
};

export const mascotImage = (emotion: EcoEmotion): string => ECO_EMOTION_IMAGES[emotion];

// ── Moods de ambiente: rotan a lo largo del día cuando ECO está tranquilo ──
/**
 * Pequeñas sorpresas mientras la persona trabaja: ECO cambia de pose unos segundos y, a veces,
 * dice algo cercano. Solo aparecen en reposo (sin avisos, sin cronómetro, sin ventanas abiertas),
 * cada uno en un momento aleatorio distinto para cada persona, y luego vuelve a su pose normal.
 * No necesitan backend: son imágenes y frases del frontend.
 */
export type EcoAmbientMood = 'coffee' | 'cheer';

export interface EcoAmbientMoodDef {
  id: EcoAmbientMood;
  image: string;
  /** Frases posibles; vacío = solo cambia de pose, sin decir nada. */
  lines: string[];
}

export const ECO_AMBIENT_MOODS: EcoAmbientMoodDef[] = [
  {
    id: 'coffee',
    image: ecoCoffee,
    lines: [
      'Uff… un cafecito no caería nada mal ☕',
      '¿Cafecito y seguimos? Este castor ya va por el segundo ☕',
      'Modo cafecito activado. Tú también te mereces uno ☕'
    ]
  },
  {
    id: 'cheer',
    image: ecoCelebrating,
    lines: [
      '¡Eres un crack! Lo que estás haciendo hoy suma 💪',
      'Psst… vas muy bien. ¡Sigue así, crack! 🎁',
      'Ese ritmo tuyo merece regalo 🎁 ¡Vamos con toda!',
      'No te lo digo seguido, pero qué bien trabajas ✨'
    ]
  }
];
