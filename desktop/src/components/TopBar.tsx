import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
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
  const [moreOpen, setMoreOpen] = useState(false);
  const moreOpenedByKeyboardRef = useRef(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreActionsRef = useRef<HTMLDivElement>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const isReady = javaApiState === 'ready';

  useEffect(() => {
    if (!moreOpen) return;
    if (moreOpenedByKeyboardRef.current) {
      moreActionsRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    } else {
      moreActionsRef.current?.focus();
    }
  }, [moreOpen]);

  const openMoreActions = (viaKeyboard: boolean) => {
    moreOpenedByKeyboardRef.current = viaKeyboard;
    setMoreOpen(true);
  };

  const closeMoreActions = (restoreFocus = true) => {
    setMoreOpen(false);
    moreOpenedByKeyboardRef.current = false;
    if (restoreFocus) {
      moreButtonRef.current?.focus();
    }
  };

  const handleMoreMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!moreOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMoreActions(true);
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(
      moreActionsRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    ).filter((el) => el.offsetParent !== null);
    if (items.length === 0) return;
    event.preventDefault();
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Home') {
      items[0].focus();
    } else if (event.key === 'End') {
      items[items.length - 1].focus();
    } else if (event.key === 'ArrowDown') {
      items[idx < 0 || idx === items.length - 1 ? 0 : idx + 1].focus();
    } else if (event.key === 'ArrowUp') {
      items[idx <= 0 ? items.length - 1 : idx - 1].focus();
    }
  };

  const handleToggleExperience = () => {
    const next = experience === 'beginner' ? 'expert' : 'beginner';
    setExperience(next);
    setGuideOpen(next === 'beginner');
  };

  const handleExport = () => {
    const json = exportBuildJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${build.id || 'forge-build'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Збірку експортовано у файл JSON');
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
      <header className="relative z-30 flex h-[56px] shrink-0 items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg-elevated)_92%,transparent)] px-4 backdrop-blur-xl xl:gap-3 xl:px-5">
        {/* Left: Brand Monolith */}
        <div className="flex shrink-0 items-center">
          <ForgeWordmark />
        </div>

        {/* Center: Primary Dual Interface Segmented Control (FR06) — absolute center only on xl+ so 1120px never crowds */}
        <nav
          aria-label="Режим інтерфейсу"
          className="flex shrink-0 items-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)] xl:absolute xl:left-1/2 xl:-translate-x-1/2"
        >
          <button
            type="button"
            onClick={() => setLayout('studio')}
            aria-pressed={layout === 'studio'}
            title="Студія (Alt+1)"
            className={`forge-pressable flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-[15px] font-medium tracking-[-0.005em] transition-colors duration-150 xl:px-3.5 xl:text-[15px] ${
              layout === 'studio'
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong),0_2px_8px_rgba(0,0,0,0.35)]'
                : 'text-[var(--text-secondary)] hover:bg-white/[0.04] hover:text-[var(--text-primary)]'
            }`}
          >
            <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} aria-hidden="true" />
            <span className="whitespace-nowrap">Студія</span>
          </button>
          <button
            type="button"
            onClick={() => setLayout('workspace')}
            aria-pressed={layout === 'workspace'}
            title="Робоча область (Alt+2)"
            className={`forge-pressable flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-[15px] font-medium tracking-[-0.005em] transition-colors duration-150 xl:px-3.5 xl:text-[15px] ${
              layout === 'workspace'
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong),0_2px_8px_rgba(0,0,0,0.35)]'
                : 'text-[var(--text-secondary)] hover:bg-white/[0.04] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal
              className="h-3.5 w-3.5 shrink-0"
              strokeWidth={1.7}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">Робоча область</span>
          </button>
        </nav>

        {/* Right: Quiet Grouped Offline Utility Actions */}
        <div className="flex shrink-0 items-center justify-end gap-1.5 xl:gap-2">
          <button
            type="button"
            disabled={!isReady}
            onClick={handleToggleExperience}
            aria-label="Перемкнути режим Новачок / Експерт"
            aria-controls={guideOpen ? 'forge-beginner-guide' : undefined}
            aria-pressed={experience === 'beginner'}
            className={`forge-btn forge-pressable hidden !min-h-[38px] !px-2.5 !py-1.5 text-[15px] lg:inline-flex xl:!px-3 ${
              experience === 'beginner'
                ? '!border-[var(--accent-border)] !bg-[var(--accent-muted)] !text-[var(--accent)] hover:!bg-[rgba(245,165,36,0.2)]'
                : '!bg-transparent !border-transparent hover:!border-[var(--border-subtle)] hover:!bg-[var(--bg-surface)]'
            }`}
            title={
              experience === 'beginner'
                ? 'Режим «Новачок» активний (натисніть для «Експерт»)'
                : 'Режим «Експерт» (натисніть для підказок «Новачок»)'
            }
          >
            {experience === 'beginner' ? (
              <GraduationCap className="h-4 w-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
            ) : (
              <Wrench className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} aria-hidden="true" />
            )}
            <span className="whitespace-nowrap">
              {experience === 'beginner' ? 'Новачок' : 'Експерт'}
            </span>
          </button>

          <button
            type="button"
            disabled={!isReady}
            onClick={() => setGuideOpen(!guideOpen)}
            aria-label="Відкрити офлайн-гід та глосарій"
            aria-controls={guideOpen ? 'forge-beginner-guide' : undefined}
            aria-pressed={guideOpen}
            className={`forge-btn forge-pressable !min-h-[38px] !px-2.5 !py-1.5 text-[15px] xl:!px-3 ${
              guideOpen
                ? 'forge-btn-accent'
                : '!bg-transparent !border-transparent hover:!border-[var(--border-subtle)] hover:!bg-[var(--bg-surface)]'
            }`}
            title="Офлайн-гід та глосарій"
          >
            <Compass className="h-4 w-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
            <span className="whitespace-nowrap">Гід</span>
          </button>

          <div
            className="mx-0.5 hidden h-5 w-px bg-[var(--border-subtle)] sm:block"
            aria-hidden="true"
          />

          <button
            type="button"
            disabled={!isReady}
            onClick={() => setBuildLibraryOpen(true)}
            aria-label="Мої збірки"
            className="forge-btn forge-pressable !min-h-[38px] !px-3 !py-1.5 text-[15px] xl:!px-3.5"
            title="Збережені збірки: відкрити, дублювати, видалити"
          >
            <FolderOpen
              className="h-4 w-4 shrink-0 text-[var(--accent)]"
              strokeWidth={1.7}
              aria-hidden="true"
            />
            <span className="whitespace-nowrap">Мої збірки</span>
          </button>
          {buildLibraryOpen && <BuildLibraryDialog onClose={() => setBuildLibraryOpen(false)} />}

          <div
            className="relative"
            onKeyDown={handleMoreMenuKeyDown}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setMoreOpen(false);
                moreOpenedByKeyboardRef.current = false;
              }
            }}
          >
            <button
              ref={moreButtonRef}
              type="button"
              onClick={(event) => {
                if (moreOpen) {
                  closeMoreActions(false);
                } else {
                  openMoreActions(event.detail === 0);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && !moreOpen) {
                  event.preventDefault();
                  openMoreActions(true);
                }
              }}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              aria-controls={moreOpen ? 'forge-more-actions' : undefined}
              className={`forge-btn forge-pressable !min-h-[38px] !px-2.5 !py-1.5 text-[15px] xl:!px-3 ${
                moreOpen
                  ? '!border-[var(--accent-border)] !bg-[var(--accent-muted)] !text-[var(--accent)]'
                  : ''
              }`}
              title="Імпорт, експорт і налаштування"
            >
              <span>Ще</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 transition-transform duration-150 ${
                  moreOpen ? 'rotate-180' : ''
                }`}
                strokeWidth={1.7}
                aria-hidden="true"
              />
            </button>
            {moreOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  aria-hidden="true"
                  onClick={() => closeMoreActions(false)}
                />
                <div
                  ref={moreActionsRef}
                  id="forge-more-actions"
                  role="menu"
                  tabIndex={-1}
                  aria-label="Додаткові дії"
                  className="forge-enter forge-menu-enter absolute right-0 top-[calc(100%+8px)] z-50 flex w-[288px] flex-col rounded-[var(--radius-panel)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--panel-shadow)] outline-none"
                >
                  <div className="px-2.5 pt-1.5 pb-1 text-[12px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)]">
                    Файли та дані
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!isReady}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-[15px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                    onClick={() => {
                      closeMoreActions(false);
                      jsonInputRef.current?.click();
                    }}
                  >
                    <Upload
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                    <span>Імпорт збірки (JSON)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!isReady}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-[15px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                    onClick={() => {
                      closeMoreActions(false);
                      handleExport();
                    }}
                  >
                    <Download
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                    <span>Експорт збірки (JSON)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!isReady}
                    className="flex min-h-[38px] w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-[15px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                    onClick={() => {
                      closeMoreActions(false);
                      csvInputRef.current?.click();
                    }}
                    title="CSV: componentId;priceUah;seller;url;observedAt"
                  >
                    <FileSpreadsheet
                      className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                      strokeWidth={1.7}
                      aria-hidden="true"
                    />
                    <span>Імпорт цін (CSV)</span>
                  </button>

                  <div className="my-1.5 h-px bg-[var(--border-subtle)]" role="separator" />

                  <div className="px-2.5 pt-0.5 pb-1 text-[12px] font-semibold tracking-[0.1em] uppercase text-[var(--text-muted)]">
                    Доступність і режим
                  </div>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={experience === 'beginner'}
                    disabled={!isReady}
                    className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-[15px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45 lg:hidden"
                    onClick={() => {
                      handleToggleExperience();
                      closeMoreActions(false);
                    }}
                  >
                    <span className="flex items-center gap-2.5">
                      {experience === 'beginner' ? (
                        <GraduationCap
                          className="h-4 w-4 shrink-0 text-[var(--accent)]"
                          strokeWidth={1.7}
                          aria-hidden="true"
                        />
                      ) : (
                        <Wrench
                          className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                          strokeWidth={1.7}
                          aria-hidden="true"
                        />
                      )}
                      <span>Режим «Новачок»</span>
                    </span>
                    <span
                      className={`rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[12px] ${
                        experience === 'beginner'
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                      }`}
                    >
                      {experience === 'beginner' ? 'Увімк.' : 'Вимк.'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={reducedMotion}
                    className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-[15px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--bg-surface-hover)]"
                    onClick={() => setReducedMotion(!reducedMotion)}
                    title="Доступність; якість 3D не знижується"
                  >
                    <span className="flex items-center gap-2.5">
                      <Activity
                        className={`h-4 w-4 shrink-0 ${
                          reducedMotion ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
                        }`}
                        strokeWidth={1.7}
                        aria-hidden="true"
                      />
                      <span>Зменшений рух</span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-0.5 font-mono text-[12px] ${
                        reducedMotion
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]'
                      }`}
                    >
                      {reducedMotion && (
                        <Check className="h-3 w-3" strokeWidth={2.4} aria-hidden="true" />
                      )}
                      <span>{reducedMotion ? 'Увімк.' : 'Вимк.'}</span>
                    </span>
                  </button>
                </div>
              </>
            )}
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
        </div>
      </header>

      {showBuildImportBanner && buildImportErrorUk && (
        <div
          role="alert"
          className="forge-enter forge-panel-enter relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-red-500/40 bg-red-950/90 px-5 py-2.5 text-[15px] text-[var(--text-primary)] backdrop-blur-md"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="font-semibold text-red-200">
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
              className="forge-btn forge-pressable !min-h-[34px] !px-3 !py-1 text-[14px]"
            >
              Обрати інший JSON
            </button>
            <button
              type="button"
              onClick={clearBuildImportError}
              aria-label="Закрити помилку імпорту збірки"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {showStudioCsvBanner && csvImportErrorUk && (
        <div
          role="alert"
          className="forge-enter forge-panel-enter relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-red-500/40 bg-red-950/90 px-5 py-2.5 text-[15px] text-[var(--text-primary)] backdrop-blur-md"
        >
          <div className="flex min-w-0 items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <div className="font-semibold text-red-200">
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
              className="forge-btn forge-pressable !min-h-[34px] !px-3 !py-1 text-[14px]"
            >
              Спробувати інший CSV
            </button>
            <button
              type="button"
              onClick={clearCsvImportError}
              aria-label="Закрити помилку імпорту CSV"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] text-[var(--text-secondary)] transition-colors hover:bg-white/10 hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
