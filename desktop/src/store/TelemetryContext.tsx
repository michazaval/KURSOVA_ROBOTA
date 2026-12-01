import React, { createContext, useContext, useState } from 'react';
import type { SceneTelemetry } from '../types/ui';

type TelemetrySetter = (t: SceneTelemetry) => void;

const TelemetryValueContext = createContext<SceneTelemetry | null>(null);
const TelemetrySetterContext = createContext<TelemetrySetter | null>(null);

/**
 * Split value & stable setter contexts so:
 * - StudioTelemetryHud reads telemetry values (only re-renders itself every 500ms)
 * - ForgeViewport3D consumes ONLY the stable setter (ZERO re-renders from telemetry updates!)
 */
export const TelemetryProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [telemetry, setTelemetry] = useState<SceneTelemetry | null>(null);
  return (
    <TelemetrySetterContext.Provider value={setTelemetry}>
      <TelemetryValueContext.Provider value={telemetry}>
        {children}
      </TelemetryValueContext.Provider>
    </TelemetrySetterContext.Provider>
  );
};

export function useTelemetryValue(): SceneTelemetry | null {
  return useContext(TelemetryValueContext);
}

export function useTelemetrySetter(): TelemetrySetter {
  const setter = useContext(TelemetrySetterContext);
  if (!setter) throw new Error('useTelemetrySetter must be used within TelemetryProvider');
  return setter;
}
