import { contextBridge, ipcRenderer } from 'electron';

export interface ApiRequest {
  method: string;
  path: string;
  body?: string;
  contentType?: string;
}

export interface ApiResponse {
  status: number;
  contentType: string | null;
  body: string;
}

export interface ForgeElectronBridge {
  /** Narrow IPC proxy to the local Java desktop-api (adds X-Forge-Token in main process; PR #6 & PR #21). */
  apiRequest: (req: ApiRequest) => Promise<ApiResponse>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
  copilot: {
    setEnabled: (enabled: boolean) => Promise<boolean>;
    health: () => Promise<unknown>;
    chat: (request: unknown) => Promise<unknown>;
    cancel: () => Promise<void>;
    onProgress: (onProgress: () => void) => () => void;
  };
  platform: string;
}

const bridge: ForgeElectronBridge = {
  apiRequest: (req) => ipcRenderer.invoke('forge:api-request', req) as Promise<ApiResponse>,
  openExternalUrl: (url: string) =>
    ipcRenderer.invoke('forge:open-external-url', url) as Promise<{ ok: boolean; reason?: string }>,
  copilot: {
    setEnabled: enabled => ipcRenderer.invoke('forge:copilot-enabled', enabled),
    health: () => ipcRenderer.invoke('forge:copilot-health'),
    chat: request => ipcRenderer.invoke('forge:copilot-chat', request),
    cancel: () => ipcRenderer.invoke('forge:copilot-cancel'),
    onProgress: listener => {
      const relay = () => listener();
      ipcRenderer.on('forge:copilot-progress', relay);
      return () => { ipcRenderer.removeListener('forge:copilot-progress', relay); };
    },
  },
  platform: process.platform,
};

contextBridge.exposeInMainWorld('forgeBridge', bridge);
