import React, { useEffect, useState } from 'react';
import { STUDIO_INTRO_DURATION_MS, STUDIO_INTRO_FRAME } from '../scene/studioMotion';
import { useForge } from '../store/useForgeStore';

const SCENE_WAIT_MS = 1500;

export const IntroCurtain: React.FC = () => {
  const { layout, introVisible, dismissIntro, reducedMotion } = useForge();
  const [revealing, setRevealing] = useState(false);

  useEffect(() => {
    if (!introVisible) return;
    if (reducedMotion || layout !== 'studio') {
      dismissIntro();
      return;
    }

    let done: ReturnType<typeof setTimeout>;
    const fallback = setTimeout(dismissIntro, SCENE_WAIT_MS);
    const revealStudio = () => {
      clearTimeout(fallback);
      setRevealing(true);
      done = setTimeout(dismissIntro, STUDIO_INTRO_DURATION_MS + 80);
    };
    window.addEventListener(STUDIO_INTRO_FRAME, revealStudio, { once: true });
    return () => {
      window.removeEventListener(STUDIO_INTRO_FRAME, revealStudio);
      clearTimeout(fallback);
      clearTimeout(done);
    };
  }, [layout, introVisible, reducedMotion, dismissIntro]);

  if (!introVisible || reducedMotion || layout !== 'studio') return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Вступна заставка FORGE"
      onClick={dismissIntro}
      onKeyDown={event => {
        if (event.key === 'Tab') event.preventDefault();
      }}
      className="fixed inset-0 z-50 flex cursor-pointer items-end justify-center p-8"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#14161b] transition-opacity duration-[550ms] ease-out"
        style={{ opacity: revealing ? 0 : 1 }}
      />
      <button
        type="button"
        autoFocus
        onClick={event => {
          event.stopPropagation();
          dismissIntro();
        }}
        className="forge-btn relative min-h-11 bg-[var(--bg-canvas)] px-5 text-[15px]"
      >
        Пропустити вступ
      </button>
    </div>
  );
};
