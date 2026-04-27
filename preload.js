const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  hasApiKey: () => ipcRenderer.invoke('has-api-key'),
  getDigest: () => ipcRenderer.invoke('get-digest'),
  getWeeklyDigest: () => ipcRenderer.invoke('get-weekly-digest'),
  refreshDaily: () => ipcRenderer.invoke('refresh-daily'),
  refreshWeekly: () => ipcRenderer.invoke('refresh-weekly'),
  learnMore: (item) => ipcRenderer.invoke('learn-more', item),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (s) => ipcRenderer.invoke('save-settings', s),
  openExternal: (url) => ipcRenderer.send('open-external', url),
  minimize: () => ipcRenderer.send('window-minimize'),
  hide: () => ipcRenderer.send('window-hide'),
  setPin: (pinned) => ipcRenderer.send('window-pin', pinned),
  onRefreshStart: (cb) => ipcRenderer.on('refresh-starting', cb),
  onRefreshDone: (cb) => ipcRenderer.on('refresh-done', cb),
});
