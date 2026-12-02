import { contextBridge, ipcRenderer } from 'electron';

export interface LocalApiProxyResponse {
  ok: boolean;
  status: number;
  bodyText: string;
  contentType: string | null;
}

export interface ForgeElectronBridge {
  localApiRequest: (req: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    body?: unknown;
  }) => Promise<LocalApiProxyResponse>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
  platform: string;
}

const bridge: ForgeElectronBridge = {
  localApiRequest: (req) =>
    ipcRenderer.invoke('forge:local-api-request', req) as Promise<LocalApiProxyResponse>,
  openExternalUrl: (url: string) =>
    ipcRenderer.invoke('forge:open-external-url', url) as Promise<{ ok: boolean; reason?: string }>,
  platform: process.platform,
};

contextBridge.exposeInMainWorld('forgeBridge', bridge);
