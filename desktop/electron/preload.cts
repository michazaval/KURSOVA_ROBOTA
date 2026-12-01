import { contextBridge, ipcRenderer } from 'electron';

export interface LocalApiProxyResponse {
  ok: boolean;
  status: number;
  bodyText: string;
  contentType: string | null;
}

export interface RemoteHealthProxyResponse {
  reachable: boolean;
  status: number;
  contentType: string | null;
  bodyText: string;
  isRedirect: boolean;
}

export interface CopilotProxyResponse {
  ok: boolean;
  status: number;
  bodyText: string;
}

export interface ForgeElectronBridge {
  getRemoteServerUrl: () => Promise<string>;
  probeRemoteHealth: () => Promise<RemoteHealthProxyResponse>;
  copilotChat: (payload: { prompt: string; slots: Record<string, string | null> }) => Promise<CopilotProxyResponse>;
  localApiRequest: (req: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    body?: unknown;
  }) => Promise<LocalApiProxyResponse>;
  openExternalUrl: (url: string) => Promise<{ ok: boolean; reason?: string }>;
  platform: string;
}

const bridge: ForgeElectronBridge = {
  getRemoteServerUrl: () => ipcRenderer.invoke('forge:get-remote-server-url') as Promise<string>,
  probeRemoteHealth: () =>
    ipcRenderer.invoke('forge:probe-remote-health') as Promise<RemoteHealthProxyResponse>,
  copilotChat: (payload) =>
    ipcRenderer.invoke('forge:copilot-chat', payload) as Promise<CopilotProxyResponse>,
  localApiRequest: (req) =>
    ipcRenderer.invoke('forge:local-api-request', req) as Promise<LocalApiProxyResponse>,
  openExternalUrl: (url: string) =>
    ipcRenderer.invoke('forge:open-external-url', url) as Promise<{ ok: boolean; reason?: string }>,
  platform: process.platform,
};

contextBridge.exposeInMainWorld('forgeBridge', bridge);
