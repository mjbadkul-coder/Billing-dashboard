// Exposes a tiny, fixed API to the page as window.desktop — the page never gets Node or file-system access.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  info: () => ipcRenderer.invoke("bb:info"),
  read: () => ipcRenderer.invoke("bb:read"),
  stat: () => ipcRenderer.invoke("bb:stat"),
  write: (text) => ipcRenderer.invoke("bb:write", String(text)),
  chooseOpen: () => ipcRenderer.invoke("bb:chooseOpen"),
  chooseSave: () => ipcRenderer.invoke("bb:chooseSave"),
  showInFolder: () => ipcRenderer.invoke("bb:showInFolder")
});
