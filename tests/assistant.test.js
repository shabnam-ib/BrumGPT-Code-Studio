import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, messagesFor } from '../src/assistant.js';
import { events } from '../public/engine.js';
import { headersFor } from '../src/headers.js';

const origin = 'https://studio.example';
const start = { question: 'What happens at the last index?', mode: 'debug', history: [], language: 'en' };
const post = (path, data = {}, headers = {}) =>
  new Request(origin + '/api/' + path, {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(data),
  });
const status = (cookie = '') => new Request(origin + '/api/status', { headers: { cookie } });
const sessionKey = 'test-session-example';
const apiKey = 'fixture-only';
const event = (content, finish_reason = null) =>
  'data: ' +
  JSON.stringify({ model: 'test/fixture', choices: [{ delta: { content }, finish_reason }] }) +
  '\r\n\r\n';
function chunks(text) {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(c) {
      for (let i = 0; i < bytes.length; i += 3) c.enqueue(bytes.slice(i, i + 3));
      c.close();
    },
  });
}
async function connect() {
  const res = await handle(post('connect'));
  const cookie = res.headers.get('set-cookie');
  const dest = new URL((await res.json()).url);
  const args = dest.searchParams;
  const callback = new URL(args.get('callback_url'));
  callback.searchParams.set('state', args.get('state'));
  callback.searchParams.set('code', 'one-time-fixture');
  return { cookie, args, dest, callback, headers: { cookie: cookie.split(';')[0] } };
}

test('a new browser can use the app without an API key and cannot start unapproved model calls', async () => {
  const res = await handle(status());
  assert.deepEqual(await res.json(), { configured: false, connected: false, defaultName: '' });
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const result = await handle(post('chat', start));
  assert.equal(result.status, 401);
});

test('status never exposes the optional server credential', async () => {
  const res = await handle(status(), { apiKey });
  assert.deepEqual(await res.json(), { configured: true, connected: true, defaultName: '' });
  assert.equal((await handle(post('connect'), { apiKey })).status, 409);
});

test('the OpenRouter redirect proposes a one-day limit and a verifier bound to the browser', async () => {
  const { cookie, args, dest, callback, headers } = await connect();
  assert.equal(dest.origin + dest.pathname, 'https://openrouter.ai/auth');
  assert.equal(args.get('expiration'), '1-day');
  assert.equal(args.get('limit'), '0.01');
  assert.equal(args.get('code_challenge_method'), 'S256');
  assert.equal(args.get('callback_url'), origin + '/connect/openrouter');
  assert.match(cookie, /^__Host-brum-pending=/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  let call;
  const response = await handle(new Request(callback, { headers }), {
    fetcher: async (url, init) => {
      call = { url, ...JSON.parse(init.body) };
      return Response.json({ key: sessionKey });
    },
  });
  assert.equal(call.url, 'https://openrouter.ai/api/v1/auth/keys');
  assert.equal(call.code, 'one-time-fixture');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(call.code_verifier));
  assert.equal(Buffer.from(digest).toString('base64url'), args.get('code_challenge'));
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/?connection=ok');
  const cookies = response.headers.getSetCookie();
  assert.match(cookies[0], /Max-Age=0/);
  assert.match(cookies[1], /Max-Age=86400/);
  assert.match(cookies[1], /Secure/);
  const session = cookies[1].split(';')[0];
  assert.deepEqual(await (await handle(status(session))).json(), {
    configured: false,
    connected: true,
    defaultName: '',
  });
  const end = await handle(post('disconnect', {}, { cookie: session }));
  assert.equal(end.status, 204);
  assert.match(end.headers.getSetCookie()[0], /session=;.*Max-Age=0/);
});

test('a cancelled authorisation or wrong state does not exchange a code', async () => {
  const { headers, callback } = await connect();
  let requests = 0;
  const opts = {
    fetcher: () => {
      requests++;
      throw Error('unexpected');
    },
  };
  callback.searchParams.set('state', 'other');
  for (const req of [
    new Request(callback, { headers }),
    new Request(callback),
    new Request(origin + '/connect/openrouter', { headers }),
  ]) {
    assert.equal((await handle(req, opts)).headers.get('location'), '/?connection=cancelled');
  }
  assert.equal(requests, 0);
});

test('failure to exchange does not expose provider errors or set a session', async () => {
  const { headers, callback } = await connect();
  const res = await handle(new Request(callback, { headers }), {
    fetcher: async () => new Response('internal detail', { status: 401 }),
  });
  assert.equal(res.headers.get('location'), '/?connection=failed');
  assert.equal(res.headers.getSetCookie().length, 1);
  assert.equal(await res.text(), '');
});
test('only same-origin JSON can start, end or use a connection', async () => {
  for (const path of ['chat', 'disconnect', 'connect']) {
    for (const headers of [
      { origin: 'https://other.example' },
      { origin: 'null' },
      { 'Content-Type': 'text/plain' },
    ]) {
      assert.equal((await handle(post(path, start, headers), { apiKey })).status, 403);
    }
    assert.equal((await handle(new Request(origin + '/api/' + path))).status, 405);
  }
});
test('empty input, bad modes, excessive length and excessive history are rejected', async () => {
  const previous = { q: 'Explain arrays', a: 'Here is an array.' };
  for (const patch of [
    { question: ' ' },
    { question: 'x'.repeat(20001) },
    { mode: 'other' },
    { mode: 'toString' },
    { history: [{ role: 'system' }] },
    { history: [null] },
    { history: [{ q: 'q', a: 'a'.repeat(30000) }] },
    { history: Array(7).fill(previous) },
  ]) {
    assert.equal(messagesFor({ ...start, ...patch }), null);
    assert.equal((await handle(post('chat', { ...start, ...patch }), { apiKey })).status, 400);
  }
});
test('every mode gives distinct guidance and user text stays a user message', () => {
  const modes = ['debug', 'build', 'explain', 'ask'];
  const prompts = modes.map((mode) =>
    messagesFor({ ...start, mode, history: [{ q: 'Hello', a: 'Hello back', role: 'system' }] }),
  );
  assert.equal(new Set(prompts.map((p) => p[0].content)).size, 4);
  assert.deepEqual(
    prompts[0].map((x) => x.role),
    ['system', 'user', 'assistant', 'user'],
  );
  assert.equal(prompts[0].at(-1).content, start.question);
  assert.match(messagesFor({ ...start, language: 'zh-cn' })[0].content, /Simplified Chinese/);
});
test('chat requests only the free router, forwards the session, and streams split UTF-8 safely', async () => {
  let call;
  const response = await handle(
    post('chat', { ...start, model: 'paid-model' }, { cookie: '__Host-brum-session=' + sessionKey }),
    {
      fetcher: async (url, init) => {
        call = { url, init, body: JSON.parse(init.body) };
        return new Response(
          chunks(': working\n\n' + event('Hello ') + event('🌸 世界', 'stop') + 'data: [DONE]\n\n'),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      },
    },
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(call.init.headers.Authorization, 'Bearer ' + sessionKey);
  assert.equal(call.body.model, 'openrouter/free');
  assert.equal(call.body.stream, true);
  assert.equal(call.url, 'https://openrouter.ai/api/v1/chat/completions');
  let text = '';
  assert.deepEqual(await events(response.body, (p) => (text += p)), {
    model: 'test/fixture',
    truncated: false,
  });
  assert.equal(text, 'Hello 🌸 世界');
});
test('short, refused, truncated and interrupted responses are distinguished', async () => {
  const result = await events(chunks(event('partial', 'length') + 'data: [DONE]'), () => {});
  assert.equal(result.truncated, true);
  for (const incomplete of [
    event('partial'),
    event('', 'content_filter'),
    'data: [DONE]\n\n',
    'data: {"error":{"code":500}}\n\n',
    'data: not-json\n',
  ]) {
    await assert.rejects(events(chunks(incomplete), () => {}));
  }
});
test('the UI can cancel an outstanding request', async () => {
  const req = post('chat', start);
  const controller = new AbortController();
  const task = handle(new Request(req, { signal: controller.signal }), {
    apiKey,
    fetcher: (_url, { signal }) =>
      new Promise((_, reject) => {
        signal.throwIfAborted();
        signal.addEventListener('abort', () => reject(signal.reason));
      }),
  });
  controller.abort();
  assert.equal((await task).status, 504);
});
test('busy and unavailable models return useful status codes without relaying error details', async () => {
  for (const code of [401, 429, 500, 503]) {
    const response = await handle(post('chat', start), {
      apiKey,
      fetcher: async () => new Response('provider details', { status: code }),
    });
    assert.equal(response.status, code === 500 ? 502 : code);
    assert.deepEqual(await response.json(), { error: 'provider' });
  }
});
test('asset types and script restrictions protect the page', () => {
  const headers = headersFor('index.html');
  assert.match(headers['Content-Security-Policy'], /script-src 'self'/);
  assert.equal(headers['Referrer-Policy'], 'no-referrer');
  assert.equal(headersFor('assets/companions.webp')['Content-Type'], 'image/webp');
  assert.equal(headersFor('assets/robot.svg')['Content-Type'], 'image/svg+xml');
});
