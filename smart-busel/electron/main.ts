import { app, BrowserWindow, ipcMain, nativeTheme, shell } from 'electron';
import path from 'node:path';
import { readPin, writePin } from './pin';
import { checkpoint, backupOnStart, loadData, writeJson, readJson } from './store';
import { getSecret, setSecret } from './secret';
import { startAutoUpdate } from './updater';

const DATA = 'data.json';
const RELEASES = 'https://github.com/vpolianski-create/telegrambotdelete/releases/';
type Theme = 'system' | 'light' | 'dark';
const isTheme = (t: unknown): t is Theme => t === 'system' || t === 'light' || t === 'dark';
/** Фон окна под тему (как --bg в src/index.css): чтобы при запуске не мелькала белая полоса. */
const windowBg = () => (nativeTheme.shouldUseDarkColors ? '#0b1020' : '#f4f6fc');

/** Заголовок окна Windows красится под тему приложения: «Как в Windows», светлая или тёмная. */
function applyTheme(theme: unknown) {
  nativeTheme.themeSource = isTheme(theme) ? theme : 'system';
  BrowserWindow.getAllWindows().forEach((w) => w.setBackgroundColor(windowBg()));
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 1024, minHeight: 640,
    title: 'Умный Бусел', autoHideMenuBar: true, backgroundColor: windowBg(),
    icon: path.join(__dirname, '../resources/brand/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // приложение никуда не переходит и не открывает новых окон (защита от подмены страницы)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://') && !url.startsWith(process.env.VITE_DEV_SERVER_URL ?? '\0')) e.preventDefault(); });
  const dev = process.env.VITE_DEV_SERVER_URL;
  if (dev) win.loadURL(dev);
  else win.loadFile(path.join(__dirname, '../dist/index.html'));
}

app.whenReady().then(() => {
  // Для темы достаточно чтения. Восстановление выполняется один раз при загрузке из UI.
  applyTheme(readJson<{ settings?: { theme?: unknown } } | null>(DATA, null)?.settings?.theme);
  ipcMain.handle('data:load', () => {
    let recovered = false;
    const data = loadData<unknown>(DATA, () => { recovered = true; });
    if (data !== null) {
      try { backupOnStart(DATA); }
      catch { return { data, recovered, backupFailed: true }; }
    }
    return { data, recovered };
  });
  ipcMain.handle('pin:read', () => readPin());
  ipcMain.handle('pin:write', (_e, text: string) => writePin(text));
  ipcMain.handle('data:checkpoint', (_e, text: string) => checkpoint(text));
  ipcMain.handle('data:save', (_e, data: unknown) => writeJson(DATA, data));
  ipcMain.on('theme:set', (_e, theme: unknown) => applyTheme(theme));
  ipcMain.handle('secret:get', () => getSecret());
  ipcMain.handle('secret:set', (_e, value: unknown) => setSecret(value));
  // скачать новую версию: браузер открывается только для страницы выпусков нашего репозитория
  ipcMain.handle('open:external', (_e, url: unknown) => {
    if (typeof url === 'string' && url.startsWith(RELEASES) && !/[\s"'<>]/.test(url)) return shell.openExternal(url);
  });
  nativeTheme.on('updated', () => BrowserWindow.getAllWindows().forEach((w) => w.setBackgroundColor(windowBg())));
  createWindow();
  startAutoUpdate(); // автообновление с GitHub (только в установленной программе)
});

app.on('window-all-closed', () => app.quit());
