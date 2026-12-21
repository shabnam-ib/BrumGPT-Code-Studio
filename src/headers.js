const types = {
  html: 'text/html; charset=UTF-8',
  css: 'text/css; charset=UTF-8',
  js: 'text/javascript; charset=UTF-8',
  ttf: 'font/ttf',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  txt: 'text/plain',
};
export function headersFor(name) {
  return {
    'Content-Type': types[name.split('.').at(-1)] || 'application/octet-stream',
    'Cache-Control': name.startsWith('assets/') ? 'private, max-age=86400' : 'no-cache',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  };
}
