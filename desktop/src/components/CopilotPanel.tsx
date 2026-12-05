import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, X } from 'lucide-react';
import type { CopilotResult, HealthState, Proposal } from '../../electron/copilot';
import { checkCopilotProposal } from '../data/apiClient';
import { formatIsoDateShortUk } from '../data/localPrices';
import { useForge } from '../store/useForgeStore';
import type { BuildEntryDto, PCBuildDto } from '../types/domain';

const SETTING = 'forge.online-assistant.v1';
const OFFLINE = { state: 'OFFLINE', reason: 'unreachable' } as const;

const TOOL_LABEL: Record<CopilotResult['tool'], string> = {
  searchComponents: 'Знайдені компоненти',
  checkCompatibility: 'Перевірка сумісності',
  budget: 'Перевірка бюджету',
  recommend: 'Рекомендація збірки',
  upgrades: 'Варіанти апгрейду',
  getAssemblyGuide: 'Посібник зі складання',
};
const ERRORS: Record<string, string> = {
  'invalid-input': 'Перевірте запит і короткоживучий токен.',
  unauthorized: 'Токен недійсний або прострочений.',
  'assistant-busy': 'Помічник зайнятий. Спробуйте ще раз.',
  'tool-timeout': 'Вичерпано час відповіді.',
  'unverified-assistant-response': 'Помічник не надав перевірюваного запиту. Уточніть питання.',
  cancelled: 'Запит скасовано.',
};

function fromSavedSetting(): boolean {
  try {
    return window.localStorage.getItem(SETTING) === 'on';
  } catch {
    return false;
  }
}

function snapshot(build: PCBuildDto): string {
  return JSON.stringify([build.id, build.revision, build.entries, build.budgetUah, build.manualPrices]);
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function evidence(result: CopilotResult): string[] {
  const facts = record(result.javaResult);
  if (result.tool === 'searchComponents' && Array.isArray(facts.items)) {
    return facts.items.flatMap(item => typeof record(item).name === 'string' ? [String(record(item).name)] : []);
  }
  if (result.tool === 'getAssemblyGuide' && Array.isArray(facts.steps)) {
    return [facts.title, ...facts.steps.map(item => record(item).title)].filter((line): line is string => typeof line === 'string');
  }
  if (result.tool === 'budget') {
    const provenance = record(facts.provenance);
    const date = typeof provenance.oldestLocalObservedAt === 'string'
      ? formatIsoDateShortUk(provenance.oldestLocalObservedAt.slice(0, 10)) : '';
    const factsLines = [date
      ? `Ціни сервера станом на ${date}. Локальні та ручні ціни збірки не враховано.`
      : 'Розрахунок використовує ціни сервера. Локальні та ручні ціни збірки не враховано.'];
    if (provenance.anyPossiblyOutdated === true) factsLines.push('Ціни сервера можуть бути неактуальними.');
    if (typeof facts.budgetUah === 'number') factsLines.push(`Бюджет запиту: ${facts.budgetUah.toLocaleString('uk-UA')} ₴`);
    if (typeof facts.knownTotalUah === 'number') {
      factsLines.push(`Сума відомих цін: ${facts.knownTotalUah.toLocaleString('uk-UA')} ₴`);
    }
    if (typeof facts.unpricedLineCount === 'number' && facts.unpricedLineCount > 0) {
      factsLines.push(`Позицій без ціни: ${facts.unpricedLineCount}`);
    }
    if (typeof facts.status === 'string') factsLines.push(facts.status);
    return factsLines;
  }
  if (result.tool === 'checkCompatibility' && Array.isArray(facts.results)) {
    const summaries = facts.results.flatMap(item => {
      const rule = record(item);
      const text = rule.messageUk ?? rule.explanationUk;
      return typeof text === 'string' ? [text] : [];
    });
    return typeof facts.overall === 'string' ? [facts.overall, ...summaries] : summaries;
  }
  return Array.isArray(facts.notes) ? facts.notes.filter((line): line is string => typeof line === 'string') : [];
}

function selection(proposal: Proposal, current: BuildEntryDto[]): BuildEntryDto[] | null {
  if (proposal.kind === 'RECOMMEND') return proposal.entries;
  const [replacement] = proposal.entries;
  const removed = current.find(entry => entry.componentId === proposal.replaceComponentId);
  if (!removed || removed.category !== replacement.category || removed.quantity !== replacement.quantity
    || current.some(entry => entry.componentId === replacement.componentId)) return null;
  return current.map(entry => entry === removed ? replacement : entry);
}

export const CopilotPanel: React.FC = () => {
  const { build, catalog, javaApiState, applyRecommendedEntries } = useForge();
  const currentBuild = useRef(build);
  currentBuild.current = build;
  const [enabled, setEnabled] = useState(fromSavedSetting);
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<HealthState>(OFFLINE);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState('');
  const [thinking, setThinking] = useState(false);
  const [validating, setValidating] = useState(false);
  const [last, setLast] = useState<{ snapshot: string; reply: CopilotResult } | null>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const remote = window.forgeBridge?.copilot;
    if (!remote || !enabled) return;
    let active = true;
    let timer: number | undefined;
    let retry = 1000;
    async function poll() {
      if (!active || !remote) return;
      const next = await remote.health().catch(() => OFFLINE);
      if (!active) return;
      setHealth(next);
      if (next.state === 'OFFLINE' && next.reason === 'incompatible') return;
      if (next.state === 'ONLINE') retry = 1000;
      timer = window.setTimeout(poll, next.state === 'ONLINE' ? 10000 : retry);
      if (next.state === 'OFFLINE') retry = Math.min(60000, retry * 2);
    }
    const unsubscribe = remote.onProgress(() => { if (active) setStatus('Java готує відповідь…'); });
    void remote.setEnabled(true).then(ok => { if (ok) void poll(); }).catch(() => undefined);
    return () => {
      active = false;
      window.clearTimeout(timer);
      unsubscribe();
      void remote.setEnabled(false).catch(() => undefined);
    };
  }, [enabled]);

  function toggle(value: boolean) {
    setEnabled(value);
    try {
      window.localStorage.setItem(SETTING, value ? 'on' : 'off');
    } catch { /* The in-memory choice still applies. */ }
    if (!value) {
      requestId.current++;
      setHealth(OFFLINE);
      setStatus('');
      setThinking(false);
      setToken('');
      setLast(null);
    }
  }

  async function ask() {
    const remote = window.forgeBridge?.copilot;
    if (!remote || !enabled || health.state !== 'ONLINE' || health.services.assistant !== 'ok') return;
    const entrySnapshot = snapshot(currentBuild.current);
    const id = ++requestId.current;
    setThinking(true);
    setStatus('Запит надіслано…');
    setLast(null);
    const reply = await remote.chat({
      token: token.trim(), message,
      entries: currentBuild.current.entries.map(({ componentId, quantity }) => ({ componentId, quantity })),
    }).catch(() => ({ ok: false, code: 'assistant-unavailable' } as const));
    if (id !== requestId.current) return;
    setThinking(false);
    if (!reply.ok) {
      setStatus(ERRORS[reply.code] ?? 'Помічник тимчасово недоступний. Локальні функції працюють.');
      return;
    }
    setStatus('');
    setLast({ snapshot: entrySnapshot, reply: reply.result });
  }

  async function apply(proposal: Proposal) {
    if (!last || !enabled || validating || javaApiState !== 'ready') return;
    const before = currentBuild.current;
    if (snapshot(before) !== last.snapshot) {
      setStatus('Збірку змінено. Попросіть нову пропозицію.');
      return;
    }
    const next = selection(proposal, before.entries);
    if (!next || next.some(entry => !catalog.some(component => component.id === entry.componentId && component.category === entry.category))) {
      setStatus('У локальному каталозі немає потрібної моделі.');
      return;
    }
    const id = requestId.current;
    setValidating(true);
    const compatible = await checkCopilotProposal(next).catch(() => false);
    setValidating(false);
    if (id !== requestId.current) return;
    if (!compatible || snapshot(currentBuild.current) !== last.snapshot) {
      setStatus('Локальна перевірка не підтвердила пропозицію. Збірку збережено.');
      return;
    }
    applyRecommendedEntries(currentBuild.current.name, next);
    setLast(null);
    setStatus('Зміни застосовано після перевірки Java.');
  }

  const online = health.state === 'ONLINE';
  const unavailable = health.state === 'OFFLINE' && health.reason === 'incompatible';
  const canChat = online && health.services.assistant === 'ok';

  if (!window.forgeBridge?.copilot) return null;
  return (
    <div className="fixed bottom-4 right-4 z-40 text-xs">
      {!open ? (
        <button type="button" className="forge-btn" onClick={() => setOpen(true)} aria-expanded={false}>
          <MessageSquare className="h-4 w-4" /> Онлайн-помічник {enabled && <span>{health.state}</span>}
        </button>
      ) : (
        <aside aria-label="FORGE Copilot" className="forge-panel w-[360px] max-w-[calc(100vw-2rem)] overflow-auto p-4 max-h-[75vh]">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">FORGE Copilot</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label="Закрити помічник"><X className="h-4 w-4" /></button>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={enabled} onChange={event => toggle(event.currentTarget.checked)} />
            Онлайн-помічник
          </label>
          {enabled && (
            <>
              <div className="my-3 text-[var(--text-secondary)]" role="status">
                <strong>{health.state}</strong>
                {online
                  ? <p>Помічник {health.services.assistant === 'ok' ? 'доступний' : 'недоступний'}. Онлайн-ціни {health.services.market === 'ok' ? 'доступні' : 'недоступні'}.</p>
                  : <p>{unavailable ? 'Оновіть FORGE. Повторні спроби відновляться після перезапуску.'
                    : health.reason === 'invalid-response' ? 'Некоректна відповідь сервера.' : 'Сервер недоступний.'}</p>}
              </div>
              <form className="flex flex-col gap-2" onSubmit={event => { event.preventDefault(); void ask(); }}>
                <label>Токен від власника<input type="password" autoComplete="off" className="w-full" value={token} onChange={e => setToken(e.target.value)} maxLength={4096} /></label>
                <label>Запит<textarea className="w-full" rows={3} value={message} onChange={e => setMessage(e.target.value)} maxLength={2000} /></label>
                <p>До запиту додаються тільки ID і кількість деталей поточної збірки.</p>
                {thinking ? (
                  <button type="button" className="forge-btn" onClick={() => {
                    requestId.current++;
                    setThinking(false);
                    setStatus('Запит скасовано.');
                    void window.forgeBridge?.copilot?.cancel().catch(() => undefined);
                  }}>Скасувати запит</button>
                ) : <button type="submit" className="forge-btn" disabled={!canChat || !token.trim() || !message.trim()}>Надіслати</button>}
              </form>
              <p role="status" className="my-3">{status}</p>
              {last && (
                <section className="space-y-2" aria-label="Результат помічника">
                  <h3 className="font-semibold">{TOOL_LABEL[last.reply.tool]}</h3>
                  <ul className="space-y-1">{evidence(last.reply).map((text, index) => <li key={index}>{text}</li>)}</ul>
                  {last.reply.proposals.map((proposal, index) => (
                    <div className="space-y-1" key={index}>
                      <p>{proposal.entries.map(part => catalog.find(item => item.id === part.componentId)?.name ?? part.componentId).join(', ')}</p>
                      <button type="button" className="forge-btn" disabled={validating || javaApiState !== 'ready'}
                        onClick={() => void apply(proposal)}>Підтвердити й перевірити в Java</button>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </aside>
      )}
    </div>
  );
};
