import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Eye,
  HelpCircle,
  Layers,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { CATEGORY_META } from '../types/domain';
import type { DiagnosticIssueDto, RuleSeverity } from '../types/domain';
import { useForge } from '../store/useForgeStore';

export const SEVERITY_STYLE: Record<
  RuleSeverity,
  {
    label: string;
    labelUk: string;
    colorVar: string;
    bgClass: string;
    badgeClass: string;
    cardClass: string;
  }
> = {
  PASS: {
    label: 'PASS',
    labelUk: 'Сумісно',
    colorVar: 'var(--status-pass)',
    bgClass: 'bg-emerald-500/12 border-emerald-500/30',
    badgeClass: 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300',
    cardClass: 'bg-[var(--bg-surface)]/80 border-[var(--border-subtle)]',
  },
  WARNING: {
    label: 'WARNING',
    labelUk: 'Попередження',
    colorVar: 'var(--status-warning)',
    bgClass: 'bg-amber-500/14 border-amber-500/35',
    badgeClass: 'bg-amber-500/14 border-amber-500/35 text-amber-200',
    cardClass: 'bg-amber-500/10 border-amber-500/35',
  },
  CONFLICT: {
    label: 'CONFLICT',
    labelUk: 'Конфлікт',
    colorVar: 'var(--status-conflict)',
    bgClass: 'bg-red-500/16 border-red-400/45',
    badgeClass: 'bg-red-500/16 border-red-400/45 text-red-200',
    cardClass: 'bg-red-500/12 border-red-400/40',
  },
  UNKNOWN: {
    label: 'UNKNOWN',
    labelUk: 'Невідомо',
    colorVar: 'var(--status-unknown)',
    bgClass: 'bg-slate-400/14 border-slate-400/35',
    badgeClass: 'bg-slate-400/14 border-slate-400/35 text-slate-200',
    cardClass: 'bg-slate-400/10 border-slate-400/30',
  },
  NOT_APPLICABLE: {
    label: 'N/A',
    labelUk: 'Не застосовується',
    colorVar: 'var(--status-na)',
    bgClass: 'bg-zinc-500/12 border-zinc-500/25',
    badgeClass: 'bg-zinc-500/12 border-zinc-500/25 text-zinc-300',
    cardClass: 'bg-[var(--bg-canvas)] border-[var(--border-subtle)]',
  },
};

export const SeverityIcon: React.FC<{ severity: RuleSeverity; sizeClass?: string }> = ({
  severity,
  sizeClass = 'h-4 w-4',
}) => {
  const color = SEVERITY_STYLE[severity].colorVar;
  switch (severity) {
    case 'PASS':
      return (
        <CheckCircle2
          className={`${sizeClass} shrink-0`}
          style={{ color }}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
    case 'WARNING':
      return (
        <AlertTriangle
          className={`${sizeClass} shrink-0`}
          style={{ color }}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
    case 'CONFLICT':
      return (
        <XCircle
          className={`${sizeClass} shrink-0`}
          style={{ color }}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
    default:
      return (
        <HelpCircle
          className={`${sizeClass} shrink-0`}
          style={{ color }}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      );
  }
};

export const DiagnosticsPanel: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const {
    build,
    validation,
    validationErrorUk,
    retryJavaConnection,
    focusSlotIn3D,
    setLayout,
    setGuideOpen,
  } = useForge();

  if (!validation) {
    const isIdleEmpty = !validationErrorUk && build.entries.length === 0;
    return (
      <section aria-label="Діагностика сумісності" className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)]">
            Діагностика
          </span>
          <span className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-zinc-500/25 bg-zinc-500/12 px-2.5 py-0.5 font-mono text-[12px] font-semibold text-zinc-300">
            <HelpCircle className="h-3 w-3 shrink-0" strokeWidth={1.8} aria-hidden="true" />
            <span>{isIdleEmpty ? 'ПОРОЖНЯ' : 'ОЧІКУВАННЯ'}</span>
          </span>
        </div>
        {isIdleEmpty ? (
          <div className="forge-surface flex flex-col gap-3 p-3.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            <div className="flex items-start gap-2.5">
              <Layers
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>
                Збірка поки що порожня — додайте перший компонент у каталозі або відкрийте
                офлайн-гід, щоб підібрати сумісну конфігурацію.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="forge-btn forge-btn-accent forge-pressable !min-h-[36px] !px-3 !py-1.5 text-[14px]"
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Відкрити «Гід»</span>
              </button>
              <button
                type="button"
                onClick={() => setLayout('workspace')}
                className="forge-btn forge-pressable !min-h-[36px] !px-3 !py-1.5 text-[14px]"
              >
                До каталогу
              </button>
            </div>
          </div>
        ) : validationErrorUk ? (
          <div
            role="alert"
            className="flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-red-400/40 bg-red-500/12 p-3.5 text-[15px] leading-relaxed"
          >
            <div className="flex items-start gap-2">
              <XCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span className="font-medium text-red-200">{validationErrorUk}</span>
            </div>
            <span className="text-[14px] text-[var(--text-secondary)]">
              Локальні зміни збірки збережено — натисніть кнопку нижче, щоб відновити перевірку
              сумісності.
            </span>
            <button
              type="button"
              onClick={retryJavaConnection}
              className="forge-btn forge-pressable self-start !min-h-[36px] !px-3 !py-1.5 text-[14px]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Повторити підключення</span>
            </button>
          </div>
        ) : (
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
              <span>Синхронізація збірки з локальним Java Core…</span>
            </div>
            <div className="flex flex-col gap-2" aria-hidden="true">
              <div className="h-3.5 w-3/4 animate-pulse rounded-[6px] bg-white/[0.08] motion-reduce:animate-none" />
              <div className="h-3.5 w-1/2 animate-pulse rounded-[6px] bg-white/[0.06] motion-reduce:animate-none" />
            </div>
          </div>
        )}
      </section>
    );
  }

  const overall = SEVERITY_STYLE[validation.overallStatus];

  const handleInspect = (issue: DiagnosticIssueDto) => {
    const slot = issue.affectedSlots[0];
    if (slot) {
      focusSlotIn3D(slot);
      if (compact) setLayout('studio');
    }
  };

  return (
    <section aria-label="Діагностика сумісності" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)]">
            Діагностика
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2.5 py-0.5 font-mono text-[12px] font-semibold ${overall.badgeClass}`}
            title={overall.labelUk}
          >
            <SeverityIcon severity={validation.overallStatus} sizeClass="h-3.5 w-3.5" />
            <span>{overall.label}</span>
          </span>
        </div>
        <span className="font-mono text-[13px] text-[var(--text-secondary)]">
          {validation.estimatedPowerW !== null && validation.recommendedPsuW !== null
            ? `${validation.estimatedPowerW} Вт · БЖ ≥${validation.recommendedPsuW} Вт`
            : 'Потужність: невідомо'}
        </span>
      </div>

      {!validation.complete && (
        <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-amber-500/35 bg-amber-500/10 px-3 py-2.5 text-[14px] leading-relaxed text-amber-200">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>
            Збірка неповна (бракує:{' '}
            {validation.missingCategories.map((c) => CATEGORY_META[c].shortUk).join(', ')}) —
            вердикт сумісності попередній.
          </span>
        </div>
      )}
      {validation.unverifiedComponentIds.length > 0 && (
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
          Примітка: перевірено на основі неперевірених специфікацій (
          {validation.unverifiedComponentIds.length} UNVERIFIED).
        </div>
      )}

      <div className="flex flex-col gap-2">
        {build.entries.length === 0 ? (
          <div className="forge-surface flex flex-col gap-3 p-3.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
            <div className="flex items-start gap-2.5">
              <Layers
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>
                Збірка поки що порожня — додайте перший компонент у каталозі або відкрийте
                офлайн-гід, щоб підібрати сумісну конфігурацію.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="forge-btn forge-btn-accent forge-pressable !min-h-[36px] !px-3 !py-1.5 text-[14px]"
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Відкрити «Гід»</span>
              </button>
              <button
                type="button"
                onClick={() => setLayout('workspace')}
                className="forge-btn forge-pressable !min-h-[36px] !px-3 !py-1.5 text-[14px]"
              >
                До каталогу
              </button>
            </div>
          </div>
        ) : (
          validation.issues.map((issue) => {
            const st = SEVERITY_STYLE[issue.severity];
            const showExplanation =
              !compact &&
              Boolean(issue.explanationUk?.trim()) &&
              issue.explanationUk.trim() !== issue.titleUk.trim();

            return (
              <div
                key={issue.ruleId}
                className={`rounded-[var(--radius-control)] border px-3 py-2.5 transition-colors duration-150 ${st.cardClass}`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="mt-0.5">
                      <SeverityIcon severity={issue.severity} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium leading-snug text-[var(--text-primary)]">
                        {issue.titleUk}
                      </div>
                      {showExplanation && (
                        <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                          {issue.explanationUk}
                        </p>
                      )}
                      {issue.recommendationUk && (
                        <p className="mt-1.5 text-[14px] leading-snug text-[var(--text-primary)]">
                          <span className="font-medium text-[var(--accent)]">Рішення:</span>{' '}
                          {issue.recommendationUk}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {issue.affectedSlots.map((slot) => (
                          <span
                            key={slot}
                            className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[12px] uppercase text-[var(--text-secondary)]"
                          >
                            {CATEGORY_META[slot].shortUk}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {issue.affectedSlots.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleInspect(issue)}
                      aria-label={`Показати вузол ${CATEGORY_META[issue.affectedSlots[0]].labelUk} у 3D`}
                      className="forge-pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                      title="Фокус на вузол у 3D"
                    >
                      <Eye className="h-3.5 w-3.5" strokeWidth={1.7} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
