import { backupText, validText, rejectFuture } from './progress';
import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const file = (name: string) => path.join(app.getPath('userData'), name);

export function readJson<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** Атомарная запись: сначала во временный файл, потом переименование. */
export function writeJson(name: string, data: unknown): void {
  const target = file(name);
  const tmp = target + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, target);
}

function optional<T>(read: () => T): T | null {
  try { return read(); } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

const read = (p: string) => optional(() => fs.readFileSync(p, 'utf8'));
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

export function checkpoint(text: string) {
  if (!validText(text)) throw Error('Invalid checkpoint');
  const dir = file('backups');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, stamp() + '-import-data.json');
  fs.writeFileSync(dest, text, { flag: 'wx' });
  if (read(dest) !== text) throw Error('Checkpoint verification failed');
}

export function backupOnStart(name: string): void {
  const original = read(file(name));
  if (!validText(original)) return;
  // До переноса PIN не создаём обезличенную копию и не очищаем старые.
  if (JSON.parse(original).settings?.pin) return;
  const text = backupText(original);
  const dir = file('backups');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, stamp() + '-' + name);
  fs.writeFileSync(dest, text, { flag: 'wx' });
  if (read(dest) !== text) throw Error('Backup verification failed');
  // Сначала записана и проверена новая копия. Старые исправные копии
  // очищаем через соседний файл без удаления исходника до замены.
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith(name))) {
    const target = path.join(dir, f);
    const saved = read(target);
    if (!validText(saved) || !Object.prototype.hasOwnProperty.call(JSON.parse(saved).settings ?? {}, 'pin')) continue;
    const clean = backupText(saved);
    fs.writeFileSync(target + '.clean', clean);
    if (read(target + '.clean') !== clean) throw Error('Backup migration failed');
    fs.renameSync(target + '.clean', target);
  }
  const old = fs.readdirSync(dir).filter(f => f.endsWith(name)).sort().slice(0, -7);
  old.forEach(f => fs.unlinkSync(path.join(dir, f)));
}

export function loadData<T>(name: string, onRecovered?: () => void): T | null {
  const src = file(name);
  const text = read(src);
  rejectFuture(text);
  if (validText(text)) return JSON.parse(text);
  const tmp = read(src + '.tmp');
  rejectFuture(tmp);
  let candidate = tmp;
  if (!validText(candidate)) {
    const copies = (optional(() => fs.readdirSync(file('backups'))) ?? [])
      .filter(f => f.endsWith(name)).sort().reverse();
    if (text === null && tmp === null && copies.length === 0 &&
        !fs.readdirSync(app.getPath('userData')).some(f => f.startsWith(name + '.corrupt-'))) return null;
    for (const f of copies) {
      candidate = read(file(path.join('backups', f)));
      if (validText(candidate)) break;
    }
  }
  if (!validText(candidate)) throw Error('Progress unavailable');
  if (text !== null) fs.writeFileSync(src + '.corrupt-' + stamp(), text, { flag: 'wx' });
  // Не открывать единственный пригодный .tmp на запись.
  if (!validText(tmp)) fs.writeFileSync(src + '.tmp', candidate, 'utf8');
  fs.renameSync(src + '.tmp', src);
  if (read(src) !== candidate) throw Error('Recovery verification failed');
  onRecovered?.();
  return JSON.parse(candidate);
}
