import { afterEach, expect, it, vi } from 'vitest';
import { validProgress } from '../electron/progress';
import { freshStore, installFakeDisk } from './helpers/fakeApp';
import { newRewards } from '../src/engine/rewards';
afterEach(() => vi.unstubAllGlobals());

for (const bad of [{ points: -2 }, { points: 'много' }, { points: 10, badges: null },
  { points: 100, settings: { rewardThreshold: 0 } }, { points: 10, settings: { rewardThreshold: 9 } },
  { points: Infinity }, { points: 10, daily: { d: { tasks: -1 } } }, { points: 1, rewards: [null] },
  { points: 2, schemaVersion: 99 }, { points: 11, ready: false }, {points: 2, mistakes: [42]}]) {
  it('отклоняет без записи ' + JSON.stringify(bad), async () => {
    const disk = installFakeDisk({ points: 73 });
    const { useApp } = await freshStore();
    await useApp.getState().init();
    const before = useApp.getState();
    const n = disk.saves;
    expect(validProgress(bad)).toBe(false);
    await expect(async () => before.importData(bad)).rejects.toThrow();
    expect(useApp.getState()).toBe(before);
    expect(disk.saves).toBe(n);
  });
}

it('отказ контрольной копии отменяет импорт', async () => {
  const disk = installFakeDisk({ points: 73 });
  const { useApp } = await freshStore();
  await useApp.getState().init();
  disk.failBackup = true;
  await expect(useApp.getState().importData({ points: 88 })).rejects.toThrow();
  expect(useApp.getState().points).toBe(73);
  expect(disk.content).toMatchObject({ points: 73 });
});

it('копия перед заменой, миграция и повторное чтение', async () => {
  const disk = installFakeDisk({ points: 73 });
  const { useApp } = await freshStore();
  await useApp.getState().init();
  const rewards = [{ id:'r1', date:'2026-10-01', points:100, text:'Книга', status:'given' }];
  await useApp.getState().importData({ points: 121, rewards, contentRev: 1, opened: ['history-t01','math-t01'],
    certificates: {'t:history-t01': '2026-10-01'}, plan: {date:'',topics:['history-t01']} });
  expect(disk.backup).toMatchObject({ points: 73 });
  expect(disk.content).toMatchObject({ points: 121, rewards, schemaVersion: 1, contentRev: 2, opened: ['math-t01'], certificates: {} });
  await freshStore();
  await useApp.getState().init();
  expect(useApp.getState()).toMatchObject({points:121, rewards, opened:['math-t01'], plan:{topics:[]}});
});

it('нулевой делитель и аномально большая серия не запускают цикл', () => {
  expect(newRewards(100,0,[])).toEqual([]);
  expect(newRewards(Number.MAX_SAFE_INTEGER,10,[])).toEqual([]);
});
it('не создаёт награды при отрицательном пороге', () => {
  expect(newRewards(100,-1,[])).toEqual([]);
});

it('при отказе записи импорта в памяти сохраняется прежний профиль и есть точка отката', async () => {
  const disk = installFakeDisk({points:73});
  const {useApp} = await freshStore();
  await useApp.getState().init();
  vi.spyOn(window.busel!, 'save').mockRejectedValueOnce(Error('EIO'));
  await expect(useApp.getState().importData({points:88})).rejects.toThrow();
  expect(disk.backup).toMatchObject({points:73});
  expect(disk.content).toMatchObject({points:73});
  expect(useApp.getState().points).toBe(73);
});
