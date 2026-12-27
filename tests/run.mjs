// Automated tests. Each test gets its own temporary data directory, so the
// portal's real DATA_DIR is never opened. Results go to the console, to JSON
// (used by the midterm receiver) and to JUnit XML (published by Jenkins).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validateSubmission } from '../web/portal.mjs';
import { createPortal } from '../server/app.mjs';

const valid = {
  name: 'Mansoor Ahmad',
  registration: 'FA23-BSE-037',
  title: 'DevOps Lab Final',
  url: 'https://github.com/example/assignment'
};

async function startPortal(dataDir) {
  const server = await createPortal({ dataDir });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    get: route => fetch(base + route),
    list: async () => (await fetch(base + '/api/submissions')).json(),
    submit: async body => {
      const response = await fetch(base + '/api/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { status: response.status, ...await response.json() };
    },
    stop: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); })
  };
}

const cases = [
  ['Complete details and valid URL are saved and displayed', async portal => {
    const result = await portal.submit(valid);
    assert.equal(result.status, 201);
    const rows = await portal.list();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].registration, valid.registration);
    assert.equal(rows[0].url, valid.url);
  }],
  ['Missing registration number is rejected with a message', async portal => {
    const result = await portal.submit({ ...valid, registration: '' });
    assert.equal(result.status, 400);
    assert.match(result.errors.registration, /required/i);
    assert.equal((await portal.list()).length, 0);
  }],
  ['Invalid submission URL is rejected and not saved', async portal => {
    const result = await portal.submit({ ...valid, url: 'not-a-valid-url' });
    assert.equal(result.status, 400);
    assert.match(result.errors.url, /valid/i);
    assert.equal((await portal.list()).length, 0);
  }],
  ['All required fields reject blank and whitespace values', () => {
    for (const field of Object.keys(valid)) assert.ok(validateSubmission({ ...valid, [field]: '   ' })[field], `${field} accepted a blank value`);
  }],
  ['Unsafe URL protocols are rejected', () => {
    for (const url of ['javascript:alert(1)', 'file:///C:/secret', 'ftp://example.com/file', 'https://']) assert.ok(validateSubmission({ ...valid, url }).url, `${url} was accepted`);
  }],
  ['Multiple submissions are listed with the latest first', async portal => {
    await Promise.all([portal.submit(valid), portal.submit(valid)]);
    await portal.submit({ ...valid, title: 'Second assignment' });
    const rows = await portal.list();
    assert.equal(rows.length, 3);
    assert.equal(rows[0].title, 'Second assignment');
  }],
  ['Invalid attempt does not change an existing saved record', async portal => {
    await portal.submit(valid);
    const before = JSON.stringify(await portal.list());
    await portal.submit({ ...valid, url: 'broken' });
    assert.equal(JSON.stringify(await portal.list()), before);
  }],
  ['Valid input is trimmed before saving', async portal => {
    await portal.submit({ ...valid, name: '  Mansoor Ahmad  ' });
    assert.equal((await portal.list())[0].name, 'Mansoor Ahmad');
  }],
  ['Submissions survive a portal restart on the same data directory', async (portal, dataDir) => {
    await portal.submit(valid);
    await portal.stop();
    const restarted = await startPortal(dataDir);
    try { assert.equal((await restarted.list())[0].title, valid.title); }
    finally { await restarted.stop(); }
  }],
  ['Health endpoint and portal page answer HTTP requests', async portal => {
    const health = await portal.get('/health');
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'healthy');
    assert.match(await (await portal.get('/')).text(), /Submit an assignment/);
  }],
  ['Tests use temporary storage and not the real data directory', async (portal, dataDir) => {
    const real = path.resolve(process.env.DATA_DIR || 'data');
    const modified = () => stat(path.join(real, 'submissions.json')).then(s => s.mtimeMs, () => null);
    assert.ok(path.relative(os.tmpdir(), dataDir) && !path.relative(os.tmpdir(), dataDir).startsWith('..'));
    assert.notEqual(path.resolve(dataDir), real);
    const before = await modified();
    await portal.submit(valid);
    assert.equal(await modified(), before);
    assert.equal(JSON.parse(await readFile(path.join(dataDir, 'submissions.json'), 'utf8')).length, 1);
  }]
];

const tests = [];
for (const [name, execute] of cases) {
  const dataDir = await mkdtemp(path.join(os.tmpdir(), 'portal-test-'));
  const portal = await startPortal(dataDir);
  const start = performance.now();
  let failure = null;
  try { await execute(portal, dataDir); } catch (error) { failure = error.message; }
  tests.push({ name, result: failure === null ? 'passed' : 'failed', failure_message: failure, duration_ms: Math.round(performance.now() - start) });
  if (failure === null) console.log('PASS ' + name);
  else console.error(`FAIL ${name}\n     ${failure.replaceAll('\n', '\n     ')}`);
  await portal.stop();
  await rm(dataDir, { recursive: true, force: true });
}

function git(...args) { try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return 'local'; } }
const failed = tests.filter(test => test.result === 'failed').length;
const suite = process.env.TEST_SUITE || 'Local';
const report = {
  suite,
  repository: process.env.GITHUB_REPOSITORY || 'local/csc418-assignment-portal',
  branch: process.env.GITHUB_REF_NAME || git('branch', '--show-current'),
  commit_sha: process.env.APP_COMMIT || process.env.GITHUB_SHA || git('rev-parse', 'HEAD'),
  pipeline_run_id: process.env.GITHUB_RUN_ID || `local-${Date.now()}`,
  run_attempt: process.env.GITHUB_RUN_ATTEMPT || '1',
  execution_timestamp: new Date().toISOString(),
  tests, total: tests.length, passed: tests.length - failed, failed,
  overall_status: failed ? 'failed' : 'passed'
};

const escape = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const junit = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="${escape(suite)}" tests="${tests.length}" failures="${failed}" errors="0" skipped="0" timestamp="${report.execution_timestamp.slice(0, 19)}" time="${tests.reduce((sum, test) => sum + test.duration_ms, 0) / 1000}">
${tests.map(test => `  <testcase classname="portal.${escape(suite)}" name="${escape(test.name)}" time="${test.duration_ms / 1000}">${test.failure_message === null ? '' : `<failure message="${escape(test.failure_message.split('\n')[0])}">${escape(test.failure_message)}</failure>`}</testcase>`).join('\n')}
</testsuite>
`;

const reports = path.resolve(process.env.REPORT_DIR || 'reports');
await mkdir(reports, { recursive: true });
await writeFile(path.join(reports, 'test-report.json'), JSON.stringify(report, null, 2) + '\n');
await writeFile(path.join(reports, 'junit.xml'), junit);
console.log(`\n${report.overall_status.toUpperCase()}: ${report.passed}/${report.total} tests passed (${suite})`);
process.exitCode = failed ? 1 : 0;
