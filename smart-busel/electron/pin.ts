import { record } from './pinRecord';
import { app, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

const file = () => path.join(app.getPath('userData'), 'parent-pin.bin');
export function readPin(): string | null {
  let bytes: Buffer;
  try { bytes = fs.readFileSync(file()); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    const tmp = file() + '.tmp';
    try { bytes = fs.readFileSync(tmp); }
    catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
    const text = safeStorage.decryptString(bytes);
    record.parse(JSON.parse(text));
    fs.renameSync(tmp, file());
    return text;
  }
  return safeStorage.decryptString(bytes);
}

export function writePin(text: string): void {
  if (typeof text !== 'string' || text.length > 1024 || !safeStorage.isEncryptionAvailable()) throw Error('PIN unavailable');
  const tmp = file() + '.tmp';
  fs.writeFileSync(tmp, safeStorage.encryptString(text), { mode: 0o600 });
  fs.renameSync(tmp, file());
}
