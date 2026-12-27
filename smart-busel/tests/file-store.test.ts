import { describe, expect, it } from 'vitest';
import { createFileStore, type MiniFs } from '../src/platform/fileStore';

/** Файловая система в памяти. strictRename — как на Android: переименование поверх файла запрещено. */
function memFs(strictRename = false) {
  const files = new Map<string, string>();
  const fs: MiniFs = {
    read: async (p) => files.get(p) ?? null,
    write: async (p, t) => { files.set(p, t); },
    rename: async (a, b) => {
      if (!files.has(a)) throw new Error('нет файла');
      if (strictRename && files.has(b)) throw new Error('файл уже есть');
      files.set(b, files.get(a)!); files.delete(a);
    },
    remove: async (p) => { files.delete(p); },
    list: async (dir) => [...files.keys()].filter((k) => k.startsWith(dir + '/')).map((k) => k.slice(dir.length + 1)),
  };
  return { fs, files };
}

describe('файл прогресса на Android', () => {
  it('записал — прочитал (и поверх старого файла тоже)', async () => {
    const { fs } = memFs(true);
    const s = createFileStore(fs);
    expect(await s.load()).toBeNull();
    await s.save({ points: 1 });
    await s.save({ points: 2 });
    expect(await s.load()).toEqual({ points: 2 });
  });

  it('частые записи: на диске оказывается последняя', async () => {
    const { fs } = memFs();
    const s = createFileStore(fs);
    await Promise.all([1, 2, 3, 4, 5].map((n) => s.save({ points: n })));
    expect(await s.load()).toEqual({ points: 5 });
  });

  it('резервные копии при запуске: хранятся последние 7', async () => {
    const { fs, files } = memFs();
    const s = createFileStore(fs);
    await s.save({ points: 1 });
    for (let i = 0; i < 10; i++) {
      files.set(`backups/2026-01-${String(i + 10)}-data.json`, '{"points":0}');
    }
    await s.backupOnStart();
    expect([...files.keys()].filter((k) => k.startsWith('backups/'))).toHaveLength(7);
  });

  it('повреждённый файл: откладывается, данные берутся из свежей копии', async () => {
    const { fs, files } = memFs();
    files.set('backups/2026-01-01-data.json', '{"points":10}');
    files.set('backups/2026-01-02-data.json', '{"points":20}');
    files.set('backups/2026-01-03-data.json', '{испорчено');
    files.set('data.json', '{испорчено');
    const s = createFileStore(fs);
    expect(await s.load()).toEqual({ points: 20 });
    expect([...files.keys()].some((k) => k.startsWith('data.json.corrupt-'))).toBe(true);
    expect(JSON.parse(files.get('data.json')!)).toEqual({ points: 20 });
  });

  it('запись прервалась после удаления старого файла: берётся временный', async () => {
    const { fs, files } = memFs();
    files.set('data.json.tmp', '{"points":42}');
    const s = createFileStore(fs);
    expect(await s.load()).toEqual({ points: 42 });
    expect(files.get('data.json')).toBe('{"points":42}');
  });

  it('испорченный файл в резервную копию не попадает', async () => {
    const { fs, files } = memFs();
    files.set('data.json', '{испорчено');
    await createFileStore(fs).backupOnStart();
    expect([...files.keys()].filter((k) => k.startsWith('backups/'))).toHaveLength(0);
  });
});

describe('C-04.1 Android', () => {
  const profile = { points: 73, mistakes: [{ question: '2+2', subject: 'math', topicId: 'math-t01', date: '2026-12-27' }] };
  const old = JSON.stringify(profile);
  it('нет основного файла, пропускает негодные копии и сохраняет историю', async () => {
    const { fs, files } = memFs();
    files.set('backups/1-data.json', old);
    files.set('backups/2-data.json', '{"points":-1}');
    files.set('backups/3-data.json', '{');
    expect(await createFileStore(fs).load()).toEqual(profile);
    expect(JSON.parse(files.get('data.json')!)).toEqual(profile);
    expect(await createFileStore(fs).load()).toEqual(profile);
  });
  it('основной файл имеет приоритет над старым временным', async () => {
    const { fs, files } = memFs();
    files.set('data.json', old);
    files.set('data.json.tmp', '{"points":5}');
    expect(await createFileStore(fs).load()).toEqual(profile);
  });
  it('сбой восстановления не уничтожает единственный tmp', async () => {
    const { fs, files } = memFs();
    files.set('data.json.tmp', old);
    const fail = async () => { throw Error('EIO'); };
    await expect(createFileStore({ ...fs, write: fail, rename: fail }).load()).rejects.toThrow();
    expect(files.get('data.json.tmp')).toBe(old);
    expect(await createFileStore(fs).load()).toEqual(profile);
  });
  it('повреждение и отказ доступа не означают первый запуск', async () => {
    const { fs, files } = memFs();
    const fail = async () => { throw Error('EACCES'); };
    await expect(createFileStore({ ...fs, list: fail }).load()).rejects.toThrow();
    await expect(createFileStore({ ...fs, read: fail }).load()).rejects.toThrow();
    files.set('data.json', '{');
    files.set('backups/1-data.json', 'null');
    await expect(createFileStore(fs).load()).rejects.toThrow();
    expect(files.get('data.json')).toBe('{');
  });
  it('при повторном отказе rename старая версия доступна', async () => {
    const { fs, files } = memFs(true);
    files.set('data.json', old);
    const s = createFileStore({ ...fs, rename: async () => { throw Error('EIO'); } });
    await expect(s.save({ points: 88 })).rejects.toThrow();
    expect(await createFileStore(fs).load()).toEqual(profile);
  });
  it('отказ записи виден вызывающему, очередь продолжает работу', async () => {
    const { fs, files } = memFs();
    files.set('data.json', old);
    let fail = true;
    const s = createFileStore({ ...fs, write: async (p, v) => {
      if (fail) throw Error('ENOSPC');
      await fs.write(p, v);
    } });
    await expect(s.save({ points: 88 })).rejects.toThrow();
    expect(await s.load()).toEqual(profile);
    fail = false;
    await Promise.all([79, 88].map(points => s.save({ ...profile, points })));
    expect(await createFileStore(fs).load()).toEqual({ ...profile, points: 88 });
  });
});

describe('C-04.1 Android • прерывание замены', () => {
  it('не зависит от существования backups и не размножает временные копии', async () => {
    const { fs, files } = memFs(true);
    const rename = fs.rename;
    fs.rename = async (a, b) => {
      if (b.includes('/')) throw Error('ENOENT');
      await rename(a, b);
    };
    const store = createFileStore(fs);
    for (const points of [1, 2, 3]) await store.save({ points });
    expect(await store.load()).toEqual({ points: 3 });
    expect([...files.keys()]).toEqual(['data.json']);
  });
  it('сбой после переноса оригинала и до подмены возвращает прежние данные', async () => {
    const { fs, files } = memFs(true);
    files.set('data.json', '{"points":73}');
    const rename = fs.rename;
    fs.rename = async (a, b) => {
      if (a === 'data.json.tmp' && b === 'data.json') throw Error('EIO');
      await rename(a, b);
    };
    await expect(createFileStore(fs).save({ points: 88 })).rejects.toThrow();
    expect(files.get('data.json')).toBe('{"points":73}');
  });
  it('восстанавливает единственный файл отката после сбоя', async () => {
    const { fs, files } = memFs();
    files.set('data.json.rollback', '{"points":73}');
    expect(await createFileStore(fs).load()).toEqual({ points: 73 });
  });
});

it('Android не вращает резервные копии при ошибочной структуре профиля', async () => {
  const { fs, files } = memFs();
  files.set('data.json', '{"points":73,"mistakes":42}');
  files.set('backups/1-data.json', '{"points":50}');
  const s = createFileStore(fs, 'data.json', 1);
  await s.backupOnStart();
  expect(files.get('backups/1-data.json')).toBe('{"points":50}');
  await expect(s.load()).resolves.toEqual({ points: 50 });
});

it('Android выводит PIN из локальных копий и не меняет оригинал до миграции', async () => {
  const {fs,files} = memFs(true);
  const old = JSON.stringify({points:90,settings:{pin:'4321'}});
  files.set('data.json', old);
  files.set('backups/old-data.json',old);
  await createFileStore(fs).backupOnStart();
  expect(files.get('data.json')).toBe(old);
  expect(files.get('backups/old-data.json')).toBe(old);
  expect(files.size).toBe(2);
  files.set('data.json', JSON.stringify({schemaVersion:1,points:90,settings:{},daily:{},mistakes:[],topicResults:{},rewards:[]}));
  await createFileStore(fs).backupOnStart();
  for (const [k,v] of files) if (k.startsWith('backups/')) expect(JSON.parse(v).settings).toEqual({});
});
it('не заменяет rollback будущей версии старой копией',async()=>{
  const {fs,files}=memFs();
  files.set('data.json.rollback','{"schemaVersion":2,"points":90}');
  files.set('backups/1-data.json','{"points":10}');
  await expect(createFileStore(fs).load()).rejects.toThrow('Newer profile');
  expect(files.has('data.json')).toBe(false);
});
