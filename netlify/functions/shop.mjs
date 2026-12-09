// Netlify Function that serves every storefront route by running the original
// Node-style handler in api/index.js (req/res) behind a Web Request/Response adapter.
// netlify.toml rewrites all requests that don't match a static file in public/ to here.
import { Readable } from 'node:stream';
import { appRequire } from '../app-require.mjs';

let handlerPromise;

// Loads api/index.js once. The commit ref and message only exist at build time on Netlify,
// so scripts/build.js saves them to data/build-info.json and they are restored here before
// lib/engine.js reads COMMIT_REF at load time.
function loadHandler() {
  if (!handlerPromise) {
    handlerPromise = (async () => {
      const D = appRequire('lib/data.js');
      try {
        const info = D.read('build-info.json');
        if (info.COMMIT_REF && !process.env.COMMIT_REF) process.env.COMMIT_REF = info.COMMIT_REF;
        if (info.COMMIT_MESSAGE && !process.env.COMMIT_MESSAGE) process.env.COMMIT_MESSAGE = info.COMMIT_MESSAGE;
      } catch (e) { /* local runs without a Netlify build */ }
      return appRequire('api/index.js');
    })();
  }
  return handlerPromise;
}

// Visitor location in the headers the storefront's visit tracking reads.
function geoHeaders(geo) {
  if (!geo) return {};
  const enc = (v) => (v === undefined || v === null ? '' : encodeURIComponent(String(v)));
  return {
    'x-vercel-ip-country': geo.country?.code || '',
    'x-vercel-ip-city': enc(geo.city),
    'x-vercel-ip-country-region': enc(geo.subdivision?.code),
    'x-vercel-ip-latitude': geo.latitude === undefined ? '' : String(geo.latitude),
    'x-vercel-ip-longitude': geo.longitude === undefined ? '' : String(geo.longitude),
  };
}

const NULL_BODY = new Set([101, 204, 205, 304]);

class NodeResponse {
  constructor(onEnd) {
    this.statusCode = 200;
    this.statusMessage = '';
    this.headersSent = false;
    this.finished = false;
    this._headers = new Map();
    this._chunks = [];
    this._onEnd = onEnd;
  }
  setHeader(name, value) { this._headers.set(String(name).toLowerCase(), value); return this; }
  getHeader(name) { return this._headers.get(String(name).toLowerCase()); }
  hasHeader(name) { return this._headers.has(String(name).toLowerCase()); }
  removeHeader(name) { this._headers.delete(String(name).toLowerCase()); }
  getHeaders() { return Object.fromEntries(this._headers); }
  writeHead(status, msgOrHeaders, maybeHeaders) {
    this.statusCode = status;
    const h = typeof msgOrHeaders === 'object' ? msgOrHeaders : maybeHeaders;
    if (h) for (const [k, v] of Object.entries(h)) this.setHeader(k, v);
    return this;
  }
  write(chunk, encoding) {
    if (chunk !== undefined && chunk !== null && chunk !== '') {
      this._chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(typeof chunk === 'string' ? chunk : String(chunk), typeof encoding === 'string' ? encoding : 'utf8'));
    }
    this.headersSent = true;
    return true;
  }
  end(chunk, encoding) {
    if (this.finished) return this;
    if (typeof chunk === 'function') chunk = undefined;
    this.write(chunk, encoding);
    this.finished = true;
    this._onEnd();
    return this;
  }
  on() { return this; }
  once() { return this; }
  toResponse(method) {
    const headers = new Headers();
    for (const [k, v] of this._headers) {
      if (Array.isArray(v)) for (const x of v) headers.append(k, String(x));
      else if (v !== undefined && v !== null) headers.set(k, String(v));
    }
    const body = NULL_BODY.has(this.statusCode) || method === 'HEAD' ? null : Buffer.concat(this._chunks);
    return new Response(body, { status: this.statusCode, headers });
  }
}

export default async function shop(request, context) {
  const handler = await loadHandler();
  // Deploy details are only exposed per request on Netlify.
  if (context?.deploy?.context && !process.env.CONTEXT) process.env.CONTEXT = context.deploy.context;
  if (context?.deploy?.id && !process.env.DEPLOY_ID) process.env.DEPLOY_ID = context.deploy.id;

  const url = new URL(request.url);
  const headers = { ...geoHeaders(context?.geo) };
  for (const [k, v] of request.headers) headers[k] = v;
  headers.host = headers.host || url.host;
  headers['x-forwarded-host'] = headers['x-forwarded-host'] || url.host;
  headers['x-forwarded-proto'] = headers['x-forwarded-proto'] || url.protocol.replace(':', '');

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const body = hasBody ? Buffer.from(await request.arrayBuffer()) : null;
  const req = Readable.from(body && body.length ? [body] : []);
  req.method = request.method;
  req.url = url.pathname + url.search;
  req.headers = headers;
  req.socket = req.connection = { remoteAddress: context?.ip, encrypted: url.protocol === 'https:' };

  let ended;
  const done = new Promise((resolve) => { ended = resolve; });
  const res = new NodeResponse(() => ended());

  const run = Promise.resolve().then(() => handler(req, res)).catch((e) => {
    console.error(e);
    if (!res.finished) { res.statusCode = 500; res.end('Internal error'); }
  });
  await Promise.race([done, run]);
  if (!res.finished) res.end();
  // Work the handler continues after sending the response (e.g. basket reminders).
  if (typeof context?.waitUntil === 'function') context.waitUntil(run);

  return res.toResponse(request.method);
}
