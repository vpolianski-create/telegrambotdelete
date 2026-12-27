import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readPin, writePin } from '../electron/pin';

let dir = '';
const api = vi.hoisted(() => ({
  isEncryptionAvailable: vi.fn(() => true),
  encryptString: vi.fn((_s: string) => Buffer.from('opaque-test-value')),
  decryptString: vi.fn((_b: Buffer) => 'test-record'),
}));
vi.mock('electron', () => ({ app: { getPath: () => dir }, safeStorage: api }));
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(),'busel-pin-')); });
afterEach(() => { fs.rmSync(dir, {recursive:true,force:true}); vi.clearAllMocks(); });

it('Windows использует safeStorage и отдельный файл', () => {
  expect(readPin()).toBeNull();
  writePin('test-record');
  expect(fs.readdirSync(dir)).toEqual(['parent-pin.bin']);
  expect(fs.readFileSync(path.join(dir,'parent-pin.bin'),'utf8')).toEqual('opaque-test-value');
  expect(readPin()).toEqual('test-record');
  expect(api.encryptString).toHaveBeenCalledWith('test-record');
  expect(api.decryptString).toHaveBeenCalledOnce();
});
it('Windows не пишет открытые значения и не сбрасывает запись при отказе ОС', () => {
  api.isEncryptionAvailable.mockReturnValueOnce(false);
  expect(() => writePin('test-record')).toThrow();
  expect(fs.readdirSync(dir)).toEqual([]);
  writePin('test-record');
  api.decryptString.mockImplementationOnce(() => { throw Error('locked'); });
  expect(readPin).toThrow('locked');
  expect(readPin()).toBe('test-record');
});
it('восстанавливает запись после прерывания перед rename', () => {
  const tmp = path.join(dir,'parent-pin.bin.tmp');
  fs.writeFileSync(tmp,'opaque');
  const text = JSON.stringify({v:1,salt:'a'.repeat(24),verifier:'b'.repeat(44),changed:true,failures:2,until:0});
  api.decryptString.mockReturnValueOnce(text);
  expect(readPin()).toBe(text);
  expect(fs.existsSync(tmp)).toBe(false);
  expect(fs.readFileSync(path.join(dir,'parent-pin.bin'),'utf8')).toBe('opaque');
});
it('не заменяет потерянный PIN при повреждении временной записи', () => {
  const tmp = path.join(dir,'parent-pin.bin.tmp');
  fs.writeFileSync(tmp,'bad');
  expect(readPin).toThrow();
  expect(fs.existsSync(tmp)).toBe(true);
});
