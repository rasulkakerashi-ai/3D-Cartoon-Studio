/**
 * Small bounded editor history. Snapshots are plain serializable data so
 * commands can restore pose, root motion and timeline state atomically.
 */
export function createHistoryStack({ limit = 80 } = {}) {
  const undoStack = [];
  const redoStack = [];
  let lastSnapshot = '';
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function push(snapshot) {
    const serialized = JSON.stringify(snapshot);
    if (serialized === lastSnapshot) return false;
    undoStack.push(clone(snapshot));
    if (undoStack.length > limit) undoStack.shift();
    redoStack.length = 0;
    lastSnapshot = serialized;
    return true;
  }
  function undo(current) {
    if (!undoStack.length) return null;
    redoStack.push(clone(current));
    const previous = undoStack.pop();
    lastSnapshot = JSON.stringify(previous);
    return clone(previous);
  }
  function redo(current) {
    if (!redoStack.length) return null;
    undoStack.push(clone(current));
    const next = redoStack.pop();
    lastSnapshot = JSON.stringify(next);
    return clone(next);
  }
  return {
    push, undo, redo,
    clear() { undoStack.length = 0; redoStack.length = 0; lastSnapshot = ''; },
    get canUndo() { return undoStack.length > 0; },
    get canRedo() { return redoStack.length > 0; },
    get size() { return undoStack.length; }
  };
}
