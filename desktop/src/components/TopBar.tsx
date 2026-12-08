import React, { useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Compass,
  Download,
  FileSpreadsheet,
  FolderOpen,
  GraduationCap,
  Layers,
  SlidersHorizontal,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { useForge } from '../store/useForgeStore';
import {
  BUILD_IMPORT_NEXT_ACTION_UK,
  CSV_IMPORT_NEXT_ACTION_UK,
} from '../data/emptyStateMessages';
import { ForgeWordmark } from './Icons';
import { BuildLibraryDialog } from './BuildLibraryDialog';

const MAX_JSON_IMPORT_BYTES = 1024 * 1024; // 1 MB guard against oversized JSON reads
const MAX_CSV_IMPORT_BYTES = 4 * 1024 * 1024; // 4 MB limit matching Claude PR #6 PriceCsv.java

export const TopBar: React.FC = () => {
  const {
    layout,
    setLayout,
    experience,
    setExperience,
    reducedMotion,
    setReducedMotion,
    javaApiState,
    guideOpen,
    setGuideOpen,
    exportBuildJson,
    importBuildJson,
    importPricesCsv,
    csvImportErrorUk,
    setCsvImportErrorUk,
    clearCsvImportError,
    buildImportErrorUk,
    setBuildImportErrorUk,
    clearBuildImportError,
    showToast,
    build,
  } = useForge();

  const [buildLibraryOpen, setBuildLibraryOpen] = useState(false);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const isReady = javaApiState === 'ready';

  const handleExport = () => {
    const json = exportBuildJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${build.id || 'forge-build'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Збірку експортовано у JSON (schemaVersion: 1)');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_JSON_IMPORT_BYTES) {
      const msg = 'Файл завеликий: максимальний розмір JSON-збірки — 1 МБ.';
      setBuildImportErrorUk(msg);
      showToast(msg);
      return;
    }
    let raw: string;
    try {
      raw = await file.text();
    } catch {
      const msg = 'Не вдалося прочитати вибраний JSON-файл з диска.';
      setBuildImportErrorUk(msg);
      showToast(msg);
      return;
    }
    const res = importBuildJson(raw);
    if (!res.ok) {
      showToast(res.errorUk);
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

  const showStudioCsvBanner = isReady && layout === 'studio' && Boolean(csvImportErrorUk);
  const showBuildImportBanner = isReady && Boolean(buildImportErrorUk);

  return (
    <>
    <header className="relative z-30 flex h-[56px] shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg-elevated)_92%,transparent)] px-5 backdrop-blur-xl">
      {/* Left: Brand Monolith */}
      <div className="flex items-center">
        <ForgeWordmark />
      </div>

      {/* Center: Primary Dual Interface Segmented Control (FR06) — dead-center on desktop */}
      <nav
        aria-label="Режим інтерфейсу"
        className="flex items-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] md:absolute md:left-1/2 md:-translate-x-1/2"
      >
        <button
          type="button"
          onClick={() => setLayout('studio')}
          aria-pressed={layout === 'studio'}
          title="Студія (Alt+1)"
          className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3.5 py-1 text-[15px] font-medium tracking-[-0.005em] transition-all ${
            layout === 'studio'
              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong),0_2px_8px_rgba(0,0,0,0.35)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Layers className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>Студія</span>
        </button>
        <button
          type="button"
          onClick={() => setLayout('workspace')}
          aria-pressed={layout === 'workspace'}
          title="Робоча область (Alt+2)"
          className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3.5 py-1 text-[15px] font-medium tracking-[-0.005em] transition-all ${
            layout === 'workspace'
              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong),0_2px_8px_rgba(0,0,0,0.35)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>Робоча область</span>
        </button>
      </nav>

      {/* Right: Quiet Grouped Offline Utility Actions (PRD v1.2 — zero Copilot, zero ONLINE/OFFLINE) */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={!isReady}
          onClick={() => {
            const next = experience === 'beginner' ? 'expert' : 'beginner';
            setExperience(next);
            setGuideOpen(next === 'beginner');
          }}
          aria-label="Перемкнути режим Новачок / Експерт"
          aria-controls={guideOpen ? "forge-beginner-guide" : undefined}
          aria-pressed={experience === 'beginner'}
          className={`forge-btn hidden !px-2.5 lg:inline-flex ${
            experience === 'beginner' ? 'forge-btn-accent' : ''
          }`}
          title={
            experience === 'beginner'
              ? 'Режим «Новачок» активний (натисніть для «Експерт»)'
              : 'Режим «Експерт» (натисніть для підказок «Новачок»)'
          }
        >
          {experience === 'beginner' ? (
            <GraduationCap className="h-3.5 w-3.5" strokeWidth={1.7} />
          ) : (
            <Wrench className="h-3.5 w-3.5" strokeWidth={1.7} />
          )}
          <span>{experience === 'beginner' ? 'Новачок' : 'Експерт'}</span>
        </button>

        <button
          type="button"
          disabled={!isReady}
          onClick={() => setGuideOpen(!guideOpen)}
          aria-label="Відкрити офлайн-гід та глосарій"
          aria-controls={guideOpen ? "forge-beginner-guide" : undefined}
          aria-pressed={guideOpen}
          className={`forge-btn !px-2.5 ${guideOpen ? 'forge-btn-accent' : ''}`}
          title="Офлайн-гід та глосарій"
        >
          <Compass className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden xl:inline">Гід</span>
        </button>

        <div className="mx-0.5 hidden h-4 w-px bg-[var(--border-subtle)] sm:block" />

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!isReady}
            onClick={() => setBuildLibraryOpen(true)}
            aria-label="Збережені збірки"
            className="forge-btn !px-2.5"
            title="Збережені збірки"
          >
            <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>
          {buildLibraryOpen && <BuildLibraryDialog onClose={() => setBuildLibraryOpen(false)} />}
          <button
            type="button"
            disabled={!isReady}
            onClick={() => csvInputRef.current?.click()}
            aria-label="Імпорт цін з CSV"
            className="forge-btn !px-2.5"
            title="Імпорт локальних цін з CSV (FR10: componentId;priceUah;seller;url;observedAt)"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.7} />
            <span className="hidden sm:inline">Ціни CSV</span>
          </button>
          <button
            type="button"
            disabled={!isReady}
            onClick={handleExport}
            aria-label="Експорт збірки у JSON"
            className="forge-btn !px-2.5"
            title="Експорт збірки у JSON"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
            <span className="hidden 2xl:inline">JSON</span>
          </button>
          <button
            type="button"
            disabled={!isReady}
            onClick={() => jsonInputRef.current?.click()}
            aria-label="Імпорт збірки з JSON"
            className="forge-btn !px-2.5"
            title="Імпорт збірки з JSON (до 1 МБ)"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>
        </div>

        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,text/csv"
          aria-label="Вибір CSV-файлу цін"
          className="hidden"
          onChange={handleImportCsv}
        />
        <input
          ref={jsonInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Вибір JSON-файлу збірки"
          className="hidden"
          onChange={handleImportJson}
        />

        <button
          type="button"
          onClick={() => setReducedMotion(!reducedMotion)}
          aria-label="Перемкнути зменшений рух"
          aria-pressed={reducedMotion}
          className={`forge-btn !px-2.5 ${reducedMotion ? 'forge-btn-accent' : ''}`}
          title="Зменшений рух (доступність; якість 3D-рендерингу не знижується)"
        >
          <Activity className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden xl:inline">{reducedMotion ? 'Рух: мін.' : 'Рух'}</span>
        </button>
      </div>
    </header>

    {showBuildImportBanner && buildImportErrorUk && (
      <div
        role="alert"
        className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-red-500/35 bg-red-950/85 px-5 py-2.5 text-[15px] text-[var(--text-primary)] backdrop-blur-md"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-conflict)]" />
          <div className="min-w-0">
            <div className="font-semibold text-[var(--status-conflict)]">
              Не вдалося імпортувати збірку JSON
            </div>
            <div className="mt-0.5 break-words font-mono text-[14px] text-[var(--text-primary)]">
              {buildImportErrorUk}
            </div>
            <div className="mt-0.5 text-[14px] text-[var(--text-secondary)]">
              {BUILD_IMPORT_NEXT_ACTION_UK}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="forge-btn !px-2.5 !py-1 text-[14px]"
          >
            Обрати інший JSON
          </button>
          <button
            type="button"
            onClick={clearBuildImportError}
            aria-label="Закрити помилку імпорту збірки"
            className="rounded-[6px] p-1 text-[var(--text-secondary)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    )}

    {showStudioCsvBanner && csvImportErrorUk && (
      <div
        role="alert"
        className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-red-500/35 bg-red-950/85 px-5 py-2.5 text-[15px] text-[var(--text-primary)] backdrop-blur-md"
      >
        <div className="flex min-w-0 items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-conflict)]" />
          <div className="min-w-0">
            <div className="font-semibold text-[var(--status-conflict)]">
              Помилка імпорту CSV-файлу цін
            </div>
            <div className="mt-0.5 break-words font-mono text-[14px] text-[var(--text-primary)]">
              {csvImportErrorUk}
            </div>
            <div className="mt-0.5 text-[14px] text-[var(--text-secondary)]">
              {CSV_IMPORT_NEXT_ACTION_UK}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="forge-btn !px-2.5 !py-1 text-[14px]"
          >
            Спробувати інший CSV
          </button>
          <button
            type="button"
            onClick={clearCsvImportError}
            aria-label="Закрити помилку імпорту CSV"
            className="rounded-[6px] p-1 text-[var(--text-secondary)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    )}
    </>
  );
};
