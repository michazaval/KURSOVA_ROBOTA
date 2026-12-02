import React, { useRef } from 'react';
import {
  Activity,
  Bot,
  Compass,
  Download,
  GraduationCap,
  Layers,
  SlidersHorizontal,
  Upload,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { useForge } from '../store/useForgeStore';
import { ForgeWordmark } from './Icons';

const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB guard against oversized file reads

export const TopBar: React.FC = () => {
  const {
    layout,
    setLayout,
    experience,
    setExperience,
    reducedMotion,
    setReducedMotion,
    health,
    copilotOpen,
    setCopilotOpen,
    guideOpen,
    setGuideOpen,
    exportBuildJson,
    importBuildJson,
    showToast,
    build,
  } = useForge();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      showToast('Файл завеликий: максимальний розмір JSON-збірки — 1 МБ.');
      return;
    }
    const raw = await file.text();
    const res = importBuildJson(raw);
    if (!res.ok) {
      showToast(res.errorUk);
    }
  };

  return (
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
          className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3.5 py-1 text-[12px] font-medium tracking-[-0.005em] transition-all ${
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
          className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3.5 py-1 text-[12px] font-medium tracking-[-0.005em] transition-all ${
            layout === 'workspace'
              ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong),0_2px_8px_rgba(0,0,0,0.35)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span>Робоча область</span>
        </button>
      </nav>

      {/* Right: Quiet Grouped Utility Actions + Honest Connectivity Pill */}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            const next = experience === 'beginner' ? 'expert' : 'beginner';
            setExperience(next);
            setGuideOpen(next === 'beginner');
          }}
          aria-label="Перемкнути режим Новачок / Експерт"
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
          onClick={() => setGuideOpen(!guideOpen)}
          aria-label="Відкрити офлайн-гід та глосарій"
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
            onClick={() => fileInputRef.current?.click()}
            aria-label="Імпорт збірки з JSON"
            className="forge-btn !px-2.5"
            title="Імпорт збірки з JSON (до 1 МБ)"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.7} />
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Вибір JSON-файлу збірки"
          className="hidden"
          onChange={handleImportFile}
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

        <button
          type="button"
          onClick={() => setCopilotOpen(!copilotOpen)}
          aria-label="Відкрити FORGE Copilot"
          aria-pressed={copilotOpen}
          className={`forge-btn !px-2.5 ${copilotOpen ? 'forge-btn-accent' : ''}`}
          title="FORGE Copilot (серверний Qwen)"
        >
          <Bot className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden sm:inline">Copilot</span>
        </button>

        <div
          title={health.detailUk}
          className="flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1"
        >
          {health.networkMode === 'ONLINE' ? (
            <Wifi className="h-3 w-3 text-[var(--status-pass)]" strokeWidth={2} />
          ) : (
            <WifiOff className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={2} />
          )}
          <span
            className={`font-mono text-[10px] font-medium tracking-[0.12em] ${
              health.networkMode === 'ONLINE'
                ? 'text-[var(--status-pass)]'
                : health.offlineReason === 'incompatible'
                  ? 'text-[var(--status-warning)]'
                  : 'text-[var(--text-secondary)]'
            }`}
          >
            {health.networkMode}
          </span>
          {health.offlineReason === 'incompatible' && (
            <span className="font-mono text-[9px] text-[var(--status-warning)]">· оновіть</span>
          )}
          {health.networkMode === 'ONLINE' && health.remoteStatus === 'degraded' && (
            <span className="font-mono text-[9px] text-[var(--status-warning)]">
              ·{' '}
              {health.marketService === 'down' && health.copilotService === 'down'
                ? 'ринок/Copilot ↓'
                : health.marketService === 'down'
                  ? 'ринок ↓'
                  : 'Copilot ↓'}
            </span>
          )}
        </div>
      </div>
    </header>
  );
};
