import React from 'react';
import { AlertTriangle, RefreshCw, ServerOff } from 'lucide-react';
import { ForgeProvider, useForge } from './store/useForgeStore';
import { TelemetryProvider } from './store/TelemetryContext';
import { TopBar } from './components/TopBar';
import { StudioView } from './components/StudioView';
import { WorkspaceView } from './components/WorkspaceView';
import { IntroCurtain } from './components/IntroCurtain';
import { BeginnerGuide } from './components/BeginnerGuide';
import { JAVA_START_CHECKLIST_UK } from './data/emptyStateMessages';

const JavaCoreUnavailableView: React.FC = () => {
  const { javaApiErrorUk, retryJavaConnection } = useForge();
  return (
    <main className="flex flex-1 items-center justify-center bg-[var(--bg-canvas)] p-6">
      <div
        role="alert"
        className="forge-panel flex max-w-[540px] flex-col gap-4 border-red-500/30 p-6 text-left"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-red-500/30 bg-red-500/10 text-[var(--status-conflict)]">
            <ServerOff className="h-5 w-5" strokeWidth={1.7} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              Локальний сервіс Java Core недоступний
            </h1>
            <p className="mt-1 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Не вдалося запустити або підключитися до вбудованого локального сервісу (
              <code className="font-mono">desktop-api</code> на{' '}
              <code className="font-mono">127.0.0.1</code>).
            </p>
            {javaApiErrorUk && (
              <p className="mt-1.5 break-words rounded-[6px] border border-red-500/20 bg-red-500/5 px-2.5 py-1.5 font-mono text-[13.5px] leading-relaxed text-[var(--status-conflict)]">
                Деталі: {javaApiErrorUk}
              </p>
            )}
          </div>
        </div>

        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[14.5px] leading-relaxed text-[var(--text-muted)]">
          <div className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
            <span>Релізний клієнт не показує демонстраційні дані чи вигадані ціни</span>
          </div>
          <p className="mt-1">
            FORGE працює повністю офлайн і отримує каталог, сумісність та розрахунок бюджету
            виключно від локального Java Core.
          </p>
          <div className="mt-2 font-medium text-[var(--text-secondary)]">Що перевірити:</div>
          <ol className="mt-1 list-decimal space-y-1 pl-4 text-[14px] text-[var(--text-muted)]">
            {JAVA_START_CHECKLIST_UK.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={retryJavaConnection}
            className="forge-btn forge-btn-accent px-4 py-2"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Повторити підключення</span>
          </button>
        </div>
      </div>
    </main>
  );
};

const JavaCoreConnectingView: React.FC = () => (
  <main className="flex flex-1 items-center justify-center bg-[var(--bg-canvas)] p-6">
    <div className="forge-panel flex items-center gap-3 px-5 py-4 text-[15px] text-[var(--text-secondary)]">
      <RefreshCw className="h-4 w-4 animate-spin text-[var(--accent)]" />
      <span>Підключення до локального Java Core (127.0.0.1)…</span>
    </div>
  </main>
);

const ForgeShell: React.FC = () => {
  const { layout, toast, javaApiState } = useForge();

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopBar />
      {javaApiState === 'connecting' ? (
        <JavaCoreConnectingView />
      ) : javaApiState === 'unavailable' ? (
        <JavaCoreUnavailableView />
      ) : (
        <>
          {layout === 'studio' ? <StudioView /> : <WorkspaceView />}
          <BeginnerGuide />
          <IntroCurtain />
        </>
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="forge-panel forge-enter fixed bottom-5 left-1/2 z-50 -translate-x-1/2 border-[var(--accent-border)] px-4 py-2 text-[15px] font-medium text-[var(--text-primary)]"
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
