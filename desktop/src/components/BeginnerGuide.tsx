import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Compass, X } from 'lucide-react';
import { GLOSSARY_ENTRIES, pickStarterSlotsFromCatalog } from '../data/buildSchema';
import { useForge } from '../store/useForgeStore';

export const BeginnerGuide: React.FC = () => {
  const { guideOpen, setGuideOpen, catalog, applyPresetSlots, setExperience, setLayout } =
    useForge();
  const [tab, setTab] = useState<'presets' | 'glossary'>('presets');
  const [appliedId, setAppliedId] = useState<string | null>(null);

  const guidedProfiles = useMemo(
    () => [
      {
        id: 'profile-balanced',
        titleUk: 'Збалансована 1440p / Навчання',
        subtitleUk: 'Повітряне охолодження · Оптимальне енергоспоживання',
        explanationUk:
          'Підбирає узгоджену зв’язку CPU, плати, ОЗП, компактного повітряного кулера та корпусу з наявного локального каталогу.',
        slots: pickStarterSlotsFromCatalog(catalog, 'balanced'),
      },
      {
        id: 'profile-creator',
        titleUk: 'Робоча станція / 3D та Монтаж',
        subtitleUk: 'Багатоядерний CPU · Розширений обсяг ОЗП та SSD',
        explanationUk:
          'Орієнтована на компіляцію, рендеринг та роботу з великими проєктами: максимум ядер, ОЗП та надійне живлення.',
        slots: pickStarterSlotsFromCatalog(catalog, 'creator'),
      },
      {
        id: 'profile-flagship',
        titleUk: 'Флагман 4K / Максимальна продуктивність',
        subtitleUk: 'Топова відеокарта · СВО · Запасний БЖ',
        explanationUk:
          'Максимальна продуктивність із перевіркою фізичних габаритів відеокарти та запасу потужності блока живлення в Java Core.',
        slots: pickStarterSlotsFromCatalog(catalog, 'flagship'),
      },
    ],
    [catalog],
  );

  if (!guideOpen) return null;

  return (
    <aside
      aria-label="Офлайн-гід для новачків та глосарій"
      className="forge-panel forge-enter fixed top-[64px] left-4 z-40 flex max-h-[calc(100vh-80px)] w-[390px] max-w-[calc(100vw-32px)] flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.8} />
          <div>
            <h2 className="text-xs font-semibold tracking-wide text-[var(--text-primary)]">
              Офлайн-гід складання ПК
            </h2>
            <p className="font-mono text-[10px] text-[var(--text-muted)]">
              FR08 · Працює повністю офлайн
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setGuideOpen(false)}
          className="rounded-[var(--radius-control)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          aria-label="Закрити гід"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 pt-2">
        <button
          type="button"
          onClick={() => setTab('presets')}
          className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 text-xs font-medium transition-colors ${
            tab === 'presets'
              ? 'border-[var(--accent)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>Готові сценарії</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('glossary')}
          className={`flex items-center gap-1.5 border-b-2 px-3 pb-2 text-xs font-medium transition-colors ${
            tab === 'glossary'
              ? 'border-[var(--accent)] text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Глосарій термінів</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5">
        {tab === 'presets' ? (
          <div className="flex flex-col gap-3">
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Оберіть сценарій — система автоматично підбере базову конфігурацію з актуального
              каталогу Java Core та оновить 3D-сцену.
            </p>
            {guidedProfiles.map((preset) => {
              const isApplied = appliedId === preset.id;
              return (
                <div
                  key={preset.id}
                  className="forge-surface flex flex-col gap-2 p-3 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {preset.titleUk}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {preset.subtitleUk}
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                    {preset.explanationUk}
                  </p>
                  <div className="flex items-center justify-between pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        applyPresetSlots(preset.titleUk, preset.slots);
                        setExperience('beginner');
                        setAppliedId(preset.id);
                      }}
                      className={`forge-btn ${isApplied ? 'forge-btn-accent' : ''}`}
                    >
                      {isApplied && <Check className="h-3.5 w-3.5 text-[var(--status-pass)]" />}
                      <span>{isApplied ? 'Застосовано в 3D' : 'Зібрати в 3D'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyPresetSlots(preset.titleUk, preset.slots);
                        setLayout('workspace');
                        setGuideOpen(false);
                      }}
                      className="text-[11px] text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
                    >
                      Відкрити таблицю →
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {GLOSSARY_ENTRIES.map((item) => (
              <div key={item.term} className="forge-surface p-3">
                <div className="font-mono text-xs font-semibold text-[var(--accent)]">
                  {item.term}
                </div>
                <div className="mt-1 text-xs font-medium text-[var(--text-primary)]">
                  {item.shortUk}
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {item.detailUk}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
