// TEST-only build preparation. Runs in a disposable CI checkout, never in production.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REF !== 'refs/heads/develop/v1.11') throw new Error('Only the isolated develop/v1.11 CI checkout may be transformed');
const changes = [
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
    "  const dev = process.env.VITE_DEV_SERVER_URL;",
    "  win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, callback) => callback({ cancel: true }));\n  const dev = process.env.VITE_DEV_SERVER_URL;"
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
    "<input type=\"file\" accept=\".json\" className=\"hidden\"",
    "<input type=\"file\" accept=\".json\" disabled className=\"hidden\""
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
  p.productName = 'Умный Бусел TEST'; p.build.productName = p.productName;
  p.build.appId = 'by.smartbusel.app.test'; p.build.directories.output = 'release-test';
  p.build.win.artifactName = 'Umny-Busel-TEST-Setup-${version}.exe'; p.build.nsis.shortcutName = p.productName;
  delete p.build.publish;
});
json('capacitor.config.json', p => { if (p.appId !== 'by.smartbusel.app') throw new Error('Unexpected Capacitor appId'); p.appId = 'by.smartbusel.app.test'; p.appName = 'Умный Бусел TEST'; });
// Never ship the production project configuration in the isolated package.
json('src/sync/firebase-config.json', p => { p.apiKey = ''; p.projectId = ''; });
for (const [p, content] of staged) fs.writeFileSync(path.join(root,p),content);
console.log('TEST isolation applied to ' + staged.size + ' files; production sources unchanged outside this disposable checkout.');
