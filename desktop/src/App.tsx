import React from 'react';
import { AlertTriangle, FileText, RefreshCw, ServerOff } from 'lucide-react';
import { ForgeProvider, useForge } from './store/useForgeStore';
import { TelemetryProvider } from './store/TelemetryContext';
import { TopBar } from './components/TopBar';
import { StudioView } from './components/StudioView';
import { WorkspaceView } from './components/WorkspaceView';
import { IntroCurtain } from './components/IntroCurtain';
import { BeginnerGuide } from './components/BeginnerGuide';
import { JAVA_START_CHECKLIST_UK } from './data/emptyStateMessages';

const JavaCoreUnavailableView: React.FC = () => {
  const { javaApiErrorUk, javaApiLogPath, retryJavaConnection } = useForge();
  return (
    <main className="flex flex-1 items-center justify-center bg-[var(--bg-canvas)] p-6">
      <div
        role="alert"
        data-testid="forge-api-unavailable"
        className="forge-panel forge-dialog-enter flex w-full max-w-[560px] flex-col gap-4 border-red-500/30 p-6 text-left"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-red-500/30 bg-red-500/10 text-[var(--status-conflict)]">
            <ServerOff className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="forge-display text-[18px] font-bold tracking-[-0.015em] text-[var(--text-primary)]">
              Локальний сервіс FORGE недоступний
            </h1>
            <p className="mt-1 text-[15px] leading-relaxed text-[var(--text-secondary)]">
              Програмі не вдалося запустити або підключитися до вбудованого локального сервісу
              каталогу та перевірки сумісності.
            </p>
            {javaApiErrorUk && (
              <p className="mt-2 break-words rounded-[var(--radius-xs)] border border-red-500/25 bg-red-500/8 px-3 py-2 font-mono text-[13px] leading-relaxed text-[var(--status-conflict)]">
                {javaApiErrorUk}
              </p>
            )}
          </div>
        </div>

        {javaApiLogPath && (
          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span>Шлях до файлу журналу</span>
            </div>
            <p className="mt-1 break-all select-text font-mono text-[13px] text-[var(--text-primary)]">
              {javaApiLogPath}
            </p>
          </div>
        )}

        <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-3 text-[14px] leading-relaxed text-[var(--text-muted)]">
          <div className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
            <span>Релізний клієнт не показує демонстраційні дані чи вигадані ціни</span>
          </div>
          <p className="mt-1">
            FORGE працює повністю офлайн і отримує каталог, сумісність та розрахунок бюджету
            виключно від локального сервісу.
          </p>
          <div className="mt-2.5 font-medium text-[var(--text-secondary)]">Що перевірити:</div>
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
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Спробувати ще раз</span>
          </button>
        </div>
      </div>
    </main>
  );
};

const JavaCoreConnectingView: React.FC = () => {
  const { reducedMotion } = useForge();
  return (
    <main className="flex flex-1 items-center justify-center bg-[var(--bg-canvas)] p-6">
      <div
        role="status"
        aria-live="polite"
        data-testid="forge-api-connecting"
        className="forge-panel forge-dialog-enter flex w-full max-w-[420px] flex-col gap-3 p-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--accent)]">
            <RefreshCw
              className={`h-4 w-4 ${reducedMotion ? '' : 'animate-spin'}`}
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="forge-display text-[16px] font-semibold text-[var(--text-primary)]">
              Запуск локального сервісу FORGE…
            </div>
            <p className="mt-0.5 text-[13px] text-[var(--text-muted)]">
              Зазвичай це триває кілька секунд
            </p>
          </div>
        </div>
        <div className="forge-skeleton h-2 w-full rounded-full" aria-hidden="true" />
      </div>
    </main>
  );
};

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
