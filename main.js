const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const { app, BrowserWindow, Tray, Menu, ipcMain, shell, nativeImage } = require('electron');
const cron = require('node-cron');

const scheduler = require('./src/scheduler');
const storage = require('./src/storage');
const summarizer = require('./src/summarizer');

let mainWindow = null;
let tray = null;
app.isQuitting = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}
app.on('second-instance', () => showWindow());

const startedHidden = process.argv.includes('--hidden');

function setAutoStart(enabled) {
  if (process.platform !== 'win32') return;
  try {
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: app.getPath('exe'),
      args: enabled ? ['--hidden'] : [],
    });
  } catch (err) {
    console.error('setLoginItemSettings failed:', err.message);
  }
}

function createWindow() {
  const settings = storage.getSettings();
  const bounds = settings.windowBounds || { width: 420, height: 640 };

  mainWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 340,
    minHeight: 420,
    icon: path.join(__dirname, 'assets', 'tray.ico'),
    frame: false,
    resizable: true,
    backgroundColor: '#0e1014',
    show: !startedHidden,
    skipTaskbar: false,
    alwaysOnTop: !!settings.pinned,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  const saveBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const s = storage.getSettings();
    s.windowBounds = mainWindow.getBounds();
    storage.saveSettings(s);
  };
  mainWindow.on('moved', saveBounds);
  mainWindow.on('resized', saveBounds);

  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on('closed', () => { mainWindow = null; });
}

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) createWindow();
  else {
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  }
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray.ico');
  let image = nativeImage.createFromPath(iconPath);
  if (image.isEmpty()) {
    // Fallback: a 1x1 transparent pixel so Tray has something
    image = nativeImage.createFromDataURL(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVQYV2NgAAIAAAUAAarVyFEAAAAASUVORK5CYII='
    );
  }
  try {
    tray = new Tray(image);
  } catch (err) {
    console.error('Tray init failed:', err.message);
    return;
  }
  tray.setToolTip('Daily News Widget');
  const menu = Menu.buildFromTemplate([
    { label: 'Show', click: showWindow },
    {
      label: 'Refresh now',
      click: async () => {
        mainWindow?.webContents.send('refresh-starting');
        await scheduler.runDailyFetch({ force: true }).catch(console.error);
        mainWindow?.webContents.send('refresh-done');
      },
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        app.isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
}

app.whenReady().then(() => {
  setAutoStart(true);
  createWindow();
  createTray();

  // After a short delay, run an initial fetch if data is stale (>6h)
  setTimeout(() => {
    scheduler
      .runDailyFetch({ ifStale: 6 * 60 * 60 * 1000 })
      .catch((err) => console.error('Initial fetch error:', err.message));
  }, 4000);

  // Daily curation at 08:00 local time
  cron.schedule('0 8 * * *', () => {
    scheduler.runDailyFetch().catch((err) => console.error('Cron daily error:', err.message));
  });

  // Weekly summary on Sunday evening at 19:00
  cron.schedule('0 19 * * 0', () => {
    scheduler.runWeeklyFetch().catch((err) => console.error('Cron weekly error:', err.message));
  });
});

app.on('window-all-closed', (e) => {
  // Keep the app alive in tray on all platforms
  e?.preventDefault?.();
});

app.on('before-quit', () => {
  app.isQuitting = true;
});

// ----- IPC -----
ipcMain.handle('has-api-key', () => !!process.env.ANTHROPIC_API_KEY);
ipcMain.handle('get-digest', () => storage.getDigest());
ipcMain.handle('get-weekly-digest', () => storage.getWeeklyDigest());
ipcMain.handle('get-settings', () => storage.getSettings());
ipcMain.handle('save-settings', (_e, s) => {
  storage.saveSettings(s);
  if (mainWindow && typeof s.pinned === 'boolean') {
    mainWindow.setAlwaysOnTop(s.pinned);
  }
  return true;
});
ipcMain.handle('refresh-daily', async () => {
  await scheduler.runDailyFetch({ force: true });
  return storage.getDigest();
});
ipcMain.handle('refresh-weekly', async () => {
  await scheduler.runWeeklyFetch({ force: true });
  return storage.getWeeklyDigest();
});
ipcMain.handle('learn-more', async (_e, item) => {
  return await summarizer.deepDive(item);
});
ipcMain.on('open-external', (_e, url) => {
  if (typeof url === 'string' && /^https?:\/\//.test(url)) shell.openExternal(url);
});
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-hide', () => mainWindow?.hide());
ipcMain.on('window-pin', (_e, pinned) => mainWindow?.setAlwaysOnTop(!!pinned));
