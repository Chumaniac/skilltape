// Presentation only. No IPC or filesystem bindings reach the renderer.
const { contextBridge } = require('electron')
contextBridge.exposeInMainWorld('__NATIVE_WORKSPACE__', true)
