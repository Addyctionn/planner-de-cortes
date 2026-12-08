'use strict';
// Puente mínimo y seguro entre la interfaz (app.html) y el sistema de archivos.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('planner', {
  getData:    ()            => ipcRenderer.invoke('data:get'),
  putData:    (text)        => ipcRenderer.invoke('data:put', text),
  exportFile: (name, text)  => ipcRenderer.invoke('file:export', name, text),
  importFile: ()            => ipcRenderer.invoke('file:import'),
  openFolder: ()            => ipcRenderer.invoke('app:open-folder'),
  setZoom:    (f)           => webFrame.setZoomFactor(Number(f) || 1)
});
