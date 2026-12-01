import React, { Suspense, lazy, useMemo } from 'react';
import {
  Check,
  ChevronRight,
  Cpu,
  Expand,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Layers2,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Trash2,
  Wind,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory } from '../types/domain';
import type { CameraPreset } from '../types/ui';
import { useForge } from '../store/useForgeStore';
import { useTelemetryValue } from '../store/TelemetryContext';
import { formatObservedAt, formatUah, getComponentById } from '../data/demoFixtures';
import { openSafeExternalUrl } from '../data/apiClient';
import { CategoryIcon } from './Icons';
import { DiagnosticsPanel } from './DiagnosticsPanel';

const ForgeViewport3D = lazy(() => import('../scene/ForgeViewport3D'));

const CAMERA_OPTIONS: Array<{ id: CameraPreset; labelUk: string }> = [
  { id: 'hero', labelUk: 'Ізометрія' },
  { id: 'front', labelUk: 'Фронт' },
  { id: 'interior', labelUk: 'Всередині' },
  { id: 'gpu', labelUk: 'GPU' },
  { id: 'cpu', labelUk: 'CPU / VRM' },
];

/** Isolated subscriber so 500ms telemetry updates NEVER re-render StudioView or WorkspaceView */
const StudioTelemetryHud: React.FC = () => {
  const telemetry = useTelemetryValue();
  if (!telemetry) return null;
  return (
    <div className="forge-panel pointer-events-none absolute bottom-16 left-[256px] z-20 hidden px-3 py-2 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)] xl:left-[288px] lg:block">
      <div className="flex items-center gap-3">
        <span className="font-semibold text-[var(--accent)]">{telemetry.modeLabel}</span>
        <span className="text-[var(--text-primary)]">{telemetry.fps} FPS</span>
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
      <div className="mt-0.5 max-w-[280px] truncate text-[9px] text-[var(--text-muted)]">
        {telemetry.gpuRenderer}
      </div>
    </div>
  );
};

export const StudioView: React.FC = () => {
  const {
    build,
    catalog,
    validation,
    concept,
    selectedSlot,
    focusSlotIn3D,
    selectComponent,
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
    for (const issue of validation.issues) {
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
  }, [validation.issues]);

  const currentComponent = getComponentById(catalog, build.slots[selectedSlot]);
  const gpuComp = getComponentById(catalog, build.slots.GPU);
  const caseComp = getComponentById(catalog, build.slots.CASE);
  const psuComp = getComponentById(catalog, build.slots.PSU);
  const gpuMarginMm =
    caseComp?.specs.maxGpuLengthMm && gpuComp?.specs.lengthMm
      ? caseComp.specs.maxGpuLengthMm - gpuComp.specs.lengthMm
      : null;
  const psuLoadPct = psuComp?.specs.wattageW
    ? Math.round((validation.estimatedPowerW / psuComp.specs.wattageW) * 100)
    : null;

  const handleOpenOfferUrl = async (url: string) => {
    const res = await openSafeExternalUrl(url);
    if (!res.ok) {
      showToast('Небезпечне або некоректне посилання відхилено.');
    }
  };

  return (
    <main className="relative flex-1 overflow-hidden">
      {/* Full-bleed Ultra 3D Stage (Lazy-loaded for optimal startup chunking) */}
      <div className="absolute inset-0">
        <Suspense
          fallback={
            <div className="flex h-full w-full items-center justify-center font-mono text-xs text-[var(--text-muted)]">
              Ініціалізація Ultra 3D-рушія…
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

      {/* Concept 03 Kinetic: Bottom-right Aerospace Engineering Telemetry Strip (clear of top badge & chassis at 1120px+) */}
      {concept === 'kinetic' && (
        <div className="forge-panel pointer-events-none absolute right-[340px] bottom-16 z-20 hidden items-center gap-3 px-3 py-1.5 font-mono text-[10px] xl:right-[384px] lg:flex">
          <span className="text-[var(--text-muted)]">
            ΔGPU{' '}
            <strong
              className={
                gpuMarginMm !== null && gpuMarginMm < 0
                  ? 'text-[var(--status-conflict)]'
                  : 'text-[var(--text-primary)]'
              }
            >
              {gpuMarginMm !== null ? `${gpuMarginMm >= 0 ? '+' : ''}${gpuMarginMm} мм` : 'N/A'}
            </strong>
          </span>
          <span className="text-[var(--text-muted)]">
            PSU{' '}
            <strong className="text-[var(--text-primary)]">
              {psuLoadPct !== null ? `${psuLoadPct}%` : 'N/A'}
            </strong>
          </span>
          <span className="text-[var(--text-muted)]">
            <strong className="text-[var(--text-primary)]">{validation.estimatedPowerW} Вт</strong>
          </span>
          <span className="text-[var(--accent)]">{validation.overallStatus}</span>
        </div>
      )}

      {/* Concept 02 Titanium: Compact Architectural Gallery Spec Plaque (xl+ so zero collision at 1120px) */}
      {concept === 'titanium' && (
        <div className="forge-panel pointer-events-none absolute top-4 left-[288px] z-20 hidden max-w-[210px] flex-col gap-0.5 px-3 py-2 xl:flex">
          <span className="font-mono text-[9px] tracking-[0.18em] uppercase text-[var(--accent)]">
            ATELIER · 02
          </span>
          <div className="truncate text-[11px] font-semibold text-[var(--text-primary)]">
            {caseComp?.name ?? 'Відкритий стенд'}
          </div>
          <div className="font-mono text-[10px] text-[var(--text-muted)]">
            {gpuMarginMm !== null ? `ΔGPU ${gpuMarginMm} мм · ` : ''}
            {validation.estimatedPowerW} Вт
          </div>
        </div>
      )}

      {/* Left Architectural Slot Dock */}
      <aside
        aria-label="Склад збірки ПК"
        className="forge-panel forge-enter absolute top-4 bottom-4 left-4 z-20 flex w-[236px] flex-col overflow-hidden xl:w-[268px]"
      >
        <div className="border-b border-[var(--border-subtle)] px-3.5 py-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--text-muted)]">
              {concept === 'titanium'
                ? 'Індекс · Atelier'
                : concept === 'kinetic'
                  ? 'Реєстр · CAD'
                  : 'Збірка · Studio B'}
            </span>
            <span className="font-mono text-[10px] text-[var(--accent)]">
              {CATEGORY_ORDER.filter((c) => build.slots[c]).length}/8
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
            className="mt-1 w-full truncate rounded border border-transparent bg-transparent text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--border-subtle)] focus:border-[var(--accent-border)] focus:bg-[var(--bg-canvas)] focus:px-1.5"
          />
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="font-mono text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {formatUah(validation.totalPriceUah)}
            </span>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {validation.authority === 'JAVA_API' ? 'JAVA' : 'DEMO'} · ~{validation.estimatedPowerW} Вт
            </span>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          <div className="flex flex-col gap-1">
            {CATEGORY_ORDER.map((cat, idx) => {
              const comp = getComponentById(catalog, build.slots[cat]);
              const isSelected = selectedSlot === cat;
              const sev = slotSeverityMap.get(cat);
              const dotColor =
                sev === 'CONFLICT'
                  ? 'var(--status-conflict)'
                  : sev === 'UNKNOWN'
                    ? 'var(--status-unknown)'
                    : sev === 'WARNING'
                      ? 'var(--status-warning)'
                      : 'var(--status-pass)';

              return (
                <div key={cat} className="group relative flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      focusSlotIn3D(cat);
                      setStudioInspectorOpen(true);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] border px-2.5 ${
                      concept === 'kinetic' ? 'py-1.5' : 'py-2'
                    } text-left transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]'
                        : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {concept === 'titanium' ? (
                        <span className="font-mono text-[10px] font-semibold text-[var(--accent)]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      ) : (
                        <div
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] border ${
                            isSelected
                              ? 'border-[var(--accent-border)] bg-[var(--bg-canvas)] text-[var(--accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                          }`}
                        >
                          <CategoryIcon category={cat} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                            {CATEGORY_META[cat].labelUk}
                          </span>
                          {comp && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                              title={sev ?? 'PASS'}
                            />
                          )}
                        </div>
                        <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                          {comp ? comp.name : 'Не обрано'}
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                        isSelected
                          ? 'translate-x-0.5 text-[var(--accent)]'
                          : 'text-[var(--text-muted)] opacity-50 group-hover:opacity-100'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] p-2.5">
          <button
            type="button"
            onClick={() => setLayout('workspace')}
            className="forge-btn w-full justify-between"
          >
            <span>Відкрити каталог і порівняння</span>
            <Expand className="h-3.5 w-3.5 text-[var(--accent)]" />
          </button>
        </div>
      </aside>

      {/* Bottom Floating Studio Stage Bar */}
      <div className="forge-panel absolute bottom-4 left-1/2 z-30 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto px-2.5 py-1.5">
        <div className="flex items-center gap-0.5 border-r border-[var(--border-subtle)] pr-2">
          {CAMERA_OPTIONS.map((cam) => {
            const active = sceneControls.cameraPreset === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => updateSceneControls({ cameraPreset: cam.id })}
                aria-pressed={active}
                className={`rounded-[var(--radius-control)] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--accent-muted)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--accent-border)]'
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
          <span className="hidden xl:inline">Розбір</span>
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ accentLighting: !sceneControls.accentLighting })}
          aria-label="Перемкнути внутрішню підсвітку"
          aria-pressed={sceneControls.accentLighting}
          className={`forge-btn !py-1 ${sceneControls.accentLighting ? 'forge-btn-accent' : ''}`}
          title="Стримана внутрішня підсвітка"
        >
          <Sparkles className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ showAirflow: !sceneControls.showAirflow })}
          aria-label="Показати ілюстративні потоки повітря"
          aria-pressed={sceneControls.showAirflow}
          className={`forge-btn !py-1 ${sceneControls.showAirflow ? 'forge-btn-accent' : ''}`}
          title="Ілюстративні потоки повітря (освітня схема, не CFD)"
        >
          <Wind className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => updateSceneControls({ showTelemetry: !sceneControls.showTelemetry })}
          aria-label="Показати телеметрію FPS Ultra 3D"
          aria-pressed={sceneControls.showTelemetry}
          className={`forge-btn !py-1 ${sceneControls.showTelemetry ? 'forge-btn-accent' : ''}`}
          title="Жива телеметрія рендерингу Ultra 3D"
        >
          <Gauge className="h-3.5 w-3.5" />
        </button>
      </div>

      {sceneControls.showTelemetry && <StudioTelemetryHud />}

      {/* Right Contextual Inspector Drawer */}
      {!studioInspectorOpen ? (
        <button
          type="button"
          onClick={() => setStudioInspectorOpen(true)}
          aria-label="Відкрити інспектор компонента"
          className="forge-panel absolute top-4 right-4 z-20 flex items-center gap-2 px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
        >
          <PanelRightOpen className="h-4 w-4 text-[var(--accent)]" />
          <span>Інспектор</span>
        </button>
      ) : (
        <aside
          aria-label="Інспектор компонента та діагностика"
          className="forge-panel forge-enter absolute top-4 right-4 bottom-16 z-20 flex w-[320px] flex-col overflow-hidden xl:bottom-4 xl:w-[364px]"
        >
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
            <div className="flex items-center gap-1 rounded-[var(--radius-control)] bg-[var(--bg-canvas)] p-0.5">
              <button
                type="button"
                onClick={() => setStudioInspectorTab('swap')}
                className={`rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-medium transition-colors ${
                  studioInspectorTab === 'swap'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {CATEGORY_META[selectedSlot].labelUk}
              </button>
              <button
                type="button"
                onClick={() => setStudioInspectorTab('diagnostics')}
                className={`flex items-center gap-1.5 rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-medium transition-colors ${
                  studioInspectorTab === 'diagnostics'
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>Діагностика</span>
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      validation.overallStatus === 'CONFLICT'
                        ? 'var(--status-conflict)'
                        : validation.overallStatus === 'UNKNOWN'
                          ? 'var(--status-unknown)'
                          : validation.overallStatus === 'WARNING'
                            ? 'var(--status-warning)'
                            : 'var(--status-pass)',
                  }}
                />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setStudioInspectorOpen(false)}
              aria-label="Згорнути інспектор"
              className="rounded-[var(--radius-control)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
              title="Згорнути інспектор"
            >
              <PanelRightClose className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5">
            {studioInspectorTab === 'swap' ? (
              <div className="flex flex-col gap-3">
                {experience === 'beginner' && (
                  <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-2.5 text-[11px] leading-relaxed text-[var(--text-primary)]">
                    <div className="font-mono text-[10px] uppercase text-[var(--accent)]">
                      Підказка новачку
                    </div>
                    {CATEGORY_META[selectedSlot].descriptionUk}
                  </div>
                )}

                {currentComponent ? (
                  <div className="forge-surface p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
                        Встановлено у 3D
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[9px] ${
                            currentComponent.offer.freshness === 'STALE'
                              ? 'bg-amber-500/15 text-[var(--status-warning)]'
                              : 'bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                          }`}
                        >
                          {currentComponent.offer.freshness}
                        </span>
                        <button
                          type="button"
                          onClick={() => selectComponent(selectedSlot, null)}
                          aria-label={`Очистити слот ${CATEGORY_META[selectedSlot].labelUk}`}
                          title="Прибрати компонент зі слота"
                          className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-canvas)] hover:text-[var(--status-conflict)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                      {currentComponent.name}
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {currentComponent.summaryUk}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
                      <div>
                        <span className="font-mono text-sm font-semibold text-[var(--text-primary)]">
                          {formatUah(currentComponent.offer.priceUah)}
                        </span>
                        <div className="font-mono text-[10px] text-[var(--text-muted)]">
                          {currentComponent.offer.seller ?? 'Недоступно'} ·{' '}
                          {formatObservedAt(currentComponent.offer.observedAt)}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                          {currentComponent.offer.inStock === true
                            ? 'В наявності'
                            : currentComponent.offer.inStock === false
                              ? 'Немає в наявності'
                              : 'Наявність: N/A'}
                        </div>
                      </div>
                      {currentComponent.offer.productUrl && (
                        <button
                          type="button"
                          onClick={() => void handleOpenOfferUrl(currentComponent.offer.productUrl!)}
                          className="forge-btn !py-1"
                        >
                          <span>Магазин</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="forge-surface p-3 text-xs text-[var(--text-secondary)]">
                    Слот «{CATEGORY_META[selectedSlot].labelUk}» порожній. Оберіть модель нижче.
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--text-muted)]">
                    Доступні моделі ({slotCandidates.length})
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    Клік = заміна в 3D
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  {slotCandidates.map((item) => {
                    const active = build.slots[selectedSlot] === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectComponent(selectedSlot, item.id)}
                        className={`flex flex-col gap-1.5 rounded-[var(--radius-control)] border p-3 text-left transition-colors ${
                          active
                            ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-hover)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--text-primary)]">
                              {item.name}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                              {item.tierUk}
                            </div>
                          </div>
                          {active && (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--bg-canvas)]">
                              <Check className="h-3 w-3" strokeWidth={2.5} />
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-1 font-mono text-[11px]">
                          <span className="text-[var(--text-muted)]">
                            {item.specs.socket && `${item.specs.socket} · `}
                            {item.specs.lengthMm && `${item.specs.lengthMm} мм · `}
                            {item.specs.maxGpuLengthMm && `GPU ≤${item.specs.maxGpuLengthMm} мм · `}
                            {item.specs.wattageW && `${item.specs.wattageW} Вт · `}
                            {item.specs.tdpW && `${item.specs.tdpW} Вт`}
                          </span>
                          <span className="font-semibold text-[var(--text-primary)]">
                            {formatUah(item.offer.priceUah)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-2 border-t border-[var(--border-subtle)] pt-3">
                  <DiagnosticsPanel compact />
                </div>
              </div>
            ) : (
              <DiagnosticsPanel />
            )}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 font-mono text-[10px] text-[var(--text-muted)]">
            <span className="flex items-center gap-1.5">
              <Cpu className="h-3 w-3 text-[var(--accent)]" />
              Клік у 3D обирає вузол
            </span>
            <span>Alt+2 → Таблиця</span>
          </div>
        </aside>
      )}
    </main>
  );
};
