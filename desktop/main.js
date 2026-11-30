// Billing Book desktop app (Electron).
// Shows billing-book.html in its own window and gives it one job the browser can't do
// cleanly: keep the data in a fixed JSON file (default: OneDrive\Billing Book\Billing Book Data.json)
// with no file pickers or "reconnect" prompts.
const { app, BrowserWindow, ipcMain, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");
const os = require("os");

const DATA_NAME = "Billing Book Data.json";
const configFile = () => path.join(app.getPath("userData"), "config.json");

function readConfig() {
  try { return JSON.parse(fs.readFileSync(configFile(), "utf8")); } catch (e) { return {}; }
}
function writeConfig(cfg) {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(cfg, null, 2));
}

function oneDriveRoot() {
  const env = process.env.OneDriveCommercial || process.env.OneDrive || process.env.OneDriveConsumer;
  if (env && fs.existsSync(env)) return env;
  const home = os.homedir();
  const candidates = [path.join(home, "OneDrive")];
  const cloud = path.join(home, "Library", "CloudStorage"); // macOS
  try { fs.readdirSync(cloud).filter(n => n.startsWith("OneDrive")).forEach(n => candidates.unshift(path.join(cloud, n))); } catch (e) {}
  return candidates.find(p => { try { return fs.statSync(p).isDirectory(); } catch (e) { return false; } }) || null;
}
function defaultDataPath() {
  const base = oneDriveRoot() || app.getPath("documents");
  return path.join(base, "Billing Book", DATA_NAME);
}
function dataPath() {
  const cfg = readConfig();
  if (cfg.dataPath) return cfg.dataPath;
  const p = defaultDataPath();
  writeConfig(Object.assign(cfg, { dataPath: p }));
  return p;
}
function mtime(p) { try { return fs.statSync(p).mtimeMs; } catch (e) { return 0; } }

ipcMain.handle("bb:info", () => {
  const p = dataPath();
  return { path: p, name: path.basename(p), exists: fs.existsSync(p) };
});
ipcMain.handle("bb:read", () => {
  const p = dataPath();
  if (!fs.existsSync(p)) return { text: "", modified: 0 };
  return { text: fs.readFileSync(p, "utf8"), modified: mtime(p) };
});
ipcMain.handle("bb:stat", () => mtime(dataPath()));
ipcMain.handle("bb:write", (_e, text) => {
  if (typeof text !== "string") throw new Error("bad data");
  const p = dataPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  // write to a temp file then swap, so a crash never leaves a half-written database
  const tmp = p + ".saving";
  try {
    fs.writeFileSync(tmp, text, "utf8");
    fs.renameSync(tmp, p);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    fs.writeFileSync(p, text, "utf8"); // e.g. OneDrive briefly locking the rename
  }
  return mtime(p);
});
ipcMain.handle("bb:chooseOpen", async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    title: "Use a Billing Book data file",
    defaultPath: path.dirname(dataPath()),
    filters: [{ name: "Billing Book data", extensions: ["json"] }],
    properties: ["openFile"]
  });
  if (r.canceled || !r.filePaths[0]) return false;
  writeConfig(Object.assign(readConfig(), { dataPath: r.filePaths[0] }));
  return true;
});
ipcMain.handle("bb:chooseSave", async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showSaveDialog(win, {
    title: "Save Billing Book data to…",
    defaultPath: path.join(path.dirname(defaultDataPath()), DATA_NAME),
    filters: [{ name: "Billing Book data", extensions: ["json"] }]
  });
  if (r.canceled || !r.filePath) return false;
  writeConfig(Object.assign(readConfig(), { dataPath: r.filePath }));
  return true;
});
ipcMain.handle("bb:showInFolder", () => { shell.showItemInFolder(dataPath()); });

function createWindow() {
  const win = new BrowserWindow({
    width: 1320, height: 900, minWidth: 380, minHeight: 500,
    title: "Billing Book",
    autoHideMenuBar: true,
    backgroundColor: "#f7f6f2",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true }
  });
  // links (e.g. help pages) open in the normal browser, never inside the app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (ev, url) => {
    if (!url.startsWith("file://")) { ev.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); }
  });
  win.loadFile(path.join(__dirname, "app", "index.html"));
}

// one window at a time, so two copies never write the file against each other
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => {
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
