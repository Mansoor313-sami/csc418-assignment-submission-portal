// Submissions are kept in one JSON file inside the data directory.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { validateSubmission, FIELDS } from '../web/portal.mjs';

export async function openStorage(dataDir) {
  await mkdir(dataDir, { recursive: true });
  const file = path.join(dataDir, 'submissions.json');
  let queue = Promise.resolve();

  async function list() {
    let text;
    try { text = await readFile(file, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
    const rows = JSON.parse(text);
    if (!Array.isArray(rows)) throw new Error('submissions.json is not a list.');
    return rows;
  }

  function save(input) {
    const errors = validateSubmission(input);
    if (Object.keys(errors).length) return Promise.resolve({ ok: false, errors });
    const submission = {
      id: randomUUID(),
      ...Object.fromEntries(Object.keys(FIELDS).map(key => [key, input[key].trim()])),
      submittedAt: new Date().toISOString()
    };
    // One write at a time. The rename means a crash cannot leave a half-written file.
    const write = queue.then(async () => {
      const rows = await list();
      rows.unshift(submission);
      const temporary = file + '.tmp';
      await writeFile(temporary, JSON.stringify(rows, null, 2) + '\n');
      await rename(temporary, file);
    });
    queue = write.catch(() => {});
    return write.then(() => ({ ok: true, submission }));
  }

  return { file, list, save };
}
