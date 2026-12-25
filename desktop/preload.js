const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('SFDesktopBridge', {
  isDesktop: true,
  getStatus: () => ipcRenderer.invoke('sf:desktop-status'),
  writeBackup: (data, force) => ipcRenderer.invoke('sf:desktop-backup', { data, force: !!force }),
  writeBmSignals: signals => ipcRenderer.invoke('sf:bm-signals', signals),
  onCommand: fn => {
    if (typeof fn !== 'function') return;
    ipcRenderer.on('sf:cmd', (_ev, cmd) => fn(cmd));
  },
  onBackupResult: fn => {
    if (typeof fn !== 'function') return;
    ipcRenderer.on('sf:backup-result', (_ev, res) => fn(res));
  }
});
