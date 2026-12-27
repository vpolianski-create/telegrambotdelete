// TEST-only build preparation. Runs in a disposable CI checkout, never in production.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { verifySource } from './verify-test.mjs';
const root = fs.realpathSync.native(fileURLToPath(new URL('../', import.meta.url)));

const env = process.env;
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
const task = /^develop\/[cl]-[0-9]+[a-z]?$/;
assert.equal(env.GITHUB_ACTIONS, 'true');
assert.equal(env.BUSEL_DISPOSABLE, '1');
assert.equal(env.GITHUB_REPOSITORY, 'vpolianski-create/telegrambotdelete');
assert.equal(root, fs.realpathSync.native(path.join(env.GITHUB_WORKSPACE, 'smart-busel')));
assert.equal(git('rev-parse', 'HEAD'), env.GITHUB_SHA);
assert.equal(git('status', '--porcelain', '--untracked-files=no'), '');
if (env.GITHUB_EVENT_NAME === 'pull_request') {
  const { base, head, number } = event.pull_request;
  assert.equal(env.GITHUB_REF, 'refs/pull/' + number + '/merge');
  assert.equal(base.ref, 'develop/v1.11');
  assert.equal(head.repo.full_name, env.GITHUB_REPOSITORY);
  assert(task.test(head.ref));
  assert.equal(git('rev-parse', 'HEAD^2'), head.sha);
} else {
  assert(['push', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) && !event.deleted);
  assert.equal(env.GITHUB_REF, 'refs/heads/' + env.GITHUB_REF_NAME);
  assert(env.GITHUB_REF_NAME === 'develop/v1.11' || task.test(env.GITHUB_REF_NAME));
}
const changes = [
  [
    "src/screens/Parent.tsx",
    "saveTextFile(`umny-busel-${todayStr()}.json`",
    "saveTextFile(`busel-test-${todayStr()}.json`"
  ],
  ["electron/main.ts", "  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://') && !url.startsWith(process.env.VITE_DEV_SERVER_URL ?? '\\0')) e.preventDefault(); });", "  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) e.preventDefault(); });"],
  [
    "src/screens/Parent.tsx",
    "  const importData = async (f: File | undefined) => {\n    if (!f) return;\n    if (await syncService.enabled()) { setMsg('Сначала отключите синхронизацию (раздел «Синхронизация»), потом загрузите копию.'); return; }\n    try {\n      const raw = JSON.parse(await f.text());\n      if (typeof raw.points !== 'number') throw new Error('bad');\n      store.importData(raw);\n      setMsg('Прогресс загружен');\n    } catch { setMsg('Не получилось прочитать файл'); }\n  };\n",
    "  const importData = async (_file: File | undefined) => { setMsg(\"TEST\"); };\n"
  ],
  [
    "src/store/useApp.ts",
    "    importData(raw) {\n      // копия из файла: сведения о синхронизации (если были) не берём — иначе прогресс мог бы удвоиться\n      const { sync: _ignored, ...rest } = (raw ?? {}) as Partial<Data>;\n      void _ignored;\n      commit({ ...merge(rest, true), sync: undefined });\n    },\n",
    "    importData(_raw) { throw new Error('TEST: import disabled'); },\n"
  ],
  [
    "src/update/check.ts",
    "  try {\n    const saved = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null') as { at: number; info: UpdateInfo | null } | null;\n    if (!force && saved && Date.now() - saved.at < EVERY_MS) {\n      const info = saved.info && isNewer(saved.info.version, current) ? saved.info : null;\n      useUpdate.setState({ info });\n      return info;\n    }\n  } catch { /* нет сохранённой проверки — проверим */ }\n  try {\n    const res = await http(API, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });\n    if (!res.ok) return useUpdate.getState().info;\n    const info = pickUpdate(await res.json() as GhRelease[], current, platform);\n    try { localStorage.setItem(LS_KEY, JSON.stringify({ at: Date.now(), info })); } catch { /* не страшно */ }\n    useUpdate.setState({ info });\n    return info;\n  } catch {\n    return useUpdate.getState().info;\n  }\n}\n",
    "  return null;\n}\n"
  ],
  [
    "electron/main.ts",
    "import { startAutoUpdate } from './updater';",
    ""
  ],
  [
    "electron/main.ts",
    "import path from 'node:path';",
    "import path from 'node:path';\nimport fs from 'node:fs';\n\n// TEST profile: never reuse the production data directory.\napp.setName('SmartBusel-TEST');\nconst testData = path.join(app.getPath('appData'), 'SmartBusel-TEST');\nfs.mkdirSync(testData, { recursive: true });\napp.setPath('userData', testData);\napp.setPath('sessionData', testData);"
  ],
  [
    "electron/main.ts",
    "title: 'Умный Бусел',",
    "title: 'Умный Бусел TEST',"
  ],
  [
    "electron/main.ts",
    "  const dev = process.env.VITE_DEV_SERVER_URL;\n  if (dev) win.loadURL(dev);\n  else win.loadFile",
    "  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) => callback({ cancel: true }));\n  win.loadFile"
  ],
  [
    "electron/main.ts",
    "  startAutoUpdate(); // автообновление с GitHub (только в установленной программе)",
    "  // TEST: production updater is deliberately disabled."
  ],
  [
    "electron/main.ts",
    "    if (typeof url === 'string' && url.startsWith(RELEASES) && !/[\\s\"'<>]/.test(url)) return shell.openExternal(url);",
    "    // TEST: no external downloads."
  ],
  [
    "android/app/build.gradle",
    "applicationId \"by.smartbusel.app\"",
    "applicationId \"by.smartbusel.app.test\""
  ],
  [
    "android/app/src/main/res/values/strings.xml",
    ">Умный Бусел</string>",
    ">Умный Бусел TEST</string>",
    2
  ],
  [
    "android/app/src/main/res/values/strings.xml",
    ">by.smartbusel.app</string>",
    ">by.smartbusel.app.test</string>",
    2
  ],
  [
    "android/app/src/main/AndroidManifest.xml",
    "xmlns:android=\"http://schemas.android.com/apk/res/android\"",
    "xmlns:android=\"http://schemas.android.com/apk/res/android\" xmlns:tools=\"http://schemas.android.com/tools\""
  ],
  [
    "android/app/src/main/AndroidManifest.xml",
    "<uses-permission android:name=\"android.permission.INTERNET\" />",
    "<uses-permission android:name=\"android.permission.INTERNET\" tools:node=\"remove\" />"
  ],
  [
    "android/app/src/main/AndroidManifest.xml",
    "<uses-permission android:name=\"android.permission.REQUEST_INSTALL_PACKAGES\" />",
    "<uses-permission android:name=\"android.permission.REQUEST_INSTALL_PACKAGES\" tools:node=\"remove\" />"
  ],
  [
    "android/app/src/main/AndroidManifest.xml",
    "<uses-permission android:name=\"android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION\" />",
    "<uses-permission android:name=\"android.permission.UPDATE_PACKAGES_WITHOUT_USER_ACTION\" tools:node=\"remove\" />"
  ],
  [
    "android/app/src/main/AndroidManifest.xml",
    "android:allowBackup=\"true\"",
    "android:allowBackup=\"false\""
  ],
  [
    "android/app/src/main/AndroidManifest.xml",
    "        android:dataExtractionRules=\"@xml/data_extraction_rules\"\n        android:fullBackupContent=\"@xml/backup_rules\"\n",
    ""
  ],
  [
    "android/app/src/main/java/by/smartbusel/app/MainActivity.java",
    "        registerPlugin(UpdaterPlugin.class); // автообновление с GitHub (см. UpdaterPlugin.java)",
    "        // TEST: no native updater."
  ],
  [
    "src/App.tsx",
    "  useEffect(() => { if (ready) startAutoSync(); }, [ready]);",
    "  // TEST: no automatic cloud sync."
  ],
  [
    "src/App.tsx",
    "  useEffect(() => { if (ready) startAutoUpdates(); }, [ready]);",
    "  // TEST: no automatic updates."
  ],
  [
    "src/App.tsx",
    "    <>\n      <div className=\"flex h-full max-sm:flex-col\">",
    "    <>\n      <div style={{ position: \"fixed\", top: 2, right: 8, zIndex: 9999, pointerEvents: \"none\", background: \"#92400e\", color: \"#fff\", fontSize: 12, padding: \"2px 6px\", borderRadius: 4 }}>TEST · тестовые данные</div>\n      <div className=\"flex h-full max-sm:flex-col\">"
  ],
  [
    "src/sync/index.ts",
    "config: config.apiKey && config.projectId ? config : null,",
    "config: null, // TEST: no access to production Firebase"
  ],
  [
    "src/platform/index.ts",
    "'smart-busel-data'",
    "'smart-busel-test-data'"
  ],
  [
    "src/platform/index.ts",
    "'smart-busel-sync-secret'",
    "'smart-busel-test-sync-secret'"
  ],
  [
    "src/platform/index.ts",
    `export function openDownload(url: string): void {
  if (!url.startsWith(RELEASES)) return;
  if (window.busel?.openExternal) { void window.busel.openExternal(url); return; }
  if (isAndroid()) { window.location.href = url; return; } // Capacitor открывает внешние адреса в браузере
  window.open(url, '_blank', 'noopener');
}`,
    "export function openDownload(_url: string): void { /* TEST: no production release download. */ }"
  ],
  [
    "src/screens/Parent.tsx",
    "<label className=\"cursor-pointer rounded-xl2 bg-soft px-5 py-3\">Загрузить из файла\n          <input type=\"file\" accept=\".json\" className=\"hidden\"",
    "<label aria-disabled=\"true\" className=\"rounded-xl2 bg-soft px-5 py-3\">Импорт отключён в TEST\n          <input type=\"file\" accept=\".json\" disabled className=\"hidden\""
  ],
  [
    "src/store/useApp.ts",
    "name: 'Женя', pin: '0000'",
    "name: 'Тест', pin: '0000'"
  ],
  [
    "index.html",
    "<title>Умный Бусел</title>",
    "<title>Умный Бусел TEST</title>"
  ],
  [
    "vite.config.ts",
    "const CONNECT = ['https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com', 'https://firestore.googleapis.com', 'https://api.github.com'];",
    "const CONNECT: string[] = []; // TEST: no production endpoints"
  ]
];
// Reject redirected inputs before writing any staged result.
for (const file of [...changes.map(c => c[0]), 'package.json', 'capacitor.config.json', 'src/sync/firebase-config.json']) {
  const full = path.join(root, file);
  assert.equal(fs.realpathSync.native(full), full);
  assert(fs.lstatSync(full).isFile());
}
const staged = new Map();
for (const [p, before, after, expected = 1] of changes) {
  const source = staged.get(p) ?? fs.readFileSync(path.join(root, p), 'utf8').replace(/\r\n/g, '\n');
  const count = source.split(before).length - 1;
  if (count !== expected) throw new Error('TEST isolation patch mismatch: ' + p + ' (' + count + ' vs ' + expected + ')');
  staged.set(p, source.split(before).join(after));
}
function json(p, patch) {
  const data = JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
  patch(data); staged.set(p,JSON.stringify(data,null,2)+'\n');
}
json('package.json', p => {
  if (p.build.appId !== 'by.smartbusel.app') throw new Error('Unexpected production appId');
  assert.equal(p.name, "smart-busel");
  p.name = "smart-busel-test";
  p.productName = 'Умный Бусел TEST'; p.build.productName = p.productName;
  p.build.appId = 'by.smartbusel.app.test'; p.build.directories.output = 'release-test';
  p.build.win.artifactName = 'Umny-Busel-TEST-Setup-${version}.exe'; p.build.nsis.shortcutName = p.productName;
  assert(!Object.hasOwn(p.build.nsis, 'guid'), 'Explicit production GUID requires review');
  delete p.build.publish;
});
json('capacitor.config.json', p => { if (p.appId !== 'by.smartbusel.app') throw new Error('Unexpected Capacitor appId'); p.appId = 'by.smartbusel.app.test'; p.appName = 'Умный Бусел TEST'; });
// Never ship the production project configuration in the isolated package.
json('src/sync/firebase-config.json', p => { assert.equal(typeof p.apiKey, 'string'); assert.equal(typeof p.projectId, 'string');
  for (const key of Object.keys(p)) delete p[key];
  p.apiKey = ''; p.projectId = ''; });
verifySource(p => staged.get(p) ?? fs.readFileSync(path.join(root, p), 'utf8'));
for (const [p, content] of staged) fs.writeFileSync(path.join(root,p),content);
console.log('TEST isolation applied to ' + staged.size + ' files; production sources unchanged outside this disposable checkout.');
