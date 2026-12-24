'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = new Set(['job:log', 'job:done', 'job:step', 'sampler:data', 'overlay:settings', 'overlay:drag', 'toast', 'clips:saved', 'clips:state', 'ram:auto', 'update:state']);

contextBridge.exposeInMainWorld('afina', {
  call: (name, ...args) => ipcRenderer.invoke('api', name, ...args),
  on: (evt, cb) => {
    if (!EVENTS.has(evt)) return () => {};
    const fn = (_e, payload) => cb(payload);
    ipcRenderer.on(evt, fn);
    return () => ipcRenderer.removeListener(evt, fn);
  },
});
