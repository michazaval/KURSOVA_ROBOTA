// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { classifyHealth, RemoteCopilot, type ChatRequest } from '../../electron/copilot';

const valid = {
  service: 'forge-server', apiVersion: 1, status: 'degraded', serverTime: new Date().toISOString(),
  services: { market: 'down', assistant: 'ok' },
};

const chat: ChatRequest = {
  token: 'header.payload.signature', message: 'Перевір сумісність',
  entries: [{ componentId: 'amd-ryzen-5-7600-box', quantity: 1 }],
};

describe('PRD Connectivity validation', () => {
  it('makes zero remote requests by default even if health and chat are called', async () => {
    const transport = vi.fn<typeof fetch>();
    const remote = new RemoteCopilot(transport);
    await expect(remote.health()).resolves.toMatchObject({ state: 'OFFLINE' });
    await expect(remote.chat(chat, () => undefined)).resolves.toEqual({ ok: false, code: 'offline' });
    remote.cancel();
    expect(transport).not.toHaveBeenCalled();
  });

  it('classifies the repository fixtures, including captured Cloudflare OFFLINE evidence', async () => {
    const { cases } = JSON.parse(readFileSync(new URL('../../../tests/fixtures/bonus-b2/health/responses.json', import.meta.url), 'utf-8'));
    for (const fixture of cases) {
      const transport = vi.fn<typeof fetch>().mockImplementation(async () => {
        if (typeof fixture.status !== 'number') throw new TypeError('Transport unavailable');
        const text = typeof fixture.body === 'string' ? fixture.body : JSON.stringify(fixture.body ?? {});
        return new Response(text, { status: fixture.status, headers: { 'Content-Type': fixture.mediaType } });
      });
      const remote = new RemoteCopilot(transport);
      remote.setEnabled(true);
      const result = await remote.health();
      expect(result.state, fixture.id).toBe(fixture.expected);
      if (fixture.id === 'unsupported-version') expect(result).toEqual({ state: 'OFFLINE', reason: 'incompatible' });
    }
  });

  it('checks status consistency, dates and clock skew independently of reachability', () => {
    const skew = classifyHealth(200, 'application/json; charset=utf-8', { ...valid, serverTime: '2021-01-01T00:00:00Z' });
    expect(skew).toMatchObject({ state: 'ONLINE', clockSkew: true });
    expect(classifyHealth(200, 'application/json', { ...valid, serverTime: '2026-02-30T00:00:00Z' })).toMatchObject({ state: 'OFFLINE' });
    expect(classifyHealth(200, 'application/json', { ...valid, status: 'ok' })).toMatchObject({ state: 'OFFLINE' });
  });

  it('uses the pinned routes, aborts in-flight traffic on disabling and stops retries for incompatible versions', async () => {
    const transport = vi.fn<typeof fetch>().mockImplementationOnce(async (_url, init) => {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      });
    }).mockResolvedValue(new Response(JSON.stringify({ ...valid, apiVersion: 2 }),
      { headers: { 'Content-Type': 'application/json' } }));
    const remote = new RemoteCopilot(transport);
    remote.setEnabled(true);
    const pending = remote.health();
    expect(String(transport.mock.calls[0][0])).toMatch(/^https:\/\/api\.zalupagriz\.dev\/api\/v1\/health\?_=/);
    expect(transport.mock.calls[0][1]).toMatchObject({ cache: 'no-store', redirect: 'manual' });
    remote.setEnabled(false);
    await expect(pending).resolves.toMatchObject({ state: 'OFFLINE' });
    remote.setEnabled(true);
    await expect(remote.health()).resolves.toEqual({ state: 'OFFLINE', reason: 'incompatible' });
    await expect(remote.health()).resolves.toEqual({ state: 'OFFLINE', reason: 'incompatible' });
    await expect(remote.chat(chat, () => undefined)).resolves.toEqual({ ok: false, code: 'offline' });
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it('validates streamed proposals and sends only component identifiers and quantities', async () => {
    const result = { tool: 'upgrades', javaResult: { notes: [] }, proposals: [
      { kind: 'REPLACE', replaceComponentId: chat.entries[0].componentId,
        entries: [{ componentId: 'amd-ryzen-7-7700-tray', category: 'CPU', quantity: 1 }] },
    ] };
    const ndjson = (proposal: unknown) => new Response([
      { type: 'started' }, { type: 'working' }, { type: 'result', data: proposal },
    ].map(event => JSON.stringify(event)).join('\n') + '\n', { headers: { 'Content-Type': 'application/x-ndjson' } });
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(ndjson(result))
      .mockResolvedValueOnce(ndjson({ ...result, proposals: [{ ...result.proposals[0], entries: [{ category: 'FILE', componentId: 'bad', quantity: 1 }] }] }));
    const remote = new RemoteCopilot(transport);
    remote.setEnabled(true);
    const progress = vi.fn();
    const localInput = { ...chat, entries: [{ ...chat.entries[0], manualPrice: 42, privateName: 'not sent' }] };
    await expect(remote.chat(localInput, progress)).resolves.toEqual({ ok: true, result });
    expect(progress).toHaveBeenCalledTimes(2);
    expect(String(transport.mock.calls[0][0])).toBe('https://api.zalupagriz.dev/api/v1/assistant/chat');
    expect(JSON.parse(String(transport.mock.calls[0][1]?.body))).toEqual({
      message: chat.message, build: { entries: chat.entries },
    });
    await expect(remote.chat(chat, progress)).resolves.toMatchObject({ ok: false });
  });
});
