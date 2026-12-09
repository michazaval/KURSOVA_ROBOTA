import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Expand,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Info,
  Layers2,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory } from '../types/domain';
import type { CameraPreset } from '../types/ui';
import { useForge } from '../store/useForgeStore';
import { useTelemetryValue } from '../store/TelemetryContext';
import { formatObservedAt, formatUah, getComponentById } from '../data/buildSchema';
import {
  formatIsoDateShortUk,
  isPriceOlderThan30Days,
  MAX_PRICE_UAH,
} from '../data/localPrices';
import { resolveEffectiveComponentPrice } from '../data/budget';
import { STUDIO_NO_PRICES_HINT_UK } from '../data/emptyStateMessages';
import { openSafeExternalUrl } from '../data/apiClient';
import { CategoryIcon } from './Icons';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { UpgradePanel } from './UpgradePanel';

const ForgeViewport3D = lazy(() => import('../scene/ForgeViewport3D'));

const CAMERA_OPTIONS: Array<{ id: CameraPreset; labelUk: string }> = [
  { id: 'hero', labelUk: 'Ізометрія' },
  { id: 'front', labelUk: 'Фронт' },
  { id: 'interior', labelUk: 'Всередині' },
  { id: 'gpu', labelUk: 'GPU' },
  { id: 'cpu', labelUk: 'CPU' },
];

/** Isolated subscriber so 500ms telemetry updates NEVER re-render StudioView or WorkspaceView */
const StudioTelemetryHud: React.FC = () => {
  const telemetry = useTelemetryValue();
  if (!telemetry) return null;
  return (
    <div className="forge-panel pointer-events-none absolute bottom-16 left-[272px] z-20 hidden px-3 py-2 font-mono text-[13px] leading-relaxed text-[var(--text-secondary)] xl:left-[308px] lg:block">
      <div className="flex items-center gap-3">
        <span className="font-semibold text-[var(--text-primary)]">{telemetry.fps} FPS</span>
        <span>{telemetry.frameTimeMs} ms</span>
        <span>p95 {telemetry.p95FrameTimeMs} ms</span>
      </div>
      <div className="mt-0.5 flex items-center gap-3 text-[var(--text-muted)]">
        <span>{telemetry.drawCalls} draws</span>
        <span>{telemetry.triangles.toLocaleString('uk-UA')} tris</span>
        <span>
          {telemetry.width}×{telemetry.height} @{telemetry.dpr}x
        </span>
      </div>
      <div className="mt-0.5 max-w-[260px] truncate text-[12px] text-[var(--text-muted)]">
        {telemetry.gpuRenderer}
      </div>
    </div>
  );
};


const PRICE_SOURCE_LABEL: Record<string, string> = {
  LOCAL: 'файл цін',
  MANUAL: 'вручну',
  LIVE: 'онлайн',
  STALE: 'застаріла',
};

export const StudioView: React.FC = () => {
  const {
    build,
    catalog,
    validation,
    localPrices,
    selectedComponentPrices,
    budgetEvaluation,
    selectedSlot,
    focusSlotIn3D,
    selectComponent,
    setManualPrice,
    renameBuild,
    commitBuildName,
    sceneControls,
    updateSceneControls,
    studioInspectorOpen,
    setStudioInspectorOpen,
    studioInspectorTab,
    setStudioInspectorTab,
    setLayout,
    experience,
    showToast,
  } = useForge();

  const slotCandidates = useMemo(
    () => catalog.filter((c) => c.category === selectedSlot),
    [catalog, selectedSlot],
  );

  const slotSeverityMap = useMemo(() => {
    const map = new Map<ComponentCategory, 'CONFLICT' | 'WARNING' | 'UNKNOWN' | 'PASS'>();
    for (const issue of validation?.issues ?? []) {
      for (const slot of issue.affectedSlots) {
        const cur = map.get(slot);
        if (issue.severity === 'CONFLICT') map.set(slot, 'CONFLICT');
        else if (issue.severity === 'UNKNOWN' && cur !== 'CONFLICT') map.set(slot, 'UNKNOWN');
        else if (issue.severity === 'WARNING' && cur !== 'CONFLICT' && cur !== 'UNKNOWN')
          map.set(slot, 'WARNING');
        else if (issue.severity === 'PASS' && !cur) map.set(slot, 'PASS');
      }
    }
    return map;
  }, [validation]);

  const currentComponent = getComponentById(catalog, build.slots[selectedSlot]);
  const currentComponentPrices = useMemo(
    () =>
      currentComponent
        ? selectedComponentPrices.filter((row) => row.componentId === currentComponent.id)
        : [],
    [currentComponent, selectedComponentPrices],
  );
  const currentPrice = currentComponent
    ? resolveEffectiveComponentPrice(currentComponent, build.manualPrices, localPrices)
    : null;
  const savedManualPrice = currentComponent
    ? build.manualPrices[currentComponent.id]?.priceUah
    : undefined;
  const [manualDraft, setManualDraft] = useState<string>(() =>
    savedManualPrice !== undefined ? String(savedManualPrice) : '',
  );
  useEffect(() => {
    setManualDraft(savedManualPrice !== undefined ? String(savedManualPrice) : '');
  }, [currentComponent?.id, savedManualPrice]);
  const filledSlotCount = CATEGORY_ORDER.filter((c) => build.slots[c]).length;
  const nextEmptySlot = CATEGORY_ORDER.find((c) => !build.slots[c] && c !== selectedSlot) ?? null;

  const handleOpenOfferUrl = async (url: string) => {
    const res = await openSafeExternalUrl(url);
    if (!res.ok) {
      showToast('Небезпечне або некоректне посилання відхилено.');
    }
  };

  return (
    <main className="relative flex-1 overflow-hidden">
      {/* Full-bleed 3D Stage — spotless obsidian canvas with zero overlaid tech badges */}
      <div className="absolute inset-0">
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center text-[15px] text-[var(--text-muted)]">
              Ініціалізація 3D-сцени…
            </div>
          }
        >
          <ForgeViewport3D
            onSlotPicked={(slot) => {
              focusSlotIn3D(slot);
              setStudioInspectorOpen(true);
              setStudioInspectorTab('swap');
            }}
          />
        </Suspense>
      </div>

      {/* Left Architectural Build Rail */}
      <aside
        aria-label="Склад збірки ПК"
        className="forge-panel forge-enter absolute top-4 bottom-16 left-4 z-20 flex w-[300px] flex-col overflow-hidden xl:bottom-4 xl:w-[332px]"
      >
        <div className="border-b border-[var(--border-subtle)] px-4 py-4">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium tracking-[0.14em] uppercase text-[var(--text-muted)]">
              Конфігурація
            </span>
            <span className="font-mono text-[14px] font-medium text-[var(--accent)]">
              {filledSlotCount}/8
            </span>
          </div>

          <input
            type="text"
            aria-label="Назва збірки"
            value={build.name}
            onChange={(e) => renameBuild(e.target.value)}
            onBlur={commitBuildName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitBuildName();
                e.currentTarget.blur();
              }
            }}
            className="mt-1.5 w-full truncate rounded-[8px] border border-transparent bg-transparent text-[17px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] transition-colors hover:border-[var(--border-subtle)] focus:border-[var(--accent-border)] focus:bg-[var(--bg-canvas)] focus:px-2"
          />

          <div className="mt-2.5 flex items-baseline justify-between gap-2">
            <div>
              <span className="font-mono text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                {budgetEvaluation.pricesAvailable && budgetEvaluation.knownTotalUah > 0
                  ? formatUah(budgetEvaluation.knownTotalUah)
                  : 'Ціна невідома'}
              </span>
              {budgetEvaluation.pricesAvailable && budgetEvaluation.knownTotalUah > 0 && (
                <div className="mt-0.5 font-mono text-[12.5px] text-[var(--text-muted)]">
                  {budgetEvaluation.weakestSource === 'LOCAL'
                    ? `ціна станом на ${formatIsoDateShortUk(budgetEvaluation.oldestObservedAt)}`
                    : budgetEvaluation.weakestSource === 'MANUAL'
                      ? `ручні ціни від ${formatIsoDateShortUk(budgetEvaluation.earliestManualEnteredAt)}`
                      : (budgetEvaluation.weakestSource ?? 'UNKNOWN')}
                  {budgetEvaluation.unpricedLineCount > 0
                    ? ` · +${budgetEvaluation.unpricedLineCount} без ціни`
                    : ''}
                </div>
              )}
              {budgetEvaluation.hasAgedLocalPrices && (
                <div className="mt-0.5 font-mono text-[12.5px] text-[var(--status-warning)]">
                  може бути неактуальною (&gt;30 дн.)
                </div>
              )}
              {filledSlotCount > 0 && !budgetEvaluation.pricesAvailable && (
                <div className="mt-1 text-[13px] leading-snug text-[var(--text-muted)]">
                  {STUDIO_NO_PRICES_HINT_UK}
                </div>
              )}
            </div>
            <span className="font-mono text-[13px] text-[var(--text-muted)]">
              {validation && validation.estimatedPowerW !== null
                ? `~${validation.estimatedPowerW} Вт`
                : '— Вт'}
            </span>
          </div>

          {budgetEvaluation.fitStatus !== 'NO_BUDGET' && (
            <div className="mt-2 rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[13px] leading-snug">
              <span
                className={
                  budgetEvaluation.fitStatus === 'FITS'
                    ? 'text-[var(--status-pass)]'
                    : budgetEvaluation.fitStatus === 'OVER'
                      ? 'text-[var(--status-conflict)]'
                      : 'text-[var(--status-unknown)]'
                }
              >
                {budgetEvaluation.qualifierUk}
              </span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-2.5">
          <div className="flex flex-col gap-1">
            {CATEGORY_ORDER.map((cat) => {
              const comp = getComponentById(catalog, build.slots[cat]);
              const catQty = build.entries
                .filter((e) => e.category === cat)
                .reduce((sum, e) => sum + e.quantity, 0);
              const isSelected = selectedSlot === cat;
              const sev = slotSeverityMap.get(cat);
              const dotColor = !validation || !sev
                ? 'var(--status-na)'
                : sev === 'CONFLICT'
                  ? 'var(--status-conflict)'
                  : sev === 'UNKNOWN'
                    ? 'var(--status-unknown)'
                    : sev === 'WARNING'
                      ? 'var(--status-warning)'
                      : 'var(--status-pass)';

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    focusSlotIn3D(cat);
                    setStudioInspectorOpen(true);
                  }}
                  className={`group flex w-full items-center justify-between gap-2.5 rounded-[var(--radius-control)] border px-2.5 py-2 text-left transition-all ${
                    isSelected
                      ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]'
                      : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border transition-colors ${
                        isSelected
                          ? 'border-[var(--accent-border)] bg-[var(--bg-canvas)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <CategoryIcon category={cat} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]">
                          {CATEGORY_META[cat].labelUk}
                        </span>
                        {catQty > 1 && (
                          <span className="rounded-[5px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1 font-mono text-[12px] text-[var(--accent)]">
                            ×{catQty}
                          </span>
                        )}
                        {comp ? (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                            title={validation ? (sev ?? 'N/A') : 'Очікування Java Core'}
                          />
                        ) : build.slots[cat] ? (
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: 'var(--status-warning)' }}
                            title="ID відсутній у поточному каталозі"
                          />
                        ) : null}
                      </div>
                      <div className="mt-0.5 line-clamp-2 text-[15.5px] font-medium tracking-[-0.005em] text-[var(--text-primary)]">
                        {comp ? comp.name : build.slots[cat] ? `ID: ${build.slots[cat]}` : 'Не обрано'}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                      isSelected
                        ? 'translate-x-0.5 text-[var(--accent)]'
                        : 'text-[var(--text-muted)] opacity-40 group-hover:opacity-90'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] p-3">
          <button
            type="button"
            onClick={() => setLayout('workspace')}
            className="forge-btn w-full justify-between py-2"
          >
            <span>Каталог і порівняння</span>
            <Expand className="h-3.5 w-3.5 text-[var(--accent)]" />
          </button>
        </div>
      </aside>

      {/* Bottom Floating Stage Controls Capsule (PRD v1.2 — zero airflow toggle) */}
      <div className="forge-panel absolute bottom-4 left-1/2 z-30 flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto whitespace-nowrap px-2.5 py-1.5">
        <div className="flex shrink-0 items-center gap-0.5 border-r border-[var(--border-subtle)] pr-2">
          {CAMERA_OPTIONS.map((cam) => {
            const active = sceneControls.cameraPreset === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => updateSceneControls({ cameraPreset: cam.id })}
                aria-pressed={active}
                className={`shrink-0 whitespace-nowrap rounded-[8px] px-2.5 py-1 text-[14px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {cam.labelUk}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => updateSceneControls({ glassRemoved: !sceneControls.glassRemoved })}
          aria-label="Зняти або встановити бокове загартоване скло"
          aria-pressed={sceneControls.glassRemoved}
          className={`forge-btn !py-1 ${sceneControls.glassRemoved ? 'forge-btn-accent' : ''}`}
          title="Зняти / встановити бокове загартоване скло"
        >
          {sceneControls.glassRemoved ? (
            <EyeOff className="h-3.5 w-3.5" />
          ) : (
            <Eye className="h-3.5 w-3.5" />
          )}
          <span className="hidden xl:inline">Скло</span>
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ exploded: !sceneControls.exploded })}
          aria-label="Перемкнути режим розбору 3D (Exploded View)"
          aria-pressed={sceneControls.exploded}
          className={`forge-btn !py-1 ${sceneControls.exploded ? 'forge-btn-accent' : ''}`}
          title="Режим розбору (Exploded View)"
        >
          <Layers2 className="h-3.5 w-3.5" />
          <span>Розбір</span>
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ accentLighting: !sceneControls.accentLighting })}
          aria-label="Перемкнути внутрішню підсвітку"
          aria-pressed={sceneControls.accentLighting}
          className={`forge-btn !px-2 !py-1 ${sceneControls.accentLighting ? 'forge-btn-accent' : ''}`}
          title="Стримана внутрішня підсвітка"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">Підсвітка</span>
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ showTelemetry: !sceneControls.showTelemetry })}
          aria-label="Показати телеметрію продуктивності 3D"
          aria-pressed={sceneControls.showTelemetry}
          className={`forge-btn !px-2 !py-1 ${sceneControls.showTelemetry ? 'forge-btn-accent' : ''}`}
          title="Телеметрія кадрів 3D-рендерингу"
        >
          <Gauge className="h-3.5 w-3.5" />
          <span className="hidden 2xl:inline">FPS</span>
        </button>
      </div>

      {sceneControls.showTelemetry && <StudioTelemetryHud />}

      {/* Right Contextual Inspector Drawer */}
      {!studioInspectorOpen ? (
        <button
          type="button"
          onClick={() => setStudioInspectorOpen(true)}
          aria-label="Відкрити інспектор компонента"
          className="forge-panel absolute top-4 right-4 z-20 flex items-center gap-2 px-3.5 py-2 text-[15px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)]"
        >
          <PanelRightOpen className="h-4 w-4 text-[var(--accent)]" />
          <span>Інспектор</span>
        </button>
      ) : (
        <aside
          aria-label="Інспектор компонента та діагностика"
          className="forge-panel forge-enter absolute top-4 right-4 bottom-16 z-20 flex w-[332px] flex-col overflow-hidden xl:bottom-4 xl:w-[376px]"
        >
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1 border-b border-[var(--border-subtle)] px-3 py-3">
            <div className="flex min-w-0 items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => setStudioInspectorTab('swap')}
                aria-label={CATEGORY_META[selectedSlot].labelUk}
                title={CATEGORY_META[selectedSlot].labelUk}
                className={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap rounded-[8px] px-1.5 py-1 text-[15px] font-medium transition-colors ${
                  studioInspectorTab === 'swap'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="xl:hidden">{CATEGORY_META[selectedSlot].shortUk}</span>
                <span className="hidden xl:inline">{CATEGORY_META[selectedSlot].labelUk}</span>
              </button>
              <button
                type="button"
                onClick={() => setStudioInspectorTab('diagnostics')}
                className={`flex shrink-0 items-center gap-1.5 rounded-[8px] px-2 py-1 text-[15px] font-medium transition-colors ${
                  studioInspectorTab === 'diagnostics'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>Діагностика</span>
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor: !validation
                      ? 'var(--status-na)'
                      : validation.overallStatus === 'CONFLICT'
                        ? 'var(--status-conflict)'
                        : validation.overallStatus === 'UNKNOWN'
                          ? 'var(--status-unknown)'
                          : validation.overallStatus === 'WARNING'
                            ? 'var(--status-warning)'
                            : validation.overallStatus === 'NOT_APPLICABLE'
                              ? 'var(--status-na)'
                              : 'var(--status-pass)',
                  }}
                />
              </button>
              <button
                type="button"
                onClick={() => setStudioInspectorTab('upgrades')}
                className={`shrink-0 rounded-[8px] px-2 py-1 text-[15px] font-medium transition-colors ${
                  studioInspectorTab === 'upgrades'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Апгрейд
              </button>
            </div>
            <button
              type="button"
              onClick={() => setStudioInspectorOpen(false)}
              aria-label="Згорнути інспектор"
              className="rounded-[8px] p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              title="Згорнути інспектор"
            >
              <PanelRightClose className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {studioInspectorTab === 'swap' ? (
              <div className="flex flex-col gap-3.5">
                {experience === 'beginner' && (
                  <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3 text-[14.5px] leading-relaxed text-[var(--text-primary)]">
                    <div className="text-[13px] font-medium tracking-[0.1em] uppercase text-[var(--accent)]">
                      Підказка новачку
                    </div>
                    <p className="mt-1">{CATEGORY_META[selectedSlot].descriptionUk}</p>
                  </div>
                )}

                {currentComponent && currentPrice ? (
                  <div className="forge-surface p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-medium tracking-[0.1em] uppercase text-[var(--accent)]">
                        Обраний компонент
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-[6px] px-1.5 py-0.5 font-mono text-[12.5px] ${
                            currentPrice.source === 'STALE'
                              ? 'bg-amber-500/15 text-[var(--status-warning)]'
                              : currentPrice.source === 'LIVE'
                                ? 'bg-emerald-500/15 text-[var(--status-pass)]'
                                : currentPrice.source === 'MANUAL' ||
                                    currentPrice.source === 'LOCAL'
                                  ? 'bg-[var(--accent-muted)] text-[var(--accent)]'
                                  : 'bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                          }`}
                        >
                          {PRICE_SOURCE_LABEL[currentPrice.source] ?? currentPrice.source}
                        </span>
                        <button
                          type="button"
                          onClick={() => selectComponent(selectedSlot, null)}
                          aria-label={`Очистити слот ${CATEGORY_META[selectedSlot].labelUk}`}
                          title="Прибрати компонент зі слота"
                          className="rounded-[6px] p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--status-conflict)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="mt-1.5 text-[17px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                      {currentComponent.name}
                    </div>
                    <p className="mt-1 text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
                      {currentComponent.summaryUk}
                    </p>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <div>
                        <span className="font-mono text-[17px] font-semibold text-[var(--text-primary)]">
                          {formatUah(currentPrice.unitPriceUah)}
                        </span>
                        <div className="mt-0.5 font-mono text-[13px] text-[var(--text-muted)]">
                          {currentPrice.source === 'MANUAL'
                            ? `Вручну (FR09) · ${formatObservedAt(currentPrice.timestamp)}`
                            : currentPrice.source === 'LOCAL'
                              ? `${currentPrice.seller ?? 'Локальний файл'} · ціна станом на ${formatIsoDateShortUk(currentPrice.timestamp)}`
                              : currentPrice.source === 'UNKNOWN'
                                ? 'Немає ціни (імпортуйте CSV або введіть вручну)'
                                : `${currentPrice.seller ?? 'Ринок'} · ${formatObservedAt(currentPrice.timestamp)}`}
                        </div>
                        {currentPrice.isAgedOver30Days && (
                          <div className="mt-0.5 font-mono text-[13px] text-[var(--status-warning)]">
                            може бути неактуальною
                          </div>
                        )}
                        {currentPrice.source === 'LIVE' && currentPrice.availabilityNoteUk && (
                          <div className="font-mono text-[13px] text-[var(--text-secondary)]">
                            {currentPrice.availabilityNoteUk}
                          </div>
                        )}
                      </div>
                      {currentPrice.productUrl && (
                        <button
                          type="button"
                          onClick={() => void handleOpenOfferUrl(currentPrice.productUrl!)}
                          className="forge-btn !py-1.5"
                        >
                          <span>Магазин</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    {/* Inline FR09 Manual Price Override inside Studio Inspector (#26) */}
                    <div className="mt-3 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <label
                        htmlFor="forge-studio-manual-price"
                        className="shrink-0 text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]"
                      >
                        Ручна ціна (₴)
                      </label>
                      <input
                        id="forge-studio-manual-price"
                        type="text"
                        inputMode="decimal"
                        aria-label={`Ручна ціна для ${currentComponent.name}`}
                        placeholder="Ввести ₴"
                        value={manualDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setManualDraft(raw);
                          const trimmed = raw.trim().replace(',', '.');
                          if (trimmed === '') {
                            setManualPrice(currentComponent.id, null);
                            return;
                          }
                          if (/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
                            const num = Number(trimmed);
                            if (Number.isFinite(num) && num > 0 && num <= MAX_PRICE_UAH) {
                              setManualPrice(currentComponent.id, num);
                            }
                          }
                        }}
                        onBlur={() => {
                          const trimmed = manualDraft.trim().replace(',', '.');
                          if (trimmed === '') {
                            setManualPrice(currentComponent.id, null);
                            setManualDraft('');
                            return;
                          }
                          if (/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
                            const num = Number(trimmed);
                            if (Number.isFinite(num) && num > 0 && num <= MAX_PRICE_UAH) {
                              setManualPrice(currentComponent.id, num);
                              setManualDraft(String(Math.round(num * 100) / 100));
                              return;
                            }
                          }
                          setManualDraft(
                            savedManualPrice !== undefined ? String(savedManualPrice) : '',
                          );
                        }}
                        className="min-w-0 flex-1 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[14px] text-[var(--text-primary)]"
                      />
                      {savedManualPrice !== undefined && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualPrice(currentComponent.id, null);
                            setManualDraft('');
                          }}
                          aria-label={`Скинути ручну ціну для ${currentComponent.name}`}
                          title="Скинути ручну ціну"
                          className="rounded-[6px] p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Per-component seller breakdown from Java GET /api/v1/prices/{componentId} (#26 / FR10) */}
                    {currentComponentPrices.length > 0 && (
                      <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
                        <div className="flex items-center justify-between text-[12.5px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                          <span>Продавці (локальний файл)</span>
                          <span className="font-mono">{currentComponentPrices.length}</span>
                        </div>
                        <div className="mt-1.5 flex flex-col gap-1.5">
                          {currentComponentPrices.map((row) => {
                            const aged = isPriceOlderThan30Days(row.observedAt);
                            return (
                              <div
                                key={`${row.seller}-${row.observedAt}-${row.priceUah}`}
                                className="flex items-center justify-between gap-2 rounded-[7px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
                              >
                                <div className="min-w-0">
                                  <div className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                                    {row.seller}
                                  </div>
                                  <div className="font-mono text-[12.5px] text-[var(--text-muted)]">
                                    ціна станом на {formatIsoDateShortUk(row.observedAt)}
                                    {aged ? ' · може бути неактуальною' : ''}
                                  </div>
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <span className="font-mono text-[14.5px] font-semibold text-[var(--text-primary)]">
                                    {formatUah(row.priceUah)}
                                  </span>
                                  {row.url && (
                                    <button
                                      type="button"
                                      onClick={() => void handleOpenOfferUrl(row.url!)}
                                      aria-label={`Відкрити пропозицію ${row.seller}`}
                                      className="rounded-[6px] p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--accent)]"
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : build.slots[selectedSlot] ? (
                  <div className="forge-surface flex items-center justify-between gap-2 p-3.5 text-[15px] text-[var(--text-secondary)]">
                    <div className="min-w-0">
                      <div className="font-medium text-[var(--status-warning)]">
                        Незнайдений у каталозі компонент
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[14px] text-[var(--text-muted)]">
                        ID: {build.slots[selectedSlot]}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectComponent(selectedSlot, null)}
                      aria-label={`Очистити слот ${CATEGORY_META[selectedSlot].labelUk}`}
                      title="Прибрати компонент зі слота"
                      className="rounded-[6px] p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--status-conflict)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="forge-surface p-3.5 text-[15px] text-[var(--text-secondary)]">
                    Слот «{CATEGORY_META[selectedSlot].labelUk}» порожній. Оберіть модель нижче.
                  </div>
                )}

                <div className="flex items-center justify-between pt-0.5">
                  <span className="text-[13px] font-medium tracking-[0.12em] uppercase text-[var(--text-muted)]">
                    Моделі в категорії ({slotCandidates.length})
                  </span>
                  <span className="text-[13.5px] text-[var(--text-muted)]">Клік — заміна в 3D</span>
                </div>

                <div className="flex flex-col gap-2">
                  {slotCandidates.map((item) => {
                    const active = build.slots[selectedSlot] === item.id;
                    const effPrice = resolveEffectiveComponentPrice(
                      item,
                      build.manualPrices,
                      localPrices,
                    );
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectComponent(selectedSlot, item.id)}
                        className={`flex flex-col gap-2 rounded-[var(--radius-control)] border p-3.5 text-left transition-all ${
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0">
                            <div className="text-[16px] font-semibold tracking-[-0.005em] text-[var(--text-primary)]">
                              {item.name}
                            </div>
                            <div className="mt-0.5 text-[14px] text-[var(--text-secondary)]">
                              {item.tierUk}
                            </div>
                          </div>
                          {active && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--bg-canvas)]">
                              <Check className="h-3 w-3" strokeWidth={2.5} />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 font-mono text-[14px]">
                          <span className="truncate text-[var(--text-muted)]">
                            {[
                              item.specs.socket,
                              item.specs.storageInterface
                                ? item.specs.storageInterface.replace('_', ' ')
                                : null,
                              item.specs.capacityGb && item.category === 'STORAGE'
                                ? `${item.specs.capacityGb / 1000} ТБ`
                                : null,
                              item.specs.coolerType === 'AIO' || item.specs.coolerType === 'AIO_360'
                                ? `AIO ${item.specs.radiatorSizeMm ? `${item.specs.radiatorSizeMm} мм` : ''}`.trim()
                                : item.specs.coolerType === 'AIR'
                                  ? `Повітря${item.specs.coolerHeightMm ? ` ${item.specs.coolerHeightMm} мм` : ''}`
                                  : null,
                              item.specs.lengthMm ? `${item.specs.lengthMm} мм` : null,
                              item.specs.maxGpuLengthMm
                                ? `GPU ≤${item.specs.maxGpuLengthMm} мм`
                                : null,
                              item.specs.wattageW ? `${item.specs.wattageW} Вт` : null,
                              item.specs.tdpW ? `${item.specs.tdpW} Вт` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          <span className="shrink-0 text-right">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {effPrice.unitPriceUah !== null
                                ? formatUah(effPrice.unitPriceUah)
                                : '—'}
                            </span>
                            <span className="ml-1.5 text-[12.5px] text-[var(--text-muted)]">
                              {PRICE_SOURCE_LABEL[effPrice.source] ?? effPrice.source}
                            </span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-1 border-t border-[var(--border-subtle)] pt-3.5">
                  <DiagnosticsPanel compact />
                </div>
              </div>
            ) : studioInspectorTab === 'diagnostics' ? (
              <DiagnosticsPanel />
            ) : (
              <UpgradePanel />
            )}
          </div>

          {/* Guided next step (Design 1.0, #101): one obvious primary action */}
          {build.slots[selectedSlot] && (
            <div className="border-t border-[var(--border-subtle)] p-3">
              {nextEmptySlot ? (
                <button
                  type="button"
                  className="forge-btn forge-btn-accent w-full !min-h-[48px] !text-[16px]"
                  onClick={() => focusSlotIn3D(nextEmptySlot)}
                >
                  Далі: {CATEGORY_META[nextEmptySlot].labelUk}
                </button>
              ) : (
                <p className="text-center text-[15px] text-[var(--status-pass)]">
                  Усі компоненти обрано — перевірте вкладку «Діагностика»
                </p>
              )}
            </div>
          )}

          {/* Quiet FR07 Approximate-Geometry Note inside Inspector Footer */}
          <div
            title="3D-модель є орієнтовною візуалізацією габаритів та розташування вузлів (FR07), а не інженерним CAD-кресленням виробника."
            className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-[13.5px] text-[var(--text-muted)]"
          >
            <span className="flex items-center gap-1.5 truncate">
              <Info className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
              <span className="truncate">3D-геометрія орієнтовна</span>
            </span>
            <span className="shrink-0 font-mono text-[13px]">Alt+2</span>
          </div>
        </aside>
      )}
    </main>
  );
};
