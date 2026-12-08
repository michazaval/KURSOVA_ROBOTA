import React, { useEffect } from 'react';
import { useForge } from '../store/useForgeStore';

/**
 * Skippable / cancelable cinematic micro-intro (<= 1150ms, NFR05).
 * Automatically bypassed when Reduced Motion is active; dismissed instantly on click, Esc, or Space.
 */
export const IntroCurtain: React.FC = () => {
  const { introVisible, dismissIntro, reducedMotion } = useForge();

  useEffect(() => {
    if (!introVisible || reducedMotion) return;
    const timer = setTimeout(() => {
      dismissIntro();
    }, 1050);
    return () => clearTimeout(timer);
  }, [introVisible, reducedMotion, dismissIntro]);

  if (!introVisible || reducedMotion) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Вступна заставка FORGE"
      onClick={dismissIntro}
      className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center bg-[var(--bg-canvas)] transition-opacity duration-300"
    >
      <div className="flex flex-col items-center gap-4">
        <div className="h-px w-16 bg-[var(--accent)] opacity-75" />
        <div className="text-[28px] font-semibold tracking-[0.38em] text-[var(--text-primary)]">
          FORGE
        </div>
        <div className="text-[15px] tracking-[0.14em] text-[var(--text-muted)]">
          Конфігуратор персонального комп’ютера
        </div>
        <button
          type="button"
          onClick={dismissIntro}
          className="mt-6 text-[14px] tracking-[0.04em] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
        >
          Натисніть, Space або Esc, щоб пропустити
        </button>
      </div>
    </div>
  );
};
