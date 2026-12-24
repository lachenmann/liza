// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright 2026 Alevi Peña
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('liza', {
  call: (method, ...args) => ipcRenderer.invoke('api', method, args),
  on: cb => ipcRenderer.on('event', (_, e) => cb(e)),
});
