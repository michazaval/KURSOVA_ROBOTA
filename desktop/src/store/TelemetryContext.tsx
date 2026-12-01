import React, { createContext, useContext, useState } from 'react';
import type { SceneTelemetry } from '../types/ui';

interface TelemetryContextValue {
  telemetry: SceneTelemetry | null;
  setTelemetry: (t: SceneTelemetry) => void;
}

const TelemetryContext = createContext<TelemetryContextValue | null>(null);

/**
 * Isolated 500ms telemetry store so live FPS updates re-render ONLY the Studio
 * telemetry HUD and NEVER trigger React re-renders on WorkspaceView, TopBar, or Diagnostics.
 */
export const TelemetryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [telemetry, setTelemetry] = useState<SceneTelemetry | null>(null);
  return (
    <TelemetryContext.Provider value={{ telemetry, setTelemetry }}>
      {children}
    </TelemetryContext.Provider>
  );
};

export function useTelemetry(): TelemetryContextValue {
  const ctx = useContext(TelemetryContext);
  if (!ctx) throw new Error('useTelemetry must be used within TelemetryProvider');
  return ctx;
}
