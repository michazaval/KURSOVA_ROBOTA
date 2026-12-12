import type {
  BuildEntryDto,
  BuildSlots,
  ComponentCategory,
  ComponentDto,
  GlossaryEntry,
  ManualPriceEntry,
  PCBuildDto,
} from '../types/domain';
import { CATEGORY_ORDER } from '../types/domain';
import { formatIsoDateShortUk, MAX_PRICE_UAH } from './localPrices';

const ISO_INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Pure production schema, JSON persistence (FR04 + Claude PR #6 schemaVersion: 1),
 * formatting helpers, and offline hardware glossary (FR08).
 * Contains ZERO demo component fixtures or demo market prices (PRD v1.2 / Issue #2).
 */

export const VALID_BUILD_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

// Exact Java BuildEntry.maxQuantity() limits (PR #6 core/domain/BuildEntry.java)
export const CATEGORY_MAX_QTY: Record<ComponentCategory, number> = {
  CPU: 1,
  MOTHERBOARD: 1,
  PSU: 1,
  CASE: 1,
  COOLER: 1,
  GPU: 4,
  MEMORY: 8,
  STORAGE: 16,
};

export function createEmptySlots(): BuildSlots {
  return {
    CPU: null,
    MOTHERBOARD: null,
    GPU: null,
    MEMORY: null,
    STORAGE: null,
    PSU: null,
    CASE: null,
    COOLER: null,
  };
}

export function slotsToEntries(slots: BuildSlots): BuildEntryDto[] {
  const out: BuildEntryDto[] = [];
  for (const cat of CATEGORY_ORDER) {
    const id = slots[cat];
    if (id) out.push({ componentId: id, category: cat, quantity: 1 });
  }
  return out;
}

export function entriesToSlots(entries: BuildEntryDto[]): BuildSlots {
  const slots = createEmptySlots();
  for (const e of entries) {
    if (!slots[e.category]) {
      slots[e.category] = e.componentId;
    }
  }
  return slots;
}

export const DEFAULT_BUILD_NAME = 'Нова збірка FORGE';
export const STARTUP_BUILD_ID = 'build-forge-local-01';

export function createEmptyBuild(name = DEFAULT_BUILD_NAME): PCBuildDto {
  const nowIso = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: STARTUP_BUILD_ID,
    name,
    revision: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
    slots: createEmptySlots(),
    entries: [],
    budgetUah: null,
    manualPrices: {},
  };
}

export function getComponentById(
  catalog: ComponentDto[],
  id: string | null | undefined,
): ComponentDto | null {
  if (!id) return null;
  return catalog.find((item) => item.id === id) ?? null;
}

/**
 * Deterministically selects a compatible starter build from a real loaded Java catalog
 * according to purpose (`balanced`, `creator`, `flagship`) — zero hardcoded demo IDs.
 */
export function pickStarterSlotsFromCatalog(
  items: ComponentDto[],
  profile: 'balanced' | 'creator' | 'flagship' = 'balanced',
): BuildSlots {
  const byCat = (cat: ComponentCategory) => items.filter((c) => c.category === cat);
  const cpus = byCat('CPU').slice().sort((a, b) => (a.specs.cores ?? 0) - (b.specs.cores ?? 0));
  const cpu =
    profile === 'balanced'
      ? (cpus.find((c) => c.specs.socket === 'AM5') ?? cpus[0] ?? null)
      : (cpus.slice().reverse().find((c) => c.specs.socket === 'AM5') ?? cpus[cpus.length - 1] ?? null);

  const mobos = byCat('MOTHERBOARD');
  const mobo =
    mobos.find((m) => !cpu?.specs.socket || m.specs.socket === cpu.specs.socket) ?? mobos[0] ?? null;

  const mems = byCat('MEMORY').slice().sort((a, b) => (a.specs.capacityGb ?? 0) - (b.specs.capacityGb ?? 0));
  const compatMems = mems.filter(
    (m) => !mobo?.specs.memoryType || m.specs.memoryType === mobo.specs.memoryType,
  );
  const mem =
    profile === 'balanced'
      ? (compatMems[0] ?? mems[0] ?? null)
      : (compatMems[compatMems.length - 1] ?? mems[mems.length - 1] ?? null);

  const gpus = byCat('GPU').slice().sort((a, b) => (a.specs.vramGb ?? 0) - (b.specs.vramGb ?? 0));
  const gpu = profile === 'balanced' ? (gpus[0] ?? null) : (gpus[gpus.length - 1] ?? null);

  const storages = byCat('STORAGE')
    .slice()
    .sort((a, b) => (a.specs.capacityGb ?? 0) - (b.specs.capacityGb ?? 0));
  const storage =
    profile === 'balanced' ? (storages[0] ?? null) : (storages[storages.length - 1] ?? null);

  const psus = byCat('PSU')
    .slice()
    .sort((a, b) => (b.specs.wattageW ?? 0) - (a.specs.wattageW ?? 0));
  const psu = psus[0] ?? null;

  const gpuLen = gpu?.specs.lengthMm ?? 0;
  const cases = byCat('CASE')
    .slice()
    .sort((a, b) => (b.specs.maxGpuLengthMm ?? 0) - (a.specs.maxGpuLengthMm ?? 0));
  const pcCase = cases.find((c) => (c.specs.maxGpuLengthMm ?? 0) >= gpuLen) ?? cases[0] ?? null;

  const maxH = pcCase?.specs.maxCoolerHeightMm ?? 170;
  const maxRad = pcCase?.specs.maxRadiatorMm ?? 360;
  const coolers = byCat('COOLER');
  const cooler =
    profile === 'balanced'
      ? (coolers.find((c) => c.specs.coolerType === 'AIR' && (c.specs.coolerHeightMm ?? 0) <= maxH) ??
        coolers[0] ??
        null)
      : (coolers.find(
          (c) =>
            (c.specs.coolerType === 'AIO' || c.specs.coolerType === 'AIO_360') &&
            (c.specs.radiatorSizeMm ?? 360) <= maxRad,
        ) ??
        coolers[0] ??
        null);

  return {
    CPU: cpu?.id ?? null,
    MOTHERBOARD: mobo?.id ?? null,
    GPU: gpu?.id ?? null,
    MEMORY: mem?.id ?? null,
    STORAGE: storage?.id ?? null,
    PSU: psu?.id ?? null,
    CASE: pcCase?.id ?? null,
    COOLER: cooler?.id ?? null,
  };
}

/**
 * Serializes build to strict Claude PR #6 `BuildDocument` (`schemaVersion: 1`, `build: PCBuild`).
 * Per `JsonCodec.java` (`FAIL_ON_UNKNOWN_PROPERTIES`) and `PCBuild.java`, emits ONLY
 * `id, name, revision, createdAt, updatedAt, entries, manualPrices` (pruning any manualPrices keys
 * not present in `entries`; `budgetUah` is stored separately in local UI preferences, NEVER in `PCBuild`).
 */
export function serializeBuildJson(build: PCBuildDto): string {
  const entryIds = new Set(build.entries.map((e) => e.componentId));
  const cleanManualPrices: Record<string, ManualPriceEntry> = {};
  for (const [compId, entry] of Object.entries(build.manualPrices)) {
    if (entryIds.has(compId) && Number.isFinite(entry.priceUah) && entry.priceUah > 0) {
      cleanManualPrices[compId] = {
        priceUah: Math.round(entry.priceUah * 100) / 100,
        enteredAt: entry.enteredAt,
      };
    }
  }
  const doc = {
    schemaVersion: 1,
    build: {
      id: build.id,
      name: build.name.trim().slice(0, 120) || DEFAULT_BUILD_NAME,
      revision: build.revision,
      createdAt: build.createdAt,
      updatedAt: build.updatedAt,
      entries: build.entries,
      manualPrices: cleanManualPrices,
    },
  };
  return JSON.stringify(doc, null, 2);
}

function normalizeCategory(raw: unknown): ComponentCategory | null {
  if (raw === 'RAM') return 'MEMORY';
  if (typeof raw === 'string' && (CATEGORY_ORDER as string[]).includes(raw)) {
    return raw as ComponentCategory;
  }
  return null;
}

function parseManualPrices(
  raw: unknown,
  entryIds: Set<string>,
  validIds: Set<string>,
  allowUnknownCatalogIds: boolean,
): { ok: true; manualPrices: Record<string, ManualPriceEntry> } | { ok: false; errorUk: string } {
  if (raw === undefined || raw === null) return { ok: true, manualPrices: {} };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errorUk: 'Некоректний формат поля manualPrices.' };
  }
  const out: Record<string, ManualPriceEntry> = {};
  for (const [compId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!VALID_BUILD_ID_RE.test(compId)) {
      return { ok: false, errorUk: `Некоректний ID компонента "${compId}" у manualPrices.` };
    }
    if (!entryIds.has(compId)) {
      return {
        ok: false,
        errorUk: `Ручна ціна для "${compId}" не відповідає жодному елементу збірки (PCBuild contract).`,
      };
    }
    if (!allowUnknownCatalogIds && !validIds.has(compId)) {
      return { ok: false, errorUk: `Невідомий компонент "${compId}" у manualPrices.` };
    }
    if (!val || typeof val !== 'object' || Array.isArray(val)) {
      return { ok: false, errorUk: `Некоректний запис ручної ціни для "${compId}".` };
    }
    const entry = val as Record<string, unknown>;
    const validScale =
      typeof entry.priceUah === 'number' &&
      Math.abs(entry.priceUah * 100 - Math.round(entry.priceUah * 100)) < 1e-6;
    if (
      typeof entry.priceUah !== 'number' ||
      !Number.isFinite(entry.priceUah) ||
      entry.priceUah <= 0 ||
      entry.priceUah > MAX_PRICE_UAH ||
      !validScale ||
      typeof entry.enteredAt !== 'string' ||
      !ISO_INSTANT_RE.test(entry.enteredAt) ||
      Number.isNaN(Date.parse(entry.enteredAt))
    ) {
      return { ok: false, errorUk: `Некоректна сума або дата ручної ціни для "${compId}".` };
    }
    // Preserve up to 2 kopiyka decimal places per Claude Money.java & CONTRACT.md
    out[compId] = {
      priceUah: Math.round(entry.priceUah * 100) / 100,
      enteredAt: new Date(entry.enteredAt).toISOString(),
    };
  }
  return { ok: true, manualPrices: out };
}

export function parseBuildJson(
  raw: string,
  catalog: ComponentDto[],
  options?: { allowUnknownCatalogIds?: boolean },
): { ok: true; build: PCBuildDto } | { ok: false; errorUk: string } {
  const allowUnknown = options?.allowUnknownCatalogIds === true;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      errorUk: 'Пошкоджений JSON-файл: не вдалося розпарсити структуру. Перевірте файл і спробуйте ще раз.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errorUk: 'Некоректний формат збірки: очікується JSON-об’єкт.' };
  }

  const root = parsed as Record<string, unknown>;
  if (root.schemaVersion !== 1) {
    return {
      ok: false,
      errorUk: `Непідтримувана версія схеми "${String(root.schemaVersion ?? 'відсутня')}" (очікується ціле число schemaVersion: 1).`,
    };
  }

  let b: Record<string, unknown>;
  if ('build' in root) {
    if (!root.build || typeof root.build !== 'object' || Array.isArray(root.build)) {
      return { ok: false, errorUk: 'Поле "build" повинно бути JSON-об’єктом.' };
    }
    b = root.build as Record<string, unknown>;
  } else {
    b = root;
  }

  const validIds = new Set(catalog.map((c) => c.id));
  const seenIds = new Set<string>();
  const categoryQtyTotals: Partial<Record<ComponentCategory, number>> = {};
  const cleanEntries: BuildEntryDto[] = [];

  if (Array.isArray(b.entries)) {
    for (const rawEntry of b.entries) {
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        return { ok: false, errorUk: 'Некоректний елемент у масиві "entries".' };
      }
      const item = rawEntry as Record<string, unknown>;
      const cat = normalizeCategory(item.category);
      const compId = item.componentId;
      const qty = item.quantity;
      if (
        !cat ||
        typeof compId !== 'string' ||
        !VALID_BUILD_ID_RE.test(compId.trim()) ||
        typeof qty !== 'number' ||
        !Number.isInteger(qty) ||
        qty < 1 ||
        qty > 16
      ) {
        return {
          ok: false,
          errorUk: `Некоректний запис компонента "${String(compId)}" у "entries".`,
        };
      }
      if (!allowUnknown && !validIds.has(compId)) {
        return {
          ok: false,
          errorUk: `Компонент "${compId}" відсутній у поточному каталозі — додайте його в каталог або оберіть іншу збірку.`,
        };
      }
      if (seenIds.has(compId)) {
        return { ok: false, errorUk: `Дублікат компонента "${compId}" у масиві "entries".` };
      }
      const maxQty = CATEGORY_MAX_QTY[cat];
      const nextCatTotal = (categoryQtyTotals[cat] ?? 0) + qty;
      if (nextCatTotal > maxQty) {
        return {
          ok: false,
          errorUk: `Категорія ${cat} допускає сумарну кількість не більше ${maxQty} (отримано ${nextCatTotal}).`,
        };
      }
      categoryQtyTotals[cat] = nextCatTotal;
      const comp = catalog.find((c) => c.id === compId);
      if (comp && comp.category !== cat) {
        return { ok: false, errorUk: `Компонент "${compId}" не належить до категорії ${cat}.` };
      }
      seenIds.add(compId);
      cleanEntries.push({ componentId: compId, category: cat, quantity: qty });
    }
  } else {
    return { ok: false, errorUk: 'У файлі відсутній масив "entries" із комплектуючими.' };
  }

  const manualRes = parseManualPrices(b.manualPrices, seenIds, validIds, allowUnknown);
  if (!manualRes.ok) return manualRes;

  let budgetUah: number | null = null;
  if (b.budgetUah !== undefined && b.budgetUah !== null) {
    if (
      typeof b.budgetUah !== 'number' ||
      !Number.isFinite(b.budgetUah) ||
      b.budgetUah <= 0 ||
      b.budgetUah > MAX_PRICE_UAH
    ) {
      return { ok: false, errorUk: 'Некоректне значення бюджету budgetUah.' };
    }
    budgetUah = Math.round(b.budgetUah * 100) / 100;
  }

  const name =
    typeof b.name === 'string' && b.name.trim().length > 0
      ? b.name.trim().slice(0, 120)
      : 'Імпортована збірка FORGE';
  let id: string;
  if (typeof b.id === 'string' && b.id.trim().length > 0) {
    const trimmedId = b.id.trim();
    if (!VALID_BUILD_ID_RE.test(trimmedId)) {
      return {
        ok: false,
        errorUk: `Некоректний ідентифікатор збірки "${trimmedId}" (дозволено a-z, 0-9, дефіс).`,
      };
    }
    id = trimmedId;
  } else {
    id = `build-import-${Date.now()}`;
  }
  const revision =
    typeof b.revision === 'number' && Number.isInteger(b.revision) && b.revision >= 0
      ? b.revision
      : 0;
  const nowIso = new Date().toISOString();

  const createdAt =
    typeof b.createdAt === 'string' &&
    ISO_INSTANT_RE.test(b.createdAt) &&
    !Number.isNaN(Date.parse(b.createdAt))
      ? new Date(b.createdAt).toISOString()
      : nowIso;

  return {
    ok: true,
    build: {
      schemaVersion: 1,
      id,
      name,
      revision,
      createdAt,
      updatedAt: nowIso,
      slots: entriesToSlots(cleanEntries),
      entries: cleanEntries,
      budgetUah,
      manualPrices: manualRes.manualPrices,
    },
  };
}

export function formatUah(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return 'Ціна невідома';
  return `${new Intl.NumberFormat('uk-UA').format(amount)} ₴`;
}

export function formatObservedAt(iso: string | null): string {
  return formatIsoDateShortUk(iso);
}

export const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  {
    term: 'Сокет (AM5 / AM4 / LGA1700)',
    shortUk: 'Фізичний роз’єм процесора на материнській платі.',
    detailUk:
      'Процесор і материнська плата повинні мати однаковий сокет. Встановлення AM5 у LGA1700 фізично неможливе — рушій сумісності Java фіксує це як критичний CONFLICT.',
  },
  {
    term: 'TDP та запас БЖ (Вт)',
    shortUk: 'Тепловиділення вузлів і рекомендована потужність блока живлення.',
    detailUk:
      'Сумарне споживання CPU, GPU та решти компонентів має залишати запас потужності БЖ щонайменше 20–25% для стабільності під піковими навантаженнями.',
  },
  {
    term: 'Зазор GPU та кулера (мм)',
    shortUk: 'Фізичні обмеження корпусу по довжині відеокарти та висоті башти.',
    detailUk:
      'Довжина відеокарти не може перевищувати maxGpuLengthMm корпусу, а висота повітряного кулера — maxCoolerHeightMm.',
  },
  {
    term: 'UNKNOWN vs PASS',
    shortUk: 'Відсутність даних ніколи не означає гарантовану сумісність.',
    detailUk:
      'Якщо в каталозі бракує підтвердженої версії BIOS або габариту, система чесно позначає статус UNKNOWN, а не PASS.',
  },
  {
    term: 'Джерела цін (LOCAL / MANUAL)',
    shortUk: 'Локальний CSV-прайс та ручні ціни користувача (FR09 / FR10).',
    detailUk:
      'Ручна ціна (MANUAL) завжди переважає файл локальних цін (LOCAL). Для локальних цін завжди показується дата спостереження, а записи старші 30 днів мають позначку «може бути неактуальною».',
  },
];
