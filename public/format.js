// All non-static text goes through this escape function or DOM textContent.
export function escapeText(text) {
  return String(text ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[c],
  );
}
export function blocks(reply) {
  const result = [];
  let code = false,
    language = '',
    buffer = [];
  function flush() {
    const text = buffer.join('\n');
    if (text.trim()) result.push({ code, language, text: code ? text : text.trim() });
    buffer = [];
  }
  for (const line of reply.split(/\r?\n/)) {
    const marker = /^\s*\x60{3}([\w+.#-]*)\s*$/.exec(line);
    if (marker && (!code || !marker[1])) {
      flush();
      code = !code;
      language = code ? marker[1] : '';
    } else buffer.push(line);
  }
  flush();
  return result;
}
export function prose(text) {
  return escapeText(text)
    .replace(/\x60([^\x60\n]+)\x60|\*\*([^*\n]+)\*\*/g, (_, code, bold) =>
      code ? '<code>' + code + '</code>' : '<strong>' + bold + '</strong>',
    )
    .replace(/^#{1,4} (.+)$/gm, '<strong>$1</strong>')
    .replace(/^[-*] /gm, '• ');
}
export function heading(q) {
  const line = q.trim().split(/\r?\n/, 1)[0];
  return line.length > 72 ? line.slice(0, 71) + '…' : line;
}
export function checkAnswer(solved, exercises, step, index) {
  const right = exercises[step]?.correct === index && Number.isInteger(index);
  if (right && !solved.includes(step)) solved.push(step);
  return right;
}
export function readChats(json) {
  let items;
  try {
    items = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(items)) return [];
  return items
    .filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        /^[0-9a-f-]{36}$/.test(item.id) &&
        typeof item.title === 'string' &&
        Number.isFinite(item.time) &&
        Array.isArray(item.turns) &&
        item.turns.length &&
        item.turns.every(
          (t) =>
            t &&
            typeof t.q === 'string' &&
            typeof t.a === 'string' &&
            (!t.model || typeof t.model === 'string') &&
            (!t.mode || typeof t.mode === 'string'),
        ),
    )
    .slice(0, 60);
}
