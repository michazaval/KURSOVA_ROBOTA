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
        <div className="h-px w-20 bg-[var(--accent)] opacity-80" />
        <div className="text-3xl font-semibold tracking-[0.38em] text-[var(--text-primary)]">
          FORGE
        </div>
        <div className="font-mono text-[11px] tracking-[0.22em] uppercase text-[var(--text-muted)]">
          ULTRA 3D · STUDIO & WORKSPACE
        </div>
        <button
          type="button"
          onClick={dismissIntro}
          className="mt-5 font-mono text-[10px] tracking-[0.16em] uppercase text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          Натисніть, Space або Esc, щоб пропустити
        </button>
      </div>
    </div>
  );
};
