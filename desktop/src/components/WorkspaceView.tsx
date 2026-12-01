import React, { useMemo } from 'react';
import {
  ArrowUpDown,
  Check,
  Filter,
  GitCompare,
  Maximize2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentDto } from '../types/domain';
import { useForge } from '../store/useForgeStore';
import {
  formatUah,
  getComponentById,
  isCandidateCompatibleInPreview,
} from '../data/demoFixtures';
import { ForgeViewport3D } from '../scene/ForgeViewport3D';
import { CategoryIcon } from './Icons';
import { DiagnosticsPanel } from './DiagnosticsPanel';

function renderPrimarySpecs(item: ComponentDto): string {
  const parts: string[] = [];
  if (item.specs.socket) parts.push(item.specs.socket);
  if (item.specs.cores) parts.push(`${item.specs.cores} ядер`);
  if (item.specs.vramGb) parts.push(`${item.specs.vramGb} ГБ VRAM`);
  if (item.specs.memoryType) parts.push(item.specs.memoryType);
  if (item.specs.capacityGb && item.category === 'RAM') parts.push(`${item.specs.capacityGb} ГБ`);
  if (item.specs.capacityGb && item.category === 'STORAGE')
    parts.push(`${item.specs.capacityGb / 1000} ТБ`);
  if (item.specs.lengthMm) parts.push(`${item.specs.lengthMm} мм`);
  if (item.specs.maxGpuLengthMm) parts.push(`GPU ≤ ${item.specs.maxGpuLengthMm} мм`);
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
    filters,
    updateFilters,
    resetFilters,
    filteredCatalog,
    selectComponent,
    compareIds,
    toggleCompare,
    clearCompare,
    setLayout,
    focusSlotIn3D,
    experience,
  } = useForge();

  const compareItems = useMemo(
    () =>
      compareIds
        .map((id) => getComponentById(catalog, id))
        .filter((c): c is ComponentDto => c !== null),
    [compareIds, catalog],
  );

  const showSocketFilter = filters.category === 'CPU' || filters.category === 'MOTHERBOARD';
  const showLengthFilter = filters.category === 'GPU';

  return (
    <main className="forge-enter grid flex-1 grid-cols-[232px_1fr_356px] overflow-hidden bg-[var(--bg-canvas)] xl:grid-cols-[264px_1fr_392px]">
      {/* LEFT COLUMN: Categories + Multi-Criterion Filters (FR03) */}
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
              <button
                key={cat}
                type="button"
                onClick={() => updateFilters({ category: cat })}
                className={`flex items-center justify-between rounded-[var(--radius-control)] border px-2.5 py-2 text-left text-xs transition-colors ${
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
            );
          })}
        </div>

        <div className="my-4 h-px bg-[var(--border-subtle)]" />

        {/* Multi-criterion range & compatibility filters */}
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
          {/* Compatible-only toggle */}
          <label className="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
            <span className="text-xs text-[var(--text-primary)]">Лише сумісні зі збіркою</span>
            <input
              type="checkbox"
              checked={filters.compatibleOnly}
              onChange={(e) => updateFilters({ compatibleOnly: e.target.checked })}
              className="h-3.5 w-3.5 accent-[var(--accent)]"
            />
          </label>

          {/* Price range UAH */}
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
              Ціна (₴, DEMO)
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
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

          {/* Category-specific filter 1: Socket */}
          {showSocketFilter && (
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
                Сокет платформи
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
          )}

          {/* Category-specific filter 2: GPU Max Length */}
          {showLengthFilter && (
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between font-mono text-[10px] uppercase text-[var(--text-muted)]">
                <span>Макс. довжина GPU</span>
                <span className="text-[var(--accent)]">
                  {filters.maxLengthMm ? `${filters.maxLengthMm} мм` : 'Без ліміту'}
                </span>
              </div>
              <input
                type="range"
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
          )}

          {experience === 'beginner' && (
            <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Порада:</strong> увімкніть «Лише
              сумісні», щоб приховати моделі з конфліктами сокета, DDR чи габаритів корпусу.
            </div>
          )}
        </div>
      </aside>

      {/* CENTER COLUMN: Search Bar + Precision Spec Table + Comparison Matrix */}
      <section className="flex min-w-0 flex-col overflow-hidden border-r border-[var(--border-subtle)]">
        {/* Search & Sort Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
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

        {/* Precision Engineering Table */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h1 className="text-sm font-semibold text-[var(--text-primary)]">
                {CATEGORY_META[filters.category].labelUk}
              </h1>
              <p className="text-[11px] text-[var(--text-muted)]">
                Знайдено {filteredCatalog.length} позицій · Джерело: локальні DEMO_FIXTURE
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
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="px-3.5 py-2.5">Модель</th>
                    <th className="px-3 py-2.5">Ключові параметри</th>
                    <th className="px-3 py-2.5">Сумісність</th>
                    <th className="px-3 py-2.5 text-right">Орієнтир (₴)</th>
                    <th className="px-3.5 py-2.5 text-right">Дія</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredCatalog.map((item) => {
                    const isSelected = build.slots[item.category] === item.id;
                    const isCompatible = isCandidateCompatibleInPreview(item, build.slots, catalog);
                    const isCompared = compareIds.includes(item.id);

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent-muted)]'
                            : 'hover:bg-[var(--bg-surface)]'
                        }`}
                      >
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-[var(--text-primary)]">{item.name}</div>
                          <div className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            {item.tierUk}
                          </div>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-[var(--text-secondary)]">
                          {renderPrimarySpecs(item)}
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-flex items-center rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[10px] ${
                              isCompatible
                                ? 'border-emerald-500/25 bg-emerald-500/10 text-[var(--status-pass)]'
                                : 'border-red-500/35 bg-red-500/10 text-[var(--status-conflict)]'
                            }`}
                          >
                            {isCompatible ? 'PASS' : 'CONFLICT'}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="font-mono font-semibold text-[var(--text-primary)]">
                            {formatUah(item.offer.priceUah)}
                          </div>
                          <div className="font-mono text-[9px] text-[var(--text-muted)]">
                            {item.offer.freshness}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => toggleCompare(item.id)}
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

      {/* RIGHT COLUMN: Docked Live Ultra 3D Preview + Build Summary & Diagnostics */}
      <aside className="flex flex-col overflow-hidden bg-[var(--bg-elevated)]">
        {/* Live 3D viewport with 1-click expand into Studio */}
        <div className="relative h-[285px] shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <ForgeViewport3D
            compact
            onSlotPicked={(slot) => {
              focusSlotIn3D(slot);
            }}
          />
          <button
            type="button"
            onClick={() => setLayout('studio')}
            className="forge-panel absolute right-2.5 bottom-2.5 z-10 flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-border)]"
          >
            <Maximize2 className="h-3 w-3 text-[var(--accent)]" />
            <span>На весь екран (Студія)</span>
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <div className="px-3.5 py-2.5">
            <div className="font-mono text-[10px] uppercase text-[var(--text-muted)]">
              Разом (DEMO)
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

        {/* Full Diagnostic Ledger */}
        <div className="flex-1 overflow-y-auto p-3.5">
          <DiagnosticsPanel />
        </div>
      </aside>
    </main>
  );
};
