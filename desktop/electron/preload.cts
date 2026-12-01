import { contextBridge, ipcRenderer } from 'electron';

export interface ForgeElectronBridge {
  getApiBaseUrl: () => Promise<string>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
  platform: string;
}

const bridge: ForgeElectronBridge = {
  getApiBaseUrl: () => ipcRenderer.invoke('forge:get-api-base-url') as Promise<string>,
  openExternalUrl: (url: string) =>
    ipcRenderer.invoke('forge:open-external-url', url) as Promise<{ ok: boolean; reason?: string }>,
  platform: process.platform,
};

contextBridge.exposeInMainWorld('forgeBridge', bridge);
