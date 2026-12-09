import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Download,
  ListChecks,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory, RecommendationPurpose, RecommendationResultDto } from '../types/domain';
import { useForge } from '../store/useForgeStore';
import { getComponentById } from '../data/buildSchema';
import { fetchJavaCompatibleIds } from '../data/apiClient';
import {
  fetchGlossaryEntries,
  fetchGlossaryTermById,
  fetchGuideById,
  fetchGuideProgress,
  fetchGuidesList,
  type ApiGlossaryEntryDto,
  type GuideDto,
  type GuideSummaryDto,
} from '../data/guidesApi';
import { SEVERITY_STYLE } from './DiagnosticsPanel';
import { CategoryIcon, StatusIndicatorIcon } from './Icons';

function formatStepPillLabel(step: { id: string; title: string; category: ComponentCategory | null }): string {
  if (step.category) return CATEGORY_META[step.category].shortUk;
  if (step.id === 'goal' || /мет[ау]/i.test(step.title)) return 'Мета';
  if (step.id === 'review' || /перевірк/i.test(step.title)) return 'Перевірка';
  const firstWord = step.title.trim().split(/\s+/)[0] ?? step.title;
  return firstWord.length <= 13 ? firstWord : `${firstWord.slice(0, 11)}…`;
}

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

type GuideTab = 'presets' | 'steps' | 'glossary';

/** What a recommendation verdict was computed for: once any of it changes, the verdict no longer applies. */
function reportKey(
  budgetUah: number | null | undefined,
  entries: RecommendationResultDto['entries'],
  manualPrices: Record<string, { priceUah: number }> | undefined,
  priceSnapshotKey: string,
): string {
  const lines = entries.map((e) => `${e.componentId}x${e.quantity}:${manualPrices?.[e.componentId]?.priceUah ?? ''}`);
  return `${budgetUah ?? ''}|${lines.sort().join()}|${priceSnapshotKey}`;
}

const PURPOSE_LABELS_UK: Record<RecommendationPurpose, string> = {
  BALANCED: 'Збалансована',
  WORKSTATION: 'Робоча станція',
  GAMING: 'Ігрова',
};

export const BeginnerGuide: React.FC = () => {
  const {
    guideOpen,
    setGuideOpen,
    catalog,
    build,
    localPrices,
    validation,
    remoteBuildId,
    remoteSyncSeq,
    setBudgetUah,
    requestRecommendation,
    applyRecommendedEntries,
    selectComponent,
    focusSlotIn3D,
    updateFilters,
    exportBuildJson,
    setExperience,
    setLayout,
    showToast,
  } = useForge();

  const [tab, setTab] = useState<GuideTab>('presets');
  const [loadingPurpose, setLoadingPurpose] = useState<RecommendationPurpose | null>(null);
  const [lastResult, setLastResult] = useState<RecommendationResultDto | null>(null);
  const [appliedPurpose, setAppliedPurpose] = useState<RecommendationPurpose | null>(null);
  const [lastResultKey, setLastResultKey] = useState<string | null>(null);
  const priceSnapshotKey = useMemo(() => JSON.stringify(localPrices), [localPrices]);

  // Guides API state (PR #34: /api/v1/guides, /api/v1/guides/{id}, /api/v1/guides/{id}/progress)
  const [guidesList, setGuidesList] = useState<GuideSummaryDto[]>([]);
  const [selectedGuideId, setSelectedGuideId] = useState<string | null>(null);
  const [activeGuide, setActiveGuide] = useState<GuideDto | null>(null);
  const [guideProgress, setGuideProgress] = useState<{
    guideId: string;
    buildId: string;
    syncSeq: number;
    result: Awaited<ReturnType<typeof fetchGuideProgress>>;
  } | null>(null);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [guidesListLoading, setGuidesListLoading] = useState<boolean>(false);
  const [guideDetailLoading, setGuideDetailLoading] = useState<boolean>(false);
  const [guidesErrorUk, setGuidesErrorUk] = useState<string | null>(null);
  const [guidesReloadNonce, setGuidesReloadNonce] = useState<number>(0);

  // Glossary API state (PR #34: /api/v1/glossary?q=, /api/v1/glossary/{id})
  const [glossaryQuery, setGlossaryQuery] = useState<string>('');
  const [glossaryItems, setGlossaryItems] = useState<ApiGlossaryEntryDto[]>([]);
  const [allGlossaryById, setAllGlossaryById] = useState<Map<string, ApiGlossaryEntryDto>>(
    () => new Map(),
  );
  const [highlightedTermId, setHighlightedTermId] = useState<string | null>(null);
  const [pinnedTerm, setPinnedTerm] = useState<ApiGlossaryEntryDto | null>(null);
  const [pinnedTermErrorUk, setPinnedTermErrorUk] = useState<string | null>(null);
  const [glossaryLoading, setGlossaryLoading] = useState<boolean>(false);
  const [glossaryErrorUk, setGlossaryErrorUk] = useState<string | null>(null);
  const [glossaryReloadNonce, setGlossaryReloadNonce] = useState<number>(0);

  const closeButton = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!guideOpen) return;
    const opener = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [guideOpen]);

  const recommendationAbortRef = useRef<AbortController | null>(null);
  const termAbortRef = useRef<AbortController | null>(null);

  const cancelPendingTermFetch = useCallback(() => {
    termAbortRef.current?.abort();
    termAbortRef.current = null;
  }, []);

  useEffect(() => {
    if (!guideOpen) {
      cancelPendingTermFetch();
    }
    return () => cancelPendingTermFetch();
  }, [guideOpen, cancelPendingTermFetch]);

  // The result belongs to the guide and build state active when the user requested it.
  useEffect(() => {
    setLoadingPurpose(null);
    return () => {
      recommendationAbortRef.current?.abort();
      recommendationAbortRef.current = null;
    };
  }, [guideOpen, build.id, build.revision, build.budgetUah]);

  // 1. Load guides list when panel opens
  useEffect(() => {
    if (!guideOpen) return;
    const controller = new AbortController();
    setGuidesListLoading(true);
    setGuidesErrorUk(null);

    void fetchGuidesList(controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setGuidesListLoading(false);
      if (!res.ok) {
        setGuidesErrorUk(res.errorUk);
        return;
      }
      setGuidesList(res.data);
      setSelectedGuideId((prev) => {
        if (prev && res.data.some((g) => g.id === prev)) return prev;
        const beginner =
          res.data.find((g) => g.id === 'beginner-first-build') ??
          res.data.find((g) => g.audience === 'BEGINNER') ??
          res.data[0];
        return beginner ? beginner.id : null;
      });
    });

    return () => controller.abort();
  }, [guideOpen, guidesReloadNonce]);

  // 2. Load selected full guide (/api/v1/guides/{id})
  useEffect(() => {
    if (!guideOpen || !selectedGuideId) return;
    const controller = new AbortController();
    setGuideDetailLoading(true);
    setGuidesErrorUk(null);

    void fetchGuideById(selectedGuideId, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setGuideDetailLoading(false);
      if (!res.ok) {
        setActiveGuide(null);
        setGuidesErrorUk(res.errorUk);
        return;
      }
      setActiveGuide(res.data);
      setStepIndex(0);
    });

    return () => controller.abort();
  }, [guideOpen, selectedGuideId, guidesReloadNonce]);

  // 3. Load live guide progress from Java AFTER each completed build sync (remoteSyncSeq)
  useEffect(() => {
    if (!guideOpen || !selectedGuideId || !remoteBuildId) {
      setGuideProgress(null);
      return;
    }
    const controller = new AbortController();
    void fetchGuideProgress(selectedGuideId, remoteBuildId, controller.signal).then((result) => {
      if (!controller.signal.aborted) {
        setGuideProgress({ guideId: selectedGuideId, buildId: remoteBuildId, syncSeq: remoteSyncSeq, result });
      }
    });
    return () => controller.abort();
  }, [guideOpen, selectedGuideId, remoteBuildId, remoteSyncSeq]);

  // Java decides which candidates of the current step conflict with the synced build
  const stepCategory = activeGuide?.steps[stepIndex]?.category ?? null;
  const [stepCompat, setStepCompat] = useState<{ key: string; ids: Set<string> | null } | null>(null);
  const stepCompatKey = `${stepCategory}|${remoteBuildId}|${remoteSyncSeq}`;
  useEffect(() => {
    if (!guideOpen || tab !== 'steps' || !stepCategory || !remoteBuildId) return;
    const controller = new AbortController();
    void fetchJavaCompatibleIds(stepCategory, remoteBuildId, controller.signal).then((ids) => {
      if (!controller.signal.aborted) setStepCompat({ key: stepCompatKey, ids });
    });
    return () => controller.abort();
  }, [guideOpen, tab, stepCategory, remoteBuildId, stepCompatKey]);

  // 4. Load glossary index (unfiltered once on open for term chip titles, + filtered on query)
  useEffect(() => {
    if (!guideOpen) return;
    const controller = new AbortController();
    setGlossaryLoading(true);
    setGlossaryErrorUk(null);

    void fetchGlossaryEntries(glossaryQuery, controller.signal).then((res) => {
      if (controller.signal.aborted) return;
      setGlossaryLoading(false);
      if (!res.ok) {
        setGlossaryErrorUk(res.errorUk);
        return;
      }
      setGlossaryItems(res.data);
      if (glossaryQuery.trim().length === 0) {
        setAllGlossaryById(new Map(res.data.map((entry) => [entry.id, entry])));
      }
    });

    return () => controller.abort();
  }, [guideOpen, glossaryQuery, glossaryReloadNonce]);

  const handleOpenGlossaryTerm = useCallback(
    async (termId: string) => {
      cancelPendingTermFetch();
      setTab('glossary');
      setHighlightedTermId(termId);
      setPinnedTermErrorUk(null);
      setGlossaryQuery('');
      const known = allGlossaryById.get(termId);
      if (known) {
        setPinnedTerm(known);
        return;
      }
      setPinnedTerm(null);
      const controller = new AbortController();
      termAbortRef.current = controller;
      const res = await fetchGlossaryTermById(termId, controller.signal);
      if (controller.signal.aborted || termAbortRef.current !== controller) return;
      termAbortRef.current = null;
      if (res.ok) {
        setPinnedTerm(res.data);
        setAllGlossaryById((prev) => {
          const next = new Map(prev);
          next.set(res.data.id, res.data);
          return next;
        });
      } else {
        setPinnedTermErrorUk(res.errorUk);
      }
    },
    [allGlossaryById, cancelPendingTermFetch],
  );

  const handleRunRecommendation = async (
    purpose: RecommendationPurpose,
    titleUk: string,
    openWorkspace = false,
  ) => {
    if (recommendationAbortRef.current) return;
    const controller = new AbortController();
    recommendationAbortRef.current = controller;
    setLoadingPurpose(purpose);
    try {
      const res = await requestRecommendation(purpose, build.budgetUah, controller.signal);
      if (controller.signal.aborted) return;
      if (!res.ok) {
        showToast(res.errorUk);
        return;
      }
      setLastResult(res.data);
      setLastResultKey(reportKey(build.budgetUah, res.data.entries.length > 0 ? res.data.entries : build.entries, build.manualPrices, priceSnapshotKey));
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
    } finally {
      if (recommendationAbortRef.current === controller) {
        recommendationAbortRef.current = null;
        setLoadingPurpose(null);
      }
    }
  };

  const handleSaveBuildJson = () => {
    const json = exportBuildJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = `${build.id || 'forge-beginner-build'}.json`;
      a.click();
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    showToast('Збірку збережено у JSON (schemaVersion: 1)');
  };

  const syncedProgress = guideProgress?.syncSeq === remoteSyncSeq
    && guideProgress?.guideId === selectedGuideId && guideProgress?.buildId === remoteBuildId
    ? guideProgress.result : null;
  const progressMap = useMemo(() => {
    const map = new Map<string, boolean | null>();
    if (syncedProgress?.ok && syncedProgress.data.guideId === selectedGuideId
      && syncedProgress.data.buildId === remoteBuildId) {
      for (const step of syncedProgress.data.steps) {
        map.set(step.stepId, step.done);
      }
    }
    return map;
  }, [syncedProgress, selectedGuideId, remoteBuildId]);

  const guidesLoading = guidesListLoading || guideDetailLoading;

  const stepStats = useMemo(() => {
    if (!activeGuide) return { done: 0, total: 0 };
    const categorySteps = activeGuide.steps.filter((s) => s.category !== null);
    let done = 0;
    for (const s of categorySteps) {
      const apiDone = progressMap.get(s.id);
      if (apiDone === true || (apiDone === undefined && s.category && Boolean(build.slots[s.category]))) {
        done += 1;
      }
    }
    return { done, total: categorySteps.length };
  }, [activeGuide, progressMap, build.slots]);

  const currentStep = activeGuide?.steps[stepIndex] ?? null;

  const stepCandidates = useMemo(() => {
    if (!currentStep || !currentStep.category) return [];
    const cat: ComponentCategory = currentStep.category;
    const rankedIds = lastResult?.candidates[cat] ?? [];
    const seen = new Set<string>();
    const out: Array<{ item: NonNullable<ReturnType<typeof getComponentById>>; ranked: boolean }> = [];
    for (const id of rankedIds) {
      const found = getComponentById(catalog, id);
      if (found && !seen.has(found.id)) {
        seen.add(found.id);
        out.push({ item: found, ranked: true });
      }
    }
    for (const c of catalog) {
      if (c.category === cat && !seen.has(c.id)) {
        seen.add(c.id);
        out.push({ item: c, ranked: false });
      }
    }
    return out;
  }, [currentStep, lastResult, catalog]);

  const compatIds = stepCompat?.key === stepCompatKey ? stepCompat.ids : null;
  const offeredCandidates = compatIds
    ? stepCandidates.filter(({ item }) => compatIds.has(item.id) || build.slots[item.category] === item.id)
    : stepCandidates;
  const hiddenCandidates = stepCandidates.length - offeredCandidates.length;
  const reportOutdated =
    lastResult !== null && lastResultKey !== reportKey(build.budgetUah, build.entries, build.manualPrices, priceSnapshotKey);

  if (!guideOpen) return null;

  return (
    <aside
      id="forge-beginner-guide"
      aria-label="Офлайн-гід для новачків та глосарій"
      className="forge-panel forge-panel-enter-left fixed top-[64px] left-4 z-40 flex max-h-[calc(100vh-80px)] w-[504px] max-w-[calc(100vw-32px)] flex-col overflow-hidden bg-[var(--bg-elevated)] backdrop-blur-none"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]">
            <Compass className="h-4 w-4" strokeWidth={1.85} aria-hidden="true" />
          </div>
          <div>
            <h2 className="forge-display text-[18px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
              Офлайн-гід та рекомендації Java Core
            </h2>
            <p className="font-mono text-[13px] text-[var(--text-muted)]">
              FR08 / FR09 · Працює повністю офлайн
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(false)}
          className="forge-pressable rounded-[var(--radius-control)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          ref={closeButton}
          aria-label="Закрити гід"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Single-line 3-Tab Navigation */}
      <div
        role="tablist"
        aria-label="Розділи офлайн-гіда"
        className="flex shrink-0 items-center justify-between gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 pt-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'presets'}
          onClick={() => setTab('presets')}
          className={`forge-pressable flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 pb-2.5 text-[14px] font-medium ${
            tab === 'presets'
              ? 'border-[var(--accent)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Підбір за сценарієм</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'steps'}
          onClick={() => setTab('steps')}
          className={`forge-pressable flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 pb-2.5 text-[14px] font-medium ${
            tab === 'steps'
              ? 'border-[var(--accent)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Крок за кроком</span>
          {stepStats.total > 0 && (
            <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-muted)] px-1.5 py-0.5 font-mono text-[12px] leading-none text-[var(--accent)]">
              {stepStats.done}/{stepStats.total}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'glossary'}
          onClick={() => setTab('glossary')}
          className={`forge-pressable flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2 pb-2.5 text-[14px] font-medium ${
            tab === 'glossary'
              ? 'border-[var(--accent)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Глосарій</span>
        </button>
      </div>

      {/* Tab Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {/* TAB 1: PURPOSE + OPTIONAL BUDGET -> /api/v1/recommendations */}
        {tab === 'presets' && (
          <div key="tab-presets" className="forge-tab-enter flex flex-col gap-3">
            <div className="forge-surface flex flex-col gap-1.5 p-3">
              <label
                htmlFor="forge-guide-budget"
                className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]"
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
                onChange={(e) => {
                  const val = e.target.value.trim();
                  if (!val) {
                    setBudgetUah(null);
                    return;
                  }
                  const num = Number(val);
                  setBudgetUah(Number.isFinite(num) && num > 0 ? num : null);
                }}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[15px] text-[var(--text-primary)]"
              />
            </div>

            {lastResult && (() => {
              const recStatus = lastResult.budget?.status ?? null;
              const recBudgetLabel =
                recStatus === 'OVER'
                  ? 'перевищує бюджет (OVER)'
                  : recStatus === 'FITS' && lastResult.budgetVerified
                    ? 'бюджет перевірено'
                    : recStatus === null && lastResult.budgetVerified
                      ? 'ціни відомі · бюджет не задано'
                      : lastResult.budget?.pricesAvailable
                        ? 'бюджет перевірено частково'
                        : 'бюджет не перевірено — немає цін';
              const recBudgetColorClass =
                recStatus === 'OVER'
                  ? 'text-[var(--status-conflict)]'
                  : recStatus === 'FITS' && lastResult.budgetVerified
                    ? 'text-[var(--status-pass)]'
                    : 'text-[var(--status-unknown)]';
              return (
                <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3 text-[14px] leading-relaxed">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[13px] font-semibold uppercase text-[var(--accent)]">
                      Звіт Java Recommendation ({lastResult.purpose}) ·{' '}
                      {PURPOSE_LABELS_UK[lastResult.purpose]}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[13px] ${reportOutdated ? 'text-[var(--text-muted)]' : recBudgetColorClass}`}
                    >
                      <StatusIndicatorIcon
                        status={
                          reportOutdated
                            ? 'UNKNOWN'
                            : recStatus === 'OVER'
                              ? 'OVER'
                              : recStatus === 'FITS' && lastResult.budgetVerified
                                ? 'FITS'
                                : 'UNKNOWN'
                        }
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span>{reportOutdated ? 'звіт застарів' : recBudgetLabel}</span>
                    </span>
                  </div>
                  {reportOutdated ? (
                    <p role="status" className="mt-1 text-[var(--text-secondary)]">
                      Бюджет, ціни або склад змінено після підбору — запустіть підбір ще раз.
                    </p>
                  ) : (
                  <>
                  {(recStatus === 'FITS' || recStatus === 'OVER') && lastResult.budget?.qualifierUk && (
                    <p className={`mt-1 font-mono text-[13px] ${recBudgetColorClass}`}>
                      {lastResult.budget.qualifierUk}
                    </p>
                  )}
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
                  </>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setTab('steps')}
                      className="forge-btn forge-btn-accent !px-2.5 !py-1 text-[14px]"
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      <span>Пройти кроки з поясненнями →</span>
                    </button>
                    {!reportOutdated && !lastResult.budgetVerified && (
                      <button
                        type="button"
                        onClick={() => {
                          setLayout('workspace');
                          setGuideOpen(false);
                        }}
                        className="forge-btn !px-2.5 !py-1 text-[14px]"
                      >
                        Ввести ручні ціни / CSV
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            {PURPOSE_CARDS.map((card) => {
              const isBusy = loadingPurpose === card.purpose;
              const isApplied = appliedPurpose === card.purpose;
              return (
                <div
                  key={card.purpose}
                  className={`forge-surface forge-interactive flex flex-col gap-2.5 p-3.5 ${
                    isApplied ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]' : ''
                  }`}
                >
                  <div>
                    <div className="forge-display text-[16px] font-semibold text-[var(--text-primary)]">
                      {card.titleUk}
                    </div>
                    <div className="mt-0.5 text-[14px] text-[var(--text-secondary)]">
                      {card.subtitleUk}
                    </div>
                  </div>
                  <p className="text-[14px] leading-relaxed text-[var(--text-muted)]">
                    {card.explanationUk}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={loadingPurpose !== null}
                      onClick={() => void handleRunRecommendation(card.purpose, card.titleUk, false)}
                      className={`forge-btn ${isApplied ? 'forge-btn-accent' : ''}`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : isApplied ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : null}
                      <span>{isApplied ? 'Підібрано в 3D' : 'Підібрати в 3D'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={loadingPurpose !== null}
                      onClick={() => void handleRunRecommendation(card.purpose, card.titleUk, true)}
                      className="forge-pressable rounded-[var(--radius-control)] px-2 py-1 text-[14px] text-[var(--text-secondary)] underline-offset-4 hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] hover:underline"
                    >
                      У таблицю →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: STEP-BY-STEP GUIDE FROM JAVA /api/v1/guides API */}
        {tab === 'steps' && (
          <div key="tab-steps" className="forge-tab-enter flex flex-col gap-3.5">
            {guidesErrorUk ? (
              <div
                role="alert"
                className="forge-surface flex flex-col gap-2.5 border-red-500/35 bg-red-500/10 p-3.5 text-[15px]"
              >
                <div className="flex items-center gap-2 font-semibold text-[var(--status-conflict)]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Покроковий гід недоступний</span>
                </div>
                <p className="text-[15px] text-[var(--text-secondary)]">{guidesErrorUk}</p>
                <div>
                  <button
                    type="button"
                    onClick={() => setGuidesReloadNonce((n) => n + 1)}
                    className="forge-btn"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Повторити завантаження</span>
                  </button>
                </div>
              </div>
            ) : guidesLoading && !activeGuide ? (
              <div role="status" className="flex flex-col gap-3">
                <span className="text-[14px] text-[var(--text-secondary)]">
                  Завантаження гідів із Java Core…
                </span>
                <div className="forge-skeleton h-20 w-full" aria-hidden="true" />
                <div className="forge-skeleton h-36 w-full" aria-hidden="true" />
              </div>
            ) : activeGuide && currentStep ? (
              <>
                {/* Guide Selector (Beginner vs Expert checklist) */}
                {guidesList.length > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {guidesList.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        aria-pressed={selectedGuideId === g.id}
                        onClick={() => setSelectedGuideId(g.id)}
                        className={`forge-pressable rounded-[var(--radius-control)] border px-3 py-1.5 text-[14px] font-medium ${
                          selectedGuideId === g.id
                            ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {g.title}
                      </button>
                    ))}
                  </div>
                )}

                {/* Guide summary + clear progress */}
                <div className="forge-surface flex flex-col gap-2.5 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="forge-display text-[16px] font-semibold text-[var(--text-primary)]">
                      {activeGuide.title}
                    </span>
                    <span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-muted)] px-2 py-0.5 font-mono text-[12px] font-medium text-[var(--accent)]">
                      {activeGuide.audience === 'BEGINNER' ? 'Новачок' : 'Експерт'}
                    </span>
                  </div>
                  <p className="text-[14px] leading-relaxed text-[var(--text-muted)]">
                    {activeGuide.summary}
                  </p>
                  {syncedProgress?.ok === false && (
                    <p role="status" className="text-[14px] text-[var(--text-secondary)]">
                      Java Core не оновила прогрес. Показано компоненти поточної збірки.
                    </p>
                  )}
                  {stepStats.total > 0 && (() => {
                    const pct = Math.round((stepStats.done / stepStats.total) * 100);
                    return (
                      <div className="flex flex-col gap-1.5 pt-0.5">
                        <div className="flex items-center justify-between font-mono text-[13px] text-[var(--text-secondary)]">
                          <span>Прогрес збірки</span>
                          <span className="text-[var(--text-primary)]">
                            {stepStats.done} / {stepStats.total} категорій ·{' '}
                            <span className={pct === 100 ? 'text-[var(--status-pass)]' : 'text-[var(--accent)]'}>
                              {pct}%
                            </span>
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-label="Прогрес заповнення категорій збірки"
                          aria-valuemin={0}
                          aria-valuemax={stepStats.total}
                          aria-valuenow={stepStats.done}
                          className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-canvas)] p-[1px]"
                        >
                          <div
                            className="h-full rounded-full transition-[width] duration-200 ease-out"
                            style={{
                              width: `${pct}%`,
                              background:
                                pct === 100
                                  ? 'var(--status-pass)'
                                  : 'linear-gradient(90deg, var(--accent), var(--status-pass))',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Clean step pills (no mid-word slicing!) */}
                <div
                  role="tablist"
                  aria-label="Кроки гіда"
                  className="flex flex-wrap gap-1.5"
                >
                  {activeGuide.steps.map((step, idx) => {
                    const apiDone = progressMap.get(step.id);
                    const isDone =
                      apiDone === true ||
                      (apiDone === undefined &&
                        step.category !== null &&
                        Boolean(build.slots[step.category]));
                    const isActive = idx === stepIndex;
                    const shortLabel = formatStepPillLabel(step);
                    return (
                      <button
                        key={step.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        title={`Крок ${idx + 1}: ${step.title}`}
                        onClick={() => setStepIndex(idx)}
                        className={`forge-pressable inline-flex items-center gap-1 rounded-[var(--radius-control)] border px-2.5 py-1 font-mono text-[13px] ${
                          isActive
                            ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] font-semibold text-[var(--text-primary)] shadow-[0_0_0_1px_rgba(245,165,36,0.2)]'
                            : isDone
                              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-200 hover:border-emerald-400/55'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {isDone ? (
                          <Check className="h-3 w-3 shrink-0 text-[var(--status-pass)]" aria-hidden="true" />
                        ) : (
                          <span className="text-[var(--text-muted)]">{idx + 1}.</span>
                        )}
                        <span>{shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Active Step Card with smooth CSS step transition */}
                <div
                  key={currentStep.id}
                  className="forge-surface forge-step-enter flex flex-col gap-3.5 p-4"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5">
                      {currentStep.category && (
                        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--accent)]">
                          <CategoryIcon category={currentStep.category} className="h-4 w-4" />
                        </div>
                      )}
                      <div>
                        <div className="font-mono text-[13px] uppercase tracking-[0.08em] text-[var(--accent)]">
                          Крок {stepIndex + 1} з {activeGuide.steps.length}
                          {currentStep.category
                            ? ` · ${CATEGORY_META[currentStep.category].labelUk}`
                            : ' · Загальний крок'}
                        </div>
                        <h3 className="forge-display mt-0.5 text-[18px] font-bold text-[var(--text-primary)]">
                          {currentStep.title}
                        </h3>
                      </div>
                    </div>
                    {(progressMap.get(currentStep.id) === true ||
                      (progressMap.get(currentStep.id) === undefined &&
                        currentStep.category !== null &&
                        Boolean(build.slots[currentStep.category]))) && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[13px] font-medium text-[var(--status-pass)]">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Обрано
                      </span>
                    )}
                  </div>

                  {/* Why it matters */}
                  <div>
                    <div className="text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                      Чому це важливо
                    </div>
                    <p className="mt-1 text-[15px] leading-relaxed text-[var(--text-primary)]">
                      {currentStep.why}
                    </p>
                  </div>

                  {/* What to check */}
                  {currentStep.whatToCheck.length > 0 && (
                    <div>
                      <div className="text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        Що перевірити
                      </div>
                      <ul className="mt-1 list-disc space-y-1 pl-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                        {currentStep.whatToCheck.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Guarding compatibility rules (live Java validation status) */}
                  {currentStep.ruleIds.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <div className="text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        Правила сумісності Java Core
                      </div>
                      <div className="flex flex-col gap-1">
                        {currentStep.ruleIds.map((ruleId) => {
                          const matched = validation?.issues.find((iss) => iss.ruleId === ruleId);
                          const sevStyle = matched
                            ? SEVERITY_STYLE[matched.severity]
                            : SEVERITY_STYLE.UNKNOWN;
                          return (
                            <div
                              key={ruleId}
                              className="flex items-start justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[14px]"
                            >
                              <div className="min-w-0">
                                <span className="font-mono text-[13px] text-[var(--text-muted)]">
                                  {ruleId}
                                </span>
                                {matched && (
                                  <p className="mt-0.5 text-[14px] leading-snug text-[var(--text-secondary)]">
                                    {matched.titleUk}
                                  </p>
                                )}
                              </div>
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[12px] font-medium ${sevStyle.bgClass}`}
                                style={{ color: sevStyle.colorVar }}
                              >
                                <StatusIndicatorIcon
                                  status={matched ? matched.severity : 'UNKNOWN'}
                                  className="h-3 w-3 shrink-0"
                                />
                                <span>{matched ? sevStyle.label : 'Очікує'}</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Category candidate selector */}
                  {currentStep.category && (
                    <div className="flex flex-col gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                          Кандидати · {CATEGORY_META[currentStep.category].labelUk}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (currentStep.category) {
                              updateFilters({ category: currentStep.category });
                              setLayout('workspace');
                            }
                          }}
                          className="text-[14px] text-[var(--accent)] underline-offset-2 hover:underline"
                        >
                          Відкрити в таблиці →
                        </button>
                      </div>

                      {stepCandidates.length > 0 && !compatIds && (
                        <p role="status" className="text-[14px] text-[var(--status-unknown)]">
                          Сумісність кандидатів ще не перевірена Java Core.
                        </p>
                      )}
                      {hiddenCandidates > 0 && (
                        <p className="text-[14px] text-[var(--text-muted)]">
                          Приховано з конфліктом: {hiddenCandidates}. Усі варіанти — у таблиці.
                        </p>
                      )}

                      {offeredCandidates.length === 0 ? (
                        <p className="text-[14px] text-[var(--text-muted)]">
                          {stepCandidates.length === 0
                            ? 'У каталозі немає компонентів цієї категорії.'
                            : 'Java Core не знайшла кандидатів без конфлікту з поточною збіркою.'}
                        </p>
                      ) : (
                        <div className="flex flex-col gap-1.5">
                          {offeredCandidates.slice(0, 4).map(({ item, ranked }) => {
                            const selected = build.slots[item.category] === item.id;
                            const conflicting = compatIds !== null && !compatIds.has(item.id);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  selectComponent(item.category, item.id);
                                  focusSlotIn3D(item.category);
                                }}
                                className={`forge-interactive flex items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2.5 text-left ${
                                  selected
                                    ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                                    {item.name}
                                  </div>
                                  <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[13px] text-[var(--text-muted)]">
                                    <span>{item.manufacturer ?? item.brand}</span>
                                    {ranked && (
                                      <span className="text-[var(--accent)]">· рекомендовано</span>
                                    )}
                                  </div>
                                </div>
                                <span className="shrink-0 font-mono text-[14px] text-[var(--text-secondary)]">
                                  {selected ? (conflicting ? 'Обрано · конфлікт' : '✓ Обрано') : 'Обрати'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Final review & save step */}
                  {currentStep.category === null &&
                    (currentStep.id === 'review' || stepIndex === activeGuide.steps.length - 1) && (
                      <div className="flex flex-col gap-2.5 border-t border-[var(--border-subtle)] pt-3">
                        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-[15px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-[var(--text-primary)]">
                              Готовність збірки
                            </span>
                            <span className="font-mono text-[14px] text-[var(--accent)]">
                              {CATEGORY_ORDER.filter((c) => Boolean(build.slots[c])).length}/8 слотів
                            </span>
                          </div>
                          {validation && (
                            <div className="mt-1.5 text-[14px] text-[var(--text-secondary)]">
                              Статус Java Core:{' '}
                              <strong
                                style={{
                                  color: validation.verifiedCompatible
                                    ? 'var(--status-pass)'
                                    : validation.overallStatus === 'PASS'
                                      ? 'var(--status-warning)'
                                      : SEVERITY_STYLE[validation.overallStatus].colorVar,
                                }}
                              >
                                {validation.verifiedCompatible
                                  ? 'Підтверджено сумісно (PASS)'
                                  : validation.overallStatus === 'PASS' && !validation.complete
                                    ? 'Часткова збірка (без конфліктів серед обраних)'
                                    : validation.overallStatus === 'PASS' &&
                                        validation.unverifiedComponentIds.length > 0
                                      ? 'Без конфліктів за неперевіреними даними'
                                      : SEVERITY_STYLE[validation.overallStatus].label}
                              </strong>
                              {!validation.complete && validation.missingCategories.length > 0 && (
                                <p className="mt-1 text-[var(--status-unknown)]">
                                  Не вистачає:{' '}
                                  {validation.missingCategories
                                    .map((c) => CATEGORY_META[c].labelUk)
                                    .join(', ')}
                                </p>
                              )}
                              {validation.unverifiedComponentIds.length > 0 && (
                                <p className="mt-1 text-[var(--status-warning)]">
                                  Частина специфікацій неперевірена ({validation.unverifiedComponentIds.length} поз.) — не вважається гарантовано сумісною.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={handleSaveBuildJson}
                          className="forge-btn forge-btn-accent justify-center"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Зберегти готову збірку (JSON)</span>
                        </button>
                      </div>
                    )}

                  {/* Glossary chips linked from this step */}
                  {currentStep.glossaryIds.length > 0 && (
                    <div className="flex flex-col gap-1.5 border-t border-[var(--border-subtle)] pt-2.5">
                      <span className="text-[13px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        Терміни цього кроку
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {currentStep.glossaryIds.map((gid) => {
                          const entry = allGlossaryById.get(gid);
                          return (
                            <button
                              key={gid}
                              type="button"
                              onClick={() => void handleOpenGlossaryTerm(gid)}
                              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-[14px] text-[var(--accent)] transition-colors hover:border-[var(--accent-border)]"
                              title={entry?.shortText ?? `Відкрити термін «${gid}» у глосарії`}
                            >
                              <BookOpen className="h-2.5 w-2.5" />
                              <span>{entry?.term ?? gid}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Step prev / next controls */}
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                    <button
                      type="button"
                      disabled={stepIndex <= 0}
                      onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                      className="forge-btn disabled:opacity-45"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Назад</span>
                    </button>
                    <button
                      type="button"
                      disabled={stepIndex >= activeGuide.steps.length - 1}
                      onClick={() =>
                        setStepIndex((i) => Math.min(activeGuide.steps.length - 1, i + 1))
                      }
                      className="forge-btn forge-btn-accent disabled:opacity-45"
                    >
                      <span>Далі</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <p className="py-6 text-center text-[15px] text-[var(--text-muted)]">
                Офлайн-гіди відсутні.
              </p>
            )}
          </div>
        )}

        {/* TAB 3: SEARCHABLE GLOSSARY FROM JAVA /api/v1/glossary API */}
        {tab === 'glossary' && (
          <div key="tab-glossary" className="forge-tab-enter flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="search"
                aria-label="Пошук у глосарії термінів"
                maxLength={100}
                value={glossaryQuery}
                onChange={(e) => {
                  cancelPendingTermFetch();
                  setGlossaryQuery(e.target.value);
                  setPinnedTerm(null);
                  setPinnedTermErrorUk(null);
                  setHighlightedTermId(null);
                }}
                placeholder="Пошук терміна (напр. сокет, BIOS, DDR5, TDP)…"
                className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pr-8 pl-9 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)]"
              />
              {glossaryQuery && (
                <button
                  type="button"
                  aria-label="Очистити пошук у глосарії"
                  onClick={() => {
                    cancelPendingTermFetch();
                    setGlossaryQuery('');
                    setPinnedTerm(null);
                    setPinnedTermErrorUk(null);
                    setHighlightedTermId(null);
                  }}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {pinnedTermErrorUk && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-red-500/35 bg-red-500/10 p-2.5 text-[14px] text-red-200"
              >
                <span>{pinnedTermErrorUk}</span>
                <button
                  type="button"
                  onClick={() => setPinnedTermErrorUk(null)}
                  className="text-[14px] underline"
                >
                  Закрити
                </button>
              </div>
            )}

            {pinnedTerm && (
              <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-mono text-[15px] font-semibold text-[var(--accent)]">
                    {pinnedTerm.term}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      cancelPendingTermFetch();
                      setPinnedTerm(null);
                      setPinnedTermErrorUk(null);
                      setHighlightedTermId(null);
                    }}
                    className="text-[14px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Сховати
                  </button>
                </div>
                <div className="mt-1 text-[15px] font-medium text-[var(--text-primary)]">
                  {pinnedTerm.shortText}
                </div>
                <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                  {pinnedTerm.detail}
                </p>
                {pinnedTerm.related.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {pinnedTerm.related.map((relId) => (
                      <button
                        key={relId}
                        type="button"
                        onClick={() => void handleOpenGlossaryTerm(relId)}
                        className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[13px] text-[var(--accent)] hover:border-[var(--accent-border)]"
                      >
                        {allGlossaryById.get(relId)?.term ?? relId}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {glossaryErrorUk ? (
              <div
                role="alert"
                className="forge-surface flex flex-col gap-2.5 border-red-500/35 bg-red-500/10 p-3.5 text-[15px]"
              >
                <div className="flex items-center gap-2 font-semibold text-[var(--status-conflict)]">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>Глосарій недоступний</span>
                </div>
                <p className="text-[15px] text-[var(--text-secondary)]">{glossaryErrorUk}</p>
                <div>
                  <button
                    type="button"
                    onClick={() => setGlossaryReloadNonce((n) => n + 1)}
                    className="forge-btn"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Повторити завантаження</span>
                  </button>
                </div>
              </div>
            ) : glossaryLoading && glossaryItems.length === 0 ? (
              <div role="status" className="flex flex-col gap-3">
                <span className="text-[14px] text-[var(--text-secondary)]">
                  Завантаження глосарію із Java Core…
                </span>
                <div className="forge-skeleton h-24 w-full" aria-hidden="true" />
                <div className="forge-skeleton h-24 w-full" aria-hidden="true" />
                <div className="forge-skeleton h-24 w-full" aria-hidden="true" />
              </div>
            ) : glossaryItems.length === 0 ? (
              <div className="forge-surface flex flex-col items-center gap-2 px-4 py-8 text-center">
                <BookOpen className="h-5 w-5 text-[var(--text-muted)]" aria-hidden="true" />
                <div className="text-[15px] font-medium text-[var(--text-primary)]">
                  За запитом «{glossaryQuery}» термінів не знайдено.
                </div>
                <p className="text-[14px] text-[var(--text-muted)]">
                  Спробуйте інший термін або очистіть пошуковий рядок.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2.5">
                {glossaryItems.map((item) => {
                  const isHighlighted = highlightedTermId === item.id;
                  return (
                    <div
                      key={item.id}
                      className={`forge-surface p-3 transition-colors ${
                        isHighlighted ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="font-mono text-[15px] font-semibold text-[var(--accent)]">
                          {item.term}
                        </div>
                        {item.aliases.length > 0 && (
                          <div className="font-mono text-[13px] text-[var(--text-muted)]">
                            {item.aliases.join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="mt-1 text-[15px] font-medium text-[var(--text-primary)]">
                        {item.shortText}
                      </div>
                      <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                        {item.detail}
                      </p>
                      {item.related.length > 0 && (
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          <span className="text-[13px] text-[var(--text-muted)]">Пов’язані:</span>
                          {item.related.map((relId) => (
                            <button
                              key={relId}
                              type="button"
                              onClick={() => void handleOpenGlossaryTerm(relId)}
                              className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[13px] text-[var(--accent)] hover:border-[var(--accent-border)]"
                            >
                              {allGlossaryById.get(relId)?.term ?? relId}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
