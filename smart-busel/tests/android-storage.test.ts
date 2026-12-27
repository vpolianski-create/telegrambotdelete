import { afterEach, expect, it, vi } from 'vitest';
import { loadData, pinVault } from '../src/platform';

const files = vi.hoisted(() => ({ readFile: vi.fn(), readdir: vi.fn(), writeFile: vi.fn(), rename: vi.fn(), deleteFile: vi.fn() }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: files, Directory: { Data: 'DATA' }, Encoding: { UTF8: 'UTF8' } }));
afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('Capacitor отличает первый запуск от отказа доступа и сбоя каталога', async () => {
  vi.stubGlobal('window', { Capacitor: { getPlatform: () => 'android' } });
  const missing = { code: 'OS-PLUG-FILE-0008' };
  files.readFile.mockRejectedValue(missing);
  files.readdir.mockRejectedValueOnce(missing).mockResolvedValueOnce({ files: [] });
  expect(await loadData()).toEqual({ data: null, recovered: false });
  files.readFile.mockRejectedValueOnce({ code: 'OS-PLUG-FILE-0007' });
  await expect(loadData()).rejects.toMatchObject({ code: 'OS-PLUG-FILE-0007' });
  files.readdir.mockRejectedValueOnce(Error('EIO'));
  await expect(loadData()).rejects.toThrow('EIO');
});

it('Android сохраняет блокировку отдельно от профиля даже при запрете замены поверх файла', async () => {
  vi.stubGlobal('window', { Capacitor: { getPlatform: () => 'android' } });
  const disk = new Map<string, string>();
  files.readFile.mockImplementation(async ({path}) => {
    if (!disk.has(path)) throw {code:'OS-PLUG-FILE-0008'};
    return {data: disk.get(path)};
  });
  files.writeFile.mockImplementation(async ({path,data}) => disk.set(path,data));
  files.rename.mockImplementation(async ({from,to}) => {
    if (disk.has(to) || !disk.has(from)) throw Error('rename');
    disk.set(to,disk.get(from)!);
    disk.delete(from);
  });
  files.deleteFile.mockImplementation(async ({path}) => disk.delete(path));
  const {createPinGate} = await import('../src/store/parentPin');
  const gate = createPinGate(pinVault, () => 100);
  await gate.init('123456');
  for (let i = 0; i < 5; i++) await gate.check('1');
  expect([...disk.keys()]).toEqual(['parent-pin.json']);
  const saved = JSON.parse(disk.get('parent-pin.json')!);
  expect(saved.until).toBe(60100);
  expect(saved).not.toHaveProperty('pin');
  expect(await createPinGate(pinVault, () => 100).check('123456')).toContain('60');
  files.writeFile.mockRejectedValueOnce(Error('ENOSPC'));
  await expect(pinVault.write('new')).rejects.toThrow();
  expect(JSON.parse((await pinVault.read())!)).toEqual(saved);
});

it('ошибка автокопии не блокирует чтение профиля', async () => {
  vi.stubGlobal('window', { Capacitor: { getPlatform: () => 'android' } });
  files.readFile.mockResolvedValue({data:'{"points":35}'});
  files.writeFile.mockRejectedValue(Error('ENOSPC'));
  expect(await loadData()).toMatchObject({data:{points:35},backupFailed:true});
});
it.each(['.tmp','.old'])('Android возвращает %s на место до следующей записи',async ext=>{
  vi.stubGlobal('window', { Capacitor: { getPlatform: () => 'android' } });
  const p='parent-pin.json';
  const text=JSON.stringify({v:1,salt:'a'.repeat(24),verifier:'b'.repeat(44),changed:true,failures:2,until:0});
  const disk=new Map([[p+ext,text]]);
  if(ext==='.old') disk.set(p+'.tmp','{');
  files.readFile.mockImplementation(async ({path})=>{
    if(!disk.has(path)) throw {code:'OS-PLUG-FILE-0008'};
    return {data:disk.get(path)};
  });
  files.rename.mockImplementation(async ({from,to})=>{disk.set(to,disk.get(from)!);disk.delete(from);});
  expect(await pinVault.read()).toBe(text);
  expect(disk.get(p)).toBe(text);
});
