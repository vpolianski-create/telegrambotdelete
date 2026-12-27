import { z } from 'zod';
import { pinVault } from '../platform';

import { LIMIT, record } from '../../electron/pinRecord';
const PAUSE = 60_000;
const digits = /^\d{4,6}$/;
type Entry = z.infer<typeof record>;
type Vault = { read(): Promise<string | null>; write(text: string): Promise<void> };
const encode = (b: Uint8Array) => btoa(String.fromCharCode(...b));

async function verifier(pin: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: Uint8Array.from(atob(salt), c => c.charCodeAt(0)), iterations: 600000, hash: 'SHA-256',
  }, key, 256);
  return encode(new Uint8Array(bits));
}

export function createPinGate(vault: Vault, now = Date.now) {
  // Оба экрана используют одну очередь, чтобы параллельные запросы не теряли попытки.
  let queue = Promise.resolve();
  function serial<T>(fn: () => Promise<T>) {
    const task = queue.then(fn);
    queue = task.then(() => undefined, () => undefined);
    return task;
  }
  async function read() {
    const text = await vault.read();
    return text === null ? null : record.parse(JSON.parse(text));
  }
  async function write(value: Entry) {
    const text = JSON.stringify(value);
    await vault.write(text);
    if (await vault.read() !== text) throw Error('PIN storage error');
  }
  async function set(pin: string) {
    if (!digits.test(pin)) throw Error('Invalid PIN');
    const salt = encode(crypto.getRandomValues(new Uint8Array(16)));
    await write({ v: 1, salt, verifier: await verifier(pin, salt), changed: pin !== '0000', failures: 0, until: 0 });
  }
  let authorized = false;
  return {
    init: (legacy?: string, bound = false) => serial(async () => {
      authorized = false;
      const existing = await read();
      if (existing) return existing.changed;
      if (bound) return null; // Не сбрасывать PIN при потере файла на устройстве.
      await set(legacy ?? '0000');
      return !!legacy && legacy !== '0000';
    }),
    change: (pin: string) => serial(async () => {
      if (!authorized || !(await read())) throw Error('Parent authentication required');
      if (pin === '0000') throw Error('Default PIN');
      await set(pin);
    }),
    close: () => serial(async () => { authorized = false; }),
    check: (pin: string, parent = false) => serial(async () => {
      if (parent) authorized = false;
      const entry = await read();
      if (!entry) throw Error('Missing PIN');
      const time = now();
      let left = entry.until - time;
      if (left > PAUSE) {
        await write({ ...entry, until: time + PAUSE });
        left = PAUSE;
      }
      if (left > 0) return 'Повторите через ' + Math.ceil(left / 1000) + ' с';
      const good = digits.test(pin) && await verifier(pin, entry.salt) === entry.verifier;
      const failures = good ? 0 : entry.failures + 1;
      const locked = failures >= LIMIT;
      await write({ ...entry, failures: locked ? 0 : failures, until: locked ? now() + PAUSE : 0 });
      if (good && parent) authorized = true;
      return good ? '' : locked ? 'Повторите через 60 с' : 'PIN не подошёл';
    }).catch(() => 'Не удалось проверить PIN. Проверьте память устройства.'),
  };
}
export const parentPin = createPinGate(pinVault);
