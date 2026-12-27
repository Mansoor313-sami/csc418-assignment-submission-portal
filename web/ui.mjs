// Visual layer for the portal: theme, toasts and small animations.
// It never changes submissions or validation.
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

function bump(el) {
  if (!motionOK()) return;
  el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
  el.addEventListener('animationend', () => el.classList.remove('bump'), { once: true });
}
const setAttr = (el, name, value) => { if (el.getAttribute(name) !== value) el.setAttribute(name, value); };

/* ---------- Form message and saved list ---------- */
const message = $('message');
let lastMessage = '';
function updateForm() {
  const text = message.textContent;
  if (text !== lastMessage && /Submission saved/.test(text)) toast('Submission saved');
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
function sync() { updateForm(); updateList(); }
new MutationObserver(sync).observe(document.querySelector('.workspace'), {
  subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden']
});
sync();
