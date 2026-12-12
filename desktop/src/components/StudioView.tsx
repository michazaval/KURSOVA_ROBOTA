import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronRight,
  Expand,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  HelpCircle,
  Info,
  Layers2,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Sparkles,
  Trash2,
  X,
  XCircle,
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
import { caseVisualProfile } from '../scene/modelSpec';
import { CategoryIcon } from './Icons';
import { DiagnosticsPanel, SEVERITY_STYLE, SeverityIcon } from './DiagnosticsPanel';
import { UpgradePanel } from './UpgradePanel';
import { STUDIO_OVERLAY_ROLE } from '../scene/studioMotion';

const ForgeViewport3D = lazy(() => import('../scene/ForgeViewport3D'));

const CAMERA_OPTIONS: Array<{ id: CameraPreset; labelUk: string }> = [
  { id: 'hero', labelUk: 'Ізометрія' },
  { id: 'front', labelUk: 'Фронт' },
  { id: 'interior', labelUk: 'Всередині' },
  { id: 'gpu', labelUk: 'GPU' },
  { id: 'cpu', labelUk: 'CPU' },
];

const INSPECTOR_TABS = ['swap', 'diagnostics', 'upgrades'] as const;
type InspectorTabId = (typeof INSPECTOR_TABS)[number];

const SLOT_ACCUSATIVE_UK: Record<ComponentCategory, string> = {
  CPU: 'процесор',
  MOTHERBOARD: 'материнську плату',
  GPU: 'відеокарту',
  MEMORY: 'оперативну памʼять',
  STORAGE: 'накопичувач',
  PSU: 'блок живлення',
  CASE: 'корпус',
  COOLER: 'охолодження',
};

/** Isolated subscriber so 500ms telemetry updates NEVER re-render StudioView or WorkspaceView */
const StudioTelemetryHud: React.FC = () => {
  const telemetry = useTelemetryValue();
  if (!telemetry) return null;
  return (
    <div className="forge-panel forge-enter pointer-events-none absolute bottom-16 left-[316px] z-20 hidden px-3 py-2 font-mono text-[13px] leading-relaxed text-[var(--text-secondary)] xl:left-[348px] lg:block">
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
  UNKNOWN: 'без ціни',
};

const STAGE_TOGGLE_ACTIVE_CLASS =
  '!border-[var(--accent-border)] !bg-[var(--accent-muted)] !text-[var(--accent)] hover:!bg-[rgba(245,165,36,0.22)]';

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

  const buildNameBeforeEditRef = useRef<string>(build.name);
  const tabRefs = useRef<Record<InspectorTabId, HTMLButtonElement | null>>({
    swap: null,
    diagnostics: null,
    upgrades: null,
  });
  const inspectorBodyRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (inspectorBodyRef.current) {
      inspectorBodyRef.current.scrollTop = 0;
    }
  }, [studioInspectorTab]);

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
  const activeCase = getComponentById(catalog, build.slots.CASE);
  const isSolidSidePanel =
    caseVisualProfile(activeCase?.name, activeCase?.model3d, activeCase?.id).sidePanel === 'solid';
  const lastCaseIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const caseId = activeCase?.id ?? null;
    if (!caseId || lastCaseIdRef.current === caseId) return;
    lastCaseIdRef.current = caseId;
    updateSceneControls({ glassRemoved: isSolidSidePanel });
  }, [activeCase?.id, isSolidSidePanel, updateSceneControls]);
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

  const overallStatusLabelUk = !validation
    ? 'Очікування перевірки'
    : SEVERITY_STYLE[validation.overallStatus].labelUk;

  const handleOpenOfferUrl = async (url: string) => {
    const res = await openSafeExternalUrl(url);
    if (!res.ok) {
      showToast('Небезпечне або некоректне посилання відхилено.');
    }
  };

  const handleInspectorTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    current: InspectorTabId,
  ) => {
    const idx = INSPECTOR_TABS.indexOf(current);
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % INSPECTOR_TABS.length;
    else if (event.key === 'ArrowLeft')
      nextIdx = (idx - 1 + INSPECTOR_TABS.length) % INSPECTOR_TABS.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = INSPECTOR_TABS.length - 1;
    if (nextIdx === null) return;
    event.preventDefault();
    const nextTab = INSPECTOR_TABS[nextIdx];
    setStudioInspectorTab(nextTab);
    tabRefs.current[nextTab]?.focus();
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
        data-studio-overlay={STUDIO_OVERLAY_ROLE.leftRail}
        className="forge-panel forge-enter forge-panel-enter-left absolute top-4 bottom-16 left-4 z-20 flex w-[300px] flex-col overflow-hidden xl:bottom-4 xl:w-[332px]"
      >
        <div className="border-b border-[var(--border-subtle)] px-4 py-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[var(--text-muted)]">
              Конфігурація
            </span>
            <span className="rounded-[var(--radius-pill)] border border-[var(--accent-border)] bg-[var(--accent-muted)] px-2 py-0.5 font-mono text-[13px] font-semibold text-[var(--accent)]">
              {filledSlotCount}/8
            </span>
          </div>

          <div className="group/title relative mt-1.5 flex items-center">
            <input
              type="text"
              aria-label="Назва збірки"
              title="Натисніть, щоб перейменувати збірку (Enter — зберегти, Esc — скасувати)"
              value={build.name}
              onFocus={() => {
                buildNameBeforeEditRef.current = build.name;
              }}
              onChange={(e) => renameBuild(e.target.value)}
              onBlur={commitBuildName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitBuildName();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  renameBuild(buildNameBeforeEditRef.current);
                  e.currentTarget.blur();
                }
              }}
              className="w-full truncate rounded-[var(--radius-control)] border border-transparent bg-transparent py-0.5 pr-7 text-[18px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] transition-colors duration-150 hover:border-[var(--border-subtle)] hover:bg-white/[0.03] hover:px-2 focus:border-[var(--accent-border)] focus:bg-[var(--bg-canvas)] focus:px-2"
            />
            <Pencil
              className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--text-muted)] opacity-0 transition-opacity duration-150 group-hover/title:opacity-75"
              strokeWidth={1.7}
              aria-hidden="true"
            />
          </div>

          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="min-w-0">
              <span className="font-mono text-[22px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                {budgetEvaluation.pricesAvailable && budgetEvaluation.knownTotalUah > 0
                  ? formatUah(budgetEvaluation.knownTotalUah)
                  : 'Ціна невідома'}
              </span>
              {budgetEvaluation.pricesAvailable && budgetEvaluation.knownTotalUah > 0 && (
                <div className="mt-0.5 font-mono text-[12px] text-[var(--text-muted)]">
                  {budgetEvaluation.weakestSource === 'LOCAL'
                    ? `ціна станом на ${formatIsoDateShortUk(budgetEvaluation.oldestObservedAt)}`
                    : budgetEvaluation.weakestSource === 'MANUAL'
                      ? `ручні ціни від ${formatIsoDateShortUk(budgetEvaluation.earliestManualEnteredAt)}`
                      : budgetEvaluation.weakestSource === 'LIVE'
                        ? 'онлайн-ціни'
                        : 'джерело цін невідоме'}
                  {budgetEvaluation.unpricedLineCount > 0
                    ? ` · +${budgetEvaluation.unpricedLineCount} без ціни`
                    : ''}
                </div>
              )}
              {budgetEvaluation.hasAgedLocalPrices && (
                <div className="mt-0.5 font-mono text-[12px] text-amber-300">
                  може бути неактуальною (&gt;30 дн.)
                </div>
              )}
              {filledSlotCount > 0 && !budgetEvaluation.pricesAvailable && (
                <div className="mt-1 text-[13px] leading-snug text-[var(--text-muted)]">
                  {STUDIO_NO_PRICES_HINT_UK}
                </div>
              )}
            </div>
            <span className="shrink-0 font-mono text-[13px] text-[var(--text-secondary)]">
              {validation && validation.estimatedPowerW !== null
                ? `~${validation.estimatedPowerW} Вт`
                : '— Вт'}
            </span>
          </div>

          {budgetEvaluation.fitStatus !== 'NO_BUDGET' && (
            <div className="mt-2 flex items-start gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[13px] leading-snug">
              {budgetEvaluation.fitStatus === 'FITS' ? (
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : budgetEvaluation.fitStatus === 'OVER' ? (
                <XCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-300"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              ) : (
                <HelpCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-unknown)]"
                  strokeWidth={1.8}
                  aria-hidden="true"
                />
              )}
              <span
                className={
                  budgetEvaluation.fitStatus === 'FITS'
                    ? 'text-emerald-300'
                    : budgetEvaluation.fitStatus === 'OVER'
                      ? 'text-red-300'
                      : 'text-[var(--status-unknown)]'
                }
              >
                {budgetEvaluation.qualifierUk}
              </span>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-2">
          <div className="flex flex-col gap-1">
            {CATEGORY_ORDER.map((cat) => {
              const comp = getComponentById(catalog, build.slots[cat]);
              const catQty = build.entries
                .filter((e) => e.category === cat)
                .reduce((sum, e) => sum + e.quantity, 0);
              const isSelected = selectedSlot === cat;
              const sev = slotSeverityMap.get(cat);
              const statusTextUk = !comp
                ? build.slots[cat]
                  ? 'ID відсутній у поточному каталозі'
                  : 'Слот порожній'
                : !validation
                  ? 'Очікування перевірки'
                  : sev
                    ? SEVERITY_STYLE[sev].labelUk
                    : 'Не перевірено';

              return (
                <button
                  key={cat}
                  type="button"
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => {
                    focusSlotIn3D(cat);
                    setStudioInspectorOpen(true);
                  }}
                  className={`forge-pressable group flex w-full items-center justify-between gap-2.5 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left transition-colors duration-150 xl:py-2 ${
                    isSelected
                      ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] shadow-[inset_0_1px_0_rgba(245,165,36,0.18)]'
                      : !comp && !build.slots[cat]
                        ? 'border-dashed border-[var(--border-strong)] hover:border-[var(--accent-border)] hover:bg-[var(--bg-surface)]'
                        : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-xs)] border transition-colors duration-150 ${
                        isSelected
                          ? 'border-[var(--accent-border)] bg-[var(--bg-canvas)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <CategoryIcon category={cat} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[12px] font-medium tracking-[0.08em] uppercase ${
                            isSelected ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {CATEGORY_META[cat].labelUk}
                        </span>
                        {catQty > 1 && (
                          <span className="rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1 font-mono text-[12px] text-[var(--accent)]">
                            ×{catQty}
                          </span>
                        )}
                        {comp ? (
                          <span title={statusTextUk} className="inline-flex shrink-0 items-center">
                            <SeverityIcon
                              severity={!validation || !sev ? 'NOT_APPLICABLE' : sev}
                              sizeClass="h-3.5 w-3.5"
                            />
                          </span>
                        ) : build.slots[cat] ? (
                          <span title={statusTextUk} className="inline-flex shrink-0 items-center">
                            <AlertTriangle
                              className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]"
                              strokeWidth={1.8}
                              aria-hidden="true"
                            />
                          </span>
                        ) : null}
                        <span className="sr-only">({statusTextUk})</span>
                      </div>
                      <div
                        className={`mt-0.5 line-clamp-2 text-[15px] leading-snug tracking-[-0.005em] ${
                          comp
                            ? 'font-medium text-[var(--text-primary)]'
                            : 'font-normal text-[var(--text-secondary)]'
                        }`}
                      >
                        {comp
                          ? comp.name
                          : build.slots[cat]
                            ? `ID: ${build.slots[cat]}`
                            : `Обрати ${SLOT_ACCUSATIVE_UK[cat]}`}
                      </div>
                    </div>
                  </div>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                      isSelected
                        ? 'translate-x-0.5 text-[var(--accent)]'
                        : 'text-[var(--text-muted)] opacity-45 group-hover:translate-x-0.5 group-hover:opacity-95'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] p-2.5 xl:p-3">
          <button
            type="button"
            onClick={() => setLayout('workspace')}
            className="forge-btn forge-pressable w-full justify-between !min-h-[38px] py-2"
          >
            <span>Каталог і порівняння</span>
            <Expand className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          </button>
        </div>
      </aside>

      {/* Bottom Floating Stage Controls Capsule */}
      <div
        role="toolbar"
        aria-label="Керування 3D-сценою"
        data-studio-overlay={STUDIO_OVERLAY_ROLE.bottomDock}
        className="forge-panel forge-enter absolute bottom-4 left-1/2 z-30 flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto whitespace-nowrap px-2.5 py-1.5"
      >
        <div
          className="flex shrink-0 items-center gap-0.5 border-r border-[var(--border-subtle)] pr-2"
          role="group"
          aria-label="Ракурс камери"
        >
          {CAMERA_OPTIONS.map((cam) => {
            const active = sceneControls.cameraPreset === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => updateSceneControls({ cameraPreset: cam.id })}
                aria-pressed={active}
                className={`forge-pressable shrink-0 whitespace-nowrap rounded-[var(--radius-control)] px-2.5 py-1 text-[14px] font-medium transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:bg-white/[0.04] hover:text-[var(--text-primary)]'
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
          aria-label={
            isSolidSidePanel
              ? 'Боковина: встановити або зняти глуху бокову панель'
              : 'Скло: зняти або встановити бокове загартоване скло'
          }
          aria-pressed={isSolidSidePanel ? !sceneControls.glassRemoved : sceneControls.glassRemoved}
          className={`forge-btn forge-pressable !min-h-[34px] !px-2.5 !py-1 text-[14px] ${
            (isSolidSidePanel ? !sceneControls.glassRemoved : sceneControls.glassRemoved)
              ? STAGE_TOGGLE_ACTIVE_CLASS
              : ''
          }`}
          title={
            isSolidSidePanel
              ? 'Встановити / зняти глуху бокову панель'
              : 'Зняти / встановити бокове загартоване скло'
          }
        >
          {sceneControls.glassRemoved ? (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="hidden lg:inline">{isSolidSidePanel ? 'Боковина' : 'Скло'}</span>
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ exploded: !sceneControls.exploded })}
          aria-label="Перемкнути режим розбору 3D (Exploded View)"
          aria-pressed={sceneControls.exploded}
          className={`forge-btn forge-pressable !min-h-[34px] !px-2.5 !py-1 text-[14px] ${
            sceneControls.exploded ? STAGE_TOGGLE_ACTIVE_CLASS : ''
          }`}
          title="Режим розбору (Exploded View)"
        >
          <Layers2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Розбір</span>
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ accentLighting: !sceneControls.accentLighting })}
          aria-label="Перемкнути внутрішню підсвітку"
          aria-pressed={sceneControls.accentLighting}
          className={`forge-btn forge-pressable !min-h-[34px] !px-2.5 !py-1 text-[14px] ${
            sceneControls.accentLighting ? STAGE_TOGGLE_ACTIVE_CLASS : ''
          }`}
          title="Стримана внутрішня підсвітка"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden 2xl:inline">Підсвітка</span>
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ showTelemetry: !sceneControls.showTelemetry })}
          aria-label="Показати телеметрію продуктивності 3D"
          aria-pressed={sceneControls.showTelemetry}
          className={`forge-btn forge-pressable !min-h-[34px] !px-2.5 !py-1 text-[14px] ${
            sceneControls.showTelemetry ? STAGE_TOGGLE_ACTIVE_CLASS : ''
          }`}
          title="Телеметрія кадрів 3D-рендерингу"
        >
          <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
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
          className="forge-panel forge-enter forge-interactive absolute top-4 right-4 z-20 flex items-center gap-2 px-3.5 py-2 text-[15px] font-medium text-[var(--text-primary)]"
        >
          <PanelRightOpen className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>Інспектор</span>
        </button>
      ) : (
        <aside
          aria-label="Інспектор компонента та діагностика"
          data-studio-overlay={STUDIO_OVERLAY_ROLE.rightInspector}
          className="forge-panel forge-enter forge-panel-enter-right absolute top-4 right-4 bottom-16 z-20 flex w-[328px] flex-col overflow-hidden xl:bottom-4 xl:w-[376px]"
        >
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 py-3">
            <div
              role="tablist"
              aria-label="Вкладки інспектора"
              className="flex min-w-0 items-center gap-0.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
            >
              <button
                ref={(el) => {
                  tabRefs.current.swap = el;
                }}
                id="forge-inspector-tab-swap"
                type="button"
                role="tab"
                aria-selected={studioInspectorTab === 'swap'}
                aria-controls="forge-inspector-panel"
                tabIndex={studioInspectorTab === 'swap' ? 0 : -1}
                onClick={() => setStudioInspectorTab('swap')}
                onKeyDown={(e) => handleInspectorTabKeyDown(e, 'swap')}
                aria-label={CATEGORY_META[selectedSlot].labelUk}
                title={CATEGORY_META[selectedSlot].labelUk}
                className={`forge-pressable min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-[var(--radius-control)] px-1.5 py-1 text-[14px] font-medium transition-colors duration-150 ${
                  studioInspectorTab === 'swap'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="xl:hidden">{CATEGORY_META[selectedSlot].shortUk}</span>
                <span className="hidden xl:inline">{CATEGORY_META[selectedSlot].labelUk}</span>
              </button>
              <button
                ref={(el) => {
                  tabRefs.current.diagnostics = el;
                }}
                id="forge-inspector-tab-diagnostics"
                type="button"
                role="tab"
                aria-selected={studioInspectorTab === 'diagnostics'}
                aria-controls="forge-inspector-panel"
                tabIndex={studioInspectorTab === 'diagnostics' ? 0 : -1}
                onClick={() => setStudioInspectorTab('diagnostics')}
                onKeyDown={(e) => handleInspectorTabKeyDown(e, 'diagnostics')}
                className={`forge-pressable flex shrink-0 items-center gap-1 rounded-[var(--radius-control)] px-1.5 py-1 text-[14px] font-medium transition-colors duration-150 ${
                  studioInspectorTab === 'diagnostics'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>Діагностика</span>
                <SeverityIcon
                  severity={validation ? validation.overallStatus : 'NOT_APPLICABLE'}
                  sizeClass="h-3 w-3"
                />
                <span className="sr-only">({overallStatusLabelUk})</span>
              </button>
              <button
                ref={(el) => {
                  tabRefs.current.upgrades = el;
                }}
                id="forge-inspector-tab-upgrades"
                type="button"
                role="tab"
                aria-selected={studioInspectorTab === 'upgrades'}
                aria-controls="forge-inspector-panel"
                tabIndex={studioInspectorTab === 'upgrades' ? 0 : -1}
                onClick={() => setStudioInspectorTab('upgrades')}
                onKeyDown={(e) => handleInspectorTabKeyDown(e, 'upgrades')}
                className={`forge-pressable shrink-0 rounded-[var(--radius-control)] px-1.5 py-1 text-[14px] font-medium transition-colors duration-150 ${
                  studioInspectorTab === 'upgrades'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong)]'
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
              className="forge-pressable flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              title="Згорнути інспектор"
            >
              <PanelRightClose className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div
            ref={inspectorBodyRef}
            id="forge-inspector-panel"
            role="tabpanel"
            aria-labelledby={`forge-inspector-tab-${studioInspectorTab}`}
            className="flex-1 overflow-y-auto p-3.5 xl:p-4"
          >
            <div key={studioInspectorTab} className="forge-enter forge-tab-enter">
              {studioInspectorTab === 'swap' ? (
                <div className="flex flex-col gap-3.5">
                  {experience === 'beginner' && (
                    <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3 text-[15px] leading-relaxed text-[var(--text-primary)]">
                      <div className="text-[12px] font-semibold tracking-[0.1em] uppercase text-[var(--accent)]">
                        Підказка новачку
                      </div>
                      <p className="mt-1">{CATEGORY_META[selectedSlot].descriptionUk}</p>
                    </div>
                  )}

                  {currentComponent && currentPrice ? (
                    <div className="forge-surface p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[12px] font-semibold tracking-[0.1em] uppercase text-[var(--accent)]">
                          Обраний компонент
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`shrink-0 whitespace-nowrap rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[12px] ${
                              currentPrice.source === 'STALE'
                                ? 'bg-amber-500/15 text-amber-200'
                                : currentPrice.source === 'LIVE'
                                  ? 'bg-emerald-500/15 text-emerald-300'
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
                            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-1.5 text-[18px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                        {currentComponent.name}
                      </div>
                      <p className="mt-1 text-[14px] leading-relaxed text-[var(--text-secondary)]">
                        {currentComponent.summaryUk}
                      </p>

                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        <div className="min-w-0">
                          <span className="font-mono text-[18px] font-semibold text-[var(--text-primary)]">
                            {formatUah(currentPrice.unitPriceUah)}
                          </span>
                          <div className="mt-0.5 font-mono text-[12px] text-[var(--text-muted)]">
                            {currentPrice.source === 'MANUAL'
                              ? `Вручну · ${formatObservedAt(currentPrice.timestamp)}`
                              : currentPrice.source === 'LOCAL'
                                ? `${currentPrice.seller ?? 'Локальний файл'} · ціна станом на ${formatIsoDateShortUk(currentPrice.timestamp)}`
                                : currentPrice.source === 'UNKNOWN'
                                  ? 'Немає ціни (імпортуйте CSV або введіть вручну)'
                                  : `${currentPrice.seller ?? 'Ринок'} · ${formatObservedAt(currentPrice.timestamp)}`}
                          </div>
                          {currentPrice.isAgedOver30Days && (
                            <div className="mt-0.5 font-mono text-[12px] text-amber-300">
                              може бути неактуальною
                            </div>
                          )}
                          {currentPrice.source === 'LIVE' && currentPrice.availabilityNoteUk && (
                            <div className="font-mono text-[12px] text-[var(--text-secondary)]">
                              {currentPrice.availabilityNoteUk}
                            </div>
                          )}
                        </div>
                        {currentPrice.productUrl && (
                          <button
                            type="button"
                            onClick={() => void handleOpenOfferUrl(currentPrice.productUrl!)}
                            className="forge-btn forge-pressable shrink-0 !min-h-[34px] !px-3 !py-1 text-[14px]"
                          >
                            <span>Магазин</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Inline FR09 Manual Price Override inside Studio Inspector */}
                      <div className="mt-3 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        <label
                          htmlFor="forge-studio-manual-price"
                          className="shrink-0 text-[12px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]"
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
                          className="min-h-[40px] min-w-0 flex-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)]"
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
                            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      {/* Per-component seller breakdown from Java GET /api/v1/prices/{componentId} */}
                      {currentComponentPrices.length > 0 && (
                        <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
                          <div className="flex items-center justify-between text-[12px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                            <span>Продавці (локальний файл)</span>
                            <span className="font-mono">{currentComponentPrices.length}</span>
                          </div>
                          <div className="mt-1.5 flex flex-col gap-1.5">
                            {currentComponentPrices.map((row) => {
                              const aged = isPriceOlderThan30Days(row.observedAt);
                              return (
                                <div
                                  key={`${row.seller}-${row.observedAt}-${row.priceUah}`}
                                  className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                                      {row.seller}
                                    </div>
                                    <div className="font-mono text-[12px] text-[var(--text-muted)]">
                                      ціна станом на {formatIsoDateShortUk(row.observedAt)}
                                      {aged ? ' · може бути неактуальною' : ''}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <span className="font-mono text-[15px] font-semibold text-[var(--text-primary)]">
                                      {formatUah(row.priceUah)}
                                    </span>
                                    {row.url && (
                                      <button
                                        type="button"
                                        onClick={() => void handleOpenOfferUrl(row.url!)}
                                        aria-label={`Відкрити пропозицію ${row.seller}`}
                                        className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--accent)]"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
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
                        <div className="font-medium text-amber-200">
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
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-canvas)] hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="forge-surface flex items-start gap-2.5 p-3.5 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]">
                        <CategoryIcon category={selectedSlot} />
                      </div>
                      <div>
                        <div className="font-medium text-[var(--text-primary)]">
                          Слот «{CATEGORY_META[selectedSlot].labelUk}» порожній
                        </div>
                        <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
                          Оберіть модель нижче, щоб встановити її в 3D-збірку.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="whitespace-nowrap text-[12px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)]">
                      <span className="xl:hidden">Моделі ({slotCandidates.length})</span>
                      <span className="hidden xl:inline">
                        Моделі в категорії ({slotCandidates.length})
                      </span>
                    </span>
                    <span className="whitespace-nowrap text-[13px] text-[var(--text-muted)]">
                      Клік — заміна в 3D
                    </span>
                  </div>

                  <div className="flex flex-col gap-2">
                    {slotCandidates.map((item) => {
                      const active = build.slots[selectedSlot] === item.id;
                      const effPrice = resolveEffectiveComponentPrice(
                        item,
                        build.manualPrices,
                        localPrices,
                      );
                      const specSummary = [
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
                        item.specs.maxGpuLengthMm ? `GPU ≤${item.specs.maxGpuLengthMm} мм` : null,
                        item.specs.wattageW ? `${item.specs.wattageW} Вт` : null,
                        item.specs.tdpW ? `${item.specs.tdpW} Вт` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => selectComponent(selectedSlot, item.id)}
                          className={`forge-interactive flex flex-col gap-2 rounded-[var(--radius-control)] border p-3 text-left xl:p-3.5 ${
                            active
                              ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] shadow-[inset_0_1px_0_rgba(245,165,36,0.16)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[15px] font-semibold leading-snug tracking-[-0.005em] text-[var(--text-primary)]">
                                {item.name}
                              </div>
                              <div className="mt-0.5 text-[14px] text-[var(--text-secondary)]">
                                {item.tierUk}
                              </div>
                            </div>
                            {active && (
                              <span
                                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--bg-canvas)]"
                                aria-hidden="true"
                              >
                                <Check className="h-3 w-3" strokeWidth={2.5} />
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-t border-[var(--border-subtle)] pt-2 font-mono text-[14px]">
                            <span className="text-[var(--text-muted)]">{specSummary}</span>
                            <span className="shrink-0 whitespace-nowrap text-right">
                              <span className="font-semibold text-[var(--text-primary)]">
                                {effPrice.unitPriceUah !== null
                                  ? formatUah(effPrice.unitPriceUah)
                                  : '—'}
                              </span>
                              <span className="ml-1.5 hidden text-[12px] text-[var(--text-muted)] xl:inline">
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
          </div>

          {/* Guided next step: one obvious primary action (primary amber only on swap tab so Upgrades owns the panel primary) */}
          {build.slots[selectedSlot] && (
            <div className="border-t border-[var(--border-subtle)] p-3">
              {nextEmptySlot ? (
                <button
                  type="button"
                  className={`forge-btn forge-pressable w-full !min-h-[44px] !text-[15px] ${
                    studioInspectorTab === 'swap' ? 'forge-btn-accent' : ''
                  }`}
                  onClick={() => focusSlotIn3D(nextEmptySlot)}
                >
                  <span>Далі: {CATEGORY_META[nextEmptySlot].labelUk}</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStudioInspectorTab('diagnostics')}
                  className="forge-pressable flex w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center text-[15px] font-medium text-emerald-300 transition-colors duration-150 hover:border-emerald-500/45 hover:bg-emerald-500/15"
                >
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Усі компоненти обрано — перевірте «Діагностику»</span>
                </button>
              )}
            </div>
          )}

          {/* Quiet FR07 Approximate-Geometry Note inside Inspector Footer */}
          <div
            title="3D-модель є орієнтовною візуалізацією габаритів та розташування вузлів, а не інженерним CAD-кресленням виробника."
            className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-[13px] text-[var(--text-muted)] xl:px-4"
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate">
              <Info className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
              <span className="truncate">3D-геометрія орієнтовна</span>
            </span>
            <button
              type="button"
              onClick={() => setLayout('workspace')}
              title="Перейти до Робочої області (Alt+2)"
              className="shrink-0 rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
            >
              <span className="hidden xl:inline">Каталог · </span>Alt+2
            </button>
          </div>
        </aside>
      )}
    </main>
  );
};
