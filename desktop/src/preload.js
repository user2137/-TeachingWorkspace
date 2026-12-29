const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronMeet', {
  isElectron: true,
  mount: (bounds, url) => ipcRenderer.invoke('meet:mount', { bounds, url }),
  resize: (bounds) => ipcRenderer.invoke('meet:resize', bounds),
  unmount: () => ipcRenderer.invoke('meet:unmount'),
  reload: () => ipcRenderer.invoke('meet:reload'),
  goBack: () => ipcRenderer.invoke('meet:goBack'),
  goForward: () => ipcRenderer.invoke('meet:goForward'),
  navigate: (url) => ipcRenderer.invoke('meet:navigate', url),
  getState: () => ipcRenderer.invoke('meet:getState'),
  onNavState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('browser:navState', handler);
    return () => ipcRenderer.removeListener('browser:navState', handler);
  },
});
