import React, { useEffect, useState } from 'react';
import { useForge } from '../store/useForgeStore';

/** Total intro length before the curtain starts to fade (ms). */
const HOLD_MS = 1900;
/** Curtain fade-out that reveals the studio underneath (ms). */
const FADE_MS = 600;

/**
 * Cinematic launch sequence (Design 1.0, #105): a spotlight blooms, an amber line draws,
 * the FORGE wordmark resolves from blur, then the curtain fades to reveal the studio (~2.5 s).
 * Skippable at any moment by click, Esc or Space; bypassed entirely with Reduced Motion (NFR05).
 */
export const IntroCurtain: React.FC = () => {
  const { introVisible, dismissIntro, reducedMotion } = useForge();
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!introVisible || reducedMotion) return;
    const fade = setTimeout(() => setLeaving(true), HOLD_MS);
    const done = setTimeout(() => dismissIntro(), HOLD_MS + FADE_MS);
    return () => {
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, [introVisible, reducedMotion, dismissIntro]);

  if (!introVisible || reducedMotion) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Вступна заставка FORGE"
      onClick={dismissIntro}
      className="fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-[var(--bg-canvas)]"
      style={{ opacity: leaving ? 0 : 1, transition: `opacity ${FADE_MS}ms var(--ease-editorial)` }}
    >
      <div aria-hidden="true" className="forge-intro-glow pointer-events-none absolute h-[70vmin] w-[70vmin] rounded-full" />
      <div className="relative flex flex-col items-center gap-5">
        <div className="forge-intro-line h-px w-24 bg-[var(--accent)]" />
        <div className="forge-intro-wordmark forge-display text-[44px] font-extrabold text-[var(--text-primary)]">FORGE</div>
        <div className="forge-intro-rise text-[17px] tracking-[0.12em] text-[var(--text-secondary)]">
          Конфігуратор персонального комп’ютера
        </div>
        <button
          type="button"
          onClick={dismissIntro}
          className="forge-intro-rise mt-8 text-[14px] tracking-[0.04em] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          style={{ animationDelay: '900ms' }}
        >
          Натисніть, Space або Esc, щоб пропустити
        </button>
      </div>
    </div>
  );
};
