import { backupText, validText as valid, rejectFuture } from '../../electron/progress';
/**
 * Файл прогресса на Android (та же логика, что electron/store.ts на Windows):
 * - запись через временный файл (если программа закроется посреди записи, старый файл цел);
 * - при запуске — резервная копия, хранятся последние 7;
 * - повреждённый файл откладывается в сторону, данные берутся из самой свежей рабочей копии.
 * Файловая система подставляется снаружи (Capacitor Filesystem в приложении, память — в тестах).
 */
export interface MiniFs {
  read(path: string): Promise<string | null>;
  write(path: string, text: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  list(dir: string): Promise<string[]>;
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

export function createFileStore(fs: MiniFs, name = 'data.json', keep = 7) {
  const tmp = `${name}.tmp`;
  const rollback = name + '.rollback';
  let queue: Promise<void> = Promise.resolve();

  async function replace(text: string, fromTmp = false) {
    if (!fromTmp) await fs.write(tmp, text);
    if (await fs.read(tmp) !== text) throw Error('Incomplete write');
    try {
      await fs.rename(tmp, name);
    } catch (error) {
      // Если замена поверх файла не поддерживается, переместить оригинал
      // в отдельную копию. Не удалять его даже при неудаче отката.
      const old = await fs.read(name);
      if (old === null) throw error;
      // Оба файла остаются в одном каталоге, в том числе на первом запуске.
      if (await fs.read(rollback) !== null) await fs.remove(rollback);
      await fs.rename(name, rollback);
      try {
        await fs.rename(tmp, name);
        if (await fs.read(name) !== text) throw Error('Incomplete replacement');
      } catch (failure) {
        await fs.rename(rollback, name);
        throw failure;
      }
      await fs.remove(rollback);
      return;
    }
    if (await fs.read(name) !== text) throw Error('Write verification failed');
  }

  return {
    /** Резервная копия при запуске; хранятся последние `keep`. Повреждённый файл в копию не берём. */
    async backupOnStart(): Promise<void> {
      const original = await fs.read(name);
      if (!valid(original)) return;
      // До переноса PIN не создаём обезличенную копию и не очищаем старые.
      if (JSON.parse(original).settings?.pin) return;
      const text = backupText(original);
      const dest = `backups/${stamp()}-${name}`;
      await fs.write(dest, text);
      if (await fs.read(dest) !== text) throw Error('Backup verification failed');
      for (const f of (await fs.list('backups')).filter(f => f.endsWith(name))) {
        const path = 'backups/' + f;
        const saved = await fs.read(path);
        if (!valid(saved) || !Object.prototype.hasOwnProperty.call(JSON.parse(saved).settings ?? {}, 'pin')) continue;
        // Отличающееся имя оставляет исправную копию при прерывании очистки.
        const dest = path.slice(0, -name.length) + 'clean-' + name;
        const clean = backupText(saved);
        await fs.write(dest, clean);
        if (await fs.read(dest) !== clean) throw Error('Backup migration failed');
        await fs.remove(path);
      }
      const old = (await fs.list('backups')).filter((f) => f.endsWith(name)).sort().slice(0, -keep);
      for (const f of old) await fs.remove(`backups/${f}`);
    },

    async load(onRecovered?: () => void): Promise<unknown> {
      const text = await fs.read(name);
      rejectFuture(text);
      if (valid(text)) return JSON.parse(text);
      const t = await fs.read(tmp);
      rejectFuture(t);
      let candidate = t;
      if (!valid(t)) {
        candidate = await fs.read(rollback);
        rejectFuture(candidate);
      }
      if (!valid(candidate)) {
        const copies = (await fs.list('backups')).filter(f => f.endsWith(name)).sort().reverse();
        if (text === null && t === null && candidate === null && !copies.length &&
            !(await fs.list('')).some(f => f.startsWith(name + '.corrupt-'))) return null;
        for (const f of copies) {
          candidate = await fs.read('backups/' + f);
          if (valid(candidate)) break;
        }
      }
      if (!valid(candidate)) throw Error('Progress unavailable');
      if (text !== null) await fs.write(name + '.corrupt-' + stamp(), text);
      await replace(candidate, valid(t));
      onRecovered?.();
      return JSON.parse(candidate);
    },

    async checkpoint(text: string) {
      await queue;
      if (!valid(text)) throw Error('Invalid checkpoint');
      const dest = 'backups/' + stamp() + '-import-' + name;
      await fs.write(dest, text);
      if (await fs.read(dest) !== text) throw Error('Checkpoint verification failed');
    },

    // Ошибка видна инициатору, но не останавливает следующую запись.
    save(data: unknown): Promise<void> {
      const task = queue.then(() => replace(JSON.stringify(data)));
      queue = task.catch(() => undefined);
      return task;
    },
  };
}
