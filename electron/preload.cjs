const { contextBridge } = require('electron')

// Tiny bridge so the app can tell it runs as the installed desktop build.
contextBridge.exposeInMainWorld('envyDesktop', { installed: true })
