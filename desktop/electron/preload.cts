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
  /** Proxy to the local Java API (adds the per-launch token in the main process); see docs/api/CONTRACT.md. */
  apiRequest: (req: ApiRequest) => Promise<ApiResponse>;
  getApiBaseUrl: () => Promise<string>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
  platform: string;
}

const bridge: ForgeElectronBridge = {
  apiRequest: (req) => ipcRenderer.invoke('forge:api-request', req) as Promise<ApiResponse>,
  getApiBaseUrl: () => ipcRenderer.invoke('forge:get-api-base-url') as Promise<string>,
  openExternalUrl: (url: string) =>
    ipcRenderer.invoke('forge:open-external-url', url) as Promise<{ ok: boolean; reason?: string }>,
  platform: process.platform,
};

contextBridge.exposeInMainWorld('forgeBridge', bridge);
