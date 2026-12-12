/** Serialized into the opaque draft iframe. Keep this function self-contained. */
export function installEditorBridge(nonce, parentOrigin = null) {
  let selected = null;
  let dragId = null;
  let sequence = 0;
  const types = { select: 'isymarket.editor.select', rect: 'isymarket.editor.rect', drop_move: 'isymarket.editor.drop_move', inline_text: 'isymarket.editor.inline_text', history: 'isymarket.editor.history' };
  const resolvedParentOrigin = parentOrigin || (() => { try { return new URL(document.referrer).origin; } catch { return null; } })();
  const opaqueTarget = String.fromCharCode(42);
  const emit = (type, payload = {}) => window.parent.postMessage({ type: types[type], nonce, sequence: ++sequence, parentOrigin: resolvedParentOrigin, ...payload }, resolvedParentOrigin || opaqueTarget);
  const nodeFor = (id) => Array.from(document.querySelectorAll('[data-node-id]')).find(el => el.getAttribute('data-node-id') === id);
  const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; };
  function emitRect() { const el = nodeFor(selected); if (el) emit('rect', { nodeId: selected, rect: rectOf(el) }); }
  function mark(id) {
    document.querySelectorAll('[data-ism-sel]').forEach(el => el.removeAttribute('data-ism-sel'));
    const el = nodeFor(id); selected = el ? id : null;
    if (el) { el.setAttribute('data-ism-sel', '1'); emitRect(); }
  }
  const clearDrop = () => document.querySelectorAll('[data-ism-drop]').forEach(el => el.removeAttribute('data-ism-drop'));
  document.querySelectorAll('.ism-page > [data-node-id]').forEach(el => {
    el.setAttribute('draggable', 'true');
    el.addEventListener('dragstart', e => {
      if (e.target.closest('[contenteditable]')) { e.preventDefault(); return; }
      dragId = el.getAttribute('data-node-id'); el.setAttribute('data-ism-dragging', '1');
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId);
    });
    el.addEventListener('dragend', () => { el.removeAttribute('data-ism-dragging'); clearDrop(); dragId = null; });
    const markDrop = e => {
      if (!dragId || dragId === el.getAttribute('data-node-id')) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      const r = el.getBoundingClientRect(); clearDrop();
      el.setAttribute('data-ism-drop', e.clientY - r.top < r.height / 2 ? 'before' : 'after');
    };
    // A quick release over a nested heading or image can precede dragover.
    el.addEventListener('dragenter', markDrop);
    el.addEventListener('dragover', markDrop);
    el.addEventListener('drop', e => {
      const targetId = el.getAttribute('data-node-id');
      if (!dragId || targetId === dragId) return;
      e.preventDefault(); const position = el.getAttribute('data-ism-drop') || 'after'; clearDrop();
      emit('drop_move', { nodeId: dragId, targetId, position }); dragId = null;
    });
  });
  document.addEventListener('dblclick', e => {
    const text = e.target.closest?.('[data-edit-field]');
    const box = text?.closest('[data-node-id]');
    if (!box || text.hasAttribute('contenteditable')) return;
    const field = text.getAttribute('data-edit-field');
    if (!/^(?:[a-zA-Z0-9_]{1,40}|items\.\d{1,2}\.[qa])$/.test(field)) return;
    e.preventDefault(); e.stopPropagation();
    const original = text.textContent || '';
    text.setAttribute('contenteditable', 'plaintext-only'); text.setAttribute('data-ism-editing', '1'); text.focus();
    let finished = false;
    function finish(commit) {
      if (finished) return; finished = true;
      text.removeAttribute('contenteditable'); text.removeAttribute('data-ism-editing');
      text.removeEventListener('blur', onBlur); text.removeEventListener('keydown', onKey);
      const value = (text.textContent || '').trim();
      if (commit && value !== original) emit('inline_text', { nodeId: box.getAttribute('data-node-id'), field, value: value.slice(0,1200) });
      else if (!commit) text.textContent = original;
    }
    const onBlur = () => finish(true);
    const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); finish(false); } else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); } };
    text.addEventListener('blur', onBlur); text.addEventListener('keydown', onKey);
  }, true);
  document.addEventListener('click', e => {
    if (e.target.closest?.('[contenteditable]')) return;
    const box = e.target.closest?.('[data-node-id]'); if (!box) return;
    if (!e.target.closest?.('summary')) e.preventDefault();
    e.stopPropagation(); const nodeId = box.getAttribute('data-node-id'); mark(nodeId);
    emit('select', { nodeId, rect: rectOf(box) });
  }, true);
  document.addEventListener('keydown', e => {
    if (e.target.closest?.('input,textarea,select,[contenteditable]') || !(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'z' || key === 'y') { e.preventDefault(); emit('history', { direction: key === 'y' || e.shiftKey ? 'redo' : 'undo' }); }
  });
  window.addEventListener('scroll', emitRect, { passive: true }); window.addEventListener('resize', emitRect);
  window.addEventListener('message', e => {
    if (e.source !== window.parent || !e.data || e.data.nonce !== nonce || (resolvedParentOrigin && e.origin !== resolvedParentOrigin)) return;
    if (e.data.type === 'isymarket.editor.highlight' && typeof e.data.nodeId === 'string') mark(e.data.nodeId);
  });
}
