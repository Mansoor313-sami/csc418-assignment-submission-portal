// Only the GitHub webhook may reach Jenkins from the internet. The tunnel points
// here, not at Jenkins, so the login page is never public. Requests must be a
// POST to /github-webhook/ signed with the webhook secret.
import http from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = process.env.WEBHOOK_SECRET;
const jenkins = process.env.JENKINS_URL || 'http://jenkins:8080';
if (!secret) throw new Error('WEBHOOK_SECRET is required.');

const signed = (body, header = '') => {
  const expected = Buffer.from('sha256=' + createHmac('sha256', secret).update(body).digest('hex'));
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

http.createServer(async (req, res) => {
  const event = req.headers['x-github-event'] || 'none';
  const reply = (status, text) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.url} event=${event} -> ${status}`);
    res.writeHead(status, { 'Content-Type': 'text/plain' }).end(text);
  };
  try {
    if (req.method !== 'POST' || req.url !== '/github-webhook/') return reply(404, 'Not found');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > 5e6) return reply(413, 'Too large');
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    if (!signed(body, req.headers['x-hub-signature-256'])) return reply(401, 'Invalid signature');
    const headers = Object.fromEntries(['content-type', 'x-github-event', 'x-github-delivery', 'user-agent'].filter(name => req.headers[name]).map(name => [name, req.headers[name]]));
    const answer = await fetch(jenkins + '/github-webhook/', { method: 'POST', headers, body });
    reply(answer.status, `Jenkins answered ${answer.status}`);
  } catch (error) { console.error(error.message); reply(502, 'Jenkins is not reachable'); }
}).listen(8090, '0.0.0.0', () => console.log('Webhook relay ready on port 8090'));
