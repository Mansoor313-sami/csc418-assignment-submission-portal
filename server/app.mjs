// HTTP routes for the portal: the web page, the submissions API and /health.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readFile, access, constants } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openStorage } from './storage.mjs';

const webRoot = fileURLToPath(new URL('../web/', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8' };

export async function createPortal({ dataDir, commit = 'local', build = 'local' }) {
  const storage = await openStorage(dataDir);
  const json = (res, status, data) => res
    .writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    .end(JSON.stringify(data));

  async function readBody(req) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 16384) throw Object.assign(new Error('Request is too large.'), { status: 413 });
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { body = null; }
    if (!body || typeof body !== 'object') throw Object.assign(new Error('Send the submission as JSON.'), { status: 400 });
    return body;
  }

  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://portal');

      if (pathname === '/health' && req.method === 'GET') {
        // Healthy means the data directory can be read and written.
        await access(dataDir, constants.R_OK | constants.W_OK);
        await storage.list();
        return json(res, 200, { status: 'healthy', commit, build });
      }
      if (pathname === '/api/info' && req.method === 'GET') {
        return json(res, 200, { commit, build, container: os.hostname() });
      }
      if (pathname === '/api/submissions' && req.method === 'GET') {
        return json(res, 200, await storage.list());
      }
      if (pathname === '/api/submissions' && req.method === 'POST') {
        const result = await storage.save(await readBody(req));
        return json(res, result.ok ? 201 : 400, result);
      }
      if (req.method !== 'GET') return json(res, 404, { error: 'Not found' });

      const file = path.resolve(webRoot, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
      if (!file.startsWith(path.resolve(webRoot) + path.sep)) return json(res, 403, { error: 'Forbidden' });
      let data;
      try { data = await readFile(file); } catch { return json(res, 404, { error: 'Not found' }); }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(data);
    } catch (error) {
      if (!error.status) console.error(error);
      json(res, error.status || 500, { error: error.status ? error.message : 'The portal could not complete the request.' });
    }
  });
}
