/** npx tsx src/components/taskflow/training/trainingRules.test.ts */
import {
  advanceProgress, embedUrl, formatLength, hasFinishedRequired, nextVideo, trainingStatus,
  addedVideos, hasPendingVideos, publishedTopics, remindedToday, rolesOf, suggestedVideo, topicsChangeEffects, topicsFor, type ProgressByVideo, type TrainingTopic, type VideoProgress
} from './trainingRules';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? '✓' : '✗'} ${name}`); if (!ok) failed += 1; };

const video = (id: string) => ({ id, title: id, durationSeconds: 100, source: { kind: 'sample' as const } });
const topics: TrainingTopic[] = [
  { id: 't1', title: 'Uno', required: true, published: true, videos: [video('a'), video('b')] },
  { id: 't2', title: 'Opcional', required: false, published: true, videos: [video('c')] },
  { id: 't3', title: 'Borrador', required: true, published: false, videos: [video('d')] },
  { id: 't4', title: 'Vacío', required: true, published: true, videos: [] }
];
const now = '2026-12-28T15:00:00Z';
const play = (from: number, to: number, start?: VideoProgress) => {
  let p = start;
  for (let s = from; s <= to; s += 1) p = advanceProgress(p, s, 100, now);
  return p!;
};

check('a los 89 s de 100 todavía no cuenta', !play(0, 89).completedAt);
check('a los 90 s de 100 cuenta como visto', Boolean(play(0, 90).completedAt));
const skipped = advanceProgress(play(0, 10), 99, 100, now);
check('adelantar no cuenta', !skipped.completedAt && skipped.furthestSeconds === 10 && skipped.lastPosition === 99);
check('volver a donde iba y seguir sí cuenta', Boolean(play(10, 95, skipped).completedAt));
check('un video visto sigue visto al repetirlo', Boolean(advanceProgress(play(0, 95), 3, 100, now).completedAt));

const seen: VideoProgress = { furthestSeconds: 100, lastPosition: 100, completedAt: now };
const enrolled = { assignedAt: now };
check('sin habilitar', trainingStatus(topics, {}).state === 'not_assigned');
check('sin empezar: 0 de 2 (no cuenta opcional, borrador ni vacío)', (() => { const s = trainingStatus(topics, {}, enrolled); return s.state === 'not_started' && s.done === 0 && s.total === 2; })());
check('en curso: 1 de 2, falta «Uno»', (() => { const s = trainingStatus(topics, { a: seen }, enrolled); return s.state === 'in_progress' && s.percent === 50 && s.pendingTopics.join() === 'Uno'; })());
const all: ProgressByVideo = { a: seen, b: seen };
check('con todo lo obligatorio visto, terminó', hasFinishedRequired(topics, all) && !hasFinishedRequired(topics, { a: seen }));
check('sin temas obligatorios no se termina sola', !hasFinishedRequired([topics[1]], { c: seen }));
check('quien terminó sigue terminado aunque agreguen videos', trainingStatus(topics, { a: seen }, { assignedAt: now, completedAt: now }).state === 'done');
check('sigue el primer video sin ver', nextVideo(topics, { a: seen })?.video.id === 'b' && nextVideo(topics, all) === null);
check('si le queda tiempo: primero lo obligatorio, luego lo de consulta, nunca un borrador', suggestedVideo(topics, {})?.video.id === 'a' && suggestedVideo(topics, all)?.video.id === 'c' && suggestedVideo(topics, { ...all, c: seen }) === null);

check('YouTube', embedUrl('https://www.youtube.com/watch?v=abc_123-X&t=5') === 'https://www.youtube-nocookie.com/embed/abc_123-X');
check('YouTube corto', embedUrl('https://youtu.be/abc123') === 'https://www.youtube-nocookie.com/embed/abc123');
check('Vimeo no listado', embedUrl('https://vimeo.com/123456/ab12cd') === 'https://player.vimeo.com/video/123456?h=ab12cd');
check('Loom', embedUrl('https://www.loom.com/share/abc123') === 'https://www.loom.com/embed/abc123');
check('Drive', embedUrl('https://drive.google.com/file/d/1AbC/view?usp=sharing') === 'https://drive.google.com/file/d/1AbC/preview');
check('otros enlaces no', embedUrl('https://ejemplo.com/v') === null && embedUrl('javascript:alert(1)') === null && embedUrl('hola') === null);
check('duraciones', formatLength(20) === '1 min' && formatLength(3900) === '1 h 5 min' && formatLength(3600) === '1 h');

// Videos nuevos y recordatorio
const allSeen: ProgressByVideo = { a: seen, b: seen };
const finishedOn = { assignedAt: now, completedAt: now };
const withNew = topics.map((t) => (t.id === 't1' ? { ...t, videos: [...t.videos, video('n')] } : t));
const people = { ana: finishedOn, beto: { assignedAt: now } };
const seenBy = { ana: allSeen, beto: { a: seen } };
const st = trainingStatus(withNew, allSeen, finishedOn);
check('quien terminó sigue terminado y ve 1 video nuevo', st.state === 'done' && st.newVideos === 1);
check('sin videos nuevos no hay nada pendiente', trainingStatus(topics, allSeen, finishedOn).newVideos === 0 && !hasPendingVideos(topics, allSeen, finishedOn));
check('avisa solo a quien ya había terminado', topicsChangeEffects(topics, withNew, seenBy, people).notify.map((n) => n.userId).join() === 'ana');
check('cambiar el orden o el nombre no avisa', topicsChangeEffects(withNew, [...withNew].reverse(), seenBy, people).notify.length === 0);
const published = topics.map((t) => (t.id === 't3' ? { ...t, published: true } : t));
check('publicar un borrador obligatorio avisa', topicsChangeEffects(topics, published, seenBy, people).notify.length === 1);
const optional = topics.map((t) => (t.id === 't2' ? { ...t, videos: [...t.videos, video('m')] } : t));
check('un video de consulta no avisa', topicsChangeEffects(topics, optional, seenBy, people).notify.length === 0);
const without = topics.map((t) => (t.id === 't1' ? { ...t, videos: [video('a')] } : t));
check('si se quita el único que le faltaba, queda terminada', topicsChangeEffects(topics, without, seenBy, people).finished.join() === 'beto');
check('sin habilitar no hay pendientes', !hasPendingVideos(topics, {}, undefined));
const old = { assignedAt: '2026-12-01T15:00:00Z' };
check('un aviso por día', remindedToday({ ...old, lastReminderAt: now }, new Date(now)) && !remindedToday({ ...old, lastReminderAt: now }, new Date('2026-12-29T15:00:00Z')) && !remindedToday(old, new Date(now)));
check('el día que se habilita no se recuerda', remindedToday(enrolled, new Date(now)));

// Para quién es: todo el equipo o algunos roles
const forMedia: TrainingTopic = { id: 't5', title: 'Pauta', required: true, published: true, roles: ['Trafficker Media'], videos: [video('p')] };
const withRole = [forMedia, ...topics];
const media = { officialRole: 'Trafficker Media' as const };
const designer = { officialRole: 'Creative Designer' as const };
const total = (who?: Parameters<typeof topicsFor>[1]) => trainingStatus(topicsFor(withRole, who), {}, enrolled).total;
check('el tema de un rol solo cuenta para ese rol', total(media) === 3 && total(designer) === 2);
check('sin rol asignado: solo lo de todo el equipo', total(undefined) === 2 && total({}) === 2);
check('con varios roles basta con uno', total({ officialRole: 'Creative Designer', officialRoles: ['Creative Designer', 'Trafficker Media'] }) === 3);
check('primero lo de todos y después lo del rol', publishedTopics(topicsFor(withRole, media)).map((t) => t.id).join() === 't1,t5,t2');
check('a los demás roles les queda de consulta', publishedTopics(topicsFor(withRole, designer)).some((t) => t.id === 't5' && !t.required));
const roleOf: Record<string, Parameters<typeof topicsFor>[1]> = { ana: media, beto: designer };
const doneBoth = { ana: finishedOn, beto: finishedOn };
const seenBoth = { ana: allSeen, beto: allSeen };
const effects = (before: TrainingTopic[], after: TrainingTopic[], seenMap: Record<string, ProgressByVideo>, who: Record<string, { assignedAt: string; completedAt?: string }>) =>
  topicsChangeEffects(before, after, seenMap, who, (list, id) => topicsFor(list, roleOf[id]));
check('publicar para un rol avisa solo a ese rol', effects(topics, withRole, seenBoth, doneBoth).notify.map((n) => n.userId).join() === 'ana');
const opened = withRole.map((t) => (t.id === 't5' ? { ...t, roles: undefined } : t));
check('abrirlo a todo el equipo avisa solo a quien no lo tenía', effects(withRole, opened, seenBoth, doneBoth).notify.map((n) => n.userId).join() === 'beto');
check('si deja de ser para su rol y no le falta nada más, termina', effects(withRole, topics.concat({ ...forMedia, roles: ['Growth Manager'] }), seenBoth, { ana: enrolled }).finished.join() === 'ana');
check('al asignar el rol se suman sus videos', addedVideos(topicsFor(withRole, {}), topicsFor(withRole, media), allSeen).map((v) => v.id).join() === 'p');
check('rol vigente igual al que muestra ECO', rolesOf({ officialRole: 'Creative Designer', officialRoles: ['Growth Manager'] }).join() === 'Growth Manager' && rolesOf({}).length === 0);
const none = topics.map((t) => ({ ...t, published: false }));
check('el primer video publicado avisa a quien ya la tenía habilitada', topicsChangeEffects(none, topics, {}, { beto: enrolled }).ready.join() === 'beto' && topicsChangeEffects(topics, withNew, {}, { beto: enrolled }).ready.length === 0);

if (failed) process.exit(1);
