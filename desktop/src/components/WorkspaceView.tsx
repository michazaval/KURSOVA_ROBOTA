import React, { Suspense, lazy, useMemo } from 'react';
import {
  ArrowUpDown,
  Check,
  ExternalLink,
  Filter,
  GitCompare,
  Maximize2,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentDto } from '../types/domain';
import { useForge } from '../store/useForgeStore';
import {
  evaluateCandidateSeverityInPreview,
  formatObservedAt,
  formatUah,
  getComponentById,
} from '../data/demoFixtures';
import { openSafeExternalUrl } from '../data/apiClient';
import { CategoryIcon } from './Icons';
import { DiagnosticsPanel, SEVERITY_STYLE } from './DiagnosticsPanel';

const ForgeViewport3D = lazy(() => import('../scene/ForgeViewport3D'));

function renderPrimarySpecs(item: ComponentDto): string {
  const parts: string[] = [];
  if (item.specs.socket) parts.push(item.specs.socket);
  if (item.specs.cores) parts.push(`${item.specs.cores} ядер`);
  if (item.specs.m2Slots) parts.push(`${item.specs.m2Slots}×M.2`);
  if (item.specs.vramGb) parts.push(`${item.specs.vramGb} ГБ VRAM`);
  if (item.specs.memoryType) parts.push(item.specs.memoryType);
  if (item.specs.capacityGb && item.category === 'RAM') parts.push(`${item.specs.capacityGb} ГБ`);
  if (item.specs.capacityGb && item.category === 'STORAGE')
    parts.push(`${item.specs.capacityGb / 1000} ТБ`);
  if (item.specs.lengthMm) parts.push(`${item.specs.lengthMm} мм`);
  if (item.specs.maxGpuLengthMm) parts.push(`GPU ≤ ${item.specs.maxGpuLengthMm} мм`);
  if (item.specs.maxRadiatorMm) parts.push(`AIO ≤ ${item.specs.maxRadiatorMm} мм`);
  if (item.specs.coolerHeightMm) parts.push(`H ${item.specs.coolerHeightMm} мм`);
  if (item.specs.wattageW) parts.push(`${item.specs.wattageW} Вт ${item.specs.efficiency ?? ''}`);
  if (item.specs.tdpW) parts.push(`${item.specs.tdpW} Вт TDP`);
  return parts.join(' · ');
}

export const WorkspaceView: React.FC = () => {
  const {
    build,
    catalog,
    validation,
    concept,
    filters,
    updateFilters,
    resetFilters,
    filteredCatalog,
    selectComponent,
    renameBuild,
    commitBuildName,
    compareIds,
    toggleCompare,
    clearCompare,
    setLayout,
    focusSlotIn3D,
    experience,
    showToast,
  } = useForge();

  const compareItems = useMemo(
    () =>
      compareIds
        .map((id) => getComponentById(catalog, id))
        .filter((c): c is ComponentDto => c !== null),
    [compareIds, catalog],
  );

  // Memoize per-candidate exact severity (PASS / WARNING / UNKNOWN / CONFLICT) so it never mislabels UNKNOWN as PASS
  const candidateSeverities = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateCandidateSeverityInPreview>>();
    for (const item of filteredCatalog) {
      map.set(item.id, evaluateCandidateSeverityInPreview(item, build.slots, catalog));
    }
    return map;
  }, [filteredCatalog, build.slots, catalog]);

  const handleOpenOfferUrl = async (url: string) => {
    const res = await openSafeExternalUrl(url);
    if (!res.ok) {
      showToast('Небезпечне або некоректне посилання відхилено.');
    }
  };

  return (
    <main className="forge-enter grid flex-1 grid-cols-[232px_1fr_356px] overflow-hidden bg-[var(--bg-canvas)] xl:grid-cols-[264px_1fr_392px]">
      {/* LEFT COLUMN: Categories + Multi-Criterion Filters for ALL 8 categories (FR03) */}
      <aside
        aria-label="Категорії та фільтри каталогу"
        className="flex flex-col overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
      >
        <div className="mb-2 flex items-center justify-between">
          <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--text-muted)]">
            Категорії (8)
          </span>
          <span className="font-mono text-[10px] text-[var(--accent)]">Workspace C</span>
        </div>

        <div className="flex flex-col gap-1">
          {CATEGORY_ORDER.map((cat) => {
            const active = filters.category === cat;
            const picked = getComponentById(catalog, build.slots[cat]);
            return (
              <div key={cat} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updateFilters({ category: cat })}
                  className={`flex flex-1 items-center justify-between rounded-[var(--radius-control)] border px-2.5 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <CategoryIcon category={cat} />
                    <span className="font-medium">{CATEGORY_META[cat].labelUk}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-muted)]">
                    {picked ? '✓' : '—'}
                  </span>
                </button>
                {picked && (
                  <button
                    type="button"
                    onClick={() => selectComponent(cat, null)}
                    aria-label={`Очистити слот ${CATEGORY_META[cat].labelUk}`}
                    title="Прибрати зі збірки"
                    className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--status-conflict)]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="my-4 h-px bg-[var(--border-subtle)]" />

        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--text-muted)]">
            <Filter className="h-3 w-3" />
            Фільтри (FR03)
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" />
            Скинути
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-3">
          <label className="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
            <span className="text-xs text-[var(--text-primary)]">Приховати CONFLICT</span>
            <input
              type="checkbox"
              checked={filters.compatibleOnly}
              onChange={(e) => updateFilters({ compatibleOnly: e.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
          </label>

          {/* Universal Range Filter: Price UAH */}
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
              Ціна (₴, DEMO)
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                aria-label="Мінімальна ціна в гривнях"
                min={0}
                step={1000}
                placeholder="Від"
                value={filters.minPriceUah ?? ''}
                onChange={(e) =>
                  updateFilters({
                    minPriceUah: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs text-[var(--text-primary)]"
              />
              <input
                type="number"
                aria-label="Максимальна ціна в гривнях"
                min={0}
                step={1000}
                placeholder="До"
                value={filters.maxPriceUah ?? ''}
                onChange={(e) =>
                  updateFilters({
                    maxPriceUah: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>

          {/* CPU Filters (Socket + Max TDP) */}
          {filters.category === 'CPU' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Сокет процесора
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['ALL', 'AM5', 'LGA1700'] as const).map((sock) => (
                    <button
                      key={sock}
                      type="button"
                      onClick={() => updateFilters({ socketFilter: sock })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[11px] ${
                        filters.socketFilter === sock
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {sock === 'ALL' ? 'Усі' : sock}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  <span>Макс. TDP CPU</span>
                  <span className="text-[var(--accent)]">
                    {filters.maxTdpW ? `≤ ${filters.maxTdpW} Вт` : 'Усі'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Максимальний TDP процесора"
                  min={105}
                  max={260}
                  step={5}
                  value={filters.maxTdpW ?? 260}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateFilters({ maxTdpW: val >= 260 ? null : val });
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            </>
          )}

          {/* Motherboard Filters (Socket + Min M.2 slots) */}
          {filters.category === 'MOTHERBOARD' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Сокет плати
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['ALL', 'AM5', 'LGA1700'] as const).map((sock) => (
                    <button
                      key={sock}
                      type="button"
                      onClick={() => updateFilters({ socketFilter: sock })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[11px] ${
                        filters.socketFilter === sock
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {sock === 'ALL' ? 'Усі' : sock}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Мінімум слотів M.2
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {[null, 3, 4].map((cnt) => (
                    <button
                      key={String(cnt)}
                      type="button"
                      onClick={() => updateFilters({ minM2Slots: cnt })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[11px] ${
                        filters.minM2Slots === cnt
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {cnt === null ? 'Усі' : `≥ ${cnt}`}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* GPU Filters (Max Length + Min VRAM) */}
          {filters.category === 'GPU' && (
            <>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  <span>Макс. довжина GPU</span>
                  <span className="text-[var(--accent)]">
                    {filters.maxLengthMm ? `${filters.maxLengthMm} мм` : 'Без ліміту'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Максимальна довжина відеокарти"
                  min={260}
                  max={360}
                  step={5}
                  value={filters.maxLengthMm ?? 360}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateFilters({ maxLengthMm: val >= 360 ? null : val });
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Мінімум VRAM
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[null, 12, 16, 24].map((gb) => (
                    <button
                      key={String(gb)}
                      type="button"
                      onClick={() => updateFilters({ minVramGb: gb })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[10px] ${
                        filters.minVramGb === gb
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {gb === null ? 'Усі' : `${gb}G`}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* RAM Filters (DDR Type + Min Capacity) */}
          {filters.category === 'RAM' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Тип пам’яті
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['ALL', 'DDR5', 'DDR4'] as const).map((mem) => (
                    <button
                      key={mem}
                      type="button"
                      onClick={() => updateFilters({ memoryTypeFilter: mem })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[11px] ${
                        filters.memoryTypeFilter === mem
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {mem === 'ALL' ? 'Усі' : mem}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Обсяг ОЗП (мін.)
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {[null, 32, 64].map((gb) => (
                    <button
                      key={String(gb)}
                      type="button"
                      onClick={() => updateFilters({ minRamCapacityGb: gb })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[11px] ${
                        filters.minRamCapacityGb === gb
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {gb === null ? 'Усі' : `${gb} ГБ`}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Storage Filters (Min Capacity + Min Read Speed — 2 category-specific FR03 filters) */}
          {filters.category === 'STORAGE' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Мінімальний обсяг SSD
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[null, 1000, 2000, 4000].map((gb) => (
                    <button
                      key={String(gb)}
                      type="button"
                      onClick={() => updateFilters({ minStorageCapacityGb: gb })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[10px] ${
                        filters.minStorageCapacityGb === gb
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {gb === null ? 'Усі' : `${gb / 1000}ТБ`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Мін. швидкість читання
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {[null, 7200, 7400].map((spd) => (
                    <button
                      key={String(spd)}
                      type="button"
                      onClick={() => updateFilters({ minReadSpeedMb: spd })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[10px] ${
                        filters.minReadSpeedMb === spd
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {spd === null ? 'Усі' : `≥${spd}`}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* PSU Filters (Min Wattage + ATX 3.1) */}
          {filters.category === 'PSU' && (
            <>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  <span>Мін. потужність БЖ</span>
                  <span className="text-[var(--accent)]">
                    {filters.minWattageW ? `≥ ${filters.minWattageW} Вт` : 'Усі'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Мінімальна потужність блока живлення"
                  min={600}
                  max={1000}
                  step={50}
                  value={filters.minWattageW ?? 600}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateFilters({ minWattageW: val <= 600 ? null : val });
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
              <label className="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
                <span className="text-xs text-[var(--text-primary)]">Лише ATX 3.1 (12V-2x6)</span>
                <input
                  type="checkbox"
                  checked={filters.atx31Only}
                  onChange={(e) => updateFilters({ atx31Only: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
              </label>
            </>
          )}

          {/* Case Filters (Min GPU clearance + Min AIO Radiator support — 2 category-specific FR03 filters) */}
          {filters.category === 'CASE' && (
            <>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  <span>Мін. запас під GPU</span>
                  <span className="text-[var(--accent)]">
                    {filters.minGpuClearanceMm ? `≥ ${filters.minGpuClearanceMm} мм` : 'Усі'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Мінімальний запас під відеокарту в корпусі"
                  min={300}
                  max={410}
                  step={5}
                  value={filters.minGpuClearanceMm ?? 300}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateFilters({ minGpuClearanceMm: val <= 300 ? null : val });
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Підтримка радіатора СВО
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {[null, 240, 360].map((rad) => (
                    <button
                      key={String(rad)}
                      type="button"
                      onClick={() => updateFilters({ minRadiatorMm: rad })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[10px] ${
                        filters.minRadiatorMm === rad
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {rad === null ? 'Усі' : `≥${rad} мм`}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Cooler Filters (Type AIR/AIO + Max Height) */}
          {filters.category === 'COOLER' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  Тип охолодження
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['ALL', 'Усі'],
                      ['AIR', 'Повітря'],
                      ['AIO_360', 'AIO 360'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateFilters({ coolerTypeFilter: val })}
                      className={`rounded-[var(--radius-control)] border py-1 font-mono text-[10px] ${
                        filters.coolerTypeFilter === val
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between font-mono text-[10px] uppercase text-[var(--text-muted)]">
                  <span>Макс. висота кулера</span>
                  <span className="text-[var(--accent)]">
                    {filters.maxCoolerHeightMm ? `≤ ${filters.maxCoolerHeightMm} мм` : 'Усі'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Максимальна висота кулера"
                  min={70}
                  max={175}
                  step={5}
                  value={filters.maxCoolerHeightMm ?? 175}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateFilters({ maxCoolerHeightMm: val >= 175 ? null : val });
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
            </>
          )}

          {experience === 'beginner' && (
            <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Порада:</strong> увімкніть «Приховати
              CONFLICT», щоб бачити лише моделі без критичних конфліктів.
            </div>
          )}
        </div>
      </aside>

      {/* CENTER COLUMN: Search + Concept-Specific Catalog Architecture + Comparison Matrix */}
      <section className="flex min-w-0 flex-col overflow-hidden border-r border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              aria-label="Текстовий пошук по каталогу"
              value={filters.query}
              onChange={(e) => updateFilters({ query: e.target.value })}
              placeholder={`Пошук у категорії «${CATEGORY_META[filters.category].labelUk}»…`}
              className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pr-3 pl-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
            />
          </div>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <select
              aria-label="Сортування каталогу"
              value={filters.sortBy}
              onChange={(e) =>
                updateFilters({
                  sortBy: e.target.value as typeof filters.sortBy,
                })
              }
              className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
            >
              <option value="price_asc">Ціна: за зростанням</option>
              <option value="price_desc">Ціна: за спаданням</option>
              <option value="power_desc">TDP / Потужність</option>
              <option value="name_asc">Назва (A–Z)</option>
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h1 className="text-sm font-semibold text-[var(--text-primary)]">
                {CATEGORY_META[filters.category].labelUk}
              </h1>
              <p className="text-[11px] text-[var(--text-muted)]">
                Знайдено {filteredCatalog.length} позицій · Джерело:{' '}
                {validation.authority === 'JAVA_API' ? 'Java Core API' : 'локальні DEMO_FIXTURE'}
              </p>
            </div>
            {compareItems.length > 0 && (
              <button type="button" onClick={clearCompare} className="forge-btn text-[11px]">
                <X className="h-3 w-3" />
                Очистити порівняння ({compareItems.length})
              </button>
            )}
          </div>

          {filteredCatalog.length === 0 ? (
            <div className="forge-surface flex flex-col items-center justify-center gap-2 py-12 text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                За заданими фільтрами нічого не знайдено
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                Спробуйте розширити діапазон цін або зняти обмеження фільтрів.
              </p>
              <button type="button" onClick={resetFilters} className="forge-btn forge-btn-accent mt-2">
                Скинути фільтри
              </button>
            </div>
          ) : concept === 'titanium' ? (
            /* Concept 02 Titanium Atelier: Editorial Architectural Hardware Cards */
            <div className="flex flex-col gap-2.5">
              {filteredCatalog.map((item) => {
                const isSelected = build.slots[item.category] === item.id;
                const severity = candidateSeverities.get(item.id) ?? 'UNKNOWN';
                const sevStyle = SEVERITY_STYLE[severity];
                const isCompared = compareIds.includes(item.id);
                return (
                  <article
                    key={item.id}
                    className={`rounded-[var(--radius-panel)] border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-[var(--accent-border)] bg-[var(--accent-muted)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
                            {item.brand}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[10px] ${sevStyle.bgClass}`}
                            style={{ color: sevStyle.colorVar }}
                          >
                            {sevStyle.label}
                          </span>
                        </div>
                        <h2 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                          {item.name}
                        </h2>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.summaryUk}
                        </p>
                        <div className="mt-2 font-mono text-[11px] text-[var(--text-muted)]">
                          {renderPrimarySpecs(item)}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <div className="text-right">
                          <div className="font-mono text-base font-semibold text-[var(--text-primary)]">
                            {formatUah(item.offer.priceUah)}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--text-muted)]">
                            {item.offer.seller ?? 'Недоступно'} · {formatObservedAt(item.offer.observedAt)}
                          </div>
                          <div className="font-mono text-[9px] text-[var(--text-secondary)]">
                            {item.offer.freshness} ·{' '}
                            {item.offer.inStock === true
                              ? 'В наявності'
                              : item.offer.inStock === false
                                ? 'Немає'
                                : 'Наявність: N/A'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {item.offer.productUrl && (
                            <button
                              type="button"
                              onClick={() => void handleOpenOfferUrl(item.offer.productUrl!)}
                              aria-label={`Відкрити пропозицію ${item.name} у магазині`}
                              className="forge-btn !px-2 !py-1"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleCompare(item.id)}
                            aria-label={`Додати ${item.name} до порівняння`}
                            aria-pressed={isCompared}
                            className={`forge-btn !px-2 !py-1 ${isCompared ? 'forge-btn-accent' : ''}`}
                          >
                            <GitCompare className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => selectComponent(item.category, item.id)}
                            className={`forge-btn !py-1 ${isSelected ? 'forge-btn-accent' : ''}`}
                          >
                            {isSelected && <Check className="h-3.5 w-3.5" />}
                            <span>{isSelected ? 'Обрано' : 'У збірку'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* Concept 01 Obsidian (Spacious Table) & Concept 03 Kinetic (High-Density CAD Matrix) */
            <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="px-3.5 py-2.5">Модель</th>
                    {concept === 'kinetic' && <th className="px-2.5 py-2.5">Код</th>}
                    <th className="px-3 py-2.5">Ключові параметри</th>
                    <th className="px-3 py-2.5">Сумісність</th>
                    <th className="px-3 py-2.5 text-right">Орієнтир (₴)</th>
                    <th className="px-3.5 py-2.5 text-right">Дія</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredCatalog.map((item) => {
                    const isSelected = build.slots[item.category] === item.id;
                    const severity = candidateSeverities.get(item.id) ?? 'UNKNOWN';
                    const sevStyle = SEVERITY_STYLE[severity];
                    const isCompared = compareIds.includes(item.id);
                    const cellPad = concept === 'kinetic' ? 'py-2' : 'py-3';

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent-muted)]'
                            : 'hover:bg-[var(--bg-surface)]'
                        }`}
                      >
                        <td className={`px-3.5 ${cellPad}`}>
                          <div className="font-semibold text-[var(--text-primary)]">{item.name}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {item.tierUk}
                          </div>
                        </td>
                        {concept === 'kinetic' && (
                          <td className={`px-2.5 ${cellPad} font-mono text-[10px] text-[var(--text-muted)]`}>
                            {item.id}
                          </td>
                        )}
                        <td className={`px-3 ${cellPad} font-mono text-[11px] text-[var(--text-secondary)]`}>
                          {renderPrimarySpecs(item)}
                        </td>
                        <td className={`px-3 ${cellPad}`}>
                          <span
                            className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[10px] ${sevStyle.bgClass}`}
                            style={{ color: sevStyle.colorVar }}
                          >
                            {sevStyle.label}
                          </span>
                        </td>
                        <td className={`px-3 ${cellPad} text-right`}>
                          <div className="font-mono font-semibold text-[var(--text-primary)]">
                            {formatUah(item.offer.priceUah)}
                          </div>
                          <div className="font-mono text-[9px] text-[var(--text-muted)]">
                            {item.offer.seller ?? 'N/A'} · {formatObservedAt(item.offer.observedAt)}
                          </div>
                          <div className="font-mono text-[9px] text-[var(--text-secondary)]">
                            {item.offer.freshness} ·{' '}
                            {item.offer.inStock === true
                              ? 'В наявності'
                              : item.offer.inStock === false
                                ? 'Немає'
                                : 'Наявність: N/A'}
                          </div>
                        </td>
                        <td className={`px-3.5 ${cellPad} text-right`}>
                          <div className="inline-flex items-center gap-1.5">
                            {item.offer.productUrl && (
                              <button
                                type="button"
                                onClick={() => void handleOpenOfferUrl(item.offer.productUrl!)}
                                aria-label={`Відкрити ${item.name} у магазині`}
                                className="forge-btn !px-2 !py-1"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleCompare(item.id)}
                              aria-label={`Порівняти ${item.name}`}
                              aria-pressed={isCompared}
                              title="Додати до порівняння (до 3 моделей)"
                              className={`forge-btn !px-2 !py-1 ${
                                isCompared ? 'forge-btn-accent' : ''
                              }`}
                            >
                              <GitCompare className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => selectComponent(item.category, item.id)}
                              className={`forge-btn !py-1 ${
                                isSelected ? 'forge-btn-accent' : ''
                              }`}
                            >
                              {isSelected && <Check className="h-3.5 w-3.5" />}
                              <span>{isSelected ? 'Обрано' : 'У збірку'}</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Side-by-side comparison tray (up to 3 items) */}
          {compareItems.length > 0 && (
            <div className="mt-4 rounded-[var(--radius-panel)] border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--accent)]">
                  Порівняння характеристик ({compareItems.length}/3)
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                {compareItems.map((item) => (
                  <div key={item.id} className="forge-surface flex flex-col gap-1.5 p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {item.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleCompare(item.id)}
                        aria-label={`Прибрати ${item.name} із порівняння`}
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="font-mono text-xs font-semibold text-[var(--accent)]">
                      {formatUah(item.offer.priceUah)}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                      {renderPrimarySpecs(item)}
                    </div>
                    <p className="text-[11px] leading-snug text-[var(--text-muted)]">
                      {item.summaryUk}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* RIGHT COLUMN: Docked Live Ultra 3D Preview + Editable Build Summary & Diagnostics */}
      <aside className="flex flex-col overflow-hidden bg-[var(--bg-elevated)]">
        <div className="relative h-[275px] shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <Suspense
            fallback={
              <div className="flex h-full w-full items-center justify-center font-mono text-xs text-[var(--text-muted)]">
                Завантаження Ultra 3D…
              </div>
            }
          >
            <ForgeViewport3D
              compact
              onSlotPicked={(slot) => {
                focusSlotIn3D(slot);
              }}
            />
          </Suspense>
          <button
            type="button"
            onClick={() => setLayout('studio')}
            className="forge-panel absolute right-2.5 bottom-2.5 z-10 flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)]"
          >
            <Maximize2 className="h-3 w-3 text-[var(--accent)]" />
            <span>На весь екран (Студія)</span>
          </button>
        </div>

        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2">
          <input
            type="text"
            aria-label="Назва поточної збірки"
            value={build.name}
            onChange={(e) => renameBuild(e.target.value)}
            onBlur={commitBuildName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitBuildName();
                e.currentTarget.blur();
              }
            }}
            className="w-full truncate rounded border border-transparent bg-transparent text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-subtle)] focus:border-[var(--accent-border)] focus:px-1.5"
          />
        </div>

        <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <div className="px-3.5 py-2.5">
            <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
              Разом ({validation.authority === 'JAVA_API' ? 'JAVA' : 'DEMO'})
            </div>
            <div className="mt-0.5 font-mono text-base font-semibold text-[var(--text-primary)]">
              {formatUah(validation.totalPriceUah)}
            </div>
          </div>
          <div className="px-3.5 py-2.5">
            <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
              Живлення / Запас
            </div>
            <div className="mt-0.5 font-mono text-sm font-semibold text-[var(--text-primary)]">
              {validation.estimatedPowerW} Вт{' '}
              <span className="text-xs font-normal text-[var(--text-muted)]">
                / БЖ ≥{validation.recommendedPsuW} Вт
              </span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5">
          <DiagnosticsPanel />
        </div>
      </aside>
    </main>
  );
};
