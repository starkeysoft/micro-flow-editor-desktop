// Auto-update from GitHub Releases (electron-updater).
//
// Windows (NSIS) and Linux AppImage download updates in the background and
// install them on restart. macOS (unsigned apps can't update themselves) and
// Linux .deb (needs root) only say a new version is out and open its page.
import { app, dialog, shell } from 'electron';
import updater from 'electron-updater';

const { autoUpdater } = updater;
const RELEASES_URL = 'https://github.com/starkeysoft/micro-flow-editor-desktop/releases/latest';
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

const canSelfUpdate = process.platform === 'win32' || (process.platform === 'linux' && Boolean(process.env.APPIMAGE));

let getWindow = () => null;
let manual = false; // the current check was started from the menu
let downloaded = null; // version waiting to be installed
let prompted = new Set(); // versions already offered this session

function ask(options) {
  const win = getWindow();
  return win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
}

autoUpdater.autoDownload = canSelfUpdate;
autoUpdater.autoInstallOnAppQuit = canSelfUpdate;
autoUpdater.logger = { info() {}, warn: console.warn, error: console.error, debug() {} };

autoUpdater.on('update-available', async (info) => {
  if (canSelfUpdate) return; // downloads by itself; asks once it's ready
  if (prompted.has(info.version) && !manual) return;
  prompted.add(info.version);
  const { response } = await ask({
    type: 'info',
    buttons: ['Download', 'Later'],
    defaultId: 0,
    cancelId: 1,
    message: `Micro-Flow Editor ${info.version} is available`,
    detail: `You have ${app.getVersion()}. Download the new version from GitHub and install it over this one.`,
  });
  if (response === 0) shell.openExternal(RELEASES_URL);
});

autoUpdater.on('update-not-available', () => {
  if (manual) ask({ type: 'info', message: 'Micro-Flow Editor is up to date', detail: `Version ${app.getVersion()}.` });
});

autoUpdater.on('update-downloaded', async (info) => {
  downloaded = info.version;
  if (prompted.has(info.version) && !manual) return;
  prompted.add(info.version);
  const { response } = await ask({
    type: 'info',
    buttons: ['Restart Now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    message: `Micro-Flow Editor ${info.version} is ready to install`,
    detail: 'Restart to update now, or it will install the next time you quit.',
  });
  if (response === 0) autoUpdater.quitAndInstall();
});

autoUpdater.on('error', (error) => {
  console.error(`Update check failed: ${error?.message || error}`);
  if (manual) ask({ type: 'warning', message: 'Could not check for updates', detail: String(error?.message || error) });
});

async function check(by_user) {
  if (by_user && downloaded) {
    autoUpdater.emit('update-downloaded', { version: downloaded });
    return;
  }
  manual = by_user;
  try {
    await autoUpdater.checkForUpdates();
  } catch {
    // reported by the 'error' event
  } finally {
    manual = false;
  }
}

/** Checks now, then every few hours. Does nothing when running from source. */
export function startUpdater(window_getter) {
  getWindow = window_getter;
  if (!app.isPackaged) return;
  check(false);
  setInterval(() => check(false), CHECK_EVERY_MS).unref?.();
}

/** Help → Check for Updates. */
export function checkForUpdatesFromMenu() {
  if (!app.isPackaged) {
    ask({ type: 'info', message: 'Updates are off', detail: 'Update checks only run in the installed app, not from source.' });
    return;
  }
  check(true);
}
