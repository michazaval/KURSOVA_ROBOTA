import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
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
import { SEVERITY_STYLE, SeverityIcon } from './DiagnosticsPanel';

function formatDeltaUah(delta: number): string {
  if (delta > 0) return `+${formatUah(delta)}`;
  if (delta < 0) return `−${formatUah(Math.abs(delta))}`;
  return '0 ₴';
}

function validateBudgetInput(raw: string): { ok: true; value: number | null } | { ok: false; errorUk: string } {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed.length === 0) return { ok: true, value: null };
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
    return {
      ok: false,
      errorUk: 'Введіть коректну суму в гривнях (до 2 знаків після коми).',
    };
  }
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_PRICE_UAH) {
    return {
      ok: false,
      errorUk: 'Ліміт має бути більшим за 0 ₴ і не перевищувати 10 000 000 ₴.',
    };
  }
  return { ok: true, value: n };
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
    const parsed = validateBudgetInput(extraBudgetDraft);
    if (!parsed.ok) {
      setLocalInputError(parsed.errorUk);
      return;
    }
    setLocalInputError(null);
    await requestUpgradeSuggestions(parsed.value);
  };

  const handleResetBudgetAndSearch = async () => {
    setExtraBudgetDraft('');
    setLocalInputError(null);
    await requestUpgradeSuggestions(null);
  };

  const handleCancel = () => {
    setLocalInputError(null);
    cancelUpgradeSuggestions();
  };

  const hasBudgetFilter = extraBudgetDraft.trim().length > 0;
  const emptyNotes =
    upgradeResult && upgradeResult.proposals.length === 0
      ? upgradeResult.notes.filter((n) => n.trim().length > 0)
      : [];

  return (
    <section aria-label="Пропозиції апгрейду" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <TrendingUp
            className="h-4 w-4 text-[var(--accent)]"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span className="text-[13px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)]">
            Апгрейд збірки
          </span>
        </div>
        {upgradeResult && (
          <span className="rounded-[var(--radius-pill)] border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 font-mono text-[12px] font-medium text-emerald-300">
            Перевірено
          </span>
        )}
      </div>

      <form onSubmit={handleFindUpgrades} noValidate className="forge-surface flex flex-col gap-2.5 p-3.5">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="forge-upgrade-extra-budget"
            className="text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]"
          >
            Ліміт вартості заміни (₴, необов’язково)
          </label>
          <div className="relative flex items-center">
            <input
              id="forge-upgrade-extra-budget"
              type="text"
              inputMode="decimal"
              placeholder="Напр. 25000 або порожньо"
              value={extraBudgetDraft}
              aria-invalid={Boolean(localInputError)}
              aria-describedby={localInputError ? 'forge-upgrade-budget-error' : undefined}
              onChange={(e) => {
                const next = e.target.value;
                setExtraBudgetDraft(next);
                if (localInputError) {
                  const check = validateBudgetInput(next);
                  setLocalInputError(check.ok ? null : check.errorUk);
                }
              }}
              onBlur={() => {
                const check = validateBudgetInput(extraBudgetDraft);
                setLocalInputError(check.ok ? null : check.errorUk);
              }}
              className={`min-h-[40px] w-full rounded-[var(--radius-control)] border bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150 ${
                localInputError
                  ? 'border-red-400/70 pr-9'
                  : 'border-[var(--border-subtle)] focus:border-[var(--accent-border)]'
              } ${hasBudgetFilter ? 'pr-9' : ''}`}
            />
            {hasBudgetFilter && (
              <button
                type="button"
                onClick={() => {
                  setExtraBudgetDraft('');
                  setLocalInputError(null);
                }}
                aria-label="Очистити ліміт вартості"
                className="absolute right-1.5 flex h-7 w-7 items-center justify-center rounded-[6px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          {localInputError && (
            <p
              id="forge-upgrade-budget-error"
              role="alert"
              className="flex items-start gap-1.5 text-[13px] leading-snug text-red-300"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{localInputError}</span>
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={upgradeLoading}
            className={`forge-btn forge-pressable flex-1 whitespace-nowrap !min-h-[38px] !px-3 !py-1.5 text-[15px] ${
              upgradeResult && upgradeResult.proposals.length > 0 ? '' : 'forge-btn-accent'
            }`}
          >
            {upgradeLoading ? (
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{upgradeLoading ? 'Аналіз збірки…' : 'Знайти апгрейди'}</span>
          </button>
          {(upgradeResult || upgradeLoading) && (
            <button
              type="button"
              onClick={handleCancel}
              aria-label="Скасувати перегляд апгрейдів"
              className="forge-btn forge-pressable shrink-0 whitespace-nowrap !min-h-[38px] !px-2.5 !py-1.5 text-[15px]"
            >
              <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Скасувати</span>
            </button>
          )}
        </div>
      </form>

      {upgradeErrorUk && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-red-400/40 bg-red-500/12 p-3 text-[14px] leading-relaxed"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
            <span className="text-red-200">{upgradeErrorUk}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleFindUpgrades()}
            className="forge-btn forge-pressable self-start !min-h-[34px] !px-3 !py-1 text-[14px]"
          >
            Спробувати знову
          </button>
        </div>
      )}

      {lastAppliedUpgrade && (
        <div
          role="status"
          className="forge-enter flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-emerald-500/35 bg-emerald-500/12 px-3 py-2.5 text-[14px] text-emerald-200"
        >
          <span className="flex min-w-0 items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[var(--status-pass)]"
              aria-hidden="true"
            />
            <span className="truncate">Застосовано: {lastAppliedUpgrade.toName}</span>
          </span>
          <button
            type="button"
            onClick={undoLastUpgrade}
            className="forge-btn forge-pressable shrink-0 !min-h-[34px] !px-2.5 !py-1 text-[14px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Повернути</span>
          </button>
        </div>
      )}

      {upgradeLoading && !upgradeResult && (
        <div
          role="status"
          aria-busy="true"
          className="forge-surface flex flex-col gap-3 p-4 text-[14px] text-[var(--text-secondary)]"
        >
          <div className="flex items-center gap-2">
            <Loader2
              className="h-4 w-4 shrink-0 animate-spin text-[var(--accent)]"
              aria-hidden="true"
            />
            <span>Перевіряємо сумісні покращення для поточної збірки…</span>
          </div>
          <div className="flex flex-col gap-2" aria-hidden="true">
            <div className="h-4 w-2/3 animate-pulse rounded-[6px] bg-white/[0.08] motion-reduce:animate-none" />
            <div className="h-12 w-full animate-pulse rounded-[var(--radius-control)] bg-white/[0.05] motion-reduce:animate-none" />
          </div>
        </div>
      )}

      {!upgradeLoading && !upgradeResult && !upgradeErrorUk && (
        <div className="forge-surface flex flex-col gap-1.5 p-3.5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
          <div className="font-medium text-[var(--text-primary)]">
            Підбір сумісних замін із каталогу
          </div>
          <p className="text-[var(--text-muted)]">
            Натисніть «Знайти апгрейди», щоб порівняти приріст характеристик, ціну заміни та
            сумісність без зміни поточної збірки.
          </p>
        </div>
      )}

      {upgradeResult && (
        <div className="forge-enter forge-tab-enter flex flex-col gap-2.5">
          {upgradeResult.proposals.length > 0 &&
            upgradeResult.notes.map((note, idx) => (
              <div
                key={idx}
                className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] leading-relaxed text-[var(--text-secondary)]"
              >
                {note}
              </div>
            ))}

          {upgradeResult.unpricedSkipped > 0 && (
            <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[13px] text-[var(--text-muted)]">
              Пропущено кандидатів без ціни: {upgradeResult.unpricedSkipped}
            </div>
          )}

          {upgradeResult.proposals.length === 0 ? (
            <div className="forge-surface flex flex-col gap-2.5 p-4 text-[15px] leading-relaxed">
              <div className="font-medium text-[var(--text-primary)]">
                Пропозицій апгрейду для поточної конфігурації не знайдено
              </div>
              {emptyNotes.length > 0 && (
                <div className="flex flex-col gap-1 text-[14px] text-[var(--text-secondary)]">
                  {emptyNotes.map((note, idx) => (
                    <p key={idx}>{note}</p>
                  ))}
                </div>
              )}
              <p className="text-[14px] text-[var(--text-muted)]">
                {hasBudgetFilter
                  ? 'Спробуйте збільшити ліміт вартості або шукати без обмеження бюджету.'
                  : 'Переконайтеся, що імпортовані локальні ціни актуальні, або заповніть порожні слоти.'}
              </p>
              {hasBudgetFilter && (
                <button
                  type="button"
                  onClick={() => void handleResetBudgetAndSearch()}
                  className="forge-btn forge-pressable self-start !min-h-[36px] !px-3 !py-1.5 text-[14px]"
                >
                  Шукати без ліміту
                </button>
              )}
            </div>
          ) : (
            upgradeResult.proposals.map((prop, index) => {
              const fromComp = getComponentById(catalog, prop.fromComponentId);
              const toComp = getComponentById(catalog, prop.toComponentId);
              const compatStyle = SEVERITY_STYLE[prop.compatibilityStatus];

              return (
                <article
                  key={`${prop.category}-${prop.toComponentId}`}
                  className="forge-surface forge-interactive flex flex-col gap-2.5 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-[6px] border border-[var(--accent-border)] bg-[var(--accent-muted)] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[var(--accent)]">
                        #{prop.rank}
                      </span>
                      <span className="text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]">
                        {CATEGORY_META[prop.category].labelUk}
                        {prop.quantity > 1 ? ` ×${prop.quantity}` : ''}
                      </span>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[12px] font-semibold ${compatStyle.badgeClass}`}
                      title={compatStyle.labelUk}
                    >
                      <SeverityIcon severity={prop.compatibilityStatus} sizeClass="h-3 w-3" />
                      <span>{compatStyle.label}</span>
                    </span>
                  </div>

                  {/* What changes: From -> To */}
                  <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                    <div className="truncate text-[14px] text-[var(--text-muted)]">
                      {fromComp ? fromComp.name : 'Порожній слот'}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[15px] font-semibold text-[var(--text-primary)]">
                      <ArrowRight
                        className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {toComp ? toComp.name : prop.toComponentId}
                      </span>
                    </div>
                  </div>

                  {/* Replacement cost (and delta when known) + explicit source & date/age qualifier */}
                  <div className="flex flex-wrap items-baseline justify-between gap-1.5 font-mono text-[14px]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {prop.costUah !== null
                        ? `${formatUah(prop.costUah)}${prop.priceDeltaUah !== null ? ` (${formatDeltaUah(prop.priceDeltaUah)})` : ''}`
                        : prop.priceDeltaUah !== null
                          ? formatDeltaUah(prop.priceDeltaUah)
                          : 'Ціна невідома'}
                    </span>
                    <span className="text-[12px] text-[var(--text-muted)]">
                      {prop.priceSource === 'LOCAL'
                        ? `ціна станом на ${formatIsoDateShortUk(prop.priceAsOf)}`
                        : prop.priceSource === 'MANUAL'
                          ? `вручну · ${formatObservedAt(prop.priceAsOf)}`
                          : prop.priceSource === 'UNKNOWN'
                            ? 'без ціни'
                            : `${prop.priceSource} · ${formatObservedAt(prop.priceAsOf)}`}
                    </span>
                  </div>

                  {prop.possiblyOutdated && (
                    <div className="font-mono text-[12px] text-amber-300">
                      може бути неактуальною (&gt;30 дн.)
                    </div>
                  )}

                  {prop.gains.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {prop.gains.map((g) => (
                        <span
                          key={g.attribute}
                          className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[12px] text-[var(--text-secondary)]"
                        >
                          {g.labelUk}: {g.from} → {g.to} (+{g.percent}%)
                        </span>
                      ))}
                    </div>
                  )}

                  {prop.valueRuleUk && (
                    <div className="font-mono text-[13px] text-[var(--text-secondary)]">
                      {prop.valueRuleUk}
                    </div>
                  )}

                  <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
                    {prop.explanationUk}
                  </p>

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => applyUpgradeProposal(prop)}
                      className={`forge-btn forge-pressable w-full !min-h-[38px] !py-1.5 ${
                        index === 0 ? 'forge-btn-accent' : ''
                      }`}
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      <span>Застосувати</span>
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
