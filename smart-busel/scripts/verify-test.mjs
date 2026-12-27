import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const title = 'Умный Бусел TEST';
const id = 'by.smartbusel.app.test';
const read = p => fs.readFileSync(p, 'utf8');
function includes(text, ...items) {
  for (const item of items) assert(text.includes(item), 'TEST invariant missing: ' + item);
}

export function verifySource(get) {
  const pkg = JSON.parse(get('package.json'));
  assert.equal(pkg.name, 'smart-busel-test');
  assert.equal(pkg.build.appId, id);
  assert.equal(pkg.build.productName, title);
  assert.equal(pkg.productName, title);
  assert.equal(JSON.parse(get('capacitor.config.json')).appName, title);
  includes(get('index.html'), '<title>' + title + '</title>');
  const xml = get('android/app/src/main/res/values/strings.xml');
  for (const key of ['app_name', 'title_activity_main', 'package_name', 'custom_url_scheme']) {
    const value = key === 'app_name' || key === 'title_activity_main' ? title : id;
    includes(xml, '<string name="' + key + '">' + value + '</string>');
  }
  assert(!Object.hasOwn(pkg.build.nsis, 'guid'));
  assert.equal(pkg.build.win.artifactName, 'Umny-Busel-TEST-Setup-${version}.exe');
  assert.equal(pkg.build.nsis.shortcutName, title);
  assert.equal(pkg.build.directories.output, 'release-test');
  assert(!pkg.build.publish);
  assert.equal(JSON.parse(get('capacitor.config.json')).appId, id);
  const firebase = JSON.parse(get('src/sync/firebase-config.json'));
  assert(firebase.apiKey === '' && firebase.projectId === '' && Object.keys(firebase).length === 2, 'Unexpected Firebase configuration');
  includes(get('src/sync/index.ts'), 'config: null,');
  includes(get('src/sync/service.ts'), 'return !!this.deps.config?.apiKey && !!this.deps.config.projectId;');
  const app = get('src/App.tsx');
  const profile = get('src/buildProfile.ts').replace(/^\s*\/\/.*$/gm, '').trim();
  assert.equal(profile, 'export const TEST_BUILD = true;');
  includes(app, "import { TEST_BUILD } from './buildProfile';", 'TEST · тестовые данные');
  for (const fn of ['startAutoSync', 'startAutoUpdates']) {
    const guarded = 'if (!TEST_BUILD && ready) ' + fn + '();';
    assert.equal(app.split(guarded).length, 2, fn);
  }
  const sync = get('src/sync/index.ts');
  assert.equal(sync.match(/new SyncService\s*\(/g)?.length, 1);
  assert.equal(sync.match(/config\s*:/g)?.length, 1);
  assert(!/syncService\.(start|syncNow)\s*\(/.test(app));
  const parent = get('src/screens/Parent.tsx');
  includes(parent, "import { TEST_BUILD } from '../buildProfile';", 'Импорт отключён в TEST',
    "TEST_BUILD ? 'busel-test-'", 'if (TEST_BUILD || !f) return;');
  const store = get('src/store/useApp.ts');
  includes(store, "import { TEST_BUILD } from '../buildProfile';", "name: TEST_BUILD ? 'Тест'");
  assert(/importData\(raw\)\s*\{\s*if \(TEST_BUILD\) throw new Error\('TEST: import disabled'\);/.test(store));
  const platform = get('src/platform/index.ts');
  includes(platform, 'smart-busel-test-data', 'smart-busel-test-sync-secret', 'openDownload(_url: string): void { /* TEST: no production release download. */ }');
  const check = get('src/update/check.ts');
  assert(/export async function checkForUpdate\([^\n]*\): Promise<UpdateInfo \| null> \{\s*return null;\s*\}\s*$/.test(check));
  const root = fileURLToPath(new URL('../', import.meta.url));
  for (const dir of ['electron', 'src']) {
    for (const entry of fs.readdirSync(path.join(root, dir), { recursive: true })) {
      const file = path.posix.join(dir, entry.split(path.sep).join('/'));
      if (!/\.tsx?$/.test(file) || file.endsWith('.d.ts')) continue;
      const code = get(file);
      if (dir === 'electron') {
        if (file === 'electron/updater.ts') continue;
        assert(!/VITE_DEV_SERVER_URL|\.loadURL\s*\(|\bnet\.(?:fetch|request)|\bfetch\s*\(|\bWebSocket\s*\(|['"](?:node:)?(?:https?|net|tls)['"]|electron-updater|shell\.openExternal|['"]\.\/updater['"]/.test(code), file);
      } else {
        // Account for the compile-time guards. Reject additional call sites.
        let body = code;
        if (file === 'src/App.tsx') body = body.replace('if (!TEST_BUILD && ready) startAutoSync();', '').replace('if (!TEST_BUILD && ready) startAutoUpdates();', '');
        if (file === 'src/sync/index.ts') body = body.replace('export function startAutoSync()', '');
        if (file === 'src/update/index.ts') body = body.replace('export function startAutoUpdates()', '');
        if (file === 'src/store/useApp.ts') body = body.replace('importData(raw: unknown): void;', '').replace('importData(raw) {', '');
        if (file === 'src/screens/Parent.tsx') body = body.replace('void importData(e.target.files?.[0])', '').replace('store.importData(raw);', '');
        assert(!/\b(?:startAutoSync|startAutoUpdates|importData)\s*(?:\?\.)?\s*\(/.test(body), file);
      }
    }
  }
  includes(get('vite.config.ts'), 'const CONNECT: string[] = [];');
  const main = get('electron/main.ts');
  includes(main, "'userData', testData", "'sessionData', testData", 'SmartBusel-TEST', 'cancel: true',
    'http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*');
  assert(!/startAutoUpdate|shell\.openExternal|\bfetch\s*\(|new WebSocket/.test(main));
  includes(get('android/app/build.gradle'), 'applicationId "' + id + '"');
  includes(get('android/app/src/main/AndroidManifest.xml'), 'android:allowBackup="false"');
  assert(!get('android/app/src/main/java/by/smartbusel/app/MainActivity.java').includes('registerPlugin(UpdaterPlugin.class)'));
}

function verifyWeb(dir) {
  // Compare with the exact production identifiers without logging their values.
  const config = JSON.parse(execFileSync('git', ['show', 'HEAD:smart-busel/src/sync/firebase-config.json'], { encoding: 'utf8' }));
  for (const value of [config.apiKey, config.projectId]) {
    if (value) {
      for (const file of fs.readdirSync(dir, { recursive: true })) {
        if (/\.(js|html|json)$/i.test(file))
          assert(!read(path.join(dir, file)).includes(value), 'Production config in payload');
      }
    }
  }
  const html = read(path.join(dir, 'index.html'));
  includes(html, title, 'Content-Security-Policy');
  assert.equal(html.match(/connect-src/g)?.length, 1);
  assert(/connect-src 'self'\s*;/.test(html));
  assert(!/googleapis\.com|api\.github\.com/.test(html));
  const assets = path.join(dir, 'assets');
  const js = fs.readdirSync(assets).filter(f => f.endsWith('.js')).map(f => read(path.join(assets, f))).join('\n');
  includes(js, 'busel-test-', 'Импорт отключён в TEST', 'TEST · тестовые данные', 'TEST: import disabled', 'smart-busel-test-data', 'smart-busel-test-sync-secret');
  assert(!js.includes('Прогресс загружен') && !js.includes('Загрузить из файла'));
  assert(!/AIza[\w-]{35}/.test(js), 'Unexpected project configuration');
}

function windows() {
  const exe = fs.readdirSync('release-test').filter(f => /TEST.*\.exe$/.test(f));
  assert.equal(exe.length, 1);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'busel-nsis-'));
  try {
    inspectInstaller(path.resolve('release-test', exe[0]), temp);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

function inspectInstaller(installer, temp) {
  const unpack = (file, dir) => execFileSync('7z', ['x', file, '-o' + dir, '-y']);
  unpack(installer, temp);
  const payloads = fs.readdirSync(temp, { recursive: true }).filter(f => /app-.*\.7z$/.test(f));
  assert.equal(payloads.length, 1);
  const app = path.join(temp, 'app');
  unpack(path.join(temp, payloads[0]), app);
  const resources = path.join(app, 'resources');
  assert(!fs.existsSync(path.join(resources, 'app-update.yml')));
  const require = createRequire(import.meta.url);
  const lock = JSON.parse(read('package-lock.json'));
  const locked = lock.packages['node_modules/@electron/asar']?.version;
  assert(locked && JSON.parse(read('node_modules/@electron/asar/package.json')).version === locked);
  const asar = require('@electron/asar');
  const archive = path.join(resources, 'app.asar');
  const packed = p => asar.extractFile(archive, p).toString();
  const pkg = JSON.parse(packed('package.json'));
  assert.equal(pkg.name, 'smart-busel-test');
  assert.equal(pkg.productName, title);
  assert(fs.existsSync(path.join(app, title + '.exe')));
  const main = packed('dist-electron/main.js');
  includes(main, 'SmartBusel-TEST', 'sessionData', 'userData', 'ws://*/*', 'wss://*/*', 'cancel: true');
  assert(!/startAutoUpdate|openExternal|require\(["']\.\/updater/.test(main));
  assert.equal(main, read('dist-electron/main.js'));
  const unpacked = path.join(temp, 'unpacked');
  asar.extractAll(archive, unpacked);
  verifyWeb(path.join(unpacked, 'dist'));
}

if (process.argv[1] && fs.realpathSync.native(process.argv[1]) === fs.realpathSync.native(fileURLToPath(import.meta.url))) {
  verifySource(read);
  const expected = [
    'android/app/build.gradle', 'android/app/src/main/AndroidManifest.xml',
    'android/app/src/main/java/by/smartbusel/app/MainActivity.java',
    'android/app/src/main/res/values/strings.xml', 'capacitor.config.json', 'electron/main.ts',
    'index.html', 'package.json', 'src/buildProfile.ts', 'src/platform/index.ts',
    'src/sync/firebase-config.json', 'src/sync/index.ts',
    'src/update/check.ts', 'vite.config.ts'
  ];
  if (process.argv[2] === 'source') {
    const changed = execFileSync('git', ['diff', '--name-only', '-z', 'HEAD'], {encoding: 'utf8'});
    assert.deepEqual(changed.split('\0').filter(Boolean).sort(), expected.map(p => 'smart-busel/' + p).sort());
  }
  const mode = process.argv[2];
  if (mode === 'windows') windows();
  else if (mode === 'nsis') {
    // Validate the effective compiler defines, even when NSIS compresses its header.
    const marker = path.resolve('busel-guard-ok.txt');
    assert(!/[$"\r\n]/.test(marker), 'Unsafe NSIS marker path');
    // UUIDv5(namespace 50e065bc-3134-11e6-9bab-38c9862bdaf3, by.smartbusel.app.test).
    // Only the expected TEST identity is accepted. Builder changes require review.
    const guard = [
      '!if "${APP_ID}" S!= "' + id + '"',
      '  !error "Unexpected TEST app ID"',
      '!endif',
      '!if "${SHORTCUT_NAME}" S!= "' + title + '"',
      '  !error "Unexpected TEST shortcut"',
      '!endif',
      '!if "${APP_GUID}" S!= "6cacb3f5-b6fb-52c8-b4b4-7c25b1c5e4b3"',
      '  !error "Unexpected TEST GUID"',
      '!endif',
      '!if "${UNINSTALL_APP_KEY}" S!= "${APP_GUID}"',
      '  !error "Unexpected TEST uninstall key"',
      '!endif',
      '!appendfile "' + marker + '" "OK"'
    ];
    fs.writeFileSync('busel-guard.nsh', '\uFEFF' + guard.join('\n'), {flag: 'wx'});
  }
  else if (mode === 'android') verifyWeb(path.join(process.argv[3], 'assets/public'));
  else assert.equal(mode, 'source');
  console.log('TEST checks passed:', mode);
}
