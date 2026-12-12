import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  Filter,
  GitCompare,
  Info,
  Maximize2,
  PackageOpen,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  Trash2,
  X,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentDto, StorageInterface } from '../types/domain';
import { useForge } from '../store/useForgeStore';
import { formatObservedAt, formatUah, getComponentById } from '../data/buildSchema';
import { formatIsoDateShortUk, MAX_PRICE_UAH } from '../data/localPrices';
import { resolveEffectiveComponentPrice } from '../data/budget';
import {
  CSV_IMPORT_NEXT_ACTION_UK,
  NO_PRICES_NEXT_ACTION_UK,
  PARTIAL_PRICES_NEXT_ACTION_UK,
} from '../data/emptyStateMessages';
import { openSafeExternalUrl } from '../data/apiClient';
import { CategoryIcon, StatusIndicatorIcon } from './Icons';
import { DiagnosticsPanel, SEVERITY_STYLE } from './DiagnosticsPanel';
import { UpgradePanel } from './UpgradePanel';
import { CatalogCrudModal, type CatalogModalMode } from './CatalogCrudModal';

const ForgeViewport3D = lazy(() => import('../scene/ForgeViewport3D'));
const MAX_CSV_IMPORT_BYTES = 4 * 1024 * 1024;

const STORAGE_INTERFACE_LABELS: Record<StorageInterface, string> = {
  NVME_M2: 'NVMe M.2',
  SATA_M2: 'SATA M.2',
  SATA_25: 'SATA 2.5"',
  SATA_35: 'SATA 3.5"',
};

function getPrimarySpecChips(item: ComponentDto): string[] {
  const parts: string[] = [];
  if (item.specs.socket) parts.push(item.specs.socket);
  if (item.specs.cores) parts.push(`${item.specs.cores} ядер`);
  if (item.specs.m2Slots) parts.push(`${item.specs.m2Slots}×M.2`);
  if (item.specs.vramGb) parts.push(`${item.specs.vramGb} ГБ VRAM`);
  if (item.specs.memoryType) parts.push(item.specs.memoryType);
  if (item.specs.capacityGb && item.category === 'MEMORY') parts.push(`${item.specs.capacityGb} ГБ`);
  if (item.specs.storageInterface) parts.push(STORAGE_INTERFACE_LABELS[item.specs.storageInterface]);
  if (item.specs.capacityGb && item.category === 'STORAGE')
    parts.push(`${item.specs.capacityGb / 1000} ТБ`);
  if (item.specs.lengthMm) parts.push(`${item.specs.lengthMm} мм`);
  if (item.specs.maxGpuLengthMm) parts.push(`GPU ≤ ${item.specs.maxGpuLengthMm} мм`);
  if (item.specs.maxRadiatorMm) parts.push(`Радіатор ≤ ${item.specs.maxRadiatorMm} мм`);
  if (item.specs.coolerType === 'AIO' || item.specs.coolerType === 'AIO_360') {
    parts.push(`AIO${item.specs.radiatorSizeMm ? ` ${item.specs.radiatorSizeMm} мм` : ''}`);
  } else if (item.specs.coolerType === 'AIR') {
    parts.push('Повітря');
  }
  if (item.specs.coolerHeightMm) parts.push(`H ${item.specs.coolerHeightMm} мм`);
  if (item.specs.wattageW)
    parts.push(`${item.specs.wattageW} Вт ${item.specs.efficiency ?? ''}`.trim());
  if (item.specs.tdpW) parts.push(`${item.specs.tdpW} Вт TDP`);
  return parts;
}

export const WorkspaceView: React.FC = () => {
  const {
    build,
    catalog,
    reloadCatalog,
    validation,
    localPrices,
    csvImportErrorUk,
    setCsvImportErrorUk,
    clearCsvImportError,
    importPricesCsv,
    budgetEvaluation,
    filters,
    updateFilters,
    resetFilters,
    filteredCatalog,
    javaCompatibleIds,
    selectComponent,
    renameBuild,
    commitBuildName,
    setBudgetUah,
    setManualPrice,
    compareIds,
    toggleCompare,
    clearCompare,
    setLayout,
    focusSlotIn3D,
    experience,
    showToast,
  } = useForge();

  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<'diagnostics' | 'upgrades'>('diagnostics');
  const [catalogModal, setCatalogModal] = useState<CatalogModalMode | null>(null);
  const activeSlotComponentId = build.slots[filters.category];
  const savedManualPrice = activeSlotComponentId
    ? build.manualPrices[activeSlotComponentId]?.priceUah
    : undefined;
  // Decoupled draft string prevents mid-keystroke deletion when typing "0.50" or "12." (P1-4)
  const [manualDraft, setManualDraft] = useState<string>(() =>
    savedManualPrice !== undefined ? String(savedManualPrice) : '',
  );

  useEffect(() => {
    setManualDraft(savedManualPrice !== undefined ? String(savedManualPrice) : '');
  }, [activeSlotComponentId, savedManualPrice]);

  const compareItems = useMemo(
    () =>
      compareIds
        .map((id) => getComponentById(catalog, id))
        .filter((c): c is ComponentDto => c !== null),
    [compareIds, catalog],
  );

  // Authoritative Java What-If compatibility (`compatibleWith=<remoteBuildId>`):
  // Java What-If excludes candidates that introduce a new CONFLICT, while keeping WARNING/UNKNOWN candidates,
  // so we label matched items accurately as NO_CONFLICT ("Без CONFLICT"), NEVER a false green PASS (FR05).
  const candidateCompatStatus = useMemo(() => {
    const map = new Map<string, 'NO_CONFLICT' | 'CONFLICT' | 'UNKNOWN'>();
    for (const item of filteredCatalog) {
      if (javaCompatibleIds === null) {
        map.set(item.id, 'UNKNOWN');
      } else {
        map.set(item.id, javaCompatibleIds.has(item.id) ? 'NO_CONFLICT' : 'CONFLICT');
      }
    }
    return map;
  }, [filteredCatalog, javaCompatibleIds]);

  const handleOpenOfferUrl = async (url: string) => {
    const res = await openSafeExternalUrl(url);
    if (!res.ok) {
      showToast('Небезпечне або некоректне посилання відхилено.');
    }
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_CSV_IMPORT_BYTES) {
      const msg = 'Файл завеликий: максимальний розмір CSV-файлу цін — 4 МБ.';
      setCsvImportErrorUk(msg);
      showToast(msg);
      return;
    }
    let raw: string;
    try {
      raw = await file.text();
    } catch {
      const msg = 'Не вдалося прочитати вибраний CSV-файл цін з диска.';
      setCsvImportErrorUk(msg);
      showToast(msg);
      return;
    }
    const res = await importPricesCsv(raw);
    if (!res.ok) {
      showToast(res.errorUk);
    }
  };

  const categoryTotalCount = useMemo(
    () => catalog.filter((c) => c.category === filters.category).length,
    [catalog, filters.category],
  );

  return (
    <main className="forge-panel-enter grid min-h-0 flex-1 grid-cols-[224px_minmax(0,1fr)_296px] overflow-hidden bg-[var(--bg-canvas)] xl:grid-cols-[236px_minmax(0,1fr)_352px] 2xl:grid-cols-[252px_minmax(0,1fr)_388px]">
      {/* LEFT COLUMN: Categories + Technical Spec Filters for ALL 8 categories (FR03 + Claude PR #6) */}
      <aside
        aria-label="Категорії та фільтри каталогу"
        className="flex min-w-0 flex-col overflow-y-auto border-r border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-4 xl:px-4"
      >
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="forge-kicker">Категорії</span>
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[12px] text-[var(--text-secondary)]">
            {CATEGORY_ORDER.filter((c) => build.slots[c]).length}/8
          </span>
        </div>

        <div className="flex flex-col gap-1">
          {CATEGORY_ORDER.map((cat) => {
            const active = filters.category === cat;
            const slotId = build.slots[cat];
            const picked = getComponentById(catalog, slotId);
            return (
              <div key={cat} className="flex min-w-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => updateFilters({ category: cat })}
                  className={`forge-pressable flex min-w-0 flex-1 items-center justify-between gap-1.5 rounded-[var(--radius-control)] border px-2 py-2 text-left text-[14px] xl:px-3 xl:text-[15px] ${
                    active
                      ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <CategoryIcon
                      category={cat}
                      className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[var(--accent)]' : ''}`}
                    />
                    <span className="min-w-0 break-words leading-snug font-medium">
                      {CATEGORY_META[cat].labelUk}
                    </span>
                  </span>
                  <span
                    className="flex shrink-0 items-center"
                    title={
                      picked
                        ? `Обрано: ${picked.name}`
                        : slotId
                          ? `ID відсутній у каталозі: ${slotId}`
                          : 'Не обрано'
                    }
                  >
                    {picked ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-[var(--status-pass)]"
                        aria-hidden="true"
                      />
                    ) : slotId ? (
                      <AlertTriangle
                        className="h-3.5 w-3.5 text-[var(--status-warning)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <span className="font-mono text-[13px] text-[var(--text-muted)]">—</span>
                    )}
                  </span>
                </button>
                {slotId && (
                  <button
                    type="button"
                    onClick={() => selectComponent(cat, null)}
                    aria-label={`Очистити слот ${CATEGORY_META[cat].labelUk}`}
                    title="Прибрати зі збірки"
                    className="forge-pressable shrink-0 rounded-[var(--radius-control)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--status-conflict)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="my-4 h-px bg-[var(--border-subtle)]" />

        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold tracking-[0.06em] uppercase text-[var(--text-muted)]">
            <Filter className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Технічні фільтри</span>
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="forge-pressable flex items-center gap-1 rounded-[var(--radius-control)] px-1.5 py-0.5 text-[13px] text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Скинути</span>
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-3.5">
          <label className="forge-pressable flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 hover:border-[var(--border-strong)]">
            <span className="text-[14px] font-medium text-[var(--text-primary)]">
              Приховати несумісні
            </span>
            <input
              type="checkbox"
              aria-label="Приховати несумісні"
              checked={filters.compatibleOnly}
              onChange={(e) => updateFilters({ compatibleOnly: e.target.checked })}
              className="h-4 w-4 shrink-0 accent-[var(--accent)]"
            />
          </label>

          {/* CPU Filters (Socket incl. AM4 + Max TDP) */}
          {filters.category === 'CPU' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Сокет процесора
                </span>
                <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-4 xl:gap-1">
                  {(['ALL', 'AM5', 'AM4', 'LGA1700'] as const).map((sock) => (
                    <button
                      key={sock}
                      type="button"
                      onClick={() => updateFilters({ socketFilter: sock })}
                      className={`rounded-[var(--radius-control)] border px-1.5 py-1.5 font-mono text-[13px] transition-colors ${
                        filters.socketFilter === sock
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {sock === 'ALL' ? 'Усі' : sock}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-col gap-0.5 text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]">
                  <span>Макс. TDP CPU</span>
                  <span className="whitespace-nowrap font-mono text-[var(--accent)]">
                    {filters.maxTdpW ? `≤ ${filters.maxTdpW} Вт` : 'Усі'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Максимальний TDP процесора"
                  min={65}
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

          {/* Motherboard Filters (Socket incl. AM4 + Min M.2 slots) */}
          {filters.category === 'MOTHERBOARD' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Сокет плати
                </span>
                <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-4 xl:gap-1">
                  {(['ALL', 'AM5', 'AM4', 'LGA1700'] as const).map((sock) => (
                    <button
                      key={sock}
                      type="button"
                      onClick={() => updateFilters({ socketFilter: sock })}
                      className={`rounded-[var(--radius-control)] border px-1.5 py-1.5 font-mono text-[13px] transition-colors ${
                        filters.socketFilter === sock
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {sock === 'ALL' ? 'Усі' : sock}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Мінімум слотів M.2
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {[null, 1, 2, 3, 4].map((cnt) => (
                    <button
                      key={String(cnt)}
                      type="button"
                      onClick={() => updateFilters({ minM2Slots: cnt })}
                      className={`rounded-[var(--radius-control)] border py-1.5 font-mono text-[14px] transition-colors ${
                        filters.minM2Slots === cnt
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {cnt === null ? 'Усі' : `≥${cnt}`}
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
                <div className="flex flex-col gap-0.5 text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]">
                  <span>Макс. довжина GPU</span>
                  <span className="whitespace-nowrap font-mono text-[var(--accent)]">
                    {filters.maxLengthMm ? `${filters.maxLengthMm} мм` : 'Без ліміту'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Максимальна довжина відеокарти"
                  min={220}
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
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Мінімум VRAM
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[null, 8, 12, 16].map((gb) => (
                    <button
                      key={String(gb)}
                      type="button"
                      onClick={() => updateFilters({ minVramGb: gb })}
                      className={`rounded-[var(--radius-control)] border py-1.5 font-mono text-[14px] transition-colors ${
                        filters.minVramGb === gb
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {gb === null ? 'Усі' : `${gb}G`}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* MEMORY Filters (DDR Type + Min Capacity) */}
          {filters.category === 'MEMORY' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Тип пам’яті
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['ALL', 'DDR5', 'DDR4'] as const).map((mem) => (
                    <button
                      key={mem}
                      type="button"
                      onClick={() => updateFilters({ memoryTypeFilter: mem })}
                      className={`rounded-[var(--radius-control)] border py-1.5 font-mono text-[14px] transition-colors ${
                        filters.memoryTypeFilter === mem
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {mem === 'ALL' ? 'Усі' : mem}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Обсяг ОЗП (мін.)
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {[null, 32, 64].map((gb) => (
                    <button
                      key={String(gb)}
                      type="button"
                      onClick={() => updateFilters({ minRamCapacityGb: gb })}
                      className={`rounded-[var(--radius-control)] border py-1.5 font-mono text-[14px] transition-colors ${
                        filters.minRamCapacityGb === gb
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {gb === null ? 'Усі' : `${gb} ГБ`}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Storage Filters (Min Capacity + Storage Interface per Claude PR #6 Storage.java — FR03 >=2 filters) */}
          {filters.category === 'STORAGE' && (
            <>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Мінімальний обсяг накопичувача
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[null, 1000, 2000, 4000].map((gb) => (
                    <button
                      key={String(gb)}
                      type="button"
                      onClick={() => updateFilters({ minStorageCapacityGb: gb })}
                      className={`rounded-[var(--radius-control)] border py-1.5 font-mono text-[14px] transition-colors ${
                        filters.minStorageCapacityGb === gb
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {gb === null ? 'Усі' : `${gb / 1000}ТБ`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Інтерфейс накопичувача
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['ALL', 'Усі'],
                      ['NVME_M2', 'NVMe M.2'],
                      ['SATA_M2', 'SATA M.2'],
                      ['SATA_25', 'SATA 2.5"'],
                      ['SATA_35', 'SATA 3.5"'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateFilters({ storageInterfaceFilter: val })}
                      className={`rounded-[var(--radius-control)] border py-1.5 font-mono text-[14px] transition-colors ${
                        filters.storageInterfaceFilter === val
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {lbl}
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
                <div className="flex flex-col gap-0.5 text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]">
                  <span>Мін. потужність БЖ</span>
                  <span className="whitespace-nowrap font-mono text-[var(--accent)]">
                    {filters.minWattageW ? `≥ ${filters.minWattageW} Вт` : 'Усі'}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Мінімальна потужність блока живлення"
                  min={550}
                  max={1000}
                  step={50}
                  value={filters.minWattageW ?? 550}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    updateFilters({ minWattageW: val <= 550 ? null : val });
                  }}
                  className="w-full accent-[var(--accent)]"
                />
              </div>
              <label className="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                <span className="text-[15px] text-[var(--text-primary)]">Лише ATX 3.1 (12V-2x6)</span>
                <input
                  type="checkbox"
                  checked={filters.atx31Only}
                  onChange={(e) => updateFilters({ atx31Only: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[var(--accent)]"
                />
              </label>
            </>
          )}

          {/* Case Filters (Min GPU clearance + Min AIO Radiator support) */}
          {filters.category === 'CASE' && (
            <>
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-col gap-0.5 text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]">
                  <span>Мін. запас під GPU</span>
                  <span className="whitespace-nowrap font-mono text-[var(--accent)]">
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
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Підтримка радіатора СВО
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {[null, 240, 360].map((rad) => (
                    <button
                      key={String(rad)}
                      type="button"
                      onClick={() => updateFilters({ minRadiatorMm: rad })}
                      className={`rounded-[var(--radius-control)] border px-1 py-1.5 font-mono text-[13px] transition-colors ${
                        filters.minRadiatorMm === rad
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {rad === null ? 'Усі' : `≥${rad}`}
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
                <span className="text-[13px] font-medium tracking-[0.08em] uppercase text-[var(--text-muted)]">
                  Тип охолодження
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['ALL', 'Усі'],
                      ['AIR', 'Повітря'],
                      ['AIO_360', 'AIO'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateFilters({ coolerTypeFilter: val })}
                      className={`rounded-[var(--radius-control)] border px-1 py-1.5 font-mono text-[13px] transition-colors ${
                        filters.coolerTypeFilter === val
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-col gap-0.5 text-[13px] font-medium tracking-[0.06em] uppercase text-[var(--text-muted)]">
                  <span>Макс. висота кулера</span>
                  <span className="whitespace-nowrap font-mono text-[var(--accent)]">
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
            <div className="rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] p-3 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Порада:</strong> увімкніть «Приховати
              несумісні», щоб бачити лише сумісні моделі.
            </div>
          )}
        </div>
      </aside>

      {/* CENTER COLUMN: Search + Polished Obsidian Engineering Catalog + Comparison Matrix */}
      <section className="flex min-w-0 flex-col overflow-hidden border-r border-[var(--border-subtle)]">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 xl:px-5 xl:py-3.5">
          <div className="relative min-w-[160px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              aria-label="Текстовий пошук по каталогу"
              value={filters.query}
              onChange={(e) => updateFilters({ query: e.target.value })}
              placeholder={`Пошук: ${CATEGORY_META[filters.category].shortUk}…`}
              className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--accent-border)]"
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <select
              aria-label="Сортування каталогу"
              value={filters.sortBy}
              onChange={(e) =>
                updateFilters({
                  sortBy: e.target.value as typeof filters.sortBy,
                })
              }
              className="max-w-[180px] rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[14px] text-[var(--text-primary)] xl:max-w-none xl:px-3 xl:text-[15px]"
            >
              <option value="name_asc">Назва (A–Z)</option>
              <option value="power_desc">TDP / Потужність</option>
              <option value="price_asc">Орієнтир ціни: за зростанням</option>
              <option value="price_desc">Орієнтир ціни: за спаданням</option>
            </select>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 xl:px-5 2xl:px-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]">
                <CategoryIcon category={filters.category} className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="forge-display text-[22px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
                    {CATEGORY_META[filters.category].labelUk}
                  </h1>
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 font-mono text-[13px] text-[var(--text-secondary)]">
                    {filteredCatalog.length}
                  </span>
                </div>
                <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
                  Знайдено {filteredCatalog.length} позицій · Локальний каталог
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {compareItems.length > 0 && (
                <button type="button" onClick={clearCompare} className="forge-btn text-[14px]">
                  <X className="h-3.5 w-3.5" />
                  Очистити порівняння ({compareItems.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setCatalogModal({ type: 'import-export' })}
                className="forge-btn text-[14px]"
                title="Імпорт та експорт каталогу у форматі JSON"
              >
                <FileJson className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Імпорт / Експорт каталогу</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setCatalogModal({ type: 'create', initialCategory: filters.category })
                }
                className="forge-btn forge-btn-accent text-[14px]"
                title="Додати новий компонент до локального каталогу"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Додати компонент</span>
              </button>
            </div>
          </div>

          {filteredCatalog.length === 0 ? (
            <div className="forge-surface forge-panel-enter flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
              {categoryTotalCount === 0 ? (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--accent)]">
                    <PackageOpen className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="forge-display text-[18px] font-semibold text-[var(--text-primary)]">
                    У категорії «{CATEGORY_META[filters.category].labelUk}» ще немає компонентів
                  </p>
                  <p className="max-w-[440px] text-[15px] leading-relaxed text-[var(--text-muted)]">
                    Локальний каталог порожній для цієї категорії — додайте модель вручну або
                    імпортуйте каталог JSON.
                  </p>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCatalogModal({ type: 'create', initialCategory: filters.category })
                      }
                      className="forge-btn forge-btn-accent"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Додати компонент</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogModal({ type: 'import-export' })}
                      className="forge-btn"
                    >
                      <FileJson className="h-3.5 w-3.5 text-[var(--accent)]" />
                      <span>Імпорт каталогу JSON</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
                    <SearchX className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="forge-display text-[18px] font-semibold text-[var(--text-primary)]">
                    {filters.query.trim()
                      ? `За запитом «${filters.query.trim()}» нічого не знайдено`
                      : 'За заданими фільтрами нічого не знайдено'}
                  </p>
                  <p className="max-w-[460px] text-[15px] leading-relaxed text-[var(--text-muted)]">
                    {filters.compatibleOnly
                      ? `Увімкнено «Приховати несумісні»: серед моделей категорії (${categoryTotalCount} поз.) можуть бути приховані несумісні з поточною збіркою. Вимкніть цей перемикач або скиньте фільтри.`
                      : `У категорії доступно ${categoryTotalCount} поз. Спробуйте очистити пошуковий запит або послабити технічні обмеження.`}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="forge-btn forge-btn-accent"
                    >
                      Скинути фільтри
                    </button>
                    {filters.compatibleOnly && (
                      <button
                        type="button"
                        onClick={() => updateFilters({ compatibleOnly: false })}
                        className="forge-btn"
                      >
                        Показати всі моделі
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <div
              role="region"
              aria-label="Каталог компонентів"
              className="flex flex-col gap-3"
            >
              {filteredCatalog.map((item) => {
                const isSelected = build.slots[item.category] === item.id;
                const compatStatus = candidateCompatStatus.get(item.id) ?? 'UNKNOWN';
                const badgeStyle =
                  compatStatus === 'CONFLICT'
                    ? {
                        label: SEVERITY_STYLE.CONFLICT.labelUk,
                        colorVar: '#fca5a5',
                        bgClass: 'border-red-400/50 bg-[color-mix(in_srgb,var(--bg-canvas)_78%,#ef4444_22%)]',
                      }
                    : compatStatus === 'NO_CONFLICT'
                      ? {
                          label: 'Сумісно',
                          colorVar: '#7dd3fc',
                          bgClass: 'border-sky-400/40 bg-sky-400/12',
                        }
                      : {
                          label: SEVERITY_STYLE.UNKNOWN.labelUk,
                          colorVar: '#cbd5e1',
                          bgClass: 'border-slate-400/40 bg-[color-mix(in_srgb,var(--bg-canvas)_82%,#94a3b8_18%)]',
                        };
                const isCompared = compareIds.includes(item.id);
                const effPrice = resolveEffectiveComponentPrice(
                  item,
                  build.manualPrices,
                  localPrices,
                );
                const specChips = getPrimarySpecChips(item);

                return (
                  <article
                    key={item.id}
                    data-component-id={item.id}
                    className={`forge-surface forge-interactive flex flex-col gap-3 p-4 ${
                      isSelected
                        ? 'border-[var(--accent-border)] bg-[color-mix(in_srgb,var(--accent)_9%,var(--bg-surface))]'
                        : ''
                    }`}
                  >
                    {/* Row 1: Identity + Prominent Tabular Price */}
                    <div className="flex flex-col gap-1">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                          <h2 className="forge-display text-[16px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] [overflow-wrap:anywhere]">
                            {item.name}
                          </h2>
                          {isSelected && (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-muted)] px-2 py-0.5 font-mono text-[12px] font-medium text-[var(--accent-hover)]">
                              <Check className="h-3 w-3" aria-hidden="true" />
                              У збірці
                            </span>
                          )}
                        </div>
                        <div className="forge-metric shrink-0 whitespace-nowrap text-right text-[18px] font-bold text-[var(--text-primary)]">
                          {formatUah(effPrice.unitPriceUah)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <p className="text-[14px] text-[var(--text-muted)]">
                          {item.tierUk}
                        </p>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 font-mono text-[12px] text-[var(--text-muted)]">
                          <span>
                            {effPrice.source === 'MANUAL'
                              ? `Вручну · ${formatObservedAt(effPrice.timestamp)}`
                              : effPrice.source === 'LOCAL'
                                ? `${effPrice.seller ?? 'Локальний'} · ціна станом на ${formatIsoDateShortUk(effPrice.timestamp)}`
                                : effPrice.source === 'UNKNOWN'
                                  ? 'Немає ціни'
                                  : `${effPrice.seller ?? 'Ринок'} · ${formatObservedAt(effPrice.timestamp)}`}
                          </span>
                          <span className="rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[12px] text-[var(--text-secondary)]">
                            {effPrice.source === 'LOCAL'
                              ? 'Файл цін'
                              : effPrice.source === 'MANUAL'
                                ? 'Вручну'
                                : effPrice.source === 'LIVE'
                                  ? 'Онлайн'
                                  : 'Без ціни'}
                            {effPrice.source === 'LIVE' && effPrice.availabilityNoteUk
                              ? ` · ${effPrice.availabilityNoteUk}`
                              : ''}
                          </span>
                          {effPrice.isAgedOver30Days && (
                            <span className="inline-flex items-center gap-1 text-[var(--status-warning)]">
                              <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>може бути неактуальною</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Row 2: Scannable Spec Chips + Immediate Non-Color-Only Compatibility Badge */}
                    <div className="flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {specChips.map((chip) => (
                          <span
                            key={chip}
                            className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[13px] text-[var(--text-secondary)]"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>

                      <span
                        title={
                          compatStatus === 'NO_CONFLICT'
                            ? 'Не створює критичних конфліктів із поточною збіркою; повна перевірка виконується після додавання у збірку.'
                            : compatStatus === 'CONFLICT'
                              ? 'Додавання цієї моделі створює критичний конфлікт сумісності.'
                              : 'Сумісність іще не перевірена або бракує даних.'
                        }
                        className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-pill)] border px-2.5 py-1 font-mono text-[13px] font-semibold ${badgeStyle.bgClass}`}
                        style={{ color: badgeStyle.colorVar }}
                      >
                        <StatusIndicatorIcon status={compatStatus} className="h-3.5 w-3.5 shrink-0" />
                        <span>{badgeStyle.label}</span>
                      </span>
                    </div>

                    {/* Row 3: Action Footer (quiet utility icons left, primary CTA right) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {effPrice.productUrl && (
                          <button
                            type="button"
                            onClick={() => void handleOpenOfferUrl(effPrice.productUrl!)}
                            aria-label={`Відкрити ${item.name} у магазині`}
                            title="Відкрити пропозицію в магазині"
                            className="forge-btn !min-h-[34px] !px-2.5 !py-1 text-[13px]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden 2xl:inline">Магазин</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setCatalogModal({ type: 'edit', component: item })}
                          aria-label={`Редагувати ${item.name}`}
                          title="Редагувати характеристики в каталозі"
                          className="forge-btn !min-h-[34px] !px-2.5 !py-1 text-[13px]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setCatalogModal({
                              type: 'delete',
                              component: item,
                              usedInBuild: build.entries.some((e) => e.componentId === item.id),
                            })
                          }
                          aria-label={`Видалити ${item.name} з каталогу`}
                          title="Видалити компонент із каталогу"
                          className="forge-btn !min-h-[34px] !px-2.5 !py-1 text-[13px] hover:!border-red-500/40 hover:!text-[var(--status-conflict)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompare(item.id)}
                          aria-label={`Порівняти ${item.name}`}
                          aria-pressed={isCompared}
                          title="Додати до порівняння (до 3 моделей)"
                          className={`forge-btn !min-h-[34px] !px-2.5 !py-1 text-[13px] ${
                            isCompared
                              ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]'
                              : ''
                          }`}
                        >
                          <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden xl:inline">
                            {isCompared ? 'У порівнянні' : 'Порівняти'}
                          </span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => selectComponent(item.category, item.id)}
                        className={`forge-btn !min-h-[36px] shrink-0 whitespace-nowrap !px-3.5 !py-1.5 text-[14px] ${
                          isSelected
                            ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent-hover)]'
                            : ''
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>{isSelected ? 'Обрано' : 'У збірку'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Side-by-side comparison tray (up to 3 items) */}
          {compareItems.length > 0 && (
            <div className="forge-panel-enter mt-5 rounded-[var(--radius-panel)] border border-[var(--accent-border)] bg-[var(--bg-elevated)] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="forge-kicker text-[var(--accent)]">
                  Порівняння характеристик ({compareItems.length}/3)
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {compareItems.map((item) => {
                  const effPrice = resolveEffectiveComponentPrice(
                    item,
                    build.manualPrices,
                    localPrices,
                  );
                  return (
                    <div key={item.id} className="forge-surface forge-interactive flex flex-col gap-2 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="forge-display text-[15px] font-semibold text-[var(--text-primary)]">
                          {item.name}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleCompare(item.id)}
                          aria-label={`Прибрати ${item.name} із порівняння`}
                          className="forge-pressable rounded-[var(--radius-xs)] p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-baseline justify-between gap-1 font-mono text-[15px]">
                        <span className="font-semibold text-[var(--accent)]">
                          {formatUah(effPrice.unitPriceUah)}
                        </span>
                        <span className="text-[12px] text-[var(--text-muted)]">
                          {effPrice.source === 'LOCAL'
                            ? `${effPrice.seller ?? 'Локальний'} · ціна станом на ${formatIsoDateShortUk(effPrice.timestamp)}`
                            : effPrice.source === 'MANUAL'
                              ? `Вручну · ${formatObservedAt(effPrice.timestamp)}`
                              : effPrice.source}
                        </span>
                      </div>
                      {effPrice.isAgedOver30Days && (
                        <div className="inline-flex items-center gap-1 font-mono text-[12px] text-[var(--status-warning)]">
                          <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>може бути неактуальною</span>
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1">
                        {getPrimarySpecChips(item).map((chip) => (
                          <span
                            key={chip}
                            className="rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[12px] text-[var(--text-secondary)]"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>
                      <p className="text-[14px] leading-relaxed text-[var(--text-muted)]">
                        {item.summaryUk}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <CatalogCrudModal
          modal={catalogModal}
          onClose={() => setCatalogModal(null)}
          onCatalogChanged={async (toastUk, switchCategory) => {
            const refreshed = await reloadCatalog();
            if (!refreshed.ok) {
              return refreshed;
            }
            if (switchCategory && switchCategory !== filters.category) {
              updateFilters({ category: switchCategory });
            }
            showToast(toastUk);
            return { ok: true };
          }}
        />
      </section>

      {/* RIGHT COLUMN: Docked 3D Preview + Editable Build, FR09/FR10 Offline Budget & CSV Prices + Diagnostics */}
      <aside className="flex flex-col overflow-hidden bg-[var(--bg-elevated)]">
        <div className="relative h-[152px] shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] xl:h-[212px] 2xl:h-[248px]">
          <Suspense
            fallback={
              <div className="flex h-full w-full items-center justify-center text-[15px] text-[var(--text-muted)]">
                Завантаження 3D-прев’ю…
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
            className="forge-panel forge-pressable absolute right-3 bottom-3 z-10 flex items-center gap-1.5 px-3 py-1.5 text-[14px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-border)]"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Студія</span>
          </button>
        </div>

        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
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
              className="forge-display w-full truncate rounded-[var(--radius-xs)] border border-transparent bg-transparent text-[18px] font-bold tracking-[-0.015em] text-[var(--text-primary)] hover:border-[var(--border-subtle)] focus:border-[var(--accent-border)] focus:px-1.5"
            />
            <span
              title="3D-модель є орієнтовною візуалізацією габаритів"
              className="shrink-0 text-[var(--text-muted)]"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>

          {/* PRD v1.2 FR09 & FR10 Offline Budget Control + Manual Price Override + CSV Import */}
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label
                className="text-[12px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]"
                htmlFor="forge-budget-input"
              >
                Бюджет (₴)
              </label>
              <input
                id="forge-budget-input"
                type="number"
                min={0}
                step={1000}
                placeholder="Напр. 90000"
                value={build.budgetUah ?? ''}
                onChange={(e) => setBudgetUah(e.target.value ? Number(e.target.value) : null)}
                className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-mono text-[14px] text-[var(--text-primary)]"
              />
            </div>

            {activeSlotComponentId ? (
              <div className="flex flex-col gap-1">
                <label
                  className="truncate text-[12px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]"
                  htmlFor="forge-manual-price-input"
                >
                  Ручна · {CATEGORY_META[filters.category].shortUk}
                </label>
                <input
                  id="forge-manual-price-input"
                  type="text"
                  inputMode="decimal"
                  aria-label={`Ручна ціна для ${CATEGORY_META[filters.category].labelUk}`}
                  placeholder="Ввести ₴"
                  value={manualDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setManualDraft(raw);
                    const trimmed = raw.trim().replace(',', '.');
                    if (trimmed === '') {
                      setManualPrice(activeSlotComponentId, null);
                      return;
                    }
                    if (/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
                      const num = Number(trimmed);
                      if (Number.isFinite(num) && num > 0 && num <= MAX_PRICE_UAH) {
                        setManualPrice(activeSlotComponentId, num);
                      }
                    }
                  }}
                  onBlur={() => {
                    const trimmed = manualDraft.trim().replace(',', '.');
                    if (trimmed === '') {
                      setManualPrice(activeSlotComponentId, null);
                      setManualDraft('');
                      return;
                    }
                    if (/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
                      const num = Number(trimmed);
                      if (Number.isFinite(num) && num > 0 && num <= MAX_PRICE_UAH) {
                        setManualPrice(activeSlotComponentId, num);
                        setManualDraft(String(Math.round(num * 100) / 100));
                        return;
                      }
                    }
                    setManualDraft(savedManualPrice !== undefined ? String(savedManualPrice) : '');
                  }}
                  className="w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 font-mono text-[14px] text-[var(--text-primary)]"
                  title="Внести ручну ціну (до 2 знаків після коми, переважає локальний файл цін)"
                />
              </div>
            ) : (
              <div className="flex items-end pb-1.5 text-[13px] leading-snug text-[var(--text-muted)]">
                Оберіть слот для ручної ціни
              </div>
            )}
          </div>

          {/* FR10 Zero-price state CTA or Budget Verdict (non-color-only with StatusIndicatorIcon) */}
          {!budgetEvaluation.pricesAvailable ? (
            <div className="forge-panel-enter mt-2.5 flex flex-col gap-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[13px] font-medium text-[var(--status-unknown)]">
                  <StatusIndicatorIcon status="UNKNOWN" className="h-3.5 w-3.5 shrink-0" />
                  <span>бюджет не перевірено — немає цін</span>
                </span>
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="forge-btn shrink-0 !px-2 !py-1 text-[13px]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  <span>Імпорт CSV</span>
                </button>
              </div>
              <span className="text-[13px] leading-snug text-[var(--text-muted)]">
                {NO_PRICES_NEXT_ACTION_UK}
              </span>
            </div>
          ) : (
            <>
              {budgetEvaluation.fitStatus !== 'NO_BUDGET' && (
                <div
                  className={`forge-panel-enter mt-2.5 flex flex-col gap-1 rounded-[var(--radius-control)] border px-3 py-2 ${
                    budgetEvaluation.fitStatus === 'FITS'
                      ? 'border-emerald-400/30 bg-emerald-500/8'
                      : budgetEvaluation.fitStatus === 'OVER'
                        ? 'border-red-400/35 bg-red-500/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[13px]">
                    <span
                      className={`inline-flex items-center gap-1.5 font-medium ${
                        budgetEvaluation.fitStatus === 'FITS'
                          ? 'text-[var(--status-pass)]'
                          : budgetEvaluation.fitStatus === 'OVER'
                            ? 'text-[var(--status-conflict)]'
                            : 'text-[var(--status-unknown)]'
                      }`}
                    >
                      <StatusIndicatorIcon
                        status={budgetEvaluation.fitStatus}
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span>{budgetEvaluation.qualifierUk}</span>
                    </span>
                    <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                      {formatUah(budgetEvaluation.knownTotalUah)}
                    </span>
                  </div>
                  {budgetEvaluation.fitStatus === 'UNKNOWN' &&
                    budgetEvaluation.unpricedLineCount > 0 && (
                      <span className="text-[13px] leading-snug text-[var(--text-muted)]">
                        {PARTIAL_PRICES_NEXT_ACTION_UK}
                      </span>
                    )}
                </div>
              )}
              {budgetEvaluation.hasAgedLocalPrices && (
                <div className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-[12px] text-[var(--status-warning)]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Частина локальних цін старша 30 днів — може бути неактуальною.</span>
                </div>
              )}
            </>
          )}

          {/* Persistent per-line CSV import error banner (#26 / #67 / FR10) */}
          {csvImportErrorUk && (
            <div
              role="alert"
              className="forge-panel-enter mt-2.5 flex flex-col gap-1.5 rounded-[var(--radius-control)] border border-red-500/35 bg-red-500/10 px-3 py-2 text-[13px] leading-snug text-[var(--status-conflict)]"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="inline-flex min-w-0 items-start gap-1.5 break-words font-mono">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{csvImportErrorUk}</span>
                </span>
                <button
                  type="button"
                  onClick={clearCsvImportError}
                  aria-label="Закрити помилку імпорту CSV"
                  className="shrink-0 rounded-[var(--radius-xs)] p-0.5 text-[var(--status-conflict)] opacity-80 transition-opacity hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <span className="text-[13px] text-[var(--text-secondary)]">
                {CSV_IMPORT_NEXT_ACTION_UK}
              </span>
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="forge-btn self-start !px-2.5 !py-1 text-[13px]"
              >
                Спробувати інший CSV
              </button>
            </div>
          )}

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[13px] text-[var(--text-muted)]">
            <span className="font-mono" data-budget-authority={budgetEvaluation.authority}>
              Локальних цін: {localPrices.length}
            </span>
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="forge-pressable shrink-0 rounded-[var(--radius-xs)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)] underline-offset-2 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] hover:underline"
            >
              Імпорт CSV
            </button>
          </div>

          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            aria-label="Імпорт CSV-файлу локальних цін"
            className="hidden"
            onChange={handleImportCsv}
          />
        </div>

        <div className="grid grid-cols-2 divide-x divide-[var(--border-subtle)] border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
          <div className="min-w-0 px-3.5 py-3">
            <div className="text-[12px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">
              Відома сума
            </div>
            <div className="mt-1 font-mono text-[18px] font-semibold leading-tight tracking-tight text-[var(--text-primary)]">
              {budgetEvaluation.pricesAvailable && budgetEvaluation.knownTotalUah > 0
                ? formatUah(budgetEvaluation.knownTotalUah)
                : 'Ціна невідома'}
            </div>
            {budgetEvaluation.pricesAvailable && budgetEvaluation.knownTotalUah > 0 && (
              <div className="mt-1 font-mono text-[12px] leading-snug text-[var(--text-muted)]">
                {budgetEvaluation.weakestSource === 'LOCAL'
                  ? `ціна станом на ${formatIsoDateShortUk(budgetEvaluation.oldestObservedAt)}`
                  : budgetEvaluation.weakestSource === 'MANUAL'
                    ? `ручні від ${formatIsoDateShortUk(budgetEvaluation.earliestManualEnteredAt)}`
                    : budgetEvaluation.weakestSource === 'LIVE'
                      ? 'онлайн-ціни'
                      : 'джерело цін невідоме'}
                {budgetEvaluation.unpricedLineCount > 0
                  ? ` · +${budgetEvaluation.unpricedLineCount} без ціни`
                  : ''}
              </div>
            )}
          </div>
          <div className="min-w-0 px-3.5 py-3">
            <div className="text-[12px] font-semibold tracking-[0.08em] uppercase text-[var(--text-muted)]">
              Живлення / Запас
            </div>
            {validation && validation.estimatedPowerW !== null && validation.recommendedPsuW !== null ? (
              <>
                <div className="mt-1 font-mono text-[18px] font-semibold leading-tight tracking-tight text-[var(--text-primary)]">
                  {validation.estimatedPowerW} Вт
                </div>
                <div className="mt-1 font-mono text-[12px] leading-snug text-[var(--text-secondary)]">
                  БЖ ≥ {validation.recommendedPsuW} Вт
                </div>
              </>
            ) : (
              <div className="mt-1 font-mono text-[15px] font-normal text-[var(--text-muted)]">
                Невідомо
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2">
          <button
            type="button"
            onClick={() => setRightPanelTab('diagnostics')}
            aria-pressed={rightPanelTab === 'diagnostics'}
            className={`forge-pressable rounded-[var(--radius-control)] border px-3 py-1.5 text-[14px] font-medium transition-colors ${
              rightPanelTab === 'diagnostics'
                ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
            }`}
          >
            Діагностика
          </button>
          <button
            type="button"
            onClick={() => setRightPanelTab('upgrades')}
            aria-pressed={rightPanelTab === 'upgrades'}
            className={`forge-pressable rounded-[var(--radius-control)] border px-3 py-1.5 text-[14px] font-medium transition-colors ${
              rightPanelTab === 'upgrades'
                ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]'
            }`}
          >
            Апгрейд
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3.5">
          <div key={rightPanelTab} className="forge-tab-enter">
            {rightPanelTab === 'diagnostics' ? <DiagnosticsPanel /> : <UpgradePanel />}
          </div>
        </div>
      </aside>
    </main>
  );
};
