import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let dir = '';
vi.mock('electron', () => ({ app: { getPath: () => dir } }));

const store = () => import('../electron/store');

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'busel-')); });
afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); vi.useRealTimers(); });

describe('файл прогресса на диске (electron/store.ts)', () => {
  it('записывает и читает обратно, русские буквы целы', async () => {
    const { readJson, writeJson } = await store();
    writeJson('data.json', { points: 120, name: 'Женя', ў: 'і' });
    expect(readJson('data.json', null)).toEqual({ points: 120, name: 'Женя', ў: 'і' });
  });
  it('запись атомарная: временного файла после записи не остаётся', async () => {
    const { writeJson } = await store();
    writeJson('data.json', { a: 1 });
    expect(fs.readdirSync(dir)).toEqual(['data.json']);
  });
  it('файла нет — вернётся значение по умолчанию', async () => {
    const { readJson } = await store();
    expect(readJson('data.json', null)).toBeNull();
    expect(readJson('data.json', { x: 1 })).toEqual({ x: 1 });
  });
  it('резервная копия при запуске создаётся; без файла — ничего не делает и не падает', async () => {
    const { backupOnStart, writeJson } = await store();
    expect(() => backupOnStart('data.json')).not.toThrow();
    expect(fs.existsSync(path.join(dir, 'backups'))).toBe(false);
    writeJson('data.json', { points: 5 });
    backupOnStart('data.json');
    const files = fs.readdirSync(path.join(dir, 'backups'));
    expect(files).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'backups', files[0]), 'utf8'))).toEqual({ points: 5 });
  });
  it('хранятся только 7 последних копий, самые старые удаляются', async () => {
    const { backupOnStart, writeJson } = await store();
    vi.useFakeTimers({ toFake: ['Date'] });
    writeJson('data.json', { points: 0 });
    for (let day = 1; day <= 10; day++) {
      vi.setSystemTime(new Date(`2026-03-${String(day).padStart(2, '0')}T10:00:00Z`));
      writeJson('data.json', { points: day });
      backupOnStart('data.json');
    }
    const files = fs.readdirSync(path.join(dir, 'backups')).sort();
    expect(files).toHaveLength(7);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'backups', files[0]), 'utf8')).points).toBe(4);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'backups', files[6]), 'utf8')).points).toBe(10);
  });
  it('испорченный файл в копии не попадает: рабочие копии не вытесняются', async () => {
    const { backupOnStart, writeJson } = await store();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-01T10:00:00Z'));
    writeJson('data.json', { points: 500 });
    backupOnStart('data.json'); // хорошая копия
    for (let day = 2; day <= 9; day++) {
      vi.setSystemTime(new Date(`2026-03-0${day}T10:00:00Z`));
      fs.writeFileSync(path.join(dir, 'data.json'), '{ испорчено');
      backupOnStart('data.json');
    }
    const files = fs.readdirSync(path.join(dir, 'backups'));
    expect(files).toHaveLength(1);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'backups', files[0]), 'utf8'))).toEqual({ points: 500 });
  });
});

describe('загрузка прогресса с восстановлением (loadData)', () => {
  it('исправный файл читается как есть', async () => {
    const { loadData, writeJson } = await store();
    writeJson('data.json', { points: 70 });
    expect(loadData('data.json')).toEqual({ points: 70 });
  });
  it('файла нет — null, ничего не создаётся', async () => {
    const { loadData } = await store();
    expect(loadData('data.json')).toBeNull();
    expect(fs.readdirSync(dir)).toEqual([]);
  });
  it('повреждённый файл: прогресс берётся из последней рабочей копии, сам файл сохраняется рядом', async () => {
    const { loadData, backupOnStart, writeJson } = await store();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-01T10:00:00Z'));
    writeJson('data.json', { points: 100 });
    backupOnStart('data.json');
    vi.setSystemTime(new Date('2026-03-02T10:00:00Z'));
    writeJson('data.json', { points: 250 });
    backupOnStart('data.json');
    fs.writeFileSync(path.join(dir, 'data.json'), '{"points": 3');
    expect(loadData('data.json')).toEqual({ points: 250 });
    const corrupt = fs.readdirSync(dir).filter((f) => f.startsWith('data.json.corrupt-'));
    expect(corrupt).toHaveLength(1);
    expect(fs.readFileSync(path.join(dir, corrupt[0]), 'utf8')).toBe('{"points": 3');
  });
  it('после восстановления data.json снова исправный (не затирается пустыми данными)', async () => {
    const { loadData, backupOnStart, writeJson, readJson } = await store();
    writeJson('data.json', { points: 40 });
    backupOnStart('data.json');
    fs.writeFileSync(path.join(dir, 'data.json'), 'мусор');
    loadData('data.json');
    expect(readJson('data.json', null)).toEqual({ points: 40 });
  });
  it('повреждение без копий блокирует запуск и оставляет оригинал', async () => {
    const { loadData } = await store();
    fs.writeFileSync(path.join(dir, 'data.json'), '{ x');
    expect(() => loadData('data.json')).toThrow();
    expect(fs.readFileSync(path.join(dir, 'data.json'), 'utf8')).toBe('{ x');
  });
  it('в копиях есть испорченные: берётся самая свежая из рабочих', async () => {
    const { loadData } = await store();
    const b = path.join(dir, 'backups');
    fs.mkdirSync(b);
    fs.writeFileSync(path.join(b, '2026-03-01T10-00-00-000Z-data.json'), '{"points": 1}');
    fs.writeFileSync(path.join(b, '2026-03-02T10-00-00-000Z-data.json'), '{"points": 2}');
    fs.writeFileSync(path.join(b, '2026-03-03T10-00-00-000Z-data.json'), '{ битая');
    fs.writeFileSync(path.join(dir, 'data.json'), '');
    expect(loadData('data.json')).toEqual({ points: 2 });
  });
});

describe('C-04.1 Windows', () => {
  const progress = { points: 73, mistakes: [{ question: '2+2', subject: 'math', topicId: 'math-t01', date: '2026-12-27' }] };
  it('при исчезновении файла восстанавливает копию вместе с историей', async () => {
    const s = await store();
    s.writeJson('data.json', progress);
    s.backupOnStart('data.json');
    fs.unlinkSync(path.join(dir, 'data.json'));
    fs.writeFileSync(path.join(dir, 'backups/z-data.json'), '{"points":-1}');
    expect(s.loadData('data.json')).toEqual(progress);
    expect(s.readJson('data.json', null)).toEqual(progress);
  });
  it('после обрыва поднимает временный файл только если основной непригоден', async () => {
    const s = await store();
    s.writeJson('data.json', { points: 10 });
    const p = path.join(dir, 'data.json');
    fs.writeFileSync(p + '.tmp', JSON.stringify(progress));
    expect(s.loadData('data.json')).toEqual({ points: 10 });
    fs.unlinkSync(p);
    expect(s.loadData('data.json')).toEqual(progress);
    expect(s.readJson('data.json', null)).toEqual(progress);
  });
  it('отказ чтения не заменяет основной файл старой копией', async () => {
    const s = await store();
    s.writeJson('data.json', progress);
    const mock = vi.spyOn(fs, 'readFileSync').mockImplementationOnce(() => { throw Error('EACCES'); });
    try { expect(() => s.loadData('data.json')).toThrow(); } finally { mock.mockRestore(); }
    expect(s.readJson('data.json', null)).toEqual(progress);
  });
});

it('при ошибке замены временный файл с единственной копией остаётся доступен', async () => {
  const s = await store();
  const name = path.join(dir, 'data.json.tmp');
  fs.writeFileSync(name, '{"points":73}');
  const rename = vi.spyOn(fs, 'renameSync').mockImplementationOnce(() => { throw Error('EIO'); });
  try { expect(() => s.loadData('data.json')).toThrow(); } finally { rename.mockRestore(); }
  expect(fs.readFileSync(name, 'utf8')).toBe('{"points":73}');
  expect(s.loadData('data.json')).toEqual({ points: 73 });
});

it('Windows при ENOSPC сохраняет 73 балла и историю до повтора', async () => {
  const s = await store();
  const profile = { points: 73, mistakes: [{ question: '2+2', subject: 'math', topicId: 'math-t01', date: '2026-12-27' }] };
  s.writeJson('data.json', profile);
  const write = vi.spyOn(fs, 'writeFileSync').mockImplementationOnce(() => {
    throw Object.assign(Error('ENOSPC'), { code: 'ENOSPC' });
  });
  try { expect(() => s.writeJson('data.json', { ...profile, points: 88 })).toThrow('ENOSPC'); }
  finally { write.mockRestore(); }
  expect(s.loadData('data.json')).toEqual(profile);
  s.writeJson('data.json', { ...profile, points: 88 });
  expect(s.loadData('data.json')).toEqual({ ...profile, points: 88 });
});

it('Windows не записывает PIN в новые и корректно читаемые старые копии', async () => {
  const s = await store();
  const old = { points: 73, settings: { pin: '4321', pinChanged: true } };
  fs.mkdirSync(path.join(dir,'backups'));
  fs.writeFileSync(path.join(dir,'backups/old-data.json'), JSON.stringify(old));
  s.writeJson('data.json', old);
  s.backupOnStart('data.json');
  expect(s.readJson('data.json', null)).toEqual(old);
  expect(fs.readdirSync(path.join(dir,'backups'))).toEqual(['old-data.json']);
  expect(s.readJson('backups/old-data.json', null)).toEqual(old);
  s.writeJson('data.json',{schemaVersion:1,points:73,settings:{},daily:{},mistakes:[],topicResults:{},rewards:[]});
  s.backupOnStart('data.json');
  for (const f of fs.readdirSync(path.join(dir,'backups'))) {
    expect(JSON.parse(fs.readFileSync(path.join(dir,'backups',f),'utf8')).settings).toEqual({});
  }
});

it('профиль будущей версии не замещается старой рабочей копией', async () => {
  const s = await store();
  s.writeJson('data.json', {points:73});
  s.backupOnStart('data.json');
  s.writeJson('data.json', {points:90, schemaVersion:99});
  expect(() => s.loadData('data.json')).toThrow();
  expect(s.readJson('data.json', null)).toEqual({points:90, schemaVersion:99});
});
