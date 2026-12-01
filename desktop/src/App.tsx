import React from 'react';
import { ForgeProvider, useForge } from './store/useForgeStore';
import { TelemetryProvider } from './store/TelemetryContext';
import { TopBar } from './components/TopBar';
import { StudioView } from './components/StudioView';
import { WorkspaceView } from './components/WorkspaceView';
import { IntroCurtain } from './components/IntroCurtain';
import { BeginnerGuide } from './components/BeginnerGuide';
import { CopilotDrawer } from './components/CopilotDrawer';

const ForgeShell: React.FC = () => {
  const { layout, toast } = useForge();

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopBar />
      {layout === 'studio' ? <StudioView /> : <WorkspaceView />}
      <BeginnerGuide />
      <CopilotDrawer />
      <IntroCurtain />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="forge-panel forge-enter fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border-[var(--accent-border)] px-4 py-2 text-xs font-medium text-[var(--text-primary)]"
        >
          {toast}
        </div>
      )}
    </div>
  );
};

export const App: React.FC = () => (
  <TelemetryProvider>
    <ForgeProvider>
      <ForgeShell />
    </ForgeProvider>
  </TelemetryProvider>
);

export default App;
