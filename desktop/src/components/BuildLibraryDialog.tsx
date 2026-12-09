import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  FolderOpen,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { listSavedBuilds, type SavedBuildSummary } from '../data/apiClient';
import { useForge } from '../store/useForgeStore';

export function BuildLibraryDialog({ onClose }: { onClose: () => void }) {
  const {
    activeSavedBuildId,
    openBuildFromLibrary,
    duplicateBuildInLibrary,
    deleteBuildFromLibrary,
  } = useForge();
  const dialog = useRef<HTMLDialogElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [rows, setRows] = useState<SavedBuildSummary[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmation, setConfirmation] = useState<SavedBuildSummary | null>(null);

  async function refresh() {
    const result = await listSavedBuilds();
    if (result.ok) setRows(result.data);
    else setError(result.errorUk);
  }

  useEffect(() => {
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.showModal();
    contentRef.current?.focus();
    void refresh();
    return () => {
      openerRef.current?.focus();
    };
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function perform(action: 'open' | 'duplicate' | 'delete', row: SavedBuildSummary) {
    setPending(true);
    setError('');
    setNotice('');
    const operation = {
      open: openBuildFromLibrary,
      duplicate: duplicateBuildInLibrary,
      delete: deleteBuildFromLibrary,
    };
    try {
      const result = await operation[action](row.id);
      if (!result.ok) {
        setError(result.errorUk);
        return;
      }
      if (action === 'open') {
        close();
        return;
      }
      if (action === 'delete') {
        setRows((current) => current?.filter((item) => item.id !== row.id) ?? []);
        setConfirmation(null);
      }
      setNotice(action === 'delete' ? 'Збірку видалено.' : 'Копію збірки збережено.');
      await refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="forge-builds-title"
      // Chromium closes the dialog on a repeated Escape even if `cancel` was prevented.
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        if (pending) return;
        if (confirmation) setConfirmation(null);
        else close();
      }}
      onClick={(event) => {
        if (event.target === dialog.current && !pending) {
          close();
        }
      }}
      className="forge-panel forge-enter forge-modal-enter m-auto max-h-[85vh] w-[min(44rem,92vw)] overflow-hidden p-0 text-[var(--text-primary)] backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div
        ref={contentRef}
        tabIndex={-1}
        className="flex max-h-[85vh] flex-col outline-none"
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="forge-builds-title"
              className="text-[18px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
            >
              Збережені збірки
            </h2>
            <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
              Відкривайте, створюйте копії або видаляйте локальні конфігурації.
            </p>
          </div>
          <button
            type="button"
            aria-label="Закрити"
            disabled={pending}
            onClick={close}
            className="forge-pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-transparent text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-45"
            title="Закрити (Esc)"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start justify-between gap-3 rounded-[var(--radius-control)] border border-red-400/40 bg-red-500/12 p-3.5 text-[15px] leading-relaxed"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-300"
                  aria-hidden="true"
                />
                <span className="text-red-200">{error}</span>
              </div>
              <button
                type="button"
                className="forge-btn forge-pressable shrink-0 !min-h-[34px] !px-3 !py-1 text-[14px]"
                disabled={pending}
                onClick={() => {
                  setError('');
                  void refresh();
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Оновити список</span>
              </button>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="forge-enter mb-4 flex items-center gap-2 rounded-[var(--radius-control)] border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-2.5 text-[15px] text-emerald-200"
            >
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--status-pass)]"
                aria-hidden="true"
              />
              <span>{notice}</span>
            </div>
          )}

          {confirmation ? (
            <div className="forge-enter flex flex-col gap-4">
              <div className="flex items-start gap-3 rounded-[var(--radius-control)] border border-red-400/35 bg-red-500/10 p-4 text-[15px] leading-relaxed">
                <AlertTriangle
                  className="mt-0.5 h-5 w-5 shrink-0 text-red-300"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text-primary)]">
                    Підтвердження видалення
                  </div>
                  <p className="mt-1 break-words text-[var(--text-secondary)]">
                    Видалити збірку «{confirmation.name}»? Цю дію неможливо скасувати.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  autoFocus
                  className="forge-btn forge-pressable"
                  disabled={pending}
                  onClick={() => setConfirmation(null)}
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  className="forge-btn forge-pressable !border-red-400/45 !bg-red-500/18 !text-red-100 hover:!bg-red-500/28"
                  disabled={pending}
                  onClick={() => void perform('delete', confirmation)}
                >
                  {pending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Підтвердити видалення</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {!rows && !error && (
                <div
                  role="status"
                  aria-busy="true"
                  className="flex flex-col gap-3"
                >
                  <div className="flex items-center gap-2 text-[14px] text-[var(--text-secondary)]">
                    <Loader2
                      className="h-4 w-4 animate-spin text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <span>Завантаження збірок…</span>
                  </div>
                  <div className="flex flex-col gap-2" aria-hidden="true">
                    <div className="forge-surface h-16 animate-pulse motion-reduce:animate-none" />
                    <div className="forge-surface h-16 animate-pulse opacity-70 motion-reduce:animate-none" />
                  </div>
                </div>
              )}

              {rows?.length === 0 && (
                <div className="forge-surface flex flex-col items-center gap-2 px-5 py-10 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-muted)]">
                    <FolderOpen className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
                  </div>
                  <p className="text-[16px] font-medium text-[var(--text-primary)]">
                    Збережених збірок ще немає.
                  </p>
                  <p className="max-w-[38ch] text-[14px] text-[var(--text-muted)]">
                    Додайте компоненти у Студії або Робочій області — збірка автоматично
                    збережеться локально.
                  </p>
                </div>
              )}

              {rows && rows.length > 0 && (
                <ul className="flex flex-col gap-2.5" aria-label="Список збірок">
                  {rows.map((row) => {
                    const isActive = row.id === activeSavedBuildId;
                    const rowTitleId = `forge-saved-build-${row.id}`;
                    return (
                      <li
                        key={row.id}
                        className={`forge-surface forge-interactive flex flex-wrap items-center justify-between gap-3 p-3.5 ${
                          isActive
                            ? '!border-[var(--accent-border)] !bg-[var(--accent-muted)]'
                            : ''
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          <div
                            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-control)] border ${
                              isActive
                                ? 'border-[var(--accent-border)] bg-[var(--bg-canvas)] text-[var(--accent)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <FolderOpen className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                id={rowTitleId}
                                className="break-words text-[15px] font-semibold text-[var(--text-primary)]"
                              >
                                {row.name}
                              </span>
                              {isActive && (
                                <span className="rounded-[var(--radius-pill)] border border-[var(--accent-border)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[12px] font-medium text-[var(--accent)]">
                                  Активна
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 font-mono text-[14px] text-[var(--text-secondary)]">
                              Деталей: {row.itemCount}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            aria-describedby={rowTitleId}
                            className={`forge-btn forge-pressable !min-h-[36px] !px-3 !py-1.5 text-[14px] ${
                              !isActive
                                ? '!border-[var(--accent-border)] !bg-[var(--accent-muted)] !text-[var(--accent)] hover:!bg-[rgba(245,165,36,0.22)]'
                                : ''
                            }`}
                            disabled={pending || isActive}
                            onClick={() => void perform('open', row)}
                          >
                            Відкрити
                          </button>
                          <button
                            type="button"
                            aria-describedby={rowTitleId}
                            className="forge-btn forge-pressable !min-h-[36px] !px-3 !py-1.5 text-[14px]"
                            disabled={pending}
                            onClick={() => void perform('duplicate', row)}
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Дублювати</span>
                          </button>
                          <button
                            type="button"
                            aria-describedby={rowTitleId}
                            className="forge-btn forge-pressable !min-h-[36px] !px-3 !py-1.5 text-[14px] hover:!border-red-400/45 hover:!bg-red-500/15 hover:!text-red-200"
                            disabled={pending}
                            onClick={() => {
                              setError('');
                              setConfirmation(row);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Видалити</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
