import { FIELDS, validateSubmission } from './portal.mjs';

const form = document.querySelector('form');
const message = document.querySelector('#message');
const uploadButton = document.querySelector('#upload-button');
const fields = Object.keys(FIELDS);

async function api(route, options) {
  const response = await fetch(route, options);
  const data = await response.json();
  if (!response.ok && !data.errors) throw new Error(data.error || 'Request failed');
  return data;
}

function render(items) {
  document.querySelector('#count').textContent = items.length;
  const container = document.querySelector('#submissions');
  container.replaceChildren();
  if (!items.length) {
    container.innerHTML = '<div class="empty"><h3>No submissions yet</h3><p>Saved assignments will appear here.<br>Add the first one using the form.</p></div>';
    return;
  }
  for (const item of items) {
    const article = document.createElement('article'); article.className = 'submission';
    const top = document.createElement('div'); top.className = 'submission-top';
    const title = document.createElement('h3'); title.textContent = item.title;
    const badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = 'SAVED';
    top.append(title, badge);
    const meta = document.createElement('div'); meta.className = 'meta'; meta.textContent = `${item.name}  ·  ${item.registration}`;
    const link = document.createElement('a'); link.textContent = item.url; link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
    const date = document.createElement('time'); date.dateTime = item.submittedAt; date.textContent = new Date(item.submittedAt).toLocaleString();
    article.append(top, meta, link, date); container.append(article);
  }
}

function showMessage(text, kind = '') { message.className = kind; message.textContent = text; }

function showErrors(errors) {
  for (const field of fields) {
    document.querySelector(`#${field}-error`).textContent = errors[field] || '';
    document.querySelector(`#${field}`).toggleAttribute('aria-invalid', false);
    if (errors[field]) document.querySelector(`#${field}`).setAttribute('aria-invalid', 'true');
  }
  if (!Object.keys(errors).length) return;
  showMessage('Please check the highlighted fields. Your submission was not saved.', 'failure');
  document.querySelector('[aria-invalid=true]')?.focus();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  const errors = validateSubmission(input);
  showErrors(errors);
  if (Object.keys(errors).length) return;
  uploadButton.disabled = true;
  try {
    // The server validates again, so the browser check cannot be bypassed.
    const result = await api('/api/submissions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
    if (!result.ok) { showErrors(result.errors); return; }
    render(await api('/api/submissions'));
    form.reset();
    showMessage('Submission saved.');
  } catch { showMessage('Could not save your submission. Check that the portal is running.', 'failure'); }
  finally { uploadButton.disabled = false; }
});

try { render(await api('/api/submissions')); } catch { showMessage('Could not read saved submissions.', 'failure'); }
try {
  const info = await api('/api/info');
  document.querySelector('#build').textContent = info.build;
  document.querySelector('#commit').textContent = info.commit.slice(0, 7);
  document.querySelector('#container').textContent = info.container;
} catch {}
