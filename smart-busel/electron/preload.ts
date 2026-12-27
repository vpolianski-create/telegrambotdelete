import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('busel', {
  load: () => ipcRenderer.invoke('data:load'),
  pinRead: () => ipcRenderer.invoke('pin:read'),
  pinWrite: (text: string) => ipcRenderer.invoke('pin:write', text),
  checkpoint: (text: string) => ipcRenderer.invoke('data:checkpoint', text),
  save: (data: unknown) => ipcRenderer.invoke('data:save', data),
  setTheme: (theme: string) => ipcRenderer.send('theme:set', theme),
  secretGet: () => ipcRenderer.invoke('secret:get'),
  secretSet: (value: string | null) => ipcRenderer.invoke('secret:set', value),
  openExternal: (url: string) => ipcRenderer.invoke('open:external', url),
  // автообновление: состояние и «перезапустить и обновить»
  updateGet: () => ipcRenderer.invoke('update:get'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  onUpdateState: (cb: (s: unknown) => void) => {
    const h = (_e: unknown, s: unknown) => cb(s);
    ipcRenderer.on('update:state', h);
    return () => { ipcRenderer.removeListener('update:state', h); };
  },
});
