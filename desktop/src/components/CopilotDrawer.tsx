import React, { useRef, useState } from 'react';
import { Bot, Check, ShieldAlert, Square, WifiOff, X } from 'lucide-react';
import { CATEGORY_META } from '../types/domain';
import type { CopilotProposalDto } from '../types/domain';
import { useForge } from '../store/useForgeStore';
import { getComponentById } from '../data/demoFixtures';
import { requestCopilotReply } from '../data/apiClient';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  textUk: string;
}

export const CopilotDrawer: React.FC = () => {
  const {
    copilotOpen,
    setCopilotOpen,
    health,
    build,
    catalog,
    validation,
    selectComponent,
    showToast,
  } = useForge();

  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [previewProposal, setPreviewProposal] = useState<CopilotProposalDto | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!copilotOpen) return null;

  const isCopilotOnline = health.networkMode === 'ONLINE' && health.copilotService === 'ok';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) return;
    if (!isCopilotOnline) {
      showToast('Серверний Copilot недоступний у режимі OFFLINE (FR11).');
      return;
    }

    setPrompt('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'user', textUk: trimmed }]);
    setSending(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const result = await requestCopilotReply(trimmed, build.slots, controller.signal);
    abortRef.current = null;
    setSending(false);

    if (result.ok) {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', textUk: result.replyUk },
      ]);
    } else {
      showToast(result.errorUk);
    }
  };

  const handleCancelRequest = () => {
    abortRef.current?.abort();
  };

  const createConflictFixPreview = () => {
    const conflict = validation.issues.find((i) => i.severity === 'CONFLICT');
    if (!conflict) {
      showToast('Активних конфліктів у збірці немає.');
      return;
    }

    if (conflict.ruleId === 'PREVIEW_CPU_MOBO_SOCKET' || conflict.ruleId === 'socket') {
      const cpu = getComponentById(catalog, build.slots.CPU);
      const targetSocket = cpu?.specs.socket ?? 'AM5';
      const replacement = catalog.find(
        (c) => c.category === 'MOTHERBOARD' && c.specs.socket === targetSocket,
      );
      if (replacement) {
        setPreviewProposal({
          id: `prop-${Date.now()}`,
          baseRevision: build.revision,
          summaryUk: `Замінити материнську плату під сокет ${targetSocket}`,
          rationaleUk:
            'Демо-сценарій підтвердження (FR11): пропозиція не змінює збірку, доки користувач явно не натисне «Підтвердити». У продакшн-версії генерується серверним Qwen через інструменти Java.',
          changes: [
            {
              slot: 'MOTHERBOARD',
              fromComponentId: build.slots.MOTHERBOARD,
              toComponentId: replacement.id,
            },
          ],
          source: 'DEMO_SIMULATION_PREVIEW',
        });
      }
      return;
    }

    if (
      conflict.ruleId === 'PREVIEW_GPU_CLEARANCE' ||
      conflict.ruleId === 'PREVIEW_RADIATOR_CLEARANCE' ||
      conflict.ruleId === 'gpu-clearance'
    ) {
      setPreviewProposal({
        id: `prop-${Date.now()}`,
        baseRevision: build.revision,
        summaryUk: 'Перейти на корпус із запасом GPU 410 мм та радіатором 360 мм',
        rationaleUk:
          'Демо-сценарій підтвердження (FR11): Lian Li O11 Vision Panoramic усуває габаритний конфлікт.',
        changes: [
          {
            slot: 'CASE',
            fromComponentId: build.slots.CASE,
            toComponentId: 'case-o11-panoramic',
          },
        ],
        source: 'DEMO_SIMULATION_PREVIEW',
      });
      return;
    }

    if (conflict.ruleId === 'PREVIEW_COOLER_CLEARANCE' || conflict.ruleId === 'cooler') {
      setPreviewProposal({
        id: `prop-${Date.now()}`,
        baseRevision: build.revision,
        summaryUk: 'Замінити високу башту на Noctua NH-D15 (165 мм)',
        rationaleUk: 'Демо-сценарій підтвердження (FR11): висота 165 мм сумісна з корпусом.',
        changes: [
          {
            slot: 'COOLER',
            fromComponentId: build.slots.COOLER,
            toComponentId: 'cool-nh-d15',
          },
        ],
        source: 'DEMO_SIMULATION_PREVIEW',
      });
      return;
    }

    if (conflict.ruleId === 'PREVIEW_MEMORY_TYPE' || conflict.ruleId === 'memory') {
      setPreviewProposal({
        id: `prop-${Date.now()}`,
        baseRevision: build.revision,
        summaryUk: 'Замінити ОЗП на сумісний DDR5-6000',
        rationaleUk: 'Демо-сценарій підтвердження (FR11): усуває конфлікт DDR4 ↔ DDR5.',
        changes: [
          {
            slot: 'MEMORY',
            fromComponentId: build.slots.MEMORY,
            toComponentId: 'ram-ddr5-32-6000',
          },
        ],
        source: 'DEMO_SIMULATION_PREVIEW',
      });
      return;
    }

    if (conflict.ruleId === 'PREVIEW_PSU_POWER' || conflict.ruleId === 'power') {
      setPreviewProposal({
        id: `prop-${Date.now()}`,
        baseRevision: build.revision,
        summaryUk: 'Оновити БЖ до 1000W ATX 3.1',
        rationaleUk: 'Демо-сценарій підтвердження (FR11): забезпечує запас потужності під флагманську GPU.',
        changes: [
          {
            slot: 'PSU',
            fromComponentId: build.slots.PSU,
            toComponentId: 'psu-hx1000i',
          },
        ],
        source: 'DEMO_SIMULATION_PREVIEW',
      });
    }
  };

  const applyProposal = () => {
    if (!previewProposal) return;
    if (previewProposal.baseRevision !== build.revision) {
      showToast(
        `Збірка змінилася (revision ${previewProposal.baseRevision} → ${build.revision}) — відхилено (stale-build guard).`,
      );
      setPreviewProposal(null);
      return;
    }
    for (const ch of previewProposal.changes) {
      selectComponent(ch.slot, ch.toComponentId);
    }
    setPreviewProposal(null);
    showToast('Зміни підтверджено та застосовано до збірки');
  };

  return (
    <aside
      aria-label="FORGE Copilot"
      className="forge-panel forge-enter fixed top-[64px] right-4 z-40 flex h-[calc(100vh-80px)] w-[380px] max-w-[calc(100vw-32px)] flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
          <div>
            <h2 className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
              FORGE Copilot
            </h2>
            <p className="font-mono text-[10px] text-[var(--text-muted)]">
              Server-only Qwen · Java Grounded Tools
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCopilotOpen(false)}
          className="rounded-[var(--radius-control)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)]"
          aria-label="Закрити Copilot"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        {!isCopilotOnline && (
          <div className="rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
              <WifiOff className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Серверний Copilot недоступний ({health.networkMode})</span>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              LLM виконується виключно на виділеному сервері (RTX 2070) через Cloudflare Tunnel —
              локальна модель на клієнті не запускається. Усі базові функції збірки, 3D та
              діагностика працюють автономно без обмежень.
            </p>
            <div className="mt-2 font-mono text-[10px] text-[var(--text-muted)]">
              Автоповтор підключення:{' '}
              {health.retriesStopped
                ? 'зупинено (несумісна версія API — оновіть FORGE)'
                : health.retryInSeconds
                  ? `через ${health.retryInSeconds} с`
                  : 'активний'}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-[var(--radius-control)] border p-2.5 text-xs leading-relaxed ${
              m.role === 'user'
                ? 'ml-6 border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                : 'mr-4 border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
            }`}
          >
            {m.textUk}
          </div>
        ))}

        <div className="forge-surface flex flex-col gap-2.5 p-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--accent)]">
              Протокол безпечних змін (FR11)
            </span>
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          </div>
          <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
            Copilot ніколи не змінює збірку самостійно: кожна пропозиція показує точний diff та
            вимагає явного підтвердження з повторною перевіркою версії збірки.
          </p>
          {validation.overallStatus === 'CONFLICT' && !previewProposal && (
            <button
              type="button"
              onClick={createConflictFixPreview}
              className="forge-btn forge-btn-accent w-full"
            >
              Перевірити UX підтвердження для конфлікту (DEMO)
            </button>
          )}
        </div>

        {previewProposal && (
          <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
              {previewProposal.source}
            </div>
            <div className="mt-1 text-xs font-semibold text-[var(--text-primary)]">
              {previewProposal.summaryUk}
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              {previewProposal.rationaleUk}
            </p>
            <div className="mt-2.5 flex flex-col gap-1.5">
              {previewProposal.changes.map((ch) => {
                const fromComp = getComponentById(catalog, ch.fromComponentId);
                const toComp = getComponentById(catalog, ch.toComponentId);
                return (
                  <div
                    key={ch.slot}
                    className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2 text-[11px]"
                  >
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      {CATEGORY_META[ch.slot].labelUk}
                    </div>
                    <div className="mt-0.5 text-[var(--status-conflict)] line-through opacity-80">
                      {fromComp?.name ?? 'Порожньо'}
                    </div>
                    <div className="text-[var(--status-pass)]">→ {toComp?.name}</div>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={applyProposal}
                className="forge-btn forge-btn-accent flex-1"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Підтвердити</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPreviewProposal(null);
                  showToast('Пропозицію відхилено — збірку залишено без змін');
                }}
                className="forge-btn flex-1"
              >
                <span>Скасувати</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="border-t border-[var(--border-subtle)] p-3">
        <div className="flex gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            disabled={!isCopilotOnline || sending}
            placeholder={
              isCopilotOnline
                ? 'Запитайте про сумісність або апгрейд…'
                : 'Недоступно в режимі OFFLINE…'
            }
            className="flex-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-60"
          />
          {sending ? (
            <button
              type="button"
              onClick={handleCancelRequest}
              aria-label="Скасувати запит Copilot"
              className="forge-btn border-red-500/40 text-[var(--status-conflict)]"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!isCopilotOnline}
              className="forge-btn forge-btn-accent disabled:cursor-not-allowed disabled:opacity-45"
            >
              Надіслати
            </button>
          )}
        </div>
      </form>
    </aside>
  );
};
