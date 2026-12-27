import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ans, freshStore, installFakeDisk } from './helpers/fakeApp';

let store: Awaited<ReturnType<typeof freshStore>>;
afterEach(() => vi.unstubAllGlobals());
const st = () => store.useApp.getState();

describe('сохранение и загрузка прогресса', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-03-10T12:00:00')); });
  afterEach(() => vi.useRealTimers());

  it('после ответа данные записываются в файл', async () => {
    const disk = installFakeDisk();
    store = await freshStore();
    st().recordAnswer(ans({ points: 10 }));
    expect(disk.saves).toBeGreaterThan(0);
    expect((disk.content as { points: number }).points).toBe(10);
  });

  it('«перезапуск»: баллы, награды, темы, ошибки и настройки возвращаются из файла', async () => {
    const disk = installFakeDisk();
    store = await freshStore();
    st().recordAnswer(ans({ points: 95 }));
    st().recordAnswer(ans({ points: 10, correct: false, question: 'ошибка' }));
    st().finishTopic('math-t01', 100);
    st().updateSettings({ rewardThreshold: 150, name: 'Женя' });
    const before = JSON.parse(JSON.stringify(disk.content));

    store = await freshStore(); // как будто закрыли и открыли программу
    expect(st().points).toBe(0);
    await st().init();
    expect(st().points).toBe(before.points);
    expect(st().rewards).toEqual(before.rewards);
    expect(st().topicResults).toEqual(before.topicResults);
    expect(st().mistakes).toEqual(before.mistakes);
    expect(st().settings).not.toHaveProperty('pin');
    expect(st().settings.rewardThreshold).toBe(150);
    expect(st().ready).toBe(true);
  });

  it('файла нет (первый запуск): стартуем с нуля и настройками по умолчанию, без ошибок', async () => {
    installFakeDisk(null);
    store = await freshStore();
    await st().init();
    expect(st().points).toBe(0);
    expect(st().settings).toMatchObject({ rewardThreshold: 100, name: 'Женя', dailyGoal: 10 });
    expect(st().ready).toBe(true);
  });

  it('отказ чтения не запускает пустой профиль и блокирует фоновые записи', async () => {
    const disk = installFakeDisk({ points: 500 });
    disk.failLoad = true;
    store = await freshStore();
    await expect(st().init()).resolves.toBeUndefined();
    expect(st().ready).toBe(false);
    expect(st().storage).toBe('blocked');
    st().recordAnswer(ans());
    expect(disk.saves).toBe(0);
  });

  it('после повтора сохранены исходные 500 баллов', async () => {
    const disk = installFakeDisk({ points: 500 });
    disk.failLoad = true;
    store = await freshStore();
    await st().init();
    expect(disk.content).toEqual({ points: 500 });
    disk.failLoad = false;
    await st().init();
    expect(st().points).toBe(500);
    expect(st().ready).toBe(true);
  });

  it('сбой IPC сохраняет 73 на диске и 88 в памяти до повтора', async () => {
    const disk = installFakeDisk({ points: 73 });
    store = await freshStore();
    await st().init();
    const save = vi.spyOn(window.busel!, 'save').mockRejectedValueOnce(Error('ENOSPC'));
    st().recordAnswer(ans({ points: 15 }));
    await vi.waitFor(() => expect(st().storage).toBe('unsaved'));
    expect(st().points).toBe(88);
    expect(disk.content).toMatchObject({ points: 73 });
    await st().retrySave();
    expect(disk.content).toMatchObject({ points: 88 });
    expect(st().storage).toBe('idle');
    save.mockRestore();
  });

  it('старый файл без новых полей дополняется значениями по умолчанию', async () => {
    installFakeDisk({ points: 40, settings: { name: 'Женя', pin: '1111' } });
    store = await freshStore();
    await st().init();
    expect(st().points).toBe(40);
    expect(st().settings).not.toHaveProperty('pin');
    expect(st().settings.dailyGoal).toBe(10);
    expect(st().rewards).toEqual([]);
    expect(st().plan).toEqual({ date: '', topics: [] });
  });

  it('вне Electron (в браузере) прогресс хранится в localStorage', async () => {
    const mem: Record<string, string> = {};
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } });
    vi.stubGlobal('window', {});
    store = await freshStore();
    st().recordAnswer(ans({ points: 10 }));
    expect(JSON.parse(mem['smart-busel-data']).points).toBe(10);
    store = await freshStore();
    await st().init();
    expect(st().points).toBe(10);
  });

  it('повреждённый JSON в localStorage не роняет приложение', async () => {
    vi.stubGlobal('localStorage', { getItem: () => '{ это не json', setItem: () => {} });
    vi.stubGlobal('window', {});
    store = await freshStore();
    await expect(st().init()).resolves.toBeUndefined();
    expect(st().points).toBe(0);
  });
});

describe('резервная копия и импорт', () => {
  beforeEach(() => { installFakeDisk(); });
  it('экспорт содержит весь прогресс, импорт восстанавливает его на чистом хранилище', async () => {
    store = await freshStore();
    st().recordAnswer(ans({ points: 120 }));
    st().finishTopic('math-t01', 90);
    const copy = JSON.parse(JSON.stringify(store.snapshot()));
    store = await freshStore();
    await st().importData(copy);
    expect(st().points).toBe(copy.points);
    expect(st().rewards).toEqual(copy.rewards);
    expect(st().topicResults).toEqual(copy.topicResults);
  });
  it('импорт пустого или «не того» файла не стирает настройки по умолчанию', async () => {
    store = await freshStore();
    await expect(st().importData({})).rejects.toThrow();
    expect(st().settings).not.toHaveProperty('pin');
    expect(st().points).toBe(0);
  });
  it('строковые баллы не заменяют прогресс', async () => {
    store = await freshStore();
    await expect(st().importData({ points: 'много' })).rejects.toThrow();
    expect(st().points).toBe(0);
  });
  it('импорт применяет проверенный профиль', async () => {
    store = await freshStore();
    st().recordAnswer(ans({ points: 50 }));
    await st().importData({ points: 5 });
    expect(st().points).toBe(5);
  });
});

describe('точка отсчёта наград сохраняется', () => {
  it('после смены порога и «перезапуска» новый порог по-прежнему действует только вперёд', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-10T12:00:00'));
    installFakeDisk();
    store = await freshStore();
    store.useApp.setState({ points: 120 });
    st().updateSettings({ rewardThreshold: 50 });
    store = await freshStore();
    await st().init();
    expect(st().rewards).toHaveLength(0);
    st().recordAnswer(ans({ points: 50 }));
    expect(st().rewards.map((r) => r.points)).toEqual([170]);
    vi.useRealTimers();
  });
});

describe('импорт старой резервной копии мигрирует переписанные темы', () => {
  it('баллы и актуальные темы сохраняются', async () => {
    installFakeDisk();
    store = await freshStore();
    const old = { points: 340, topicResults: { 'history-t05': { bestPercent: 100, attempts: 1, done: true, passBonusGiven: true, stars: 3 }, 'math-t01': { bestPercent: 90, attempts: 1, done: true, passBonusGiven: true } }, opened: ['history-t05'], albumCards: ['history-t05'] };
    await st().importData(old);
    expect(Object.keys(st().topicResults).sort()).toEqual(['math-t01']);
    expect(st().opened).toEqual([]);
    expect(st().albumCards).toEqual([]);
    expect(st().points).toBe(340);
  });
  it('после импорта и перезапуска новая отметка не пропадает', async () => {
    const disk = installFakeDisk();
    store = await freshStore();
    await st().importData({ points: 10, contentRev: 2, topicResults: { 'history-t05': { bestPercent: 100, attempts: 1, done: true, passBonusGiven: true } } });
    expect(Object.keys((disk.content as { topicResults: object }).topicResults)).toEqual(['history-t05']);
    store = await freshStore();
    await st().init();
    expect(Object.keys(st().topicResults)).toEqual(['history-t05']);
  });
});

it('поздний успех старого запроса не скрывает отказ новой записи', async () => {
  installFakeDisk({ points: 73 });
  store = await freshStore();
  await st().init();
  let finish!: () => void;
  const first = new Promise<void>(resolve => { finish = resolve; });
  const mock = vi.spyOn(window.busel!, 'save').mockReturnValueOnce(first).mockRejectedValueOnce(Error('ENOSPC'));
  st().recordAnswer(ans());
  st().recordAnswer(ans());
  await vi.waitFor(() => expect(st().storage).toBe('unsaved'));
  finish();
  await first;
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(st().storage).toBe('unsaved');
  mock.mockRestore();
});

it('восстановление отображается при запуске', async () => {
  installFakeDisk();
  store = await freshStore();
  vi.spyOn(window.busel!, 'load').mockResolvedValueOnce({ data: store.merge({ points: 73 }), recovered: true });
  await st().init();
  expect(st().toasts.some(t => t.title === 'Прогресс восстановлен')).toBe(true);
});
