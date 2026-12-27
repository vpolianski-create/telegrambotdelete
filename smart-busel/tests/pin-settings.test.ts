import { createPinGate, parentPin } from '../src/store/parentPin';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshStore, installFakeDisk } from './helpers/fakeApp';

let store: Awaited<ReturnType<typeof freshStore>>;
let disk: ReturnType<typeof installFakeDisk>;
const st = () => store.useApp.getState();
beforeEach(async () => { disk = installFakeDisk(); store = await freshStore(); });
afterEach(() => vi.unstubAllGlobals());

describe('PIN и настройки родителя', () => {
  it('первый вход и смена на этом устройстве', async () => {
    await st().init();
    expect(st().pinChanged).toBe(false);
    expect(await parentPin.check('0000', true)).toBe('');
    await st().changePin('2580');
    store = await freshStore();
    await st().init();
    expect(st().pinChanged).toBe(true);
    expect(await parentPin.check('0000')).not.toBe('');
    expect(await parentPin.check('2580')).toBe('');
  });
  it('старый PIN мигрирует отдельно, импорт его не меняет', async () => {
    disk.content = {points: 321, settings: {pin: '4321', pinChanged: true}};
    await st().init();
    expect(st().points).toBe(321);
    expect(await parentPin.check('4321')).toBe('');
    expect(JSON.stringify(disk.content)).not.toContain('4321');
    expect(JSON.stringify(store.snapshot())).not.toContain('"pin"');
    expect(JSON.stringify(store.snapshotWithSync())).not.toContain('"pin"');
    await st().importData({ points: 100, settings: { pin:'1111' } });
    expect(await parentPin.check('4321')).toBe('');
    expect(JSON.stringify(disk.backup)).not.toContain('4321');
    expect(JSON.stringify(disk.content)).not.toContain('1111');
  });
  it('настройки ребёнка не меняют доступ', async () => {
    await st().init();
    st().updateSettings({ dailyGoal: 15 });
    expect(st().settings).toMatchObject({ dailyGoal: 15, rewardThreshold: 100, name: 'Женя' });
    expect(st().settings).not.toHaveProperty('pin');
  });
  it('все настройки родителя сохраняются: цель дня, лимит, перерыв, тема, масштаб, звук', () => {
    st().updateSettings({ dailyGoal: 20, dailyLimitMin: 45, breakEveryMin: 20, theme: 'dark', fontScale: 1.2, sound: false, name: 'Женя Иванов' });
    expect(st().settings).toMatchObject({ dailyGoal: 20, dailyLimitMin: 45, breakEveryMin: 20, theme: 'dark', fontScale: 1.2, sound: false, name: 'Женя Иванов' });
  });
  it('продление времени на сегодня запоминается только на сегодня', () => {
    st().unlockToday();
    const today = store.todayStr();
    expect(st().daily[today].unlocked).toBe(true);
    expect(Object.keys(st().daily)).toEqual([today]);
  });
  it('короткий PIN не принимается, старый продолжает действовать', async () => {
    await st().init();
    expect(await parentPin.check('0000', true)).toBe('');
    await expect(st().changePin('1')).rejects.toThrow();
    expect(await parentPin.check('0000')).toBe('');
  });
  it('пауза общая для двух экранов и переживает перезапуск', async () => {
    let text: string | null = null;
    let now = 1000;
    const open = () => createPinGate({read: async () => text, write: async t => { text = t; }}, () => now);
    const gate = open();
    await gate.init('4532');
    const parent = gate.check;
    const session = gate.check;
    await Promise.all([parent('1234'), session('1234'), parent('1234'), session('1234')]);
    expect(await open().check('1234')).toContain('60');
    expect(await open().check('4532')).toContain('60');
    now += 60001;
    expect(await open().check('4532')).toBe('');
    expect(JSON.parse(text!).failures).toBe(0);
  });
  it('не заменяет испорченный верификатор стандартным PIN', async () => {
    const write = vi.fn();
    const gate = createPinGate({read: async () => '{', write});
    await expect(gate.init('0000')).rejects.toThrow();
    expect(await gate.check('0000')).not.toBe('');
    expect(write).not.toHaveBeenCalled();
  });
  it('потеря записи попытки не открывает доступ', async () => {
    let text: string | null = null;
    const gate = createPinGate({read: async () => text, write: async t => { if (text) throw Error('EIO'); text = t; }});
    await gate.init('5678');
    expect(await gate.check('5678')).not.toBe('');
  });
});

it('потеря отдельной записи PIN не обнуляет прогресс и не восстанавливает доступ 0000', async () => {
  store = await freshStore();
  installFakeDisk(store.merge({ points: 512 }));
  await st().init();
  expect(st().ready).toBe(true);
  expect(st().points).toBe(512);
  expect(st().pinUnavailable).toBe(true);
  expect(await parentPin.check('0000', true)).not.toBe('');
  await expect(st().changePin('8765')).rejects.toThrow();
});

it('ошибка миграции PIN оставляет исходный файл целым', async () => {
  const old = {points:321, settings:{pin:'4321'}};
  const disk = installFakeDisk(old);
  store = await freshStore();
  vi.spyOn(window.busel!, 'pinWrite').mockRejectedValueOnce(Error('ENOSPC'));
  await st().init();
  expect(st().ready).toBe(false);
  expect(disk.content).toEqual(old);
  expect(disk.saves).toBe(0);
  await st().init();
  expect(await parentPin.check('4321')).toBe('');
});

it('без родительской авторизации нельзя сменить PIN даже после продления', async () => {
  installFakeDisk();
  store = await freshStore();
  await st().init();
  expect(await parentPin.check('0000')).toBe('');
  await expect(st().changePin('8765')).rejects.toThrow();
});
it('после перевода часов назад пауза длится максимум минуту',async()=>{
  let t=900000, text:string|null=null;
  const gate=createPinGate({read:async()=>text,write:async s=>{text=s;}},()=>t);
  await gate.init('1234');
  for(let i=0;i<5;i++) await gate.check('1');
  t=100;
  expect(await gate.check('1234')).toContain('60 с');
  t+=60000;
  expect(await gate.check('1234')).toBe('');
});
it('восстановление старой копии без PIN не открывает доступ через 0000',async()=>{
  vi.spyOn(window.busel!,'load').mockResolvedValueOnce({data:{points:81} as ReturnType<typeof store.merge>,recovered:true});
  await st().init();
  expect(st().pinUnavailable).toBe(true);
  expect(st().points).toBe(81);
  expect(await parentPin.check('0000',true)).not.toBe('');
});
