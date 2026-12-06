// Micro-Flow Editor desktop app.
//
// Runs the Micro-Flow Editor server (UI, REST API, webhooks, schedules, MCP)
// inside Electron's main process, bound to 127.0.0.1, and shows it in a window.
// Flows and executions are stored in SQLite under the OS app-data folder.
import { app, BrowserWindow, Menu, dialog, shell } from 'electron';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { startUpdater, checkForUpdatesFromMenu } from './updater.js';

const PREFERRED_PORT = Number(process.env.MFB_PORT) || 8090;
const HOST = '127.0.0.1';

let editor = null;
let origin = null;
let mainWindow = null;
let quitting = false;

// One instance at a time: two servers on the same SQLite file would fight.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(boot).catch((error) => {
    dialog.showErrorBox('Micro-Flow Editor could not start', error?.stack || String(error));
    app.exit(1);
  });
}

// Use the preferred port when it's free so webhook and MCP URLs (and the
// page's origin) stay the same between launches; otherwise any free port.
function pickPort(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(0));
    probe.listen(port, HOST, () => probe.close(() => resolve(port)));
  });
}

async function startEditor() {
  const data_dir = app.getPath('userData');
  fs.mkdirSync(data_dir, { recursive: true });
  const port = await pickPort(PREFERRED_PORT);

  // The editor calls app.listen(port, cb), which listens on every interface.
  // A desktop app shouldn't expose an unauthenticated editor to the network,
  // so bind its listen call to loopback.
  const original_listen = net.Server.prototype.listen;
  net.Server.prototype.listen = function (...args) {
    if (typeof args[0] === 'number' && typeof args[1] === 'function') args.splice(1, 0, HOST);
    return original_listen.apply(this, args);
  };
  try {
    const { startServer } = await import('@ronaldroe/micro-flow-editor');
    editor = await startServer({
      port,
      sqlite_path: path.join(data_dir, 'micro-flow-editor.sqlite'),
    });
  } finally {
    net.Server.prototype.listen = original_listen;
  }
  origin = `http://${HOST}:${editor.server.address().port}`;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 800,
    minHeight: 560,
    title: 'Micro-Flow Editor',
    icon: path.join(import.meta.dirname, 'build', 'icon.png'),
    backgroundColor: '#0f1014',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = null; });

  // Links to other sites (docs, npm) open in the system browser.
  const isInternal = (url) => url === origin || url.startsWith(`${origin}/`);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isInternal(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (isInternal(url)) return;
    event.preventDefault();
    shell.openExternal(url);
  });

  mainWindow.loadURL(origin);
}

function buildMenu() {
  const is_mac = process.platform === 'darwin';
  const template = [
    ...(is_mac ? [{ role: 'appMenu' }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Open in Browser', click: () => shell.openExternal(origin) },
        { label: 'Copy Editor URL (webhooks, MCP)', click: async () => (await import('electron')).clipboard.writeText(origin) },
        { label: 'Show Data Folder', click: () => shell.openPath(app.getPath('userData')) },
        { label: 'Check for Updates…', click: () => checkForUpdatesFromMenu() },
        { type: 'separator' },
        { label: 'Micro-Flow Editor on npm', click: () => shell.openExternal('https://www.npmjs.com/package/@ronaldroe/micro-flow-editor') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function boot() {
  await startEditor();
  buildMenu();
  createWindow();
  startUpdater(() => mainWindow);
  app.on('activate', () => { if (!mainWindow) createWindow(); });
}

// Schedules and webhooks keep running while a window is open. On macOS the app
// stays alive with no windows (dock convention); elsewhere closing quits.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Flush autosaved edits and close the database before exiting.
app.on('before-quit', (event) => {
  if (quitting || !editor) return;
  event.preventDefault();
  quitting = true;
  // Quit again once closed (quitting is now set, so this handler lets it
  // through). app.quit() rather than app.exit() so the 'quit' event fires,
  // which the updater needs to install a downloaded update on quit.
  editor.close()
    .catch((error) => console.error(`Shutdown failed: ${error.message}`))
    .finally(() => app.quit());
});
