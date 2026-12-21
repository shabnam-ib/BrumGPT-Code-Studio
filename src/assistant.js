// Shared Web Request/Response handler for the local server and the private site.
const provider = 'https://openrouter.ai';
const modes = {
  ask: 'Answer the question directly. Give a small example where it helps.',
  debug: 'Find the cause of the bug, show a minimal fix, then propose one test that would have caught it.',
  explain: 'Walk through the idea step by step. Trace a small concrete example and name a common mistake.',
  build: 'Help plan a small first version, then give working starter code and a way to check it.',
};
const asJson = (value, status = 200, extra = {}) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store', ...extra } });
const failure = (status, error) => asJson({ error }, status);
const base64url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const fresh = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export function messagesFor(body) {
  if (
    !body ||
    !Object.hasOwn(modes, body.mode) ||
    typeof body.mode !== 'string' ||
    typeof body.question !== 'string' ||
    !body.question.trim() ||
    body.question.length > 20000 ||
    !Array.isArray(body.history) ||
    body.history.length > 6
  )
    return null;
  const messages = [
    {
      role: 'system',
      content: [
        'You are BrumGPT, a thoughtful coding partner for girls and women learning software development.',
        "Be direct, kind and technically precise. Respect the user’s experience. Don't assume a skill level.",
        'Use short paragraphs. Use fenced code blocks labelled with the language. Preserve indentation.',
        'Never claim you ran code or read a file unless the user provided the results. Never ask for passwords or credentials.',
        body.language === 'zh-cn'
          ? 'Reply in Simplified Chinese.'
          : 'Use British English unless asked for another language.',
        modes[body.mode],
      ].join(' '),
    },
  ];
  let length = body.question.length;
  for (const item of body.history) {
    if (
      !item ||
      typeof item.q !== 'string' ||
      !item.q.trim() ||
      typeof item.a !== 'string' ||
      !item.a.trim()
    )
      return null;
    length += item.q.length + item.a.length;
    if (length > 30000) return null;
    messages.push({ role: 'user', content: item.q }, { role: 'assistant', content: item.a });
  }
  messages.push({ role: 'user', content: body.question });
  return messages;
}

export async function handle(request, { serve, fetcher = fetch, apiKey = '', defaultName = '' } = {}) {
  const url = new URL(request.url);
  const path = url.pathname;
  const tls = url.protocol === 'https:';
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  const prefix = tls ? '__Host-brum-' : 'brum-local-';
  const read = (name) =>
    (request.headers.get('cookie') ?? '')
      .split(';')
      .map((x) => x.trim())
      .find((x) => x.startsWith(prefix + name + '='))
      ?.slice(prefix.length + name.length + 1) ?? '';
  const cookie = (name, value, seconds) =>
    prefix +
    name +
    '=' +
    value +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
    seconds +
    (tls ? '; Secure' : '');
  const auth = apiKey || read('session');
  if (path === '/api/status' && request.method === 'GET') {
    return asJson({ connected: !!auth, configured: !!apiKey, defaultName });
  }
  if (path === '/connect/openrouter' && request.method === 'GET') {
    // Keep both the short-lived verifier and the final credential inaccessible to page JavaScript.
    const redirect = (status, key) => {
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
        Location: '/?connection=' + status,
      });
      headers.append('Set-Cookie', cookie('pending', '', 0));
      if (key) headers.append('Set-Cookie', cookie('session', key, 86400));
      return new Response(null, { status: 303, headers });
    };
    const [state, verifier] = read('pending').split('.');
    const code = url.searchParams.get('code');
    if (!code || code.length > 2000 || !state || !verifier || state !== url.searchParams.get('state'))
      return redirect('cancelled');
    try {
      const response = await fetcher(provider + '/api/v1/auth/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
      });
      if (!response.ok) return redirect('failed');
      const { key } = await response.json();
      if (typeof key !== 'string' || !/^[A-Za-z0-9._~-]{12,1024}$/.test(key)) return redirect('failed');
      return redirect('ok', key);
    } catch {
      return redirect('failed');
    }
  }
  if (!path.startsWith('/api/')) {
    if (!['GET', 'HEAD'].includes(request.method)) return failure(405, 'method');
    return serve?.(path, request) ?? failure(404, 'missing');
  }
  if (request.method !== 'POST') return failure(405, 'method');
  if (!tls && !local) return failure(403, 'https');
  if (
    request.headers.get('origin') !== url.origin ||
    !/^application\/json(?:;|$)/i.test(request.headers.get('content-type') ?? '')
  )
    return failure(403, 'origin');
  if (path === '/api/connect') {
    if (apiKey) return failure(409, 'configured');
    const verifier = fresh(),
      state = fresh();
    const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
    const target = new URL(provider + '/auth');
    target.search = new URLSearchParams({
      callback_url: url.origin + '/connect/openrouter',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
      key_label: 'BrumGPT Code Studio',
      expiration: '1-day',
      limit: '0.01',
    }).toString();
    return asJson({ url: target.href }, 200, {
      'Set-Cookie': cookie('pending', state + '.' + verifier, 600),
    });
  }
  if (path === '/api/disconnect') {
    const headers = new Headers({ 'Cache-Control': 'no-store' });
    headers.append('Set-Cookie', cookie('session', '', 0));
    headers.append('Set-Cookie', cookie('pending', '', 0));
    return new Response(null, { status: 204, headers });
  }
  if (path !== '/api/chat') return failure(404, 'missing');
  if (!auth) return failure(401, 'connect');
  if (Number(request.headers.get('content-length')) > 200000) return failure(413, 'size');
  let messages;
  try {
    const input = await request.text();
    if (input.length > 180000) return failure(413, 'size');
    messages = messagesFor(JSON.parse(input));
  } catch {
    return failure(400, 'input');
  }
  if (!messages) return failure(400, 'input');
  const timeout = AbortSignal.timeout(150000);
  const signal = request.signal && AbortSignal.any ? AbortSignal.any([request.signal, timeout]) : timeout;
  try {
    const response = await fetcher(provider + '/api/v1/chat/completions', {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        Authorization: 'Bearer ' + auth,
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        'X-Title': 'BrumGPT Code Studio',
      },
      body: JSON.stringify({ model: 'openrouter/free', messages, stream: true, max_tokens: 2200 }),
    });
    if (!response.ok) {
      const status = [400, 401, 402, 403, 413, 429, 503, 504].includes(response.status)
        ? response.status
        : 502;
      return failure(status, 'provider');
    }
    if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream'))
      return failure(502, 'provider');
    return new Response(response.body, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return failure(signal.aborted ? 504 : 502, 'provider');
  }
}
