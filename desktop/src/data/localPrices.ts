import type { LocalPriceRecord } from '../types/domain';

/**
 * PRD v1.2 FR10 — Local Price File & CSV Price Import aligned 1-to-1 with Claude PR #6
 * (`PriceCsv.java`, `LocalPriceStore.java`, `ResolvedPrice.java`, `docs/api/CONTRACT.md`):
 * - UTF-8 (optional BOM allowed), `;` separator, header: `componentId;priceUah;seller;url;observedAt`
 * - Max 4 MB / 20,000 rows (`PriceCsv.java` / `LocalPriceStore.java`).
 * - `componentId` MUST exist in the loaded catalog.
 * - `priceUah` positive finite number (`<= 10_000_000` UAH, `Money.java`) accepting `.` or `,` decimal (<=2 decimals).
 * - `observedAt` strict ISO date `YYYY-MM-DD`, NOT more than 1 day in the future (UTC).
 * - `seller` case-sensitive (`CONTRACT.md` & `LocalPriceStore.java`).
 * - `url` required in shipped file, optional in user CSVs; if present must be credential-free `https://`.
 * - Atomic validation: malformed input is rejected cleanly without damaging prior prices (FR09 case g).
 * - Merge rule: for same `(componentId, seller)` (case-sensitive), latest `observedAt` wins; across sellers, lowest price wins.
 * - Age flag: UTC calendar day strictly before `UTC_today - 30 days` (`ResolvedPrice.java`).
 */

export const LOCAL_PRICE_HEADER = 'componentId;priceUah;seller;url;observedAt';
export const MAX_PRICE_CSV_BYTES = 4 * 1024 * 1024;
export const MAX_PRICE_CSV_ROWS = 20_000;
export const MAX_PRICE_UAH = 10_000_000;

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseStrictUtcDateDayMs(raw: string): number | null {
  const trimmed = raw.trim();
  const match = trimmed.match(ISO_DATE_ONLY_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
    return null;
  }
  return d.getTime();
}

function utcTodayDayMs(nowMs: number = Date.now()): number {
  const now = new Date(nowMs);
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

function isSafeHttpsUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Matches Claude PR #6 `ResolvedPrice.java`:
 * `observedAt.isBefore(LocalDate.ofInstant(now, ZoneOffset.UTC).minusDays(30))`.
 */
export function isPriceOlderThan30Days(isoDate: string | null, nowMs: number = Date.now()): boolean {
  if (!isoDate) return false;
  const dayStr = isoDate.trim().slice(0, 10);
  const obsDayMs = parseStrictUtcDateDayMs(dayStr);
  if (obsDayMs === null) return false;
  const cutoffDayMs = utcTodayDayMs(nowMs) - 30 * 86_400_000;
  return obsDayMs < cutoffDayMs;
}

export function formatIsoDateShortUk(isoDate: string | null): string {
  if (!isoDate) return 'дата невідома';
  const trimmed = isoDate.trim();
  const dateOnly = trimmed.match(ISO_DATE_ONLY_RE);
  if (dateOnly) {
    return `${dateOnly[3]}.${dateOnly[2]}.${dateOnly[1]}`;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return 'дата невідома';
  return new Intl.DateTimeFormat('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

export function parsePriceCsv(
  rawCsv: string,
  validComponentIds: Set<string>,
  options?: { requireUrl?: boolean; nowMs?: number },
): { ok: true; records: LocalPriceRecord[] } | { ok: false; errorUk: string } {
  const requireUrl = options?.requireUrl === true;
  const nowMs = options?.nowMs ?? Date.now();
  const maxAllowedFutureDayMs = utcTodayDayMs(nowMs) + 86_400_000;

  if (new TextEncoder().encode(rawCsv).byteLength > MAX_PRICE_CSV_BYTES) {
    return {
      ok: false,
      errorUk: 'CSV-файл цін перевищує ліміт 4 МБ.',
    };
  }

  const withoutBom = rawCsv.startsWith('\uFEFF') ? rawCsv.slice(1) : rawCsv;
  const lines = withoutBom
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return {
      ok: false,
      errorUk: 'CSV-файл порожній або не містить рядків із цінами після заголовка.',
    };
  }

  if (lines.length - 1 > MAX_PRICE_CSV_ROWS) {
    return {
      ok: false,
      errorUk: `CSV-файл містить забагато рядків (максимум ${MAX_PRICE_CSV_ROWS}).`,
    };
  }

  const headerCols = lines[0].split(';').map((c) => c.trim());
  const expectedCols = LOCAL_PRICE_HEADER.split(';');
  if (
    headerCols.length !== expectedCols.length ||
    headerCols.some((col, i) => col !== expectedCols[i])
  ) {
    return {
      ok: false,
      errorUk: `Некоректний заголовок або роздільник CSV: очікується "${LOCAL_PRICE_HEADER}" із роздільником ";".`,
    };
  }

  const records: LocalPriceRecord[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const cols = lines[i].split(';');
    if (cols.length !== 5) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: очікується рівно 5 колонок через ";" (отримано ${cols.length}).`,
      };
    }
    const componentId = cols[0].trim();
    const rawPrice = cols[1].trim();
    const seller = cols[2].trim();
    const rawUrl = cols[3].trim();
    const observedAt = cols[4].trim();

    if (!componentId || !validComponentIds.has(componentId)) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: невідомий componentId "${componentId}" (відсутній у каталозі).`,
      };
    }

    if (!/^\d+(?:[.,]\d{1,2})?$/.test(rawPrice)) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: некоректна ціна "${rawPrice}" (очікується додатне число, роздільник "." або ",").`,
      };
    }
    const priceUah = Number(rawPrice.replace(',', '.'));
    if (!Number.isFinite(priceUah) || priceUah <= 0 || priceUah > MAX_PRICE_UAH) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: ціна повинна бути більшою за 0 та не перевищувати ${MAX_PRICE_UAH} ₴.`,
      };
    }

    if (seller.length === 0 || seller.length > 80) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: назва продавця (seller) обов’язкова (1–80 символів).`,
      };
    }

    let url: string | null = null;
    if (rawUrl.length > 0) {
      if (!isSafeHttpsUrl(rawUrl)) {
        return {
          ok: false,
          errorUk: `Рядок ${lineNum}: некоректне або небезпечне посилання "${rawUrl}" (дозволено лише https:// без облікових даних).`,
        };
      }
      url = rawUrl;
    } else if (requireUrl) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: поле url є обов’язковим для вбудованого файлу цін.`,
      };
    }

    const obsDayMs = parseStrictUtcDateDayMs(observedAt);
    if (obsDayMs === null) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: некоректна дата observedAt "${observedAt}" (очікується ISO-дата YYYY-MM-DD).`,
      };
    }
    if (obsDayMs > maxAllowedFutureDayMs) {
      return {
        ok: false,
        errorUk: `Рядок ${lineNum}: дата observedAt "${observedAt}" не може бути в майбутньому.`,
      };
    }

    records.push({
      componentId,
      priceUah: Math.round(priceUah * 100) / 100,
      seller,
      url,
      observedAt,
    });
  }

  return { ok: true, records };
}

/**
 * PRD v1.2 FR10 & Claude `LocalPriceStore.java` merge rule:
 * Within LOCAL, seller names are CASE-SENSITIVE; for the same `(componentId, seller)` pair,
 * the entry with the latest `observedAt` wins.
 */
export function mergeLocalPriceRecords(
  existing: LocalPriceRecord[],
  incoming: LocalPriceRecord[],
): LocalPriceRecord[] {
  const byKey = new Map<string, LocalPriceRecord>();
  const keyOf = (r: LocalPriceRecord) => `${r.componentId}\u0000${r.seller}`;

  const upsert = (rec: LocalPriceRecord) => {
    const key = keyOf(rec);
    const cur = byKey.get(key);
    if (!cur) {
      byKey.set(key, rec);
      return;
    }
    const curMs = Date.parse(cur.observedAt);
    const nextMs = Date.parse(rec.observedAt);
    if (nextMs >= curMs) {
      byKey.set(key, rec);
    }
  };

  existing.forEach(upsert);
  incoming.forEach(upsert);
  return Array.from(byKey.values());
}

/**
 * Single-pass selection for `componentId`: deduplicates per seller (case-sensitive) by latest `observedAt`,
 * then returns the lowest UAH price across sellers.
 */
export function selectBestLocalPrice(
  records: LocalPriceRecord[],
  componentId: string,
): LocalPriceRecord | null {
  let bySeller: Map<string, LocalPriceRecord> | null = null;
  for (const r of records) {
    if (r.componentId !== componentId) continue;
    if (!bySeller) bySeller = new Map<string, LocalPriceRecord>();
    const sellerKey = r.seller;
    const cur = bySeller.get(sellerKey);
    if (!cur || Date.parse(r.observedAt) >= Date.parse(cur.observedAt)) {
      bySeller.set(sellerKey, r);
    }
  }
  if (!bySeller || bySeller.size === 0) return null;
  let best: LocalPriceRecord | null = null;
  for (const rec of bySeller.values()) {
    if (!best) {
      best = rec;
      continue;
    }
    if (
      rec.priceUah < best.priceUah ||
      (rec.priceUah === best.priceUah && Date.parse(rec.observedAt) > Date.parse(best.observedAt)) ||
      (rec.priceUah === best.priceUah &&
        Date.parse(rec.observedAt) === Date.parse(best.observedAt) &&
        rec.seller.localeCompare(best.seller, 'uk') < 0)
    ) {
      best = rec;
    }
  }
  return best;
}
