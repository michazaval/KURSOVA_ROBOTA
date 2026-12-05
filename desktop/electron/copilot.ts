const OWNER_ORIGIN = 'https://api.zalupagriz.dev';
const API_VERSION = 1;
const HEALTH_TIMEOUT = 3000;
const MAX_HEALTH_BYTES = 16 * 1024;
const MAX_CHAT_BYTES = 128 * 1024;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/;
const ID = /^[a-z0-9][a-z0-9-]{1,63}$/;
const TOOL_NAMES = ['searchComponents', 'checkCompatibility', 'budget', 'recommend', 'upgrades', 'getAssemblyGuide'] as const;
const CATEGORIES = ['CPU', 'MOTHERBOARD', 'MEMORY', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER'] as const;
type HealthValue = 'ok' | 'down';
export type PartCategory = typeof CATEGORIES[number];
export type ProposalPart = { componentId: string; category: PartCategory; quantity: number };
export type Proposal = { kind: 'RECOMMEND' | 'REPLACE'; replaceComponentId: string | null; entries: ProposalPart[] };

export type HealthState =
  | { state: 'ONLINE'; services: { market: HealthValue; assistant: HealthValue }; clockSkew: boolean }
  | { state: 'OFFLINE'; reason: 'unreachable' | 'invalid-response' | 'incompatible' };

export type CopilotResult = {
  tool: typeof TOOL_NAMES[number];
  javaResult: unknown;
  proposals: Proposal[];
};
export type ChatReply = { ok: true; result: CopilotResult } | { ok: false; code: string };
export type ChatRequest = {
  token: string;
  message: string;
  entries: { componentId: string; quantity: number }[];
};

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asMediaType(response: Response): string {
  return (response.headers.get('Content-Type') ?? '').split(';', 1)[0].trim().toLowerCase();
}

/** The ISO timestamp checks its calendar date as well as its offset-qualified syntax. */
function instant(value: unknown): number {
  if (typeof value !== 'string' || !ISO_INSTANT.test(value)) return NaN;
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  const localDate = new Date(value.slice(0, 10) + 'T00:00:00Z');
  if (localDate.getUTCFullYear() !== y || localDate.getUTCMonth() + 1 !== m || localDate.getUTCDate() !== d) return NaN;
  return Date.parse(value);
}

export function classifyHealth(status: number, mediaType: string, value: unknown, now = Date.now()): HealthState {
  const invalid = { state: 'OFFLINE', reason: 'invalid-response' } as const;
  if (status !== 200 || mediaType.split(';', 1)[0].trim().toLowerCase() !== 'application/json' || !object(value)
    || value.service !== 'forge-server' || !Number.isSafeInteger(value.apiVersion) || !object(value.services)) return invalid;
  const time = instant(value.serverTime);
  const { market, assistant } = value.services;
  if (!Number.isFinite(time) || (market !== 'ok' && market !== 'down') || (assistant !== 'ok' && assistant !== 'down')
    || value.status !== (market === 'ok' && assistant === 'ok' ? 'ok' : 'degraded')) return invalid;
  if (value.apiVersion !== API_VERSION) return { state: 'OFFLINE', reason: 'incompatible' };
  return { state: 'ONLINE', services: { market, assistant }, clockSkew: Math.abs(time - now) > 5 * 60_000 };
}

function part(value: unknown): value is ChatRequest['entries'][number] {
  return object(value) && typeof value.componentId === 'string' && ID.test(value.componentId)
    && typeof value.quantity === 'number' && Number.isInteger(value.quantity) && value.quantity >= 1 && value.quantity <= 16;
}

function proposal(value: unknown): value is Proposal {
  if (!object(value) || !Array.isArray(value.entries) || value.entries.length < 1 || value.entries.length > 40
    || !value.entries.every((e: unknown) => object(e) && typeof e.category === 'string'
      && CATEGORIES.some(c => c === e.category) && part(e))) return false;
  const ids = value.entries.map(e => e.componentId);
  if (new Set(ids).size !== ids.length) return false;
  return value.kind === 'RECOMMEND' ? value.replaceComponentId === null
    : value.kind === 'REPLACE' && value.entries.length === 1 &&
      typeof value.replaceComponentId === 'string' && ID.test(value.replaceComponentId) &&
      value.replaceComponentId !== ids[0];
}

function chatResult(value: unknown): CopilotResult | null {
  if (!object(value) || !TOOL_NAMES.some(name => name === value.tool) || !('javaResult' in value)
    || !Array.isArray(value.proposals) || value.proposals.length > 3 || !value.proposals.every(proposal)) return null;
  if (value.proposals.some(p => (p.kind === 'RECOMMEND' ? value.tool !== 'recommend' : value.tool !== 'upgrades'))) return null;
  return { tool: value.tool as CopilotResult['tool'], javaResult: value.javaResult, proposals: value.proposals };
}

function input(value: unknown): value is ChatRequest {
  return object(value) && typeof value.message === 'string' && value.message.trim().length > 0 && value.message.length <= 2000 &&
    typeof value.token === 'string' && value.token.length <= 4096 && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value.token) &&
    Array.isArray(value.entries) && value.entries.length <= 40 && value.entries.every(part);
}

async function readStream(response: Response, maxBytes: number, onText: (chunk: string) => void): Promise<void> {
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  const utf8 = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  try {
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      bytes += item.value.byteLength;
      if (bytes > maxBytes) throw new Error('Response too large');
      onText(utf8.decode(item.value, { stream: true }));
    }
    onText(utf8.decode());
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export class RemoteCopilot {
  private enabled = false;
  private incompatible = false;
  private trace = 0;
  private healthCall: Promise<HealthState> | null = null;
  private healthAbort: AbortController | null = null;
  private chatAbort: AbortController | null = null;

  constructor(private readonly request: typeof fetch = fetch, private readonly origin: string = OWNER_ORIGIN) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.healthAbort?.abort();
      this.healthAbort = null;
      this.healthCall = null;
      this.cancel();
    }
  }

  health(): Promise<HealthState> {
    if (!this.enabled) return Promise.resolve({ state: 'OFFLINE', reason: 'unreachable' });
    if (this.incompatible) return Promise.resolve({ state: 'OFFLINE', reason: 'incompatible' });
    if (this.healthCall) return this.healthCall;
    const controller = new AbortController();
    this.healthAbort = controller;
    const call = this.probe(controller.signal).then(result => {
      if (this.healthAbort === controller) {
        this.healthAbort = null;
        this.healthCall = null;
        if (result.state === 'OFFLINE' && result.reason === 'incompatible') this.incompatible = true;
        if (result.state === 'ONLINE' && result.clockSkew) console.warn('forge: clock_skew');
      }
      return result;
    });
    this.healthCall = call;
    return call;
  }

  private async probe(disabled: AbortSignal): Promise<HealthState> {
    let response: Response;
    try {
      response = await this.request(new URL(`/api/v1/health?_=${Date.now()}-${++this.trace}`, this.origin), {
        cache: 'no-store', redirect: 'manual', headers: { Accept: 'application/json' },
        signal: AbortSignal.any([disabled, AbortSignal.timeout(HEALTH_TIMEOUT)]),
      });
    } catch {
      return { state: 'OFFLINE', reason: 'unreachable' };
    }
    if (response.status !== 200 || asMediaType(response) !== 'application/json') {
      await response.body?.cancel().catch(() => undefined);
      return { state: 'OFFLINE', reason: 'invalid-response' };
    }
    try {
      let body = '';
      await readStream(response, MAX_HEALTH_BYTES, chunk => { body += chunk; });
      return classifyHealth(response.status, asMediaType(response), JSON.parse(body));
    } catch {
      return { state: 'OFFLINE', reason: 'invalid-response' };
    }
  }

  async chat(request: unknown, progress: () => void): Promise<ChatReply> {
    if (!this.enabled || this.incompatible) return { ok: false, code: 'offline' };
    if (!input(request)) return { ok: false, code: 'invalid-input' };
    if (this.chatAbort) return { ok: false, code: 'assistant-busy' };
    const controller = new AbortController();
    this.chatAbort = controller;
    try {
      const response = await this.request(new URL('/api/v1/assistant/chat', this.origin), {
        method: 'POST', cache: 'no-store', redirect: 'manual',
        headers: { Authorization: `Bearer ${request.token}`, 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        body: JSON.stringify({ message: request.message, build: { entries: request.entries.map(({ componentId, quantity }) => ({ componentId, quantity })) } }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]),
      });
      if (response.status !== 200 || asMediaType(response) !== 'application/x-ndjson') {
        await response.body?.cancel().catch(() => undefined);
        return { ok: false, code: response.status === 401 ? 'unauthorized' : 'assistant-unavailable' };
      }
      let pending = '';
      let reply: ChatReply | undefined;
      await readStream(response, MAX_CHAT_BYTES, chunk => {
        pending += chunk;
        let end: number;
        while ((end = pending.indexOf('\n')) >= 0) {
          const line = pending.slice(0, end);
          pending = pending.slice(end + 1);
          if (!line.trim()) continue;
          if (reply) throw new Error('Repeated terminal event');
          const event: unknown = JSON.parse(line);
          if (!object(event)) throw new Error('Invalid event');
          if (event.type === 'started' || event.type === 'working') progress();
          else if (event.type === 'error') {
            const code = object(event.data) && typeof event.data.code === 'string' ? event.data.code : 'assistant-unavailable';
            reply = { ok: false, code };
          } else if (event.type === 'result') {
            const result = chatResult(event.data);
            if (!result) throw new Error('Invalid Copilot result');
            reply = { ok: true, result };
          } else throw new Error('Unknown event');
        }
      });
      if (pending.trim() || !reply) return { ok: false, code: 'invalid-response' };
      return reply;
    } catch {
      return { ok: false, code: controller.signal.aborted ? 'cancelled' : 'assistant-unavailable' };
    } finally {
      if (this.chatAbort === controller) this.chatAbort = null;
    }
  }

  cancel(): void {
    this.chatAbort?.abort();
    this.chatAbort = null;
  }
}
