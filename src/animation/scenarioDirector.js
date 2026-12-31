const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const clean = value => String(value || '').trim();
const normalize = value => clean(value).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').trim();

const ACTIONS = [
  { id: 'walk', words: ['walk', 'walking', 'راه بر', 'راه میر', 'راه می رود', 'قدم', 'قدم می زند'] },
  { id: 'enter', words: ['enter', 'enters', 'entering', 'come in', 'وارد', 'داخل می شود'] },
  { id: 'exit', words: ['exit', 'exits', 'leave', 'leaves', 'خارج', 'بیرون می رود'] },
  { id: 'dance', words: ['dance', 'dances', 'dancing', 'رقص', 'می رقصد'] },
  { id: 'look', words: ['look', 'looks', 'looking', 'نگاه', 'می نگرد'] },
  { id: 'run', words: ['run', 'running', 'دو', 'می دود', 'بدو'] },
  { id: 'jump', words: ['jump', 'jumping', 'پرش', 'می پرد', 'بپر'] },
  { id: 'wave', words: ['wave', 'waving', 'دست تکان', 'سلام'] },
  { id: 'turn', words: ['turn', 'turns', 'چرخ', 'برمی گردد', 'می چرخد'] },
  { id: 'sit', words: ['sit', 'sitting', 'می نشیند', 'بنشین'] },
  { id: 'talk', words: ['talk', 'talking', 'speak', 'speaks', 'حرف', 'صحبت', 'می گوید'] },
  { id: 'idle', words: ['idle', 'wait', 'waits', 'می ایستد', 'صبر'] }
];

const EMOTIONS = [
  { id: 'happy', words: ['happy', 'happily', 'smile', 'smiles', 'laugh', 'laughs', 'joyful', 'خوشحال', 'می خندد', 'لبخند'] },
  { id: 'sad', words: ['sad', 'sadly', 'cry', 'cries', 'upset', 'غمگین', 'ناراحت', 'گریه'] },
  { id: 'angry', words: ['angry', 'angrily', 'furious', 'shout', 'shouts', 'عصبانی', 'خشمگین', 'داد می زند'] },
  { id: 'surprised', words: ['surprised', 'surprise', 'astonished', 'shocked', 'متعجب', 'شگفت زده', 'تعجب'] },
  { id: 'curious', words: ['curious', 'wonder', 'wonders', 'پرسشگر', 'کنجکاو'] }
];

function detectEmotion(text) {
  const value = normalize(text);
  for (const emotion of EMOTIONS) {
    if (emotion.words.some(word => value.includes(normalize(word)))) return emotion.id;
  }
  return 'neutral';
}

function detectAction(text) {
  const value = normalize(text);
  for (const action of ACTIONS) {
    if (action.words.some(word => value.includes(normalize(word)))) return action.id;
  }
  return 'talk';
}

function parseClock(value) {
  const token = clean(value);
  if (!token) return null;
  if (/^\d+(?:\.\d+)?$/.test(token)) return Number(token);
  const match = token.match(/^(\d+):(\d{1,2})(?:\.(\d+))?$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) + Number('0.' + (match[3] || '0')) : null;
}

/** Infer the timeline length from explicit screenplay time ranges. */
export function inferScenarioDuration(source, fallback = 10) {
  const text = String(source || '');
  const range = /^\s*\[?(\d+(?::\d{1,2}(?:\.\d+)?)?)\s*(?:-|–|—|to)\s*(\d+(?::\d{1,2}(?:\.\d+)?)?)\]?/gim;
  let maximum = 0;
  for (const match of text.matchAll(range)) {
    const end = parseClock(match[2]);
    if (Number.isFinite(end)) maximum = Math.max(maximum, end);
  }
  return maximum > 0 ? Math.max(0.5, maximum) : Math.max(0.5, Number(fallback) || 10);
}

function parseLine(line, index, duration) {
  const raw = clean(line);
  if (!raw || raw.startsWith('#')) return null;
  let start = null;
  let end = null;
  let body = raw;
  const time = raw.match(/^\s*\[?(\d+(?::\d{1,2}(?:\.\d+)?)?)\s*(?:-|–|—|to)\s*(\d+(?::\d{1,2}(?:\.\d+)?)?)\]?\s*(?:\||:)?\s*(.*)$/i);
  if (time) {
    start = parseClock(time[1]);
    end = parseClock(time[2]);
    body = time[3] || '';
  }
  const parts = body.split('|').map(clean).filter(Boolean);
  const explicitActor = parts.length >= 3 && ACTIONS.some(action => action.words.some(word => normalize(parts[1]).startsWith(normalize(word)))) ? parts[0] : '';
  let actionText = explicitActor ? parts[1] : (parts.length > 1 ? parts[0] : body);
  let dialogueText = explicitActor ? parts.slice(2).join(' | ') : (parts.length > 1 ? parts.slice(1).join(' | ') : '');
  let descriptionText = '';
  let speaker = '';
  const speakerMatch = dialogueText.match(/^([^:：]{1,32})[:：]\s*(.*)$/);
  if (speakerMatch) {
    speaker = clean(speakerMatch[1]);
    dialogueText = clean(speakerMatch[2]);
  } else {
    const inlineSpeaker = actionText.match(/^([^:：]{1,32})[:：]\s*(.*)$/);
    if (inlineSpeaker && !/^\d/.test(inlineSpeaker[1])) {
      speaker = clean(inlineSpeaker[1]);
      actionText = clean(inlineSpeaker[2]);
    }
  }
  const action = detectAction(actionText);
  if (explicitActor && dialogueText && !speaker && action !== 'talk') {
    descriptionText = dialogueText;
    dialogueText = '';
  }
  const emotion = detectEmotion([actionText, dialogueText, descriptionText].join(' '));
  if (!dialogueText && action === 'talk') {
    dialogueText = actionText.replace(/^(talk|talking|speak|speaks|حرف بزن|صحبت کن)\s*/i, '').trim();
  }
  const inferredActor = actionText.match(/^([\p{L}][\p{L}\d_-]{1,24})\s+(?:enters?|walks?|runs?|waves?|jumps?|turns?|sits?|dances?|looks?|talks?|exits?|leaves?)\b/iu)?.[1] || '';
  const actor = explicitActor || (speaker && !/^narrator$/i.test(speaker) ? speaker : inferredActor);
  const combinedText = [actionText, dialogueText, descriptionText].join(' ');
  const targetMatch = combinedText.match(/(?:to|toward|towards|at|with|به|با)\s+(?!me\b|you\b|him\b|her\b|them\b|us\b|see\b|meet\b|help\b|make\b|take\b|come\b|go\b|be\b|do\b|say\b|tell\b|look\b|watch\b|know\b|find\b|give\b|show\b)([\p{L}][\p{L}\d_-]{1,24})/iu);
  const vocative = dialogueText.match(/[,،]\s*([\p{Lu}][\p{L}\d_-]{1,24})[!؟?.]?$/u);
  const greeting = dialogueText.match(/(?:hello|hi|hey|dear|سلام)\s*[,،]?\s*([\p{Lu}][\p{L}\d_-]{1,24})/iu);
  const target = targetMatch?.[1] || vocative?.[1] || greeting?.[1] || '';
  const stageDirection = target
    ? (['walk', 'run', 'enter'].includes(action) ? 'approach' : (['wave', 'talk', 'look'].includes(action) ? 'face-and-address' : 'perform-for'))
    : 'solo';
  return { index, start, end, action, emotion, actor, target, stageDirection, speaker, dialogue: dialogueText, description: descriptionText || actionText || raw, source: raw };
}

export function parseScenario(source, duration = 10) {
  const text = clean(source);
  if (!text) throw new Error('Write a short scene first.');
  const lines = text.split(/\r?\n/).flatMap(line => {
    if (/^\s*\[?\d+(?::\d{1,2}(?:\.\d+)?)?\s*(?:-|–|—|to)\s*\d/.test(line)) return [line];
    return line.split(/؛|;|(?<=[.!?؟])\s+|\s+(?:then|and then|سپس|بعدش|بعد)\s+/i).filter(Boolean);
  });
  const parsed = lines.map((line, index) => parseLine(line, index, duration)).filter(Boolean);
  if (!parsed.length) throw new Error('No scene beats were found.');
  const explicit = parsed.some(beat => Number.isFinite(beat.start) && Number.isFinite(beat.end));
  const beats = parsed.map((beat, index) => {
    const start = Number.isFinite(beat.start) ? beat.start : (explicit ? (index ? parsed[index - 1].end ?? 0 : 0) : index * duration / parsed.length);
    const end = Number.isFinite(beat.end) ? beat.end : (explicit ? Math.min(duration, start + duration / parsed.length) : (index + 1) * duration / parsed.length);
    return { ...beat, start: clamp(start, 0, duration), end: clamp(Math.max(start + 0.15, end), 0.15, duration) };
  }).sort((a, b) => a.start - b.start);
  for (let i = 0; i < beats.length; i++) {
    if (beats[i].end <= beats[i].start) throw new Error('Every scene beat needs a positive duration.');
    if (i && beats[i].start < beats[i - 1].start) throw new Error('Scene beats must be ordered by time.');
  }
  const actors = [...new Set(beats.flatMap(beat => [beat.actor, beat.target]).filter(Boolean))];
  const interactions = beats.filter(beat => beat.target).map(beat => ({
    time: beat.start,
    actor: beat.actor || beat.speaker || 'Unassigned',
    target: beat.target,
    action: beat.action,
    direction: beat.stageDirection
  }));
  return { version: 2, duration, source: text, actors, interactions, beats };
}

function roleOf(name) {
  const n = normalize(name).replace(/mixamo rig /g, '');
  const side = /left| l /.test(' ' + n + ' ') ? 'left' : (/right| r /.test(' ' + n + ' ') ? 'right' : '');
  if (/head|neck/.test(n)) return { role: 'head', side };
  if (/spine|chest|torso|body|hips|pelvis/.test(n)) return { role: 'torso', side };
  if (/shoulder|upperarm|arm$|arm /.test(n)) return { role: 'shoulder', side };
  if (/forearm|lowerarm|elbow/.test(n)) return { role: 'elbow', side };
  if (/upleg|thigh|hip$|upper leg/.test(n)) return { role: 'hip', side };
  if (/leg|knee|calf|shin|lowerleg/.test(n)) return { role: 'knee', side };
  if (/foot|ankle|toe/.test(n)) return { role: 'foot', side };
  return null;
}

function poseForBeat(nodes, basePose, beat, phase, beatRoot) {
  const pose = {};
  const root = { position: [...beatRoot.position], yaw: beatRoot.yaw };
  const wave = Math.sin(phase * Math.PI * 2);
  const amount = beat.action === 'run' ? 1 : 0.72;
  for (const node of nodes) {
    const base = basePose[node.uuid] || [0, 0, 0];
    const mapped = roleOf(node.name || '');
    const next = [...base];
    if (mapped) {
      const sign = mapped.side === 'left' ? 1 : mapped.side === 'right' ? -1 : 1;
      switch (beat.action) {
        case 'walk':
        case 'enter':
        case 'exit':
        case 'run':
          if (mapped.role === 'hip') next[0] += wave * 0.48 * amount * sign;
          if (mapped.role === 'knee') next[0] += Math.max(0, -wave * sign) * (beat.action === 'run' ? 0.82 : 0.48);
          if (mapped.role === 'foot') next[0] += Math.max(0, wave * sign) * 0.18;
          if (mapped.role === 'shoulder') next[0] -= wave * 0.32 * amount * sign;
          if (mapped.role === 'elbow') next[0] += 0.16 * amount;
          if (mapped.role === 'torso') next[0] += 0.035;
          break;
        case 'jump':
          if (mapped.role === 'hip') next[0] -= Math.sin(phase * Math.PI) * 0.42;
          if (mapped.role === 'knee') next[0] += Math.sin(phase * Math.PI) * 0.78;
          if (mapped.role === 'foot') next[0] -= Math.sin(phase * Math.PI) * 0.18;
          if (mapped.role === 'shoulder') next[0] -= Math.sin(phase * Math.PI) * 0.55;
          if (mapped.role === 'elbow') next[0] += Math.sin(phase * Math.PI) * 0.22;
          break;
        case 'wave':
          if (mapped.role === 'shoulder' && mapped.side === 'right') next[2] -= 0.95 + Math.sin(phase * Math.PI * 4) * 0.12;
          if (mapped.role === 'elbow' && mapped.side === 'right') next[0] -= 0.55 + Math.sin(phase * Math.PI * 4) * 0.18;
          if (mapped.role === 'head') next[2] += 0.035;
          break;
        case 'turn':
          if (mapped.role === 'head') next[1] += Math.sin(phase * Math.PI) * 0.18;
          break;
        case 'dance':
          if (mapped.role === 'hip') next[2] += Math.sin(phase * Math.PI * 4) * 0.22 * sign;
          if (mapped.role === 'shoulder') next[0] += Math.sin(phase * Math.PI * 4 + sign) * 0.42;
          if (mapped.role === 'knee') next[0] += Math.max(0, Math.sin(phase * Math.PI * 4 + sign)) * 0.28;
          break;
        case 'look': {
          // A listener turns toward the speaker, then holds an attentive pose
          // instead of snapping back at the end of the dialogue beat.
          const attention = Math.sin(phase * Math.PI * 0.5);
          if (mapped.role === 'head') {
            next[1] += attention * 0.42;
            next[2] += attention * 0.035;
          }
          if (mapped.role === 'torso') next[1] += attention * 0.075;
          if (mapped.role === 'shoulder') next[2] += attention * 0.045 * sign;
          if (mapped.role === 'elbow') next[0] -= attention * 0.055;
          break;
        }
        case 'sit':
          if (mapped.role === 'hip') next[0] -= 0.7;
          if (mapped.role === 'knee') next[0] += 1.05;
          if (mapped.role === 'torso') next[0] -= 0.12;
          break;
        case 'talk': {
          if (mapped.role === 'head') next[0] += Math.sin(phase * Math.PI * 4) * 0.045;
          if (mapped.role === 'shoulder') {
            next[0] += Math.sin(phase * Math.PI * 2) * 0.08;
            // Alternate open-hand emphasis between left and right arms.
            const gesture = Math.sin(phase * Math.PI * 4 + (mapped.side === 'right' ? Math.PI : 0));
            next[2] += sign * (0.07 + Math.max(0, gesture) * 0.12);
          }
          if (mapped.role === 'elbow') {
            const gesture = Math.sin(phase * Math.PI * 4 + (mapped.side === 'right' ? Math.PI : 0));
            next[0] -= Math.max(0, gesture) * 0.22;
          }
          if (mapped.role === 'torso') next[0] += Math.sin(phase * Math.PI * 2) * 0.025;
          break;
        }
        default:
          if (mapped.role === 'torso') next[0] += Math.sin(phase * Math.PI * 2) * 0.012;
      }
    }
    if (mapped) {
      switch (beat.emotion) {
        case 'happy':
          if (mapped.role === 'shoulder') next[2] -= 0.075 * (mapped.side === 'right' ? -1 : 1);
          if (mapped.role === 'torso') next[0] -= 0.025;
          break;
        case 'sad':
          if (mapped.role === 'torso') next[0] += 0.095;
          if (mapped.role === 'head') next[0] += 0.12;
          if (mapped.role === 'shoulder') next[0] += 0.08;
          break;
        case 'angry':
          if (mapped.role === 'shoulder') next[0] -= 0.12;
          if (mapped.role === 'torso') next[0] -= 0.045;
          if (mapped.role === 'head') next[0] -= 0.035;
          break;
        case 'surprised':
          if (mapped.role === 'shoulder') next[0] += 0.16;
          if (mapped.role === 'head') next[0] -= 0.07;
          break;
        case 'curious':
          if (mapped.role === 'head') next[2] += 0.13;
          if (mapped.role === 'torso') next[0] -= 0.025;
          break;
        default: break;
      }
    }
    pose[node.uuid] = next;
  }
  if (['walk', 'enter', 'exit', 'run'].includes(beat.action)) {
    const direction = beat.action === 'exit' ? -1 : 1;
    root.position[2] += direction * phase * (beat.action === 'run' ? 1.35 : 0.9);
  } else if (beat.action === 'jump') {
    root.position[1] += Math.sin(phase * Math.PI) * 0.58;
  } else if (beat.action === 'turn') {
    root.yaw += phase * Math.PI;
  }
  return { pose, root };
}


/**
 * Compile independent timeline tracks for every named scenario actor.
 * Targets receive a lightweight look/reaction beat so interaction cues are
 * represented in both participants' tracks, not only in the speaker's track.
 */
export function compileScenarioTracks(scenario, actorRigs) {
  if (!scenario?.beats?.length) throw new Error('Scenario has no actions to animate.');
  if (!Array.isArray(actorRigs) || !actorRigs.length) throw new Error('No actor rigs were provided.');
  const actorNames = [...new Set(actorRigs.map(rig => clean(rig.actor)).filter(Boolean))];
  if (!actorNames.length) throw new Error('Actor rigs need names.');
  const tracks = actorRigs.map(rig => {
    const actor = clean(rig.actor);
    if (!actor) throw new Error('Every actor rig needs a name.');
    const beats = [];
    for (const beat of scenario.beats) {
      const owner = beat.actor || beat.speaker || actorNames[0];
      if (owner === actor) beats.push(beat);
      else if (beat.target === actor) {
        beats.push({
          ...beat,
          actor,
          speaker: '',
          dialogue: '',
          action: 'look',
          emotion: beat.emotion === 'neutral' ? 'curious' : beat.emotion,
          description: 'React to ' + owner,
          stageDirection: 'react-and-face'
        });
      }
    }
    const actorScenario = { ...scenario, beats };
    return {
      actor,
      frames: beats.length
        ? compileScenario(actorScenario, rig.nodes, rig.basePose, rig.baseRoot)
        : [],
      beatCount: beats.length,
      dialogueBeats: beats.filter(beat => beat.dialogue && (beat.actor || beat.speaker) === actor).length
    };
  });
  return tracks;
}

/** Deterministic two-dimensional blocking with each actor facing the group center. */
export function getScenarioActorPlacement(actorNames, actorName, spacing = 2.4) {
  const names = [...new Set((actorNames || []).map(clean).filter(Boolean))];
  const index = names.indexOf(clean(actorName));
  if (index < 0) throw new Error('Actor is not part of this scenario.');
  if (!Number.isFinite(spacing) || spacing <= 0) throw new Error('Actor spacing must be positive.');
  const x = (index - (names.length - 1) / 2) * spacing;
  const edge = Math.abs(index - (names.length - 1) / 2);
  const yaw = names.length < 2 ? 0 : (x < 0 ? Math.PI / 2 : (x > 0 ? -Math.PI / 2 : 0));
  return { position: [x, 0, 0], yaw, index, count: names.length, edge };
}

export function compileScenario(scenario, nodes, basePose, baseRoot) {
  if (!scenario?.beats?.length) throw new Error('Scenario has no actions to animate.');
  if (!Array.isArray(nodes) || !nodes.length) throw new Error('Load a character before generating animation.');
  const frames = [];
  const duration = scenario.duration || 10;
  let rootCursor = { position: [...baseRoot.position], yaw: baseRoot.yaw };
  for (const beat of scenario.beats) {
    const beatRoot = { position: [...rootCursor.position], yaw: rootCursor.yaw };
    const span = Math.max(0.15, beat.end - beat.start);
    const steps = ['walk', 'enter', 'exit', 'run', 'talk', 'wave', 'dance'].includes(beat.action) ? 8 : 4;
    for (let step = 0; step <= steps; step++) {
      const phase = step / steps;
      const time = beat.start + span * phase;
      const generated = poseForBeat(nodes, basePose, beat, phase, beatRoot);
      frames.push({ time: Math.round(time * 1000) / 1000, pose: generated.pose, root: generated.root, interpolation: 'smooth' });
    }
    rootCursor = poseForBeat(nodes, basePose, beat, 1, beatRoot).root;
  }
  frames.sort((a, b) => a.time - b.time);
  const unique = [];
  for (const frame of frames) {
    if (unique.length && Math.abs(unique[unique.length - 1].time - frame.time) < 0.001) unique[unique.length - 1] = frame;
    else unique.push(frame);
  }
  if (unique[0].time > 0) unique.unshift({ ...unique[0], time: 0 });
  if (unique[unique.length - 1].time < duration) unique.push({ ...unique[unique.length - 1], time: duration });
  return unique;
}
