const $ = id => document.getElementById(id);
const storage = {
  read(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
};
const state = {
  book: null,
  translationId: storage.read('autumn:translation', 'anninskaya'),
  section: 1,
  positions: {},
  installPrompt: null
};
const scroll = $('reader-scroll');
let navigationToken = 0;

function translation() { return state.book.translations.find(item => item.id === state.translationId); }
function sections() { return translation().chapters; }
function current() { return sections()[state.section - 1]; }
function positionsKey() { return `autumn:positions:${state.translationId}`; }
function lastKey() { return `autumn:last:${state.translationId}`; }

function openMenu(open) {
  $('sidebar').classList.toggle('open', open);
  $('scrim').hidden = !open;
}

function renderContents() {
  const nav = $('chapters');
  nav.replaceChildren();
  let group = '';
  for (const section of sections()) {
    if (section.part !== group) {
      group = section.part;
      const heading = document.createElement('div');
      heading.className = 'part-heading';
      heading.textContent = group;
      nav.append(heading);
    }
    const button = document.createElement('button');
    button.className = 'chapter-link';
    button.dataset.section = section.number;
    button.innerHTML = `<span class="chapter-number">${String(section.number).padStart(2, '0')}</span><span>${section.title}</span>`;
    button.addEventListener('click', () => navigate(section.number));
    nav.append(button);
  }
  updateContents();
}

function updateContents() {
  for (const button of $('chapters').querySelectorAll('.chapter-link')) {
    const number = Number(button.dataset.section);
    const active = number === state.section;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
    button.querySelector('.read-dot')?.remove();
    if (Number(state.positions[number] ?? 0) > .95) {
      const dot = document.createElement('span');
      dot.className = 'read-dot';
      dot.setAttribute('aria-label', 'Прочитано');
      button.append(dot);
    }
  }
  const fraction = (state.section - 1 + Number(state.positions[state.section] ?? 0)) / sections().length;
  $('overall-percent').textContent = `${Math.round(fraction * 100)}%`;
  $('overall-progress').style.width = `${fraction * 100}%`;
}

function progress() {
  if (!state.book) return;
  const max = scroll.scrollHeight - scroll.clientHeight;
  const fraction = max > 0 ? Math.max(0, Math.min(1, scroll.scrollTop / max)) : 1;
  state.positions[state.section] = fraction;
  $('chapter-progress-label').textContent = `${Math.round(fraction * 100)}% раздела`;
  $('chapter-progress-bar').style.width = `${fraction * 100}%`;
  updateContents();
  storage.write(positionsKey(), state.positions);
}

async function navigate(number, restore = false) {
  if (number < 1 || number > sections().length) return;
  if (!restore) progress();
  const token = ++navigationToken;
  state.section = number;
  storage.write(lastKey(), number);
  const section = current();
  $('part-label').textContent = section.part;
  $('chapter-title').textContent = section.title;
  $('chapter-subtitle').textContent = `Перевод: ${translation().translator}`;
  $('top-chapter').textContent = `${section.title} · ${number}/${sections().length}`;
  $('chapter-body').textContent = 'Загрузка раздела…';
  try {
    const response = await fetch(section.file);
    if (!response.ok) throw new Error('Раздел недоступен');
    const html = await response.text();
    if (token !== navigationToken) return;
    $('chapter-body').innerHTML = html;
  } catch (error) {
    if (token !== navigationToken) return;
    $('chapter-body').textContent = `${error.message}. Проверьте подключение и обновите страницу.`;
  }
  $('previous-button').disabled = number === 1;
  $('footer-next').disabled = number === sections().length;
  $('next-chapter').disabled = number === sections().length;
  openMenu(false);
  updateContents();
  history.replaceState(null, '', `#section-${number}`);
  requestAnimationFrame(() => {
    if (token !== navigationToken) return;
    const max = scroll.scrollHeight - scroll.clientHeight;
    scroll.scrollTop = restore ? Math.round(max * Number(state.positions[number] ?? 0)) : 0;
    progress();
  });
}

async function changeTranslation(id) {
  if (id === state.translationId || !state.book.translations.some(item => item.id === id)) return;
  progress();
  storage.write(positionsKey(), state.positions);
  state.translationId = id;
  state.positions = storage.read(positionsKey(), {});
  storage.write('autumn:translation', id);
  $('translation-select').value = id;
  $('translation-label').textContent = translation().translator.split(' ')[0];
  renderContents();
  await navigate(Math.min(state.section, sections().length), true);
}

function setMode(mode) {
  if (!['dark', 'light', 'eink'].includes(mode)) mode = 'dark';
  document.documentElement.dataset.mode = mode;
  $('mode-label').textContent = {dark: 'Тёмный', light: 'Светлый', eink: 'E-ink'}[mode];
  for (const button of document.querySelectorAll('[data-mode-choice]')) {
    button.setAttribute('aria-pressed', String(button.dataset.modeChoice === mode));
  }
  storage.write('autumn:mode', mode);
}

function applyDisplay() {
  const size = storage.read('autumn:font-size', 18);
  const width = storage.read('autumn:line-width', 680);
  document.documentElement.style.setProperty('--font-size', `${size}px`);
  document.documentElement.style.setProperty('--line-width', `${width}px`);
  $('font-size').value = size;
  $('font-size-value').value = `${size}px`;
  $('line-width').value = width;
  $('line-width-value').value = `${width}px`;
  setMode(storage.read('autumn:mode', 'dark'));
}

async function init() {
  applyDisplay();
  try {
    const response = await fetch('book.json?v=autumn1');
    if (!response.ok) throw new Error('Оглавление недоступно');
    state.book = await response.json();
    if (!translation()) state.translationId = state.book.translations[0].id;
    state.positions = storage.read(positionsKey(), {});
    for (const item of state.book.translations) {
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.translator;
      $('translation-select').append(option);
    }
    $('translation-select').value = state.translationId;
    $('translation-label').textContent = translation().translator.split(' ')[0];
    renderContents();
    const hash = Number(location.hash.match(/^#section-(\d+)$/)?.[1]);
    const saved = storage.read(lastKey(), 1);
    await navigate(hash >= 1 && hash <= sections().length ? hash : saved, true);
  } catch (error) {
    $('chapter-title').textContent = 'Читалка недоступна';
    $('chapter-body').textContent = `${error.message}. Книга будет доступна офлайн после первой успешной загрузки.`;
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

$('open-menu').addEventListener('click', () => openMenu(true));
$('close-menu').addEventListener('click', () => openMenu(false));
$('scrim').addEventListener('click', () => openMenu(false));
$('translation-select').addEventListener('change', event => changeTranslation(event.target.value));
$('translation-button').addEventListener('click', () => {
  if (!state.book) return;
  const other = state.book.translations.find(item => item.id !== state.translationId);
  if (other) changeTranslation(other.id);
});
$('settings-button').addEventListener('click', () => $('settings').showModal());
$('mode-button').addEventListener('click', () => {
  const modes = ['dark', 'light', 'eink'];
  setMode(modes[(modes.indexOf(document.documentElement.dataset.mode) + 1) % modes.length]);
});
document.querySelectorAll('[data-mode-choice]').forEach(button => button.addEventListener('click', () => setMode(button.dataset.modeChoice)));
$('font-size').addEventListener('input', event => { const value = Number(event.target.value); storage.write('autumn:font-size', value); document.documentElement.style.setProperty('--font-size', `${value}px`); $('font-size-value').value = `${value}px`; });
$('line-width').addEventListener('input', event => { const value = Number(event.target.value); storage.write('autumn:line-width', value); document.documentElement.style.setProperty('--line-width', `${value}px`); $('line-width-value').value = `${value}px`; });
$('previous-button').addEventListener('click', () => navigate(state.section - 1));
$('footer-next').addEventListener('click', () => navigate(state.section + 1));
$('next-chapter').addEventListener('click', () => navigate(state.section + 1));
scroll.addEventListener('scroll', progress, { passive: true });
$('chapter-body').addEventListener('click', event => {
  const ref = event.target.closest('a.note-ref');
  if (!ref) return;
  event.preventDefault();
  const id = ref.getAttribute('href').slice('#note-'.length);
  $('footnote-title').textContent = `Примечание ${id.replace(/^n_/, '')}`;
  $('footnote-text').textContent = translation().footnotes[id] || 'Примечание недоступно.';
  $('footnote-dialog').showModal();
});
window.addEventListener('hashchange', () => {
  if (!state.book) return;
  const number = Number(location.hash.match(/^#section-(\d+)$/)?.[1]);
  if (number && number !== state.section) navigate(number, true);
});
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); state.installPrompt = event; $('install-button').hidden = false; });
$('install-button').addEventListener('click', async () => { if (state.installPrompt) { await state.installPrompt.prompt(); state.installPrompt = null; $('install-button').hidden = true; } });
window.addEventListener('appinstalled', () => { $('install-button').hidden = true; });
init();
