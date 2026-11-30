const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('epubDesktop', {
  isElectron: true,
  platform: process.platform,
  consumePendingEpubFiles: () => ipcRenderer.invoke('epub:consume-pending-files'),
  onOpenEpubFiles: (callback) => {
    if (typeof callback !== 'function') {
      return () => {};
    }
    const listener = (_event, files) => {
      callback(files);
    };
    ipcRenderer.on('epub:open-files', listener);
    return () => {
      ipcRenderer.removeListener('epub:open-files', listener);
    };
  },
  openExternal: (url) => ipcRenderer.invoke('epub:open-external', url),
});
