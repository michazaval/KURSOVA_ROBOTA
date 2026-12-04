import React, { useLayoutEffect, useRef, useState } from 'react';
import { BookOpen, Check, Compass, Loader2, Sparkles, X } from 'lucide-react';
import { GLOSSARY_ENTRIES } from '../data/buildSchema';
import type { RecommendationPurpose, RecommendationResultDto } from '../types/domain';
import { useForge } from '../store/useForgeStore';

const PURPOSE_CARDS: Array<{
  purpose: RecommendationPurpose;
  titleUk: string;
  subtitleUk: string;
  explanationUk: string;
}> = [
  {
    purpose: 'BALANCED',
    titleUk: 'Збалансована 1440p / Навчання',
    subtitleUk: 'Оптимальний баланс продуктивності, тиші та енергоспоживання',
    explanationUk:
      'Java RecommendationStrategy підбирає сумісну базову конфігурацію з урахуванням наявних локальних цін і вашого бюджету.',
  },
  {
    purpose: 'WORKSTATION',
    titleUk: 'Робоча станція / 3D та Монтаж',
    subtitleUk: 'Пріоритет на багатоядерний CPU, ОЗП та надійне живлення',
    explanationUk:
      'Детермінований підбір Java Core для компіляції, рендерингу й роботи з великими проєктами.',
  },
  {
    purpose: 'GAMING',
    titleUk: 'Ігрова / Максимальний FPS',
    subtitleUk: 'Пріоритет на відеокарту, швидкий CPU та сумісний корпус',
    explanationUk:
      'Java Core ранжує сумісні відеокарти й платформи з перевіркою габаритів та живлення.',
  },
];

export const BeginnerGuide: React.FC = () => {
  const {
    guideOpen,
    setGuideOpen,
    build,
    setBudgetUah,
    requestRecommendation,
    applyRecommendedEntries,
    setExperience,
    setLayout,
    showToast,
  } = useForge();
  const [tab, setTab] = useState<'presets' | 'glossary'>('presets');
  const [loadingPurpose, setLoadingPurpose] = useState<RecommendationPurpose | null>(null);
  const [lastResult, setLastResult] = useState<RecommendationResultDto | null>(null);
  const [appliedPurpose, setAppliedPurpose] = useState<RecommendationPurpose | null>(null);

  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!guideOpen) return;
    const opener = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [guideOpen]);

  if (!guideOpen) return null;

  const handleRunRecommendation = async (
    purpose: RecommendationPurpose,
    titleUk: string,
    openWorkspace = false,
  ) => {
    setLoadingPurpose(purpose);
    const res = await requestRecommendation(purpose, build.budgetUah);
    setLoadingPurpose(null);
    if (!res.ok) {
      showToast(res.errorUk);
      return;
    }
    setLastResult(res.data);
    if (res.data.entries.length > 0) {
      applyRecommendedEntries(titleUk, res.data.entries);
      setExperience('beginner');
      setAppliedPurpose(purpose);
      if (openWorkspace) {
        setLayout('workspace');
        setGuideOpen(false);
      }
    } else {
      showToast('Java Core не знайшов жодного сумісного компонента для цього запиту.');
    }
  };

  return (
    <aside
      id="forge-beginner-guide"
      aria-label="Офлайн-гід для новачків та глосарій"
      className="forge-panel forge-enter fixed top-[64px] left-4 z-40 flex max-h-[calc(100vh-80px)] w-[400px] max-w-[calc(100vw-32px)] flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
          <div>
            <h2 className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
              Офлайн-гід та рекомендації Java Core
            </h2>
            <p className="font-mono text-[10px] text-[var(--text-muted)]">
              FR08 / FR09 · Працює повністю офлайн
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(false)}
          className="rounded-[var(--radius-control)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          ref={closeButton}
          aria-label="Закрити гід"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 pt-2">
        <button
          type="button"
          onClick={() => setTab('presets')}
          className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 text-xs font-medium transition-colors ${
            tab === 'presets'
              ? 'border-[var(--accent)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Підбір за сценарієм</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('glossary')}
          className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 text-xs font-medium transition-colors ${
            tab === 'glossary'
              ? 'border-[var(--accent)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Глосарій термінів</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5">
        {tab === 'presets' ? (
          <div className="flex flex-col gap-3">
            <div className="forge-surface flex flex-col gap-1.5 p-3">
              <label
                htmlFor="forge-guide-budget"
                className="text-[10px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]"
              >
                Цільовий бюджет для підбору (₴, опціонально)
              </label>
              <input
                id="forge-guide-budget"
                type="number"
                min={0}
                step={1000}
                placeholder="Без обмеження"
                value={build.budgetUah ?? ''}
                onChange={(e) => setBudgetUah(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>

            {lastResult && (
              <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3 text-[11px] leading-relaxed">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase text-[var(--accent)]">
                    Звіт Java Recommendation ({lastResult.purpose})
                  </span>
                  <span
                    className={`font-mono text-[10px] ${
                      lastResult.budgetVerified
                        ? 'text-[var(--status-pass)]'
                        : 'text-[var(--status-unknown)]'
                    }`}
                  >
                    {lastResult.budgetVerified
                      ? 'бюджет перевірено'
                      : lastResult.budget?.pricesAvailable
                        ? 'бюджет перевірено частково'
                        : 'бюджет не перевірено — немає цін'}
                  </span>
                </div>
                {lastResult.unpricedCandidateIds.length > 0 && (
                  <p className="mt-1 text-[var(--text-secondary)]">
                    Кандидатів без цін залишено в підборі: {lastResult.unpricedCandidateIds.length}
                  </p>
                )}
                {lastResult.notes.length > 0 && (
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[var(--text-primary)]">
                    {lastResult.notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {PURPOSE_CARDS.map((card) => {
              const isBusy = loadingPurpose === card.purpose;
              const isApplied = appliedPurpose === card.purpose;
              return (
                <div
                  key={card.purpose}
                  className="forge-surface flex flex-col gap-2 p-3 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {card.titleUk}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {card.subtitleUk}
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    {card.explanationUk}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      disabled={loadingPurpose !== null}
                      onClick={() => void handleRunRecommendation(card.purpose, card.titleUk, false)}
                      className={`forge-btn ${isApplied ? 'forge-btn-accent' : ''}`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isApplied ? (
                        <Check className="h-3.5 w-3.5 text-[var(--status-pass)]" />
                      ) : null}
                      <span>{isApplied ? 'Підібрано в 3D' : 'Підібрати в 3D'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={loadingPurpose !== null}
                      onClick={() => void handleRunRecommendation(card.purpose, card.titleUk, true)}
                      className="text-[11px] text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
                    >
                      У таблицю →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {GLOSSARY_ENTRIES.map((item) => (
              <div key={item.term} className="forge-surface p-3">
                <div className="font-mono text-xs font-semibold text-[var(--accent)]">
                  {item.term}
                </div>
                <div className="mt-1 text-xs font-medium text-[var(--text-primary)]">
                  {item.shortUk}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {item.detailUk}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
