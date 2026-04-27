'use strict';

const $ = (id) => document.getElementById(id);

const state = {
  tab: 'all',
  digest: { date: null, items: [] },
  weekly: { week: null, generated: null, theme: '', highlights: [] },
  settings: { pinned: false },
  hasApiKey: false,
  refreshing: false,
};

// ------------- Helpers -------------
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

function relTime(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const diff = Date.now() - t;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return Math.floor(diff / 60_000) + 'm ago';
  if (diff < 86_400_000) return Math.floor(diff / 3_600_000) + 'h ago';
  if (diff < 7 * 86_400_000) return Math.floor(diff / 86_400_000) + 'd ago';
  return new Date(iso).toLocaleDateString();
}

function setStatus(msg, spinner = false) {
  const el = $('status');
  if (!el) return;
  el.innerHTML = spinner ? `<span class="spinner"></span>${escapeHtml(msg)}` : escapeHtml(msg);
}

function setItemCount(n) {
  $('item-count').textContent = n > 0 ? `${n} item${n === 1 ? '' : 's'}` : '';
}

// ------------- Init -------------
async function init() {
  try {
    $('today-date').textContent = new Date().toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    state.hasApiKey = await window.api.hasApiKey();
    state.digest = await window.api.getDigest();
    state.weekly = await window.api.getWeeklyDigest();
    state.settings = (await window.api.getSettings()) || { pinned: false };

    updatePinUI();
    wireControls();
    render();
  } catch (err) {
    console.error('init failed:', err);
    $('content').innerHTML = `<div class="empty"><p>Init error: ${escapeHtml(err.message)}</p></div>`;
  }
}

function wireControls() {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => {
      document.querySelector('.tab.active')?.classList.remove('active');
      tab.classList.add('active');
      state.tab = tab.dataset.tab;
      render();
    });
  }

  $('btn-refresh').addEventListener('click', onRefresh);
  $('btn-min').addEventListener('click', () => window.api.minimize());
  $('btn-close').addEventListener('click', () => window.api.hide());
  $('btn-pin').addEventListener('click', togglePin);

  window.api.onRefreshStart(() => {
    state.refreshing = true;
    setStatus('Refreshing from tray...', true);
  });
  window.api.onRefreshDone(async () => {
    state.refreshing = false;
    state.digest = await window.api.getDigest();
    setStatus('');
    render();
  });
}

async function togglePin() {
  state.settings.pinned = !state.settings.pinned;
  updatePinUI();
  window.api.setPin(state.settings.pinned);
  await window.api.saveSettings(state.settings);
}

function updatePinUI() {
  $('btn-pin').classList.toggle('active', !!state.settings.pinned);
}

async function onRefresh() {
  if (state.refreshing) return;
  if (!state.hasApiKey) {
    setStatus('Set ANTHROPIC_API_KEY first');
    return;
  }

  state.refreshing = true;
  try {
    if (state.tab === 'weekly') {
      setStatus('Generating weekly...', true);
      state.weekly = await window.api.refreshWeekly();
    } else {
      setStatus('Fetching & curating...', true);
      state.digest = await window.api.refreshDaily();
    }
    setStatus('');
    render();
  } catch (err) {
    setStatus('Error: ' + err.message);
  } finally {
    state.refreshing = false;
  }
}

// ------------- Render -------------
function render() {
  const main = $('content');

  if (!state.hasApiKey) {
    main.innerHTML = `
      <div class="api-key-warning">
        <h3>API key needed</h3>
        <p>Create a file named <code>.env</code> in the app folder with:</p>
        <p><code>ANTHROPIC_API_KEY=sk-ant-api03-...</code></p>
        <p style="margin-top:10px; color: var(--text-dim); font-size: 11px;">
          Get a key at console.anthropic.com. Restart the app after saving.
        </p>
      </div>`;
    setItemCount(0);
    setStatus('No API key');
    return;
  }

  if (state.tab === 'weekly') {
    renderWeekly(main);
    return;
  }

  const all = state.digest?.items || [];
  const filtered = state.tab === 'all' ? all : all.filter((i) => i.category === state.tab);

  if (filtered.length === 0) {
    main.innerHTML = `
      <div class="empty">
        <p>${all.length === 0 ? 'No news yet.' : `No items in <strong>${escapeHtml(state.tab)}</strong>.`}</p>
        <p class="hint">${all.length === 0
          ? 'Click ↻ above to fetch and curate.'
          : 'Try another tab or refresh.'}</p>
        ${all.length === 0 ? '<button class="cta" id="empty-cta">Refresh now</button>' : ''}
      </div>`;
    const cta = $('empty-cta');
    if (cta) cta.addEventListener('click', onRefresh);
    setItemCount(0);
    if (state.digest?.date) setStatus('Updated ' + relTime(state.digest.date));
    else setStatus('Never refreshed');
    return;
  }

  main.innerHTML = '';
  for (const item of filtered) {
    main.appendChild(renderItem(item));
  }
  setItemCount(filtered.length);
  if (state.digest?.date) setStatus('Updated ' + relTime(state.digest.date));
}

function renderItem(item) {
  const el = document.createElement('div');
  el.className = 'news-item';

  const cat = (item.category || 'ai').toLowerCase();
  const impact = Number.isFinite(item.impact) ? item.impact : '-';
  const src = item.source || '';
  const pub = item.published ? relTime(item.published) : '';

  el.innerHTML = `
    <div class="news-meta">
      <span class="badge ${escapeHtml(cat)}">${escapeHtml(cat)}</span>
      <span>${escapeHtml(src)}</span>
      ${pub ? `<span>·</span><span>${escapeHtml(pub)}</span>` : ''}
      <span class="impact">${escapeHtml(String(impact))}/10</span>
    </div>
    <div class="news-title"></div>
    <div class="news-summary"></div>
    <div class="news-actions">
      <button class="btn-open">Open source</button>
      <button class="btn-deep">Learn more</button>
    </div>
    <div class="deep-dive"></div>
  `;

  el.querySelector('.news-title').textContent = item.title || '';
  el.querySelector('.news-summary').textContent = item.summary || '';

  el.addEventListener('click', (e) => {
    if (e.target.closest('.news-actions') || e.target.closest('.deep-dive')) return;
    el.classList.toggle('expanded');
  });

  el.querySelector('.btn-open').addEventListener('click', (e) => {
    e.stopPropagation();
    if (item.url) window.api.openExternal(item.url);
  });

  const deepBtn = el.querySelector('.btn-deep');
  const deepEl = el.querySelector('.deep-dive');

  deepBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (el.classList.contains('deep')) {
      el.classList.remove('deep');
      return;
    }
    deepEl.innerHTML = '<span class="loading"><span class="spinner"></span>Claude is thinking...</span>';
    el.classList.add('deep');
    deepBtn.disabled = true;
    try {
      const text = await window.api.learnMore(item);
      deepEl.textContent = text || 'No response.';
    } catch (err) {
      deepEl.textContent = 'Error: ' + err.message;
    } finally {
      deepBtn.disabled = false;
    }
  });

  return el;
}

function renderWeekly(main) {
  const w = state.weekly || {};
  const hs = Array.isArray(w.highlights) ? w.highlights : [];

  if (!w.theme && hs.length === 0) {
    main.innerHTML = `
      <div class="empty">
        <p>No weekly summary yet.</p>
        <p class="hint">Click ↻ above to generate one from this week's curated news.</p>
        <button class="cta" id="empty-cta">Generate now</button>
      </div>`;
    $('empty-cta')?.addEventListener('click', onRefresh);
    setItemCount(0);
    setStatus('No weekly summary');
    return;
  }

  main.innerHTML = '';

  if (w.theme) {
    const theme = document.createElement('div');
    theme.className = 'weekly-theme';
    const header = document.createElement('h3');
    header.textContent = 'The week in one paragraph';
    const body = document.createElement('div');
    body.textContent = w.theme;
    theme.appendChild(header);
    theme.appendChild(body);
    main.appendChild(theme);
  }

  for (const h of hs) {
    const el = document.createElement('div');
    el.className = 'news-item';
    const cat = (h.category || 'ai').toLowerCase();
    el.innerHTML = `
      <div class="news-meta">
        <span class="badge ${escapeHtml(cat)}">${escapeHtml(cat)}</span>
        <span>top of the week</span>
      </div>
      <div class="news-title"></div>
      <div class="news-summary"></div>
      <div class="news-actions">
        <button class="btn-open">Open source</button>
      </div>
    `;
    el.querySelector('.news-title').textContent = h.title || '';
    el.querySelector('.news-summary').textContent = h.why_it_matters || '';
    el.addEventListener('click', (e) => {
      if (e.target.closest('.news-actions')) return;
      el.classList.toggle('expanded');
    });
    el.querySelector('.btn-open').addEventListener('click', (e) => {
      e.stopPropagation();
      if (h.url) window.api.openExternal(h.url);
    });
    main.appendChild(el);
  }

  setItemCount(hs.length);
  if (w.generated) setStatus('Generated ' + relTime(w.generated));
}

init();
