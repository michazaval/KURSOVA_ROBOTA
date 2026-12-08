import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CATEGORY_META, CATEGORY_ORDER } from '../types/domain';
import type { ComponentCategory, ComponentDto, StorageInterface } from '../types/domain';
import {
  buildJavaComponentPayload,
  createEmptyComponentForm,
  createJavaCatalogComponent,
  deleteJavaCatalogComponent,
  exportJavaCatalogJson,
  fetchRawJavaComponent,
  FORM_FACTORS,
  importJavaCatalogJson,
  MAX_CATALOG_JSON_BYTES,
  MEMORY_TYPES,
  POWER_CONNECTOR_TYPES,
  PSU_FORM_FACTORS,
  rawJavaComponentToForm,
  STORAGE_INTERFACES,
  updateJavaCatalogComponent,
  type CatalogApiError,
  type CatalogComponentFormState,
  type CatalogImportMode,
  type MotherboardFormFactor,
  type MemoryTypeEnum,
  type PowerConnectorType,
  type PsuFormFactorEnum,
  type TriBool,
} from '../data/catalogCrudApi';

export type CatalogModalMode =
  | { type: 'create'; initialCategory: ComponentCategory }
  | { type: 'edit'; component: ComponentDto }
  | { type: 'delete'; component: ComponentDto; usedInBuild: boolean }
  | { type: 'import-export' };

interface CatalogRefresh {
  messageUk: string;
  switchCategory?: ComponentCategory;
}

interface CatalogCrudModalProps {
  modal: CatalogModalMode | null;
  onClose: () => void;
  onCatalogChanged: (
    toastUk: string,
    switchCategory?: ComponentCategory,
  ) => Promise<{ ok: true } | { ok: false; errorUk: string }>;
}

const CONNECTOR_LABELS: Record<PowerConnectorType, string> = {
  PCIE_6PIN: 'PCIe 6-pin (шт)',
  PCIE_8PIN: 'PCIe 8-pin (шт)',
  PCIE_12V_2X6: '12V-2x6 / 12VHPWR (шт)',
};

const STORAGE_IFACE_LABELS: Record<StorageInterface, string> = {
  NVME_M2: 'NVMe M.2',
  SATA_M2: 'SATA M.2',
  SATA_25: 'SATA 2.5"',
  SATA_35: 'SATA 3.5"',
};

const FORM_FACTOR_LABELS: Record<MotherboardFormFactor, string> = {
  E_ATX: 'E-ATX',
  ATX: 'ATX',
  MICRO_ATX: 'Micro-ATX',
  MINI_ITX: 'Mini-ITX',
};

const PSU_FF_LABELS: Record<PsuFormFactorEnum, string> = {
  ATX: 'ATX',
  SFX: 'SFX',
  SFX_L: 'SFX-L',
};

const INPUT_CLASS =
  'w-full rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-border)]';

const LABEL_CLASS =
  'text-[13px] font-medium tracking-[0.07em] uppercase text-[var(--text-muted)]';

function toggleInArray<T>(list: T[], val: T): T[] {
  return list.includes(val) ? list.filter((x) => x !== val) : [...list, val];
}

const InlineProblemBanner: React.FC<{ error: { code: string; detail: string; messageUk: string } }> = ({
  error,
}) => (
  <div
    role="alert"
    className="flex flex-col gap-1 rounded-[var(--radius-control)] border border-red-500/35 bg-red-500/10 p-3 text-[15px] text-[var(--text-primary)]"
  >
    <div className="flex items-center gap-2">
      <AlertCircle className="h-4 w-4 shrink-0 text-[var(--status-conflict)]" />
      <span className="font-semibold text-[var(--status-conflict)]">Помилка Java API</span>
      <span
        data-testid="rfc9457-error-code"
        className="rounded-[6px] border border-red-400/40 bg-red-500/15 px-1.5 py-0.5 font-mono text-[13px] text-red-200"
      >
        {error.code}
      </span>
    </div>
    <p className="text-[14.5px] leading-relaxed text-[var(--text-primary)]">{error.messageUk}</p>
    {error.detail && !error.messageUk.includes(error.detail) && (
      <p className="font-mono text-[13.5px] text-[var(--text-secondary)]">{error.detail}</p>
    )}
  </div>
);

export const CatalogCrudModal: React.FC<CatalogCrudModalProps> = ({
  modal,
  onClose,
  onCatalogChanged,
}) => {
  const [form, setForm] = useState<CatalogComponentFormState>(() =>
    createEmptyComponentForm('CPU'),
  );
  const [loadingRaw, setLoadingRaw] = useState(false);
  const [editLoadFailed, setEditLoadFailed] = useState(false);
  const [editReloadNonce, setEditReloadNonce] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<Pick<CatalogApiError, 'code' | 'detail' | 'messageUk'> | null>(
    null,
  );
  const [importMode, setImportMode] = useState<CatalogImportMode>('ADD_ONLY');
  const [importText, setImportText] = useState('');
  const [importSuccessUk, setImportSuccessUk] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [pendingRefresh, setPendingRefresh] = useState<CatalogRefresh | null>(null);
  const busyRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!modal) return;
    setError(null);
    setImportSuccessUk(null);
    setPendingRefresh(null);
    setSubmitting(false);
    setExporting(false);
    setEditLoadFailed(false);
    busyRef.current = false;

    if (modal.type === 'create') {
      setLoadingRaw(false);
      setForm(createEmptyComponentForm(modal.initialCategory));
    } else if (modal.type === 'edit') {
      let cancelled = false;
      setLoadingRaw(true);
      setForm(createEmptyComponentForm(modal.component.category));
      void fetchRawJavaComponent(modal.component.id).then((res) => {
        if (cancelled) return;
        setLoadingRaw(false);
        if (res.ok) {
          setEditLoadFailed(false);
          setForm(rawJavaComponentToForm(res.component));
        } else {
          setEditLoadFailed(true);
          setError(res);
        }
      });
      return () => {
        cancelled = true;
      };
    } else if (modal.type === 'import-export') {
      setLoadingRaw(false);
      setImportText('');
      setImportMode('ADD_ONLY');
    } else {
      setLoadingRaw(false);
    }
  }, [modal, editReloadNonce]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!busyRef.current && !submitting && !exporting) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [modal, submitting, exporting, onClose]);

  if (!modal) return null;

  const patchForm = (patch: Partial<CatalogComponentFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const refreshAfterMutation = async (refresh: CatalogRefresh) => {
    const refreshed = await onCatalogChanged(refresh.messageUk, refresh.switchCategory);
    if (!refreshed.ok) {
      const messageUk = `Зміни збережено у Java Core, але не вдалося оновити каталог: ${refreshed.errorUk}`;
      setPendingRefresh(refresh);
      setError({ code: 'reload-failed', detail: messageUk, messageUk });
      return;
    }
    setPendingRefresh(null);
    if (modal.type === 'import-export') setImportSuccessUk(refresh.messageUk);
    else onClose();
  };

  const handleRetryRefresh = async () => {
    if (!pendingRefresh || busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      await refreshAfterMutation(pendingRefresh);
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current || submitting || loadingRaw || editLoadFailed) return;
    setError(null);
    const built = buildJavaComponentPayload(form);
    if (!built.ok) {
      setError({
        code: 'validation',
        detail: built.errorUk,
        messageUk: built.errorUk,
      });
      return;
    }

    busyRef.current = true;
    setSubmitting(true);
    try {
      const res =
        modal.type === 'edit'
          ? await updateJavaCatalogComponent(modal.component.id, built.payload)
          : await createJavaCatalogComponent(built.payload);

      if (!res.ok) {
        setError(res);
        return;
      }

      const label = modal.type === 'edit' ? 'Оновлено компонент' : 'Додано компонент';
      await refreshAfterMutation({
        messageUk: `${label} «${form.name.trim() || form.id.trim()}»`,
        switchCategory: modal.type === 'create' ? form.category : undefined,
      });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (modal.type !== 'delete' || busyRef.current || submitting) return;
    setError(null);
    busyRef.current = true;
    setSubmitting(true);
    try {
      const res = await deleteJavaCatalogComponent(modal.component.id);
      if (!res.ok) {
        setError(res);
        return;
      }
      await refreshAfterMutation({ messageUk: `Видалено компонент «${modal.component.name}»` });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setImportSuccessUk(null);
    if (file.size > MAX_CATALOG_JSON_BYTES) {
      const messageUk = 'Файл завеликий: максимальний розмір JSON-каталогу — 16 МБ.';
      setError({
        code: 'payload-too-large',
        detail: messageUk,
        messageUk,
      });
      return;
    }
    const text = await file.text();
    setImportText(text);
  };

  const handleRunImport = async () => {
    if (busyRef.current || submitting) return;
    setError(null);
    setImportSuccessUk(null);
    busyRef.current = true;
    setSubmitting(true);
    try {
      const res = await importJavaCatalogJson(importText, importMode);
      if (!res.ok) {
        setError(res);
        return;
      }
      const msg = `Імпортовано компонентів: ${res.imported} (у каталозі: ${res.catalogSize})`;
      await refreshAfterMutation({ messageUk: msg });
    } finally {
      busyRef.current = false;
      setSubmitting(false);
    }
  };

  const handleRunExport = async () => {
    if (busyRef.current || exporting || submitting) return;
    setError(null);
    busyRef.current = true;
    setExporting(true);
    try {
      const res = await exportJavaCatalogJson();
      if (!res.ok) {
        setError(res);
        return;
      }
      const blob = new Blob([res.json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      try {
        const a = document.createElement('a');
        a.href = url;
        a.download = 'forge-catalog.json';
        a.click();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setImportSuccessUk(`Експортовано каталог: ${res.count} компонентів (schemaVersion: 1)`);
    } finally {
      busyRef.current = false;
      setExporting(false);
    }
  };

  const isEdit = modal.type === 'edit';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        modal.type === 'create'
          ? 'Додати компонент до каталогу'
          : modal.type === 'edit'
            ? `Редагувати компонент ${modal.component.name}`
            : modal.type === 'delete'
              ? `Видалити компонент ${modal.component.name}`
              : 'Імпорт та експорт каталогу JSON'
      }
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="forge-panel forge-enter flex max-h-[88vh] w-full max-w-[680px] flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div>
            <h2 className="text-[16px] font-semibold text-[var(--text-primary)]">
              {modal.type === 'create'
                ? 'Новий компонент каталогу (FR02)'
                : modal.type === 'edit'
                  ? `Редагування: ${modal.component.name}`
                  : modal.type === 'delete'
                    ? 'Видалення компонента з каталогу'
                    : 'Імпорт та експорт каталогу JSON (FR02)'}
            </h2>
            <p className="mt-0.5 font-mono text-[13.5px] text-[var(--text-muted)]">
              {modal.type === 'create'
                ? 'POST /api/v1/catalog/components · Порожні поля залишаються «невідомими»'
                : modal.type === 'edit'
                  ? `PUT /api/v1/catalog/components/${modal.component.id} · Категорію змінювати не можна`
                  : modal.type === 'delete'
                    ? `DELETE /api/v1/catalog/components/${modal.component.id}`
                    : 'POST /api/v1/catalog/import · GET /api/v1/catalog/export (атомарно)'}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting || exporting}
            onClick={onClose}
            aria-label="Закрити вікно каталогу"
            className="rounded-[8px] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <div className="mb-4">
              <InlineProblemBanner error={error} />
            </div>
          )}

          {pendingRefresh && (
            <button type="button" disabled={submitting} onClick={() => void handleRetryRefresh()}
              className="forge-btn forge-btn-accent">
              Повторити оновлення каталогу
            </button>
          )}

          {!pendingRefresh && modal.type === 'delete' && (
            <div className="flex flex-col gap-3">
              <div className="forge-surface p-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                <p>
                  Ви дійсно бажаєте видалити компонент{' '}
                  <strong className="text-[var(--text-primary)]">{modal.component.name}</strong> (
                  <code className="font-mono text-[var(--accent)]">{modal.component.id}</code>,{' '}
                  {CATEGORY_META[modal.component.category].labelUk}) з локального каталогу?
                </p>
                {modal.usedInBuild && (
                  <p className="mt-2.5 rounded-[8px] border border-amber-400/35 bg-amber-400/10 p-2.5 text-[14.5px] text-amber-200">
                    Увага: цей компонент зараз обраний у поточній збірці. Після видалення його
                    потрібно прибрати зі слота або замінити на іншу модель.
                  </p>
                )}
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} disabled={submitting} className="forge-btn">
                  Скасувати
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmDelete()}
                  className="forge-btn border-red-500/45 bg-red-500/15 text-red-200 hover:bg-red-500/25"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  <span>Підтвердити видалення</span>
                </button>
              </div>
            </div>
          )}

          {!pendingRefresh && modal.type === 'import-export' && (
            <div className="flex flex-col gap-4">
              {importSuccessUk && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-[var(--radius-control)] border border-emerald-500/35 bg-emerald-500/10 p-3 text-[15px] text-emerald-200"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--status-pass)]" />
                  <span>{importSuccessUk}</span>
                </div>
              )}

              <div className="forge-surface flex items-center justify-between gap-3 p-3.5">
                <div>
                  <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                    Експорт поточного каталогу
                  </div>
                  <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
                    Завантажити файл <code className="font-mono">forge-catalog.json</code> (
                    <code className="font-mono">schemaVersion: 1</code>) із локального Java Core.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={exporting || submitting}
                  onClick={() => void handleRunExport()}
                  className="forge-btn shrink-0"
                >
                  {exporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                  )}
                  <span>Експортувати JSON</span>
                </button>
              </div>

              <div className="forge-surface flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                      Атомарний імпорт каталогу JSON
                    </div>
                    <p className="mt-0.5 text-[14px] text-[var(--text-muted)]">
                      Імпорт виконується за принципом «усе або нічого»: у разі помилки валідації
                      попередні дані каталогу залишаються без змін.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="forge-btn shrink-0"
                  >
                    <FileJson className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Обрати файл .json</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    aria-label="Вибір JSON-файлу каталогу"
                    className="hidden"
                    onChange={handleImportFileChange}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className={LABEL_CLASS}>Режим імпорту (mode)</span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={importMode === 'ADD_ONLY'}
                      onClick={() => setImportMode('ADD_ONLY')}
                      className={`rounded-[8px] border px-3 py-2 text-left text-[15px] transition-colors ${
                        importMode === 'ADD_ONLY'
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="font-mono font-semibold">ADD_ONLY</div>
                      <div className="mt-0.5 text-[13.5px] text-[var(--text-muted)]">
                        Лише нові ID; дублікат відхилить увесь імпорт
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-pressed={importMode === 'UPSERT'}
                      onClick={() => setImportMode('UPSERT')}
                      className={`rounded-[8px] border px-3 py-2 text-left text-[15px] transition-colors ${
                        importMode === 'UPSERT'
                          ? 'border-[var(--accent-border)] bg-[var(--accent-muted)] text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <div className="font-mono font-semibold">UPSERT</div>
                      <div className="mt-0.5 text-[13.5px] text-[var(--text-muted)]">
                        Додати нові й оновити наявні (тієї ж категорії)
                      </div>
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="forge-catalog-import-json" className={LABEL_CLASS}>
                    Вміст JSON-документа каталогу (schemaVersion: 1)
                  </label>
                  <textarea
                    id="forge-catalog-import-json"
                    rows={8}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    placeholder='{"schemaVersion": 1, "components": [ ... ]}'
                    className={`${INPUT_CLASS} resize-y leading-relaxed`}
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={onClose} disabled={submitting} className="forge-btn">
                    Закрити
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRunImport()}
                    className="forge-btn forge-btn-accent"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    <span>Імпортувати ({importMode})</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {!pendingRefresh && (modal.type === 'create' || modal.type === 'edit') &&
            (loadingRaw ? (
              <div className="flex items-center justify-center gap-2 py-12 text-[15px] text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
                <span>Завантаження повних специфікацій із Java Core…</span>
              </div>
            ) : editLoadFailed ? (
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={onClose} className="forge-btn">
                  Закрити
                </button>
                <button
                  type="button"
                  onClick={() => setEditReloadNonce((n) => n + 1)}
                  className="forge-btn forge-btn-accent"
                >
                  Повторити
                </button>
              </div>
            ) : (
              <form
                noValidate
                onSubmit={(e) => void handleSubmitComponent(e)}
                className="flex flex-col gap-4"
              >
                {/* Common fields */}
                <div className="forge-surface grid grid-cols-1 gap-3 p-3.5 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cc-category" className={LABEL_CLASS}>
                      Категорія *
                    </label>
                    <select
                      id="cc-category"
                      disabled={isEdit}
                      value={form.category}
                      onChange={(e) =>
                        patchForm({ category: e.target.value as ComponentCategory })
                      }
                      className={`${INPUT_CLASS} disabled:opacity-60`}
                    >
                      {CATEGORY_ORDER.map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_META[c].labelUk} ({c})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="cc-id" className={LABEL_CLASS}>
                      ID компонента * (a-z, 0-9, -)
                    </label>
                    <input
                      id="cc-id"
                      type="text"
                      disabled={isEdit}
                      value={form.id}
                      onChange={(e) => patchForm({ id: e.target.value })}
                      placeholder="напр. cpu-ryzen-7-9700x"
                      className={`${INPUT_CLASS} disabled:opacity-60`}
                    />
                  </div>

                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <label htmlFor="cc-name" className={LABEL_CLASS}>
                      Назва моделі *
                    </label>
                    <input
                      id="cc-name"
                      type="text"
                      value={form.name}
                      onChange={(e) => patchForm({ name: e.target.value })}
                      placeholder="напр. AMD Ryzen 7 9700X"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="cc-manufacturer" className={LABEL_CLASS}>
                      Виробник *
                    </label>
                    <input
                      id="cc-manufacturer"
                      type="text"
                      value={form.manufacturer}
                      onChange={(e) => patchForm({ manufacturer: e.target.value })}
                      placeholder="напр. AMD"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="cc-mpn" className={LABEL_CLASS}>
                      Артикул виробника (MPN)
                    </label>
                    <input
                      id="cc-mpn"
                      type="text"
                      value={form.mpn}
                      onChange={(e) => patchForm({ mpn: e.target.value })}
                      placeholder="Опціонально"
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="cc-verification" className={LABEL_CLASS}>
                      Статус верифікації
                    </label>
                    <select
                      id="cc-verification"
                      value={form.verification}
                      onChange={(e) =>
                        patchForm({
                          verification: e.target.value as 'UNVERIFIED' | 'VERIFIED',
                        })
                      }
                      className={INPUT_CLASS}
                    >
                      <option value="UNVERIFIED">UNVERIFIED (неперевірено)</option>
                      <option value="VERIFIED">VERIFIED (потрібен https URL)</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="cc-source-url" className={LABEL_CLASS}>
                      Джерело специфікацій (https://)
                    </label>
                    <input
                      id="cc-source-url"
                      type="url"
                      value={form.sourceUrl}
                      onChange={(e) => patchForm({ sourceUrl: e.target.value })}
                      placeholder="https://manufacturer.example/spec"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                {/* Category-specific typed fields with units */}
                <div className="forge-surface flex flex-col gap-3 p-3.5">
                  <div className="text-[13.5px] font-semibold tracking-[0.09em] uppercase text-[var(--accent)]">
                    Технічні характеристики · {CATEGORY_META[form.category].labelUk}
                  </div>

                  {form.category === 'CPU' && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-socket" className={LABEL_CLASS}>
                          Сокет
                        </label>
                        <input
                          id="cc-cpu-socket"
                          type="text"
                          value={form.cpuSocket}
                          onChange={(e) => patchForm({ cpuSocket: e.target.value })}
                          placeholder="AM5 / LGA1700"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-cores" className={LABEL_CLASS}>
                          Ядра (шт)
                        </label>
                        <input
                          id="cc-cpu-cores"
                          type="text"
                          inputMode="numeric"
                          value={form.cpuCores}
                          onChange={(e) => patchForm({ cpuCores: e.target.value })}
                          placeholder="8"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-threads" className={LABEL_CLASS}>
                          Потоки (шт)
                        </label>
                        <input
                          id="cc-cpu-threads"
                          type="text"
                          inputMode="numeric"
                          value={form.cpuThreads}
                          onChange={(e) => patchForm({ cpuThreads: e.target.value })}
                          placeholder="16"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-boost" className={LABEL_CLASS}>
                          Boost-частота (ГГц)
                        </label>
                        <input
                          id="cc-cpu-boost"
                          type="text"
                          inputMode="decimal"
                          value={form.cpuBoostClockGhz}
                          onChange={(e) => patchForm({ cpuBoostClockGhz: e.target.value })}
                          placeholder="5.5"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-tdp" className={LABEL_CLASS}>
                          TDP (Вт)
                        </label>
                        <input
                          id="cc-cpu-tdp"
                          type="text"
                          inputMode="numeric"
                          value={form.cpuTdpW}
                          onChange={(e) => patchForm({ cpuTdpW: e.target.value })}
                          placeholder="120"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-maxpower" className={LABEL_CLASS}>
                          PPT / PL2 (Вт)
                        </label>
                        <input
                          id="cc-cpu-maxpower"
                          type="text"
                          inputMode="numeric"
                          value={form.cpuMaxPowerW}
                          onChange={(e) => patchForm({ cpuMaxPowerW: e.target.value })}
                          placeholder="162"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-igpu" className={LABEL_CLASS}>
                          Вбудована графіка
                        </label>
                        <select
                          id="cc-cpu-igpu"
                          value={form.cpuIntegratedGraphics}
                          onChange={(e) =>
                            patchForm({ cpuIntegratedGraphics: e.target.value as TriBool })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="unknown">Невідомо</option>
                          <option value="true">Так</option>
                          <option value="false">Ні</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cpu-boxcooler" className={LABEL_CLASS}>
                          Боксовий кулер
                        </label>
                        <select
                          id="cc-cpu-boxcooler"
                          value={form.cpuBoxCoolerIncluded}
                          onChange={(e) =>
                            patchForm({ cpuBoxCoolerIncluded: e.target.value as TriBool })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="unknown">Невідомо</option>
                          <option value="true">Так</option>
                          <option value="false">Ні</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className={LABEL_CLASS}>Підтримка ОЗП</span>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {MEMORY_TYPES.map((mt) => (
                            <label
                              key={mt}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[13.5px]"
                            >
                              <input
                                type="checkbox"
                                checked={form.cpuMemoryTypes.includes(mt)}
                                onChange={() =>
                                  patchForm({
                                    cpuMemoryTypes: toggleInArray<MemoryTypeEnum>(
                                      form.cpuMemoryTypes,
                                      mt,
                                    ),
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              {mt}
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'MOTHERBOARD' && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-socket" className={LABEL_CLASS}>
                          Сокет
                        </label>
                        <input
                          id="cc-mb-socket"
                          type="text"
                          value={form.mbSocket}
                          onChange={(e) => patchForm({ mbSocket: e.target.value })}
                          placeholder="AM5"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-chipset" className={LABEL_CLASS}>
                          Чипсет
                        </label>
                        <input
                          id="cc-mb-chipset"
                          type="text"
                          value={form.mbChipset}
                          onChange={(e) => patchForm({ mbChipset: e.target.value })}
                          placeholder="B650E"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-ff" className={LABEL_CLASS}>
                          Форм-фактор
                        </label>
                        <select
                          id="cc-mb-ff"
                          value={form.mbFormFactor}
                          onChange={(e) =>
                            patchForm({
                              mbFormFactor: e.target.value as '' | MotherboardFormFactor,
                            })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="">Невідомо</option>
                          {FORM_FACTORS.map((ff) => (
                            <option key={ff} value={ff}>
                              {FORM_FACTOR_LABELS[ff]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-memtype" className={LABEL_CLASS}>
                          Тип ОЗП
                        </label>
                        <select
                          id="cc-mb-memtype"
                          value={form.mbMemoryType}
                          onChange={(e) =>
                            patchForm({ mbMemoryType: e.target.value as '' | MemoryTypeEnum })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="">Невідомо</option>
                          {MEMORY_TYPES.map((mt) => (
                            <option key={mt} value={mt}>
                              {mt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-memslots" className={LABEL_CLASS}>
                          Слоти ОЗП (шт)
                        </label>
                        <input
                          id="cc-mb-memslots"
                          type="text"
                          inputMode="numeric"
                          value={form.mbMemorySlots}
                          onChange={(e) => patchForm({ mbMemorySlots: e.target.value })}
                          placeholder="4"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-maxmem" className={LABEL_CLASS}>
                          Макс. ОЗП (ГБ)
                        </label>
                        <input
                          id="cc-mb-maxmem"
                          type="text"
                          inputMode="numeric"
                          value={form.mbMaxMemoryGb}
                          onChange={(e) => patchForm({ mbMaxMemoryGb: e.target.value })}
                          placeholder="192"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-m2" className={LABEL_CLASS}>
                          Слоти M.2 (шт)
                        </label>
                        <input
                          id="cc-mb-m2"
                          type="text"
                          inputMode="numeric"
                          value={form.mbM2Slots}
                          onChange={(e) => patchForm({ mbM2Slots: e.target.value })}
                          placeholder="3"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-sata" className={LABEL_CLASS}>
                          Порти SATA (шт)
                        </label>
                        <input
                          id="cc-mb-sata"
                          type="text"
                          inputMode="numeric"
                          value={form.mbSataPorts}
                          onChange={(e) => patchForm({ mbSataPorts: e.target.value })}
                          placeholder="4"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mb-m2sata" className={LABEL_CLASS}>
                          M.2 SATA (шт)
                        </label>
                        <input
                          id="cc-mb-m2sata"
                          type="text"
                          inputMode="numeric"
                          value={form.mbM2SataSlots}
                          onChange={(e) => patchForm({ mbM2SataSlots: e.target.value })}
                          placeholder="0"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 sm:col-span-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="cc-mb-cpus" className={LABEL_CLASS}>
                            Підтримувані CPU ID (BIOS, через кому)
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] text-[var(--text-secondary)]">
                            <input
                              type="checkbox"
                              checked={form.mbSupportedCpuKnown}
                              onChange={(e) =>
                                patchForm({ mbSupportedCpuKnown: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Список відомий (порожньо = [])
                          </label>
                        </div>
                        <input
                          id="cc-mb-cpus"
                          type="text"
                          value={form.mbSupportedCpuIds}
                          onChange={(e) =>
                            patchForm({
                              mbSupportedCpuIds: e.target.value,
                              mbSupportedCpuKnown:
                                e.target.value.trim().length > 0 ? true : form.mbSupportedCpuKnown,
                            })
                          }
                          placeholder="cpu-ryzen-7-7800x3d, cpu-ryzen-9-7950x"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  )}

                  {form.category === 'MEMORY' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-type" className={LABEL_CLASS}>
                          Тип пам’яті
                        </label>
                        <select
                          id="cc-mem-type"
                          value={form.memType}
                          onChange={(e) =>
                            patchForm({ memType: e.target.value as '' | MemoryTypeEnum })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="">Невідомо</option>
                          {MEMORY_TYPES.map((mt) => (
                            <option key={mt} value={mt}>
                              {mt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-modules" className={LABEL_CLASS}>
                          Кількість модулів (шт)
                        </label>
                        <input
                          id="cc-mem-modules"
                          type="text"
                          inputMode="numeric"
                          value={form.memModules}
                          onChange={(e) => patchForm({ memModules: e.target.value })}
                          placeholder="2"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-cap" className={LABEL_CLASS}>
                          Обсяг 1 модуля (ГБ)
                        </label>
                        <input
                          id="cc-mem-cap"
                          type="text"
                          inputMode="numeric"
                          value={form.memCapacityPerModuleGb}
                          onChange={(e) => patchForm({ memCapacityPerModuleGb: e.target.value })}
                          placeholder="16"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-mem-speed" className={LABEL_CLASS}>
                          Швидкість (MT/s)
                        </label>
                        <input
                          id="cc-mem-speed"
                          type="text"
                          inputMode="numeric"
                          value={form.memSpeedMts}
                          onChange={(e) => patchForm({ memSpeedMts: e.target.value })}
                          placeholder="6000"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  )}

                  {form.category === 'GPU' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-gpu-chip" className={LABEL_CLASS}>
                          Графічний чип
                        </label>
                        <input
                          id="cc-gpu-chip"
                          type="text"
                          value={form.gpuChip}
                          onChange={(e) => patchForm({ gpuChip: e.target.value })}
                          placeholder="AD104"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-gpu-vram" className={LABEL_CLASS}>
                          Відеопам’ять VRAM (ГБ)
                        </label>
                        <input
                          id="cc-gpu-vram"
                          type="text"
                          inputMode="numeric"
                          value={form.gpuVramGb}
                          onChange={(e) => patchForm({ gpuVramGb: e.target.value })}
                          placeholder="16"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-gpu-len" className={LABEL_CLASS}>
                          Довжина (мм)
                        </label>
                        <input
                          id="cc-gpu-len"
                          type="text"
                          inputMode="numeric"
                          value={form.gpuLengthMm}
                          onChange={(e) => patchForm({ gpuLengthMm: e.target.value })}
                          placeholder="305"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-gpu-power" className={LABEL_CLASS}>
                          Енергоспоживання (Вт)
                        </label>
                        <input
                          id="cc-gpu-power"
                          type="text"
                          inputMode="numeric"
                          value={form.gpuBoardPowerW}
                          onChange={(e) => patchForm({ gpuBoardPowerW: e.target.value })}
                          placeholder="285"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-2 sm:col-span-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={LABEL_CLASS}>Конектори живлення GPU</span>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] text-[var(--text-secondary)]">
                            <input
                              type="checkbox"
                              checked={form.gpuConnectorsKnown}
                              onChange={(e) =>
                                patchForm({ gpuConnectorsKnown: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Відомо (порожньо = без дод. живлення)
                          </label>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {POWER_CONNECTOR_TYPES.map((conn) => (
                            <div key={conn} className="flex flex-col gap-1">
                              <label htmlFor={`cc-gpu-conn-${conn}`} className={LABEL_CLASS}>
                                {CONNECTOR_LABELS[conn]}
                              </label>
                              <input
                                id={`cc-gpu-conn-${conn}`}
                                type="text"
                                inputMode="numeric"
                                value={form.gpuConnectors[conn]}
                                onChange={(e) =>
                                  patchForm({
                                    gpuConnectorsKnown:
                                      e.target.value.trim().length > 0
                                        ? true
                                        : form.gpuConnectorsKnown,
                                    gpuConnectors: {
                                      ...form.gpuConnectors,
                                      [conn]: e.target.value,
                                    },
                                  })
                                }
                                placeholder="—"
                                className={INPUT_CLASS}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'STORAGE' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-st-iface" className={LABEL_CLASS}>
                          Інтерфейс підключення
                        </label>
                        <select
                          id="cc-st-iface"
                          value={form.storageInterface}
                          onChange={(e) =>
                            patchForm({
                              storageInterface: e.target.value as '' | StorageInterface,
                            })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="">Невідомо</option>
                          {STORAGE_INTERFACES.map((si) => (
                            <option key={si} value={si}>
                              {STORAGE_IFACE_LABELS[si]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-st-cap" className={LABEL_CLASS}>
                          Обсяг (ГБ)
                        </label>
                        <input
                          id="cc-st-cap"
                          type="text"
                          inputMode="numeric"
                          value={form.storageCapacityGb}
                          onChange={(e) => patchForm({ storageCapacityGb: e.target.value })}
                          placeholder="2000"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  )}

                  {form.category === 'PSU' && (
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-psu-watt" className={LABEL_CLASS}>
                          Потужність (Вт)
                        </label>
                        <input
                          id="cc-psu-watt"
                          type="text"
                          inputMode="numeric"
                          value={form.psuWattage}
                          onChange={(e) => patchForm({ psuWattage: e.target.value })}
                          placeholder="850"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-psu-ff" className={LABEL_CLASS}>
                          Форм-фактор БЖ
                        </label>
                        <select
                          id="cc-psu-ff"
                          value={form.psuFormFactor}
                          onChange={(e) =>
                            patchForm({
                              psuFormFactor: e.target.value as '' | PsuFormFactorEnum,
                            })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="">Невідомо</option>
                          {PSU_FORM_FACTORS.map((ff) => (
                            <option key={ff} value={ff}>
                              {PSU_FF_LABELS[ff]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-psu-eff" className={LABEL_CLASS}>
                          Сертифікат ККД
                        </label>
                        <input
                          id="cc-psu-eff"
                          type="text"
                          value={form.psuEfficiency}
                          onChange={(e) => patchForm({ psuEfficiency: e.target.value })}
                          placeholder="80+ Gold"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-2 sm:col-span-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={LABEL_CLASS}>Конектори живлення БЖ</span>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] text-[var(--text-secondary)]">
                            <input
                              type="checkbox"
                              checked={form.psuConnectorsKnown}
                              onChange={(e) =>
                                patchForm({ psuConnectorsKnown: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Відомо (порожньо = 0 PCIe)
                          </label>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {POWER_CONNECTOR_TYPES.map((conn) => (
                            <div key={conn} className="flex flex-col gap-1">
                              <label htmlFor={`cc-psu-conn-${conn}`} className={LABEL_CLASS}>
                                {CONNECTOR_LABELS[conn]}
                              </label>
                              <input
                                id={`cc-psu-conn-${conn}`}
                                type="text"
                                inputMode="numeric"
                                value={form.psuConnectors[conn]}
                                onChange={(e) =>
                                  patchForm({
                                    psuConnectorsKnown:
                                      e.target.value.trim().length > 0
                                        ? true
                                        : form.psuConnectorsKnown,
                                    psuConnectors: {
                                      ...form.psuConnectors,
                                      [conn]: e.target.value,
                                    },
                                  })
                                }
                                placeholder="—"
                                className={INPUT_CLASS}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'CASE' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-case-gpu" className={LABEL_CLASS}>
                          Макс. довжина GPU (мм)
                        </label>
                        <input
                          id="cc-case-gpu"
                          type="text"
                          inputMode="numeric"
                          value={form.caseMaxGpuLengthMm}
                          onChange={(e) => patchForm({ caseMaxGpuLengthMm: e.target.value })}
                          placeholder="380"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-case-cooler" className={LABEL_CLASS}>
                          Макс. висота кулера (мм)
                        </label>
                        <input
                          id="cc-case-cooler"
                          type="text"
                          inputMode="numeric"
                          value={form.caseMaxCoolerHeightMm}
                          onChange={(e) => patchForm({ caseMaxCoolerHeightMm: e.target.value })}
                          placeholder="170"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="cc-case-rads" className={LABEL_CLASS}>
                            Підтримувані радіатори СВО (мм, через кому)
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[13.5px] text-[var(--text-secondary)]">
                            <input
                              type="checkbox"
                              checked={form.caseRadiatorsKnown}
                              onChange={(e) =>
                                patchForm({ caseRadiatorsKnown: e.target.checked })
                              }
                              className="accent-[var(--accent)]"
                            />
                            Відомо (порожньо = без кріплень СВО)
                          </label>
                        </div>
                        <input
                          id="cc-case-rads"
                          type="text"
                          value={form.caseRadiatorSizesMm}
                          onChange={(e) =>
                            patchForm({
                              caseRadiatorSizesMm: e.target.value,
                              caseRadiatorsKnown:
                                e.target.value.trim().length > 0 ? true : form.caseRadiatorsKnown,
                            })
                          }
                          placeholder="240, 280, 360"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className={LABEL_CLASS}>Форм-фактори плат</span>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {FORM_FACTORS.map((ff) => (
                            <label
                              key={ff}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[13.5px]"
                            >
                              <input
                                type="checkbox"
                                checked={form.caseMotherboardFormFactors.includes(ff)}
                                onChange={() =>
                                  patchForm({
                                    caseMotherboardFormFactors: toggleInArray(
                                      form.caseMotherboardFormFactors,
                                      ff,
                                    ),
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              {FORM_FACTOR_LABELS[ff]}
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className={LABEL_CLASS}>Форм-фактори БЖ</span>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {PSU_FORM_FACTORS.map((ff) => (
                            <label
                              key={ff}
                              className="inline-flex cursor-pointer items-center gap-1 rounded-[6px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-[13.5px]"
                            >
                              <input
                                type="checkbox"
                                checked={form.casePsuFormFactors.includes(ff)}
                                onChange={() =>
                                  patchForm({
                                    casePsuFormFactors: toggleInArray(form.casePsuFormFactors, ff),
                                  })
                                }
                                className="accent-[var(--accent)]"
                              />
                              {PSU_FF_LABELS[ff]}
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {form.category === 'COOLER' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-type" className={LABEL_CLASS}>
                          Тип охолодження
                        </label>
                        <select
                          id="cc-cooler-type"
                          value={form.coolerType}
                          onChange={(e) =>
                            patchForm({ coolerType: e.target.value as '' | 'AIR' | 'AIO' })
                          }
                          className={INPUT_CLASS}
                        >
                          <option value="">Невідомо</option>
                          <option value="AIR">AIR (повітряне)</option>
                          <option value="AIO">AIO (рідинне СВО)</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-sockets" className={LABEL_CLASS}>
                          Сокети (через кому)
                        </label>
                        <input
                          id="cc-cooler-sockets"
                          type="text"
                          value={form.coolerSockets}
                          onChange={(e) => patchForm({ coolerSockets: e.target.value })}
                          placeholder="AM5, AM4, LGA1700"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-height" className={LABEL_CLASS}>
                          Висота (мм)
                        </label>
                        <input
                          id="cc-cooler-height"
                          type="text"
                          inputMode="numeric"
                          value={form.coolerHeightMm}
                          onChange={(e) => patchForm({ coolerHeightMm: e.target.value })}
                          placeholder="160"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label htmlFor="cc-cooler-rad" className={LABEL_CLASS}>
                          Розмір радіатора AIO (мм)
                        </label>
                        <input
                          id="cc-cooler-rad"
                          type="text"
                          inputMode="numeric"
                          value={form.coolerRadiatorSizeMm}
                          onChange={(e) => patchForm({ coolerRadiatorSizeMm: e.target.value })}
                          placeholder="360 (лише для AIO)"
                          className={INPUT_CLASS}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button type="button" onClick={onClose} disabled={submitting} className="forge-btn">
                    Скасувати
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="forge-btn forge-btn-accent"
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : isEdit ? (
                      <Save className="h-3.5 w-3.5" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>{isEdit ? 'Зберегти зміни' : 'Створити компонент'}</span>
                  </button>
                </div>
              </form>
            ))}
        </div>
      </div>
    </div>
  );
};
