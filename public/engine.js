// No prompts or model credentials are saved in this module.
const languages = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
};

export async function deviceState(engine = globalThis.LanguageModel) {
  try {
    return await engine.availability(languages);
  } catch {
    return 'unavailable';
  }
}
export async function installDevice(signal, notify, engine = globalThis.LanguageModel) {
  const session = await engine.create({
    ...languages,
    signal,
    monitor(m) {
      m.addEventListener('downloadprogress', (e) => {
        if (!signal.aborted) notify(Math.round(100 * e.loaded));
      });
    },
  });
  session.destroy();
}

export function contextFor(turns, question, local = false) {
  let budget = (local ? 10000 : 30000) - question.length;
  const history = [];
  for (let i = turns.length - 1; i >= 0 && history.length < (local ? 3 : 6); i--) {
    const { q, a, interrupted } = turns[i];
    if (interrupted || !q || !a) continue;
    budget -= q.length + a.length;
    if (budget < 0) break;
    history.unshift({ q, a });
  }
  return history;
}

export async function deviceChat(
  { question, history, instruction },
  signal,
  onText,
  engine = globalThis.LanguageModel,
) {
  if ((await deviceState(engine)) !== 'available') throw Error('device');
  signal.throwIfAborted();
  const initialPrompts = [
    {
      role: 'system',
      content:
        'You are BrumGPT, a supportive programming tutor. Use British English. Preserve indentation. Put code in triple backtick fences with a language label. Do not ask for secrets. Never claim to have run code. ' +
        instruction,
    },
    ...history.flatMap(({ q, a }) => [
      { role: 'user', content: q },
      { role: 'assistant', content: a },
    ]),
  ];
  const session = await engine.create({ ...languages, initialPrompts, signal });
  try {
    signal.throwIfAborted();
    if (session.promptStreaming) {
      const tokens = session.promptStreaming(question, { signal });
      for await (const token of tokens) onText(token);
    } else onText(await session.prompt(question, { signal }));
  } finally {
    session.destroy();
  }
  return { model: 'On-device AI' };
}

export async function events(stream, onText) {
  if (!stream) throw Error('empty');
  let buffer = '',
    model = '',
    finished = false,
    truncated = false,
    gotText = false;
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  function line(value) {
    if (!value.startsWith('data:')) return;
    const payload = value.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') {
      finished = true;
      return;
    }
    const chunk = JSON.parse(payload),
      choice = chunk.choices?.[0];
    if (chunk.error || choice?.finish_reason === 'error') throw Error('provider');
    if (typeof chunk.model === 'string') model = chunk.model;
    const text = choice?.delta?.content;
    if (typeof text === 'string' && text) {
      gotText = true;
      onText(text);
    }
    if (choice?.finish_reason === 'length') truncated = true;
    if (choice?.finish_reason === 'content_filter') throw Error('filtered');
  }
  try {
    while (!finished) {
      const { value, done } = await reader.read();
      if (done) {
        line(buffer);
        break;
      }
      buffer += value;
      if (buffer.length > 1000000) throw Error('size');
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const item of lines) {
        line(item);
        if (finished) break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (!finished || !gotText) throw Error('empty');
  return { model: model || 'OpenRouter', truncated };
}

export async function api(path, body, signal) {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw Error(String(response.status));
  return response;
}
