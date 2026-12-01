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
import type { VisualConcept } from '../types/ui';
import { ForgeWordmark } from './Icons';

const MAX_IMPORT_BYTES = 1024 * 1024; // 1 MB guard against oversized file reads

const CONCEPTS: Array<{ id: VisualConcept; code: string; label: string }> = [
  { id: 'obsidian', code: '01', label: 'Obsidian' },
  { id: 'titanium', code: '02', label: 'Titanium' },
  { id: 'kinetic', code: '03', label: 'Kinetic' },
];

export const TopBar: React.FC = () => {
  const {
    layout,
    setLayout,
    concept,
    setConcept,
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
    showToast('Збірку експортовано у JSON (schema v1.0)');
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
    <header className="relative z-30 flex h-[52px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[color-mix(in_srgb,var(--bg-elevated)_94%,transparent)] px-3.5 backdrop-blur-md">
      {/* Left: Brand + Dual Interface Switcher (FR06) */}
      <div className="flex items-center gap-4">
        <ForgeWordmark />

        <nav
          aria-label="Режим інтерфейсу"
          className="flex items-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5"
        >
          <button
            type="button"
            onClick={() => setLayout('studio')}
            aria-pressed={layout === 'studio'}
            title="Інтерфейс B: Immersive Studio (Alt+1)"
            className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium transition-colors ${
              layout === 'studio'
                ? 'bg-[var(--accent-muted)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--accent-border)]'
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
            title="Інтерфейс C: Engineering Workspace (Alt+2)"
            className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium transition-colors ${
              layout === 'workspace'
                ? 'bg-[var(--accent-muted)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--accent-border)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.7} />
            <span>Робоча область</span>
          </button>
        </nav>

        {/* M1 Visual Concept Selector (01 / 02 / 03) */}
        <div
          className="hidden items-center gap-1 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 lg:flex"
          role="group"
          aria-label="Візуальний концепт M1"
        >
          {CONCEPTS.map((c) => {
            const active = concept === c.id;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setConcept(c.id)}
                aria-pressed={active}
                className={`flex items-center gap-1 rounded-[var(--radius-control)] px-2 py-1 text-[11px] transition-colors ${
                  active
                    ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-strong)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                <span className="font-mono text-[10px] text-[var(--accent)]">{c.code}</span>
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Beginner/Expert, Reduced Motion, JSON Roundtrip, Copilot, ONLINE/OFFLINE */}
      <div className="flex items-center gap-2">
        <div
          className="hidden items-center rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 md:flex"
          role="group"
          aria-label="Рівень досвіду"
        >
          <button
            type="button"
            onClick={() => {
              setExperience('beginner');
              setGuideOpen(true);
            }}
            aria-pressed={experience === 'beginner'}
            className={`flex items-center gap-1 rounded-[var(--radius-control)] px-2.5 py-1 text-[11px] font-medium transition-colors ${
              experience === 'beginner'
                ? 'bg-[var(--accent-muted)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" strokeWidth={1.7} />
            <span>Новачок</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setExperience('expert');
              setGuideOpen(false);
            }}
            aria-pressed={experience === 'expert'}
            className={`flex items-center gap-1 rounded-[var(--radius-control)] px-2.5 py-1 text-[11px] font-medium transition-colors ${
              experience === 'expert'
                ? 'bg-[var(--bg-surface-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" strokeWidth={1.7} />
            <span>Експерт</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setGuideOpen(!guideOpen)}
          aria-label="Відкрити офлайн-гід та глосарій"
          aria-pressed={guideOpen}
          className={`forge-btn ${guideOpen ? 'forge-btn-accent' : ''}`}
          title="Офлайн-гід та глосарій (FR08)"
        >
          <Compass className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden xl:inline">Гід</span>
        </button>

        <button
          type="button"
          onClick={handleExport}
          aria-label="Експорт збірки у JSON"
          className="forge-btn"
          title="Експорт збірки у JSON v1.0"
        >
          <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden 2xl:inline">JSON</span>
        </button>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Імпорт збірки з JSON"
          className="forge-btn"
          title="Імпорт збірки з JSON v1.0 (до 1 МБ)"
        >
          <Upload className="h-3.5 w-3.5" strokeWidth={1.7} />
        </button>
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
          className={`forge-btn ${reducedMotion ? 'forge-btn-accent' : ''}`}
          title="Зменшений рух (доступність; якість Ultra 3D не знижується)"
        >
          <Activity className="h-3.5 w-3.5" strokeWidth={1.7} />
          <span className="hidden xl:inline">{reducedMotion ? 'Рух: мін.' : 'Рух'}</span>
        </button>

        <button
          type="button"
          onClick={() => setCopilotOpen(!copilotOpen)}
          aria-label="Відкрити FORGE Copilot"
          aria-pressed={copilotOpen}
          className={`forge-btn ${copilotOpen ? 'forge-btn-accent' : ''}`}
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
            <WifiOff className="h-3 w-3 text-[var(--text-secondary)]" strokeWidth={2} />
          )}
          <span
            className={`font-mono text-[10px] font-semibold tracking-[0.12em] ${
              health.networkMode === 'ONLINE'
                ? 'text-[var(--status-pass)]'
                : 'text-[var(--text-secondary)]'
            }`}
          >
            {health.networkMode}
          </span>
        </div>
      </div>
    </header>
  );
};
