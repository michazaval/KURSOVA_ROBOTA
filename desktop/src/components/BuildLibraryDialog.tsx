import { useEffect, useRef, useState } from 'react';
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
    dialog.current?.showModal();
    void refresh();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  async function perform(action: 'open' | 'duplicate' | 'delete', row: SavedBuildSummary) {
    setPending(true);
    setError('');
    setNotice('');
    const operation = { open: openBuildFromLibrary, duplicate: duplicateBuildInLibrary, delete: deleteBuildFromLibrary };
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
      className="m-auto max-h-[85vh] w-[min(42rem,92vw)] overflow-auto rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)] backdrop:bg-black/60"
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="forge-builds-title" className="text-[16px] font-semibold">Збережені збірки</h2>
        <button type="button" className="forge-btn" disabled={pending} onClick={close}>Закрити</button>
      </div>
      {error && <p role="alert" className="mb-3 text-[16px] text-[var(--status-conflict)]">{error}</p>}
      {notice && <p role="status" className="mb-3 text-[16px]">{notice}</p>}
      {confirmation ? (
        <div className="space-y-3">
          <p>Видалити збірку «{confirmation.name}»? Цю дію неможливо скасувати.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" autoFocus className="forge-btn" disabled={pending} onClick={() => setConfirmation(null)}>Скасувати</button>
            <button type="button" className="forge-btn" disabled={pending} onClick={() => void perform('delete', confirmation)}>Підтвердити видалення</button>
          </div>
        </div>
      ) : (
        <>
          {!rows && !error && <p role="status">Завантаження збірок…</p>}
          {error && <button type="button" className="forge-btn" disabled={pending} onClick={() => { setError(''); void refresh(); }}>Оновити список</button>}
          {rows?.length === 0 && <p>Збережених збірок ще немає.</p>}
          <ul className="space-y-2" aria-label="Список збірок">
            {rows?.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] p-3">
                <div className="min-w-0">
                  <div className="break-all font-medium">{row.name}</div>
                  <div className="text-[15px] text-[var(--text-secondary)]">
                    Деталей: {row.itemCount}{row.id === activeSavedBuildId ? ' · Активна' : ''}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  <button type="button" className="forge-btn" disabled={pending || row.id === activeSavedBuildId} onClick={() => void perform('open', row)}>Відкрити</button>
                  <button type="button" className="forge-btn" disabled={pending} onClick={() => void perform('duplicate', row)}>Дублювати</button>
                  <button type="button" className="forge-btn" disabled={pending} onClick={() => { setError(''); setConfirmation(row); }}>Видалити</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </dialog>
  );
}
