import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { handle } from './src/assistant.js';
import { headersFor } from './src/headers.js';

const port = Number(process.env.PORT || 3000);
const host = '127.0.0.1';
const base = new URL('./public/', import.meta.url);
const allowed = new Set(['localhost:' + port, host + ':' + port]);

export async function serve(path, request) {
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (!/^(?:assets\/)?[a-z0-9_-]+\.(?:css|js|html|svg|webp|ttf|txt)$/i.test(name))
    return new Response(null, { status: 404 });
  try {
    const file = await readFile(new URL(name, base));
    return new Response(request.method === 'HEAD' ? null : file, { headers: headersFor(name) });
  } catch {
    return new Response(null, { status: 404 });
  }
}

const app = createServer(async (req, res) => {
  try {
    if (!allowed.has(req.headers.host)) {
      res.writeHead(403).end();
      return;
    }
    const origin = 'http://' + req.headers.host;
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    let bytes = 0;
    const chunks = [];
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 200000) {
        res.writeHead(413).end();
        return;
      }
      chunks.push(chunk);
    }
    const request = new Request(origin + req.url, {
      method: req.method,
      headers: req.headers,
      signal: controller.signal,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const response = await handle(request, { serve, apiKey: process.env.OPENROUTER_API_KEY?.trim() });
    const headers = Object.fromEntries(response.headers);
    if (headers['set-cookie']) headers['set-cookie'] = response.headers.getSetCookie();
    res.writeHead(response.status, headers);
    if (response.body) await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
});
app.listen(port, host, () => console.log('BrumGPT Code Studio is ready at http://localhost:' + port));
