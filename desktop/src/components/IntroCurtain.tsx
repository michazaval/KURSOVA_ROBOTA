import React, { useEffect, useState } from 'react';
import { STUDIO_INTRO_DURATION_MS, STUDIO_INTRO_FRAME } from '../scene/studioMotion';
import { useForge } from '../store/useForgeStore';

const SCENE_WAIT_MS = 1800;

export const IntroCurtain: React.FC = () => {
  const { layout, introVisible, dismissIntro, reducedMotion } = useForge();
  const [revealing, setRevealing] = useState(false);

  useEffect(() => {
    if (!introVisible) return;
    if (reducedMotion || layout !== 'studio') {
      dismissIntro();
      return;
    }

    let done: ReturnType<typeof setTimeout> | undefined;
    const fallback = setTimeout(dismissIntro, SCENE_WAIT_MS);
    const revealStudio = () => {
      clearTimeout(fallback);
      setRevealing(true);
      done = setTimeout(dismissIntro, STUDIO_INTRO_DURATION_MS + 60);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === ' ' || event.code === 'Space') {
        event.preventDefault();
        dismissIntro();
      }
    };

    window.addEventListener(STUDIO_INTRO_FRAME, revealStudio, { once: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener(STUDIO_INTRO_FRAME, revealStudio);
      window.removeEventListener('keydown', onKeyDown);
      clearTimeout(fallback);
      if (done !== undefined) clearTimeout(done);
    };
  }, [layout, introVisible, reducedMotion, dismissIntro]);

  if (!introVisible || reducedMotion || layout !== 'studio') return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Вступна анімація 3D-студії FORGE"
      data-testid="forge-intro-curtain"
      onClick={dismissIntro}
      onKeyDown={(event) => {
        if (event.key === 'Tab') event.preventDefault();
        if (event.key === 'Escape' || event.key === ' ' || event.code === 'Space') {
          event.preventDefault();
          dismissIntro();
        }
      }}
      className="fixed inset-0 z-50 cursor-pointer"
    >
      {/* Initial dark veil lifts immediately on the first 3D frame so the lit chassis reveal is visible */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#0c0e13] transition-opacity duration-300 ease-out"
        style={{ opacity: revealing ? 0 : 1 }}
      />
    </div>
  );
};
