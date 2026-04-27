const { fetchAll } = require('./fetcher');
const summarizer = require('./summarizer');
const storage = require('./storage');

let daily_running = false;
let weekly_running = false;

function isoWeekKey(d = new Date()) {
  const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNr = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setUTCMonth(0, 1);
  if (target.getUTCDay() !== 4) {
    target.setUTCMonth(0, 1 + ((4 - target.getUTCDay()) + 7) % 7);
  }
  const weekNr = 1 + Math.ceil((firstThursday - target) / 604800000);
  const year = new Date(firstThursday).getUTCFullYear();
  return `${year}-W${String(weekNr).padStart(2, '0')}`;
}

async function runDailyFetch({ force = false, ifStale = 0 } = {}) {
  if (daily_running) {
    console.log('Daily fetch already running, skipping.');
    return;
  }

  const current = storage.getDigest();
  if (!force && ifStale > 0 && current.date) {
    const age = Date.now() - new Date(current.date).getTime();
    if (age < ifStale) {
      console.log(`Digest is ${Math.round(age / 60000)}m old, still fresh. Skipping.`);
      return;
    }
  }

  daily_running = true;
  try {
    console.log('[daily] fetching RSS feeds...');
    const since = Date.now() - 36 * 60 * 60 * 1000; // last 36 hours
    const items = await fetchAll(since);
    console.log(`[daily] fetched ${items.length} items total`);

    if (items.length === 0) {
      console.log('[daily] no items fetched');
      return;
    }

    // Skip items we already curated previously
    const seen = storage.getSeen();
    const fresh = items.filter((i) => !seen[i.id || i.url]);
    console.log(`[daily] ${fresh.length} items are new since last fetch`);

    // Cap to 60 items to keep token usage reasonable
    const sample = fresh.slice(0, 60);
    if (sample.length === 0) {
      console.log('[daily] nothing new to curate');
      return;
    }

    console.log('[daily] asking Claude to curate...');
    const curated = await summarizer.curate(sample);
    console.log(`[daily] Claude returned ${curated.length} relevant items`);

    storage.saveDigest({
      date: new Date().toISOString(),
      items: curated,
    });

    // Mark what we fetched as seen
    const now = Date.now();
    for (const item of sample) {
      seen[item.id || item.url] = now;
    }
    const cutoff = now - 30 * 24 * 60 * 60 * 1000;
    for (const k of Object.keys(seen)) {
      if (seen[k] < cutoff) delete seen[k];
    }
    storage.saveSeen(seen);

    // Persist curated items for weekly review
    if (curated.length > 0) {
      storage.appendHistory({
        timestamp: now,
        items: curated,
      });
    }

    console.log('[daily] done.');
  } catch (err) {
    console.error('[daily] error:', err.message);
    throw err;
  } finally {
    daily_running = false;
  }
}

async function runWeeklyFetch({ force = false } = {}) {
  if (weekly_running) {
    console.log('Weekly fetch already running, skipping.');
    return;
  }

  const current = storage.getWeeklyDigest();
  const week = isoWeekKey();
  if (!force && current.week === week) {
    console.log(`[weekly] already generated for ${week}`);
    return;
  }

  weekly_running = true;
  try {
    console.log('[weekly] collecting history...');
    const history = storage.getHistory();
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const all = [];
    for (const entry of history) {
      if (entry.timestamp >= weekAgo && Array.isArray(entry.items)) {
        all.push(...entry.items);
      }
    }

    // Dedup by url
    const urlSeen = new Set();
    const unique = [];
    for (const item of all) {
      const key = (item.url || '').split('?')[0];
      if (!key || urlSeen.has(key)) continue;
      urlSeen.add(key);
      unique.push(item);
    }
    console.log(`[weekly] ${unique.length} unique items in past 7 days`);

    if (unique.length === 0) {
      storage.saveWeeklyDigest({
        week,
        generated: new Date().toISOString(),
        theme: 'No news was curated this week. Run a manual refresh first.',
        highlights: [],
      });
      return;
    }

    console.log('[weekly] asking Claude for weekly summary...');
    const summary = await summarizer.weeklySummary(unique);
    storage.saveWeeklyDigest({
      week,
      generated: new Date().toISOString(),
      theme: summary.theme || '',
      highlights: summary.highlights || [],
    });
    console.log('[weekly] done.');
  } catch (err) {
    console.error('[weekly] error:', err.message);
    throw err;
  } finally {
    weekly_running = false;
  }
}

exports.runDailyFetch = runDailyFetch;
exports.runWeeklyFetch = runWeeklyFetch;
