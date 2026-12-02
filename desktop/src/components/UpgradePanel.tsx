import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  Loader2,
  RotateCcw,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { CATEGORY_META } from '../types/domain';
import { useForge } from '../store/useForgeStore';
import { formatObservedAt, formatUah, getComponentById } from '../data/buildSchema';
import { formatIsoDateShortUk, MAX_PRICE_UAH } from '../data/localPrices';
import { SEVERITY_STYLE } from './DiagnosticsPanel';

function formatDeltaUah(delta: number): string {
  if (delta > 0) return `+${formatUah(delta)}`;
  if (delta < 0) return `−${formatUah(Math.abs(delta))}`;
  return '0 ₴';
}

export const UpgradePanel: React.FC = () => {
  const {
    catalog,
    upgradeLoading,
    upgradeErrorUk,
    upgradeResult,
    lastAppliedUpgrade,
    requestUpgradeSuggestions,
    cancelUpgradeSuggestions,
    applyUpgradeProposal,
    undoLastUpgrade,
  } = useForge();

  const [extraBudgetDraft, setExtraBudgetDraft] = useState<string>('');
  const [localInputError, setLocalInputError] = useState<string | null>(null);

  const handleFindUpgrades = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = extraBudgetDraft.trim().replace(',', '.');
    let parsedBudget: number | null = null;
    if (trimmed.length > 0) {
      if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
        setLocalInputError(
          'Введіть коректну суму додаткового бюджету в гривнях (до 2 знаків після коми).',
        );
        return;
      }
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n <= 0 || n > MAX_PRICE_UAH) {
        setLocalInputError('Додатковий бюджет має бути більшим за 0 ₴ і не перевищувати 10 000 000 ₴.');
        return;
      }
      parsedBudget = n;
    }

    setLocalInputError(null);
    await requestUpgradeSuggestions(parsedBudget);
  };

  const handleCancel = () => {
    setLocalInputError(null);
    cancelUpgradeSuggestions();
  };

  const activeError = localInputError ?? upgradeErrorUk;

  return (
    <section aria-label="Пропозиції апгрейду (FR14)" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <TrendingUp className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.8} />
          <span className="forge-kicker">Апгрейд збірки (FR14)</span>
        </div>
        {upgradeResult && (
          <span
            className={`rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[9.5px] font-medium ${
              upgradeResult.authority === 'JAVA_API'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-[var(--status-pass)]'
                : 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]'
            }`}
          >
            {upgradeResult.authority === 'JAVA_API' ? 'Java FR14' : 'Попередній макет'}
          </span>
        )}
      </div>

      <form onSubmit={handleFindUpgrades} className="forge-surface flex flex-col gap-2.5 p-3">
        <div className="flex flex-col gap-1">
          <label
            htmlFor="forge-upgrade-extra-budget"
            className="text-[10px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]"
          >
            Ліміт вартості заміни (₴, необов’язково)
          </label>
          <input
            id="forge-upgrade-extra-budget"
            type="text"
            inputMode="decimal"
            aria-label="Додатковий бюджет на апгрейд у гривнях"
            placeholder="Напр. 25000 або порожньо"
            value={extraBudgetDraft}
            onChange={(e) => setExtraBudgetDraft(e.target.value)}
            className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={upgradeLoading}
            className="forge-btn forge-btn-accent flex-1 !py-1.5"
          >
            {upgradeLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{upgradeLoading ? 'Аналіз збірки…' : 'Знайти апгрейди'}</span>
          </button>
          {(upgradeResult || upgradeLoading) && (
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Скасувати перегляд апгрейдів"
              className="forge-btn !px-2.5 !py-1.5"
            >
              <X className="h-3.5 w-3.5" />
              <span>Скасувати</span>
            </button>
          )}
        </div>
      </form>

      {activeError && (
        <div
          role="alert"
          className="rounded-[var(--radius-control)] border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] leading-relaxed text-[var(--status-conflict)]"
        >
          {activeError}
        </div>
      )}

      {lastAppliedUpgrade && (
        <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-[11px] text-[var(--status-pass)]">
          <span className="truncate">Застосовано: {lastAppliedUpgrade.toName}</span>
          <button
            type="button"
            onClick={undoLastUpgrade}
            className="forge-btn shrink-0 !px-2 !py-1 text-[10.5px]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Повернути</span>
          </button>
        </div>
      )}

      {upgradeResult && (
        <div className="flex flex-col gap-2.5">
          {upgradeResult.notes.map((note, idx) => (
            <div
              key={idx}
              className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[10.5px] leading-relaxed text-[var(--text-secondary)]"
            >
              {note}
            </div>
          ))}

          {upgradeResult.authority === 'JAVA_API' && upgradeResult.unpricedSkipped > 0 && (
            <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[10px] text-[var(--text-muted)]">
              Пропущено кандидатів без ціни: {upgradeResult.unpricedSkipped}
            </div>
          )}

          {upgradeResult.proposals.length === 0 ? (
            <div className="forge-surface p-3.5 text-center text-[11.5px] text-[var(--text-secondary)]">
              Пропозицій апгрейду для поточної конфігурації не знайдено.
            </div>
          ) : (
            upgradeResult.proposals.map((prop) => {
              const fromComp = getComponentById(catalog, prop.fromComponentId);
              const toComp = getComponentById(catalog, prop.toComponentId);
              const compatStyle =
                upgradeResult.authority === 'CONTRACT_PREVIEW' &&
                prop.compatibilityStatus === 'UNKNOWN'
                  ? {
                      label: 'Без CONFLICT',
                      colorVar: 'var(--accent)',
                      bgClass: 'bg-[var(--accent-muted)] border-[var(--accent-border)]',
                    }
                  : SEVERITY_STYLE[prop.compatibilityStatus];

              return (
                <article
                  key={`${prop.category}-${prop.toComponentId}`}
                  className="forge-surface flex flex-col gap-2.5 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-muted)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent)]">
                        #{prop.rank}
                      </span>
                      <span className="text-[10px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                        {CATEGORY_META[prop.category].labelUk}
                        {prop.quantity > 1 ? ` ×${prop.quantity}` : ''}
                      </span>
                    </div>
                    <span
                      className={`rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[9.5px] font-medium ${compatStyle.bgClass}`}
                      style={{ color: compatStyle.colorVar }}
                    >
                      {compatStyle.label}
                    </span>
                  </div>

                  {/* What changes: From -> To */}
                  <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
                    <div className="truncate text-[11px] text-[var(--text-muted)]">
                      {fromComp ? fromComp.name : 'Порожній слот'}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-primary)]">
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                      <span className="truncate">{toComp ? toComp.name : prop.toComponentId}</span>
                    </div>
                  </div>

                  {/* Replacement cost (and delta when known) + explicit source & date/age qualifier */}
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5 font-mono text-[11px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {prop.costUah !== null
                        ? `${formatUah(prop.costUah)}${prop.priceDeltaUah !== null ? ` (${formatDeltaUah(prop.priceDeltaUah)})` : ''}`
                        : prop.priceDeltaUah !== null
                          ? formatDeltaUah(prop.priceDeltaUah)
                          : 'Ціна невідома'}
                    </span>
                    <span className="text-[9.5px] text-[var(--text-muted)]">
                      {prop.priceSource === 'LOCAL'
                        ? `LOCAL · ціна станом на ${formatIsoDateShortUk(prop.priceAsOf)}`
                        : prop.priceSource === 'MANUAL'
                          ? `MANUAL · ${formatObservedAt(prop.priceAsOf)}`
                          : prop.priceSource === 'UNKNOWN'
                            ? 'UNKNOWN (без цін)'
                            : `${prop.priceSource} · ${formatObservedAt(prop.priceAsOf)}`}
                    </span>
                  </div>

                  {prop.possiblyOutdated && (
                    <div className="font-mono text-[9.5px] text-[var(--status-warning)]">
                      може бути неактуальною (&gt;30 дн.)
                    </div>
                  )}

                  {prop.gains.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {prop.gains.map((g) => (
                        <span
                          key={g.attribute}
                          className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-secondary)]"
                        >
                          {g.labelUk}: {g.from} → {g.to} (+{g.percent}%)
                        </span>
                      ))}
                    </div>
                  )}

                  {prop.valueRuleUk && (
                    <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                      {prop.valueRuleUk}
                    </div>
                  )}

                  <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                    {prop.explanationUk}
                  </p>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => applyUpgradeProposal(prop)}
                      className="forge-btn forge-btn-accent flex-1 !py-1.5"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Застосувати</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="forge-btn !px-2.5 !py-1.5 text-[11px]"
                    >
                      Скасувати
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
