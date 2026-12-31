const ACTIONS = new Set(['idle', 'walk', 'run', 'jump']);
const EXPRESSIONS = new Set(['neutral', 'happy', 'curious', 'sad']);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function normalizeAction(value) {
  const text = String(value || '').trim().toLowerCase();
  if (ACTIONS.has(text)) return text;
  if (/\b(run|runs|running|sprint|sprints|sprinting)\b|می.?دود|دویدن|با سرعت می.?دود/u.test(text)) return 'run';
  if (/\b(walk|walks|walking|step|steps|stroll|strolls)\b|راه می.?رود|راه رفتن|قدم می.?زند|قدم برمی.?دارد/u.test(text)) return 'walk';
  if (/\b(jump|jumps|jumping|leap|leaps|leaping)\b|می.?پرد|می.?جهد|پرش/u.test(text)) return 'jump';
  if (/\b(idle|stand|stands|standing|wait|waits|waiting|sit|sits|sitting)\b|می.?ایستد|می.?نشیند|صبر می.?کند/u.test(text)) return 'idle';
  return 'idle';
}

function normalizeExpression(value) {
  const text = String(value || '').trim().toLowerCase();
  if (EXPRESSIONS.has(text)) return text;
  if (/smil|laugh|happy|joy|cheer|excited|خنده|لبخند|شاد/u.test(text)) return 'happy';
  if (/curious|wonder|surpris|کنجکاو|متعجب/u.test(text)) return 'curious';
  if (/sad|cry|frown|upset|ناراحت|گریه|غمگین/u.test(text)) return 'sad';
  return 'neutral';
}

function estimateDuration(text, kind) {
  const words = String(text || '').trim().split(/\s+/u).filter(Boolean).length;
  const seconds = kind === 'dialogue' ? words / 2.45 : words / 3.2;
  return clamp(seconds || (kind === 'dialogue' ? 1.8 : 1.6), 1.2, 8);
}

function isSceneHeading(line) {
  return /^(?:INT\.|EXT\.|INT\/EXT\.|SCENE\b|صحنه\s*[:：])/i.test(line);
}

function isCharacterCue(line) {
  if (line.length < 2 || line.length > 32 || /[.!?؟:：]/.test(line)) return false;
  if (/^(INT\.|EXT\.|SCENE\b)/i.test(line)) return false;
  return /^[A-Z0-9][A-Z0-9 _.'-]*$/.test(line) && /[A-Z]/.test(line);
}

/**
 * Parse a lightweight screenplay into deterministic animation beats.
 * Supports screenplay character cues and explicit [SCENE/CHARACTER/ACTION/
 * EXPRESSION/DURATION/DIALOGUE: ...] directives. No network or AI service is
 * required, so parsing is predictable and works offline.
 */
export function parseScenario(source) {
  if (typeof source !== 'string' || !source.trim()) {
    throw new Error('Write a scenario before converting it to animation.');
  }

  const scenes = [];
  let scene = null;
  let activeCharacter = 'Main Character';
  let dialogueSpeaker = null;
  let dialogueLines = [];
  let actionLines = [];
  let nextAction = null;
  let nextExpression = 'neutral';
  let nextDuration = null;
  const warnings = [];

  const startScene = title => {
    scene = { id: scenes.length + 1, title: title || `Scene ${scenes.length + 1}`, beats: [] };
    scenes.push(scene);
  };
  const ensureScene = () => { if (!scene) startScene('Scene 1'); };
  const addBeat = (kind, text, character, action, expression, duration) => {
    ensureScene();
    const beat = {
      id: scenes.reduce((count, item) => count + item.beats.length, 0) + 1,
      sceneId: scene.id,
      kind,
      text: String(text || '').trim(),
      character: String(character || activeCharacter).trim() || 'Main Character',
      action: ACTIONS.has(action) ? action : 'idle',
      expression: EXPRESSIONS.has(expression) ? expression : 'neutral',
      duration: clamp(Number(duration) || estimateDuration(text, kind), 0.4, 30)
    };
    scene.beats.push(beat);
  };
  const flushDialogue = () => {
    const text = dialogueLines.join(' ').replace(/\s+/g, ' ').trim();
    if (text) {
      addBeat('dialogue', text, dialogueSpeaker || activeCharacter, 'idle', nextExpression,
        nextDuration ?? estimateDuration(text, 'dialogue'));
      nextExpression = 'neutral';
      nextDuration = null;
    }
    dialogueLines = [];
    dialogueSpeaker = null;
  };
  const flushAction = () => {
    const text = actionLines.join(' ').replace(/\s+/g, ' ').trim();
    if (text || nextAction) {
      const action = nextAction || normalizeAction(text);
      const expression = nextExpression === 'neutral' ? normalizeExpression(text) : nextExpression;
      addBeat('action', text || action, activeCharacter, action, expression,
        nextDuration ?? estimateDuration(text || action, 'action'));
      nextAction = null;
      nextExpression = 'neutral';
      nextDuration = null;
    }
    actionLines = [];
  };

  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/u);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushDialogue();
      flushAction();
      continue;
    }

    const directive = line.match(/^\[(scene|character|action|expression|duration|dialogue|صحنه|شخصیت|کنش|حالت|مدت|گفتگو)\s*:\s*(.*?)\]$/i);
    if (directive) {
      flushDialogue();
      flushAction();
      const rawType = directive[1].toLowerCase();
      const type = ({ 'صحنه': 'scene', 'شخصیت': 'character', 'کنش': 'action', 'حالت': 'expression', 'مدت': 'duration', 'گفتگو': 'dialogue' })[rawType] || rawType;
      const value = directive[2].trim();
      if (type === 'scene') {
        startScene(value || `Scene ${scenes.length + 1}`);
      } else if (type === 'character') {
        activeCharacter = value || 'Main Character';
      } else if (type === 'action') {
        nextAction = normalizeAction(value);
      } else if (type === 'expression') {
        nextExpression = normalizeExpression(value);
      } else if (type === 'duration') {
        const seconds = Number.parseFloat(value);
        if (Number.isFinite(seconds)) nextDuration = clamp(seconds, 0.4, 30);
        else warnings.push(`Ignored invalid duration: ${value}`);
      } else if (type === 'dialogue') {
        addBeat('dialogue', value, activeCharacter, 'idle', nextExpression,
          nextDuration ?? estimateDuration(value, 'dialogue'));
        nextExpression = 'neutral';
        nextDuration = null;
      }
      continue;
    }

    if (isSceneHeading(line)) {
      flushDialogue();
      flushAction();
      startScene(line);
      continue;
    }

    if (isCharacterCue(line)) {
      flushDialogue();
      flushAction();
      activeCharacter = line.replace(/\s*\(.*\)$/, '').trim();
      dialogueSpeaker = activeCharacter;
      continue;
    }

    if (dialogueSpeaker) {
      const parenthetical = line.match(/^\((.*?)\)$/);
      if (parenthetical) {
        nextExpression = normalizeExpression(parenthetical[1]);
      } else {
        dialogueLines.push(line);
      }
      continue;
    }

    actionLines.push(line);
  }

  flushDialogue();
  flushAction();

  const beats = scenes.flatMap(item => item.beats);
  if (!beats.length) throw new Error('No usable scene, action, or dialogue beats were found.');
  let cursor = 0;
  for (const beat of beats) {
    beat.start = cursor;
    cursor += beat.duration;
    beat.end = cursor;
  }
  return {
    scenes: scenes.filter(item => item.beats.length),
    beats,
    duration: cursor,
    warnings
  };
}

export function createScenarioDirector() {
  let beats = [];
  let duration = 0;
  let time = 0;
  let index = -1;
  let playing = false;

  const snapshot = (changed = false, finished = false) => ({
    beat: index >= 0 ? beats[index] || null : null,
    index,
    changed,
    finished,
    playing,
    time,
    duration,
    progress: duration > 0 ? clamp(time / duration, 0, 1) : 0
  });

  return {
    load(scenario) {
      if (!scenario || !Array.isArray(scenario.beats) || !scenario.beats.length) {
        throw new Error('The scenario has no animation beats.');
      }
      beats = scenario.beats;
      duration = Number(scenario.duration) || beats.reduce((sum, beat) => sum + beat.duration, 0);
      time = 0;
      index = -1;
      playing = false;
      return snapshot();
    },
    play() {
      if (!beats.length) return snapshot();
      time = 0;
      index = -1;
      playing = true;
      return this.update(0);
    },
    stop() {
      playing = false;
      time = 0;
      index = -1;
      return snapshot();
    },
    seek(seconds) {
      time = clamp(Number(seconds) || 0, 0, duration);
      const next = beats.findIndex((beat, i) => time >= beat.start && (time < beat.end || i === beats.length - 1));
      const changed = next !== index;
      index = next;
      return snapshot(changed, time >= duration);
    },
    update(deltaSeconds) {
      if (!playing) return snapshot();
      if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
        throw new RangeError('Scenario director requires a finite non-negative delta.');
      }
      time = Math.min(duration, time + deltaSeconds);
      const next = beats.findIndex((beat, i) => time >= beat.start && (time < beat.end || i === beats.length - 1));
      const changed = next !== index;
      index = next;
      const finished = time >= duration;
      if (finished) playing = false;
      return snapshot(changed, finished);
    },
    get isPlaying() { return playing; },
    get duration() { return duration; },
    get time() { return time; }
  };
}
