// Visual layer for the portal. It only reads the state that app.mjs and ci.mjs
// render and adds presentation (pipeline stages, ring, chips, toasts, confetti).
// It never changes submissions, validation or the CI controller requests.
const $ = id => document.getElementById(id);
const root = document.documentElement;
const motionOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Theme ---------- */
const themeButton = $('theme-toggle');
const currentTheme = () => root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
function labelTheme() { themeButton.setAttribute('aria-label', currentTheme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'); }
themeButton.addEventListener('click', () => {
  const next = currentTheme() === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  try { localStorage.setItem('submitly-theme', next); } catch {}
  labelTheme();
});
labelTheme();

/* ---------- Header on scroll ---------- */
const bar = $('topbar');
const onScroll = () => bar.classList.toggle('scrolled', scrollY > 24);
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ---------- Card border spotlight ---------- */
if (matchMedia('(pointer: fine)').matches) {
  document.addEventListener('pointermove', event => {
    const card = event.target.closest?.('.card');
    if (!card) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${event.clientX - box.left}px`);
    card.style.setProperty('--my', `${event.clientY - box.top}px`);
  }, { passive: true });
}

/* ---------- Button ripple ---------- */
document.addEventListener('pointerdown', event => {
  const button = event.target.closest?.('.btn-primary, .btn-action');
  if (!button || button.disabled || !motionOK()) return;
  const box = button.getBoundingClientRect();
  const size = Math.max(box.width, box.height);
  const dot = document.createElement('span');
  dot.className = 'ripple';
  dot.style.cssText = `width:${size}px;height:${size}px;left:${event.clientX - box.left - size / 2}px;top:${event.clientY - box.top - size / 2}px`;
  button.append(dot);
  setTimeout(() => dot.remove(), 650);
});

/* ---------- Toasts ---------- */
const toastBox = $('toasts');
function toast(text, kind = 'ok') {
  const item = document.createElement('div');
  item.className = 'toast' + (kind === 'fail' ? ' t-fail' : '');
  const icon = document.createElement('i');
  icon.innerHTML = kind === 'fail'
    ? '<svg class="ic" viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>'
    : '<svg class="ic" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>';
  const label = document.createElement('span');
  label.textContent = text;
  item.append(icon, label);
  toastBox.append(item);
  setTimeout(() => { item.classList.add('out'); setTimeout(() => item.remove(), 400); }, 3600);
}

/* ---------- Confetti ---------- */
const canvas = $('confetti');
const ctx = canvas.getContext('2d');
function confetti(origin) {
  if (!motionOK()) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const styles = getComputedStyle(root);
  const colors = [styles.getPropertyValue('--brand'), styles.getPropertyValue('--pass'), '#7CF0C5', '#FFB547', '#FF6B9A', '#A78BFA'];
  const box = origin.getBoundingClientRect();
  const parts = Array.from({ length: 170 }, () => {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
    const speed = 7 + Math.random() * 9;
    return {
      x: box.left + 40 + Math.random() * Math.min(box.width - 80, 300), y: box.top + box.height / 2,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      size: 5 + Math.random() * 6, rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
      color: colors[Math.floor(Math.random() * colors.length)], round: Math.random() < 0.3, life: 0
    };
  });
  const start = performance.now();
  (function frame(now) {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    for (const p of parts) {
      p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      if (p.y > innerHeight + 20) continue;
      alive++;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - (now - start) / 3200);
      ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
      if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    if (alive && now - start < 3200) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, innerWidth, innerHeight);
  })(start);
}

/* ---------- Dashboard state → visuals ---------- */
const dash = $('ci-dashboard');
const flow = $('flow');
const banner = $('result-banner');
const nodes = Object.fromEntries([...flow.querySelectorAll('.flow-node')].map(node => [node.dataset.stage, node]));
const STAGES = ['saved', 'tests', 'report', 'email', 'deploy'];
let previous = { banner: '', email: '', values: {}, visible: false, rows: '' };

const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const setAttr = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };
const number = id => { const value = parseInt($(id).textContent, 10); return Number.isFinite(value) ? value : null; };
const bannerState = () => ['success', 'failed', 'running'].find(kind => banner.classList.contains(kind)) || '';

function bump(el) {
  if (!motionOK()) return;
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  el.addEventListener('animationend', () => el.classList.remove('bump'), { once: true });
}

function updateDashboard() {
  const visible = !dash.hidden;
  if (visible && !previous.visible && dash.getBoundingClientRect().top > innerHeight * 0.6) {
    dash.scrollIntoView({ behavior: motionOK() ? 'smooth' : 'auto', block: 'start' });
  }
  previous.visible = visible;
  if (!visible) return;

  const state = bannerState();
  const total = number('total'), passed = number('passed'), failed = number('failed');
  const hasReport = total !== null && total > 0;

  // Pipeline stages
  const reportClass = $('report-status').className;
  const email = $('email-status'), emailText = email.textContent;
  const deployText = $('deploy-status').textContent;
  const stages = {
    saved: 'done',
    tests: hasReport ? (failed > 0 ? 'failed' : 'done') : state === 'running' ? 'running' : 'idle',
    report: reportClass.includes('success') ? 'done' : reportClass.includes('failed') ? 'failed' : 'idle',
    email: email.classList.contains('success') ? 'done' : email.classList.contains('failed') ? 'failed' : /sending/i.test(emailText) ? 'running' : 'idle',
    deploy: deployText === 'Deployed' ? 'done' : /skipped/i.test(deployText) ? 'skipped' : /failed/i.test(deployText) ? 'failed' : /deploying/i.test(deployText) ? 'running' : 'idle'
  };
  let reached = 0;
  STAGES.forEach((stage, index) => {
    setAttr(nodes[stage], 'data-state', stages[stage]);
    if (['done', 'failed', 'skipped'].includes(stages[stage])) reached = index;
  });
  flow.style.setProperty('--progress', String(reached / (STAGES.length - 1)));
  flow.classList.toggle('has-fail', Object.values(stages).includes('failed'));
  setText($('flow-tests'), hasReport ? `${passed}/${total} passed` : state === 'running' ? 'Running on GitHub' : 'Waiting');

  // Metrics, ring and value bumps
  for (const id of ['total', 'passed', 'failed', 'pipeline']) {
    const value = $(id).textContent;
    if (previous.values[id] !== undefined && previous.values[id] !== value && value !== '—') bump($(id));
    previous.values[id] = value;
  }
  setAttr($('pipeline').parentElement, 'data-v', $('pipeline').textContent.trim().toLowerCase());
  $('failed').parentElement.classList.toggle('has-fail', failed > 0);
  const pct = hasReport ? (passed / total) * 100 : 0;
  const ringPass = document.querySelector('.ring-pass'), ringFail = document.querySelector('.ring-fail');
  ringPass.style.strokeDasharray = `${pct} 100`;
  ringFail.style.strokeDasharray = `${hasReport && failed ? 100 : 0} 100`;
  ringPass.style.opacity = pct > 0 ? '1' : '0';
  ringFail.style.opacity = hasReport && failed ? '1' : '0';
  setText($('ring-pct'), hasReport ? `${Math.round(pct)}%` : '—');

  // Result chips in the test table. Rows are redrawn on every poll, so only
  // animate them when the content actually changes.
  const rows = [...$('tests').rows];
  const signature = rows.map(row => row.textContent).join('|');
  const fresh = signature !== previous.rows;
  previous.rows = signature;
  rows.forEach((row, index) => {
    if (row.dataset.seen) return;
    row.dataset.seen = '1';
    if (fresh) row.style.setProperty('--r', index);
    else row.style.animation = 'none';
    const cell = row.cells[1];
    if (!cell) return;
    const value = cell.textContent.trim();
    if (value === 'PASS' || value === 'FAIL') {
      const chip = document.createElement('span');
      chip.className = 'chip ' + (value === 'PASS' ? 'pass' : 'fail');
      chip.textContent = value;
      cell.replaceChildren(chip);
      row.classList.toggle('row-fail', value === 'FAIL');
    }
  });

  // Connection pill
  const connection = $('connection'), connectionText = connection.textContent;
  connection.classList.toggle('is-on', connectionText === 'Connected');
  connection.classList.toggle('is-off', /interrupted/i.test(connectionText));

  // Confirmation state for Push Defect / Fix Defect and Push
  const confirmText = $('action-message').textContent;
  document.querySelectorAll('[data-action]').forEach(button => {
    const armed = (button.dataset.action === 'defect' && /Push Defect again/.test(confirmText)) || (button.dataset.action === 'fix' && /Fix Defect and Push again/.test(confirmText));
    button.classList.toggle('armed', armed);
  });

  // Moments: success, failure, email sent
  if (previous.banner === 'running' && state === 'success') { confetti(banner); toast('All tests passed'); }
  if (previous.banner === 'running' && state === 'failed') {
    banner.classList.add('shake');
    banner.addEventListener('animationend', () => banner.classList.remove('shake'), { once: true });
  }
  if (state === 'running' && stages.email === 'done' && previous.email !== 'done') toast('Report emailed');
  previous.banner = state;
  previous.email = stages.email;
}

/* ---------- Form message and saved list ---------- */
const message = $('message');
let lastMessage = '';
function updateForm() {
  const text = message.textContent;
  if (text !== lastMessage && /Submission saved\. Starting/.test(text)) toast('Submission saved');
  lastMessage = text;
}

const list = $('submissions');
const count = $('count');
let lastCount = count.textContent;
function updateList() {
  [...list.querySelectorAll('.submission')].forEach((item, index) => {
    item.style.setProperty('--i', Math.min(index, 8));
    const href = item.querySelector('a')?.href || '';
    let host = 'link';
    try { const name = new URL(href).hostname; host = /github\.com$/.test(name) ? 'github' : /(drive|docs)\.google\.com$/.test(name) ? 'drive' : 'link'; } catch {}
    setAttr(item, 'data-host', host);
  });
  if (count.textContent !== lastCount) { lastCount = count.textContent; bump(count); }
}

/* ---------- Observe and react ---------- */
function sync() { updateDashboard(); updateForm(); updateList(); }
new MutationObserver(sync).observe(document.querySelector('.workspace'), {
  subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden']
});
sync();
