const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const dataDir = path.join(app.getPath('userData'), 'data');
fs.mkdirSync(dataDir, { recursive: true });

const DIGEST_PATH = path.join(dataDir, 'digest.json');
const WEEKLY_PATH = path.join(dataDir, 'weekly.json');
const HISTORY_PATH = path.join(dataDir, 'history.json');
const SEEN_PATH = path.join(dataDir, 'seen.json');
const SETTINGS_PATH = path.join(dataDir, 'settings.json');

function readJson(p, fallback) {
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(p, data) {
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, p);
}

exports.getDigest = () => readJson(DIGEST_PATH, { date: null, items: [] });
exports.saveDigest = (d) => writeJson(DIGEST_PATH, d);

exports.getWeeklyDigest = () =>
  readJson(WEEKLY_PATH, { week: null, generated: null, theme: '', highlights: [] });
exports.saveWeeklyDigest = (d) => writeJson(WEEKLY_PATH, d);

exports.getHistory = () => readJson(HISTORY_PATH, []);
exports.saveHistory = (h) => writeJson(HISTORY_PATH, h);
exports.appendHistory = (entry) => {
  const h = exports.getHistory();
  h.push(entry);
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  exports.saveHistory(h.filter((x) => x.timestamp > cutoff));
};

exports.getSeen = () => readJson(SEEN_PATH, {});
exports.saveSeen = (s) => writeJson(SEEN_PATH, s);

exports.getSettings = () =>
  readJson(SETTINGS_PATH, {
    pinned: false,
    windowBounds: null,
    defaultTab: 'all',
  });
exports.saveSettings = (s) => writeJson(SETTINGS_PATH, s);
