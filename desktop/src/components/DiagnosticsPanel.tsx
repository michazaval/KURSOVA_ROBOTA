import React from 'react';
import { AlertTriangle, CheckCircle2, Eye, HelpCircle, XCircle } from 'lucide-react';
import { CATEGORY_META } from '../types/domain';
import type { DiagnosticIssueDto, RuleSeverity } from '../types/domain';
import { useForge } from '../store/useForgeStore';

export const SEVERITY_STYLE: Record<
  RuleSeverity,
  { label: string; colorVar: string; bgClass: string }
> = {
  PASS: {
    label: 'PASS',
    colorVar: 'var(--status-pass)',
    bgClass: 'bg-emerald-500/10 border-emerald-500/25',
  },
  WARNING: {
    label: 'WARNING',
    colorVar: 'var(--status-warning)',
    bgClass: 'bg-amber-500/10 border-amber-500/30',
  },
  CONFLICT: {
    label: 'CONFLICT',
    colorVar: 'var(--status-conflict)',
    bgClass: 'bg-red-500/12 border-red-500/35',
  },
  UNKNOWN: {
    label: 'UNKNOWN',
    colorVar: 'var(--status-unknown)',
    bgClass: 'bg-slate-400/12 border-slate-400/35',
  },
  NOT_APPLICABLE: {
    label: 'N/A',
    colorVar: 'var(--status-na)',
    bgClass: 'bg-zinc-500/10 border-zinc-500/20',
  },
};

const SeverityIcon: React.FC<{ severity: RuleSeverity }> = ({ severity }) => {
  const color = SEVERITY_STYLE[severity].colorVar;
  switch (severity) {
    case 'PASS':
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color }} strokeWidth={1.8} />;
    case 'WARNING':
      return <AlertTriangle className="h-3.5 w-3.5 shrink-0" style={{ color }} strokeWidth={1.8} />;
    case 'CONFLICT':
      return <XCircle className="h-3.5 w-3.5 shrink-0" style={{ color }} strokeWidth={1.8} />;
    default:
      return <HelpCircle className="h-3.5 w-3.5 shrink-0" style={{ color }} strokeWidth={1.8} />;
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
          <span className="text-[13px] font-medium tracking-[0.12em] uppercase text-[var(--text-muted)]">
            Діагностика
          </span>
          <span className="rounded-[var(--radius-pill)] border border-zinc-500/20 bg-zinc-500/10 px-2 py-0.5 font-mono text-[13px] font-semibold text-[var(--status-na)]">
            {isIdleEmpty ? 'ПОРОЖНЯ' : 'ОЧІКУВАННЯ'}
          </span>
        </div>
        {isIdleEmpty ? (
          <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
            <span>
              Збірка поки що порожня — додайте перший компонент у каталозі або відкрийте офлайн-гід,
              щоб підібрати сумісну конфігурацію.
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="forge-btn forge-btn-accent !px-2.5 !py-1 text-[13.5px]"
              >
                Відкрити «Гід»
              </button>
              <button
                type="button"
                onClick={() => setLayout('workspace')}
                className="forge-btn !px-2.5 !py-1 text-[13.5px]"
              >
                До каталогу
              </button>
            </div>
          </div>
        ) : (
          <div
            role={validationErrorUk ? 'alert' : undefined}
            className={`flex flex-col gap-2 rounded-[var(--radius-control)] border px-3 py-2.5 text-[14px] leading-relaxed ${
              validationErrorUk
                ? 'border-red-500/35 bg-red-500/10 text-[var(--status-conflict)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
            }`}
          >
            <span>{validationErrorUk ?? 'Синхронізація збірки з локальним Java Core…'}</span>
            {validationErrorUk && (
              <>
                <span className="text-[13.5px] text-[var(--text-secondary)]">
                  Локальні зміни збірки збережено — натисніть кнопку нижче, щоб відновити перевірку
                  сумісності.
                </span>
                <button
                  type="button"
                  onClick={retryJavaConnection}
                  className="forge-btn self-start !px-2.5 !py-1 text-[13.5px]"
                >
                  Повторити підключення
                </button>
              </>
            )}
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
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium tracking-[0.12em] uppercase text-[var(--text-muted)]">
            Діагностика
          </span>
          <span
            className={`rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[13px] font-semibold ${overall.bgClass}`}
            style={{ color: overall.colorVar }}
          >
            {overall.label}
          </span>
        </div>
        <span className="font-mono text-[13px] text-[var(--text-muted)]">
          {validation.estimatedPowerW !== null && validation.recommendedPsuW !== null
            ? `${validation.estimatedPowerW} Вт · БЖ ≥${validation.recommendedPsuW} Вт`
            : 'Потужність: невідомо'}
        </span>
      </div>

      {/* Claude PR #6 CompatibilityReport rule: distinguish verifiedCompatible vs incomplete/unverified */}
      {!validation.complete && (
        <div className="rounded-[var(--radius-control)] border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[14px] leading-relaxed text-[var(--status-warning)]">
          Збірка неповна (бракує:{' '}
          {validation.missingCategories.map((c) => CATEGORY_META[c].shortUk).join(', ')}) — вердикт
          сумісності попередній.
        </div>
      )}
      {validation.unverifiedComponentIds.length > 0 && (
        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[14px] leading-relaxed text-[var(--text-secondary)]">
          Примітка (FR05): перевірено на основі неперевірених специфікацій (
          {validation.unverifiedComponentIds.length} UNVERIFIED).
        </div>
      )}

      <div className="flex flex-col gap-2">
        {build.entries.length === 0 ? (
          <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 text-[14px] leading-relaxed text-[var(--text-secondary)]">
            <span>
              Збірка поки що порожня — додайте перший компонент у каталозі або відкрийте офлайн-гід,
              щоб підібрати сумісну конфігурацію.
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="forge-btn forge-btn-accent !px-2.5 !py-1 text-[13.5px]"
              >
                Відкрити «Гід»
              </button>
              <button
                type="button"
                onClick={() => setLayout('workspace')}
                className="forge-btn !px-2.5 !py-1 text-[13.5px]"
              >
                До каталогу
              </button>
            </div>
          </div>
        ) : (
          validation.issues.map((issue) => {
            const st = SEVERITY_STYLE[issue.severity];
            return (
              <div
                key={issue.ruleId}
                className={`rounded-[var(--radius-control)] border border-l-2 px-3 py-2.5 transition-colors ${st.bgClass}`}
                style={{ borderLeftColor: st.colorVar }}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5">
                      <SeverityIcon severity={issue.severity} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[15px] font-medium leading-snug text-[var(--text-primary)]">
                        {issue.titleUk}
                      </div>
                      {!compact && (
                        <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                          {issue.explanationUk}
                        </p>
                      )}
                      {issue.recommendationUk && (
                        <p className="mt-1.5 text-[14px] leading-snug text-[var(--text-primary)] opacity-90">
                          Рішення: {issue.recommendationUk}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {issue.affectedSlots.map((slot) => (
                          <span
                            key={slot}
                            className="rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[12.5px] uppercase text-[var(--text-secondary)]"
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
                      className="shrink-0 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                      title="Фокус на вузол у 3D"
                    >
                      <Eye className="h-3.5 w-3.5" strokeWidth={1.7} />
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
