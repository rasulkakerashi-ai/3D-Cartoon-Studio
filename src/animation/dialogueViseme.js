const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const lerp = (a, b, t) => a + (b - a) * t;

function shapeFor(character) {
  if (/[bmpبمپ]/u.test(character)) return { open: 0.12, width: 0.98 };
  if (/[aáàâäæااآآ]/u.test(character)) return { open: 1.32, width: 1.18 };
  if (/[eéiíyی]/u.test(character)) return { open: 0.72, width: 0.86 };
  if (/[oóuúwو]/u.test(character)) return { open: 0.96, width: 0.92 };
  if (/\s|[,.!?;:،؛؟.!]/u.test(character)) return { open: 0.16, width: 1 };
  return { open: 0.48, width: 1.04 };
}

/**
 * Deterministic lightweight viseme approximation for dialogue animation.
 * It is not phoneme recognition: it maps grapheme classes to open, narrow,
 * rounded and closed mouth poses, synchronized to the beat's absolute time.
 */
export function sampleDialogueViseme(text, time, start = 0, end = 1) {
  const characters = [...String(text || '').toLowerCase()];
  if (!characters.length) return { open: 1, width: 1 };
  const duration = Math.max(0.15, Number(end) - Number(start));
  const progress = clamp((Number(time) - Number(start)) / duration, 0, 0.999999);
  const position = progress * characters.length;
  const index = Math.min(characters.length - 1, Math.floor(position));
  const phase = position - index;
  const a = shapeFor(characters[index]);
  const b = shapeFor(characters[Math.min(index + 1, characters.length - 1)]);
  const eased = phase * phase * (3 - 2 * phase);
  return {
    open: clamp(lerp(a.open, b.open, eased), 0.1, 1.4),
    width: clamp(lerp(a.width, b.width, eased), 0.75, 1.25)
  };
}
