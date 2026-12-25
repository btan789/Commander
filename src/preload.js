const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = ['data', 'shown', 'open-tab', 'key'];

contextBridge.exposeInMainWorld('commander', {
  call: (name, ...args) => ipcRenderer.invoke('call', name, ...args),
  on: (name, fn) => { if (EVENTS.includes(name)) ipcRenderer.on(name, (_e, payload) => fn(payload)); },
});
