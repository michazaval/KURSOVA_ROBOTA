import type {
  BudgetEvaluationDto,
  BuildEntryDto,
  ComponentDto,
  EffectiveComponentPrice,
  EffectivePriceSource,
  LocalPriceRecord,
  ManualPriceEntry,
} from '../types/domain';
import { formatIsoDateShortUk, isPriceOlderThan30Days, selectBestLocalPrice } from './localPrices';

/**
 * PRD v1.2 Offline Budget Flow (FR09 & FR10, Acceptance Cases a–g):
 * - Price precedence: LIVE (B1) > MANUAL > LOCAL > STALE (B1) > UNKNOWN.
 * - Explicit user-entered MANUAL price always beats LOCAL file or cached B1 prices.
 * - LOCAL prices carry observedAt, seller, optional url, NO availability label, and 30-day age flag.
 * - Line totals multiply by quantity; unpriced counts are per line item.
 * - Unknown price is NEVER treated as zero or as within budget.
 * - Budget fit:
 *   - OVER when known prices alone exceed budget (even with unpriced lines — case c)
 *   - UNKNOWN when any selected line has unknown price and known total <= budget (case a, c)
 *   - FITS only when every selected line has a known price AND total <= budget
 * - Weakest-source qualifier: LIVE > MANUAL > LOCAL > STALE.
 */

const SOURCE_STRENGTH: Record<EffectivePriceSource, number> = {
  LIVE: 4,
  MANUAL: 3,
  LOCAL: 2,
  STALE: 1,
  UNKNOWN: 0,
};

export function resolveEffectiveComponentPrice(
  component: ComponentDto,
  manualPrices: Record<string, ManualPriceEntry>,
  localPrices: LocalPriceRecord[] = [],
  nowMs: number = Date.now(),
): EffectiveComponentPrice {
  // 1. LIVE offer (Bonus B1 extension point — inactive in offline v1.2 release)
  if (
    component.offer.freshness === 'LIVE' &&
    typeof component.offer.priceUah === 'number' &&
    Number.isFinite(component.offer.priceUah) &&
    component.offer.priceUah > 0
  ) {
    const availabilityNoteUk =
      component.offer.inStock === true
        ? 'В наявності'
        : component.offer.inStock === false
          ? 'Немає в наявності'
          : 'наявність невідома';
    return {
      componentId: component.id,
      unitPriceUah: component.offer.priceUah,
      source: 'LIVE',
      seller: component.offer.seller,
      productUrl: component.offer.productUrl,
      timestamp: component.offer.observedAt,
      isAgedOver30Days: false,
      availabilityNoteUk,
    };
  }

  // 2. Explicit user-entered MANUAL price beats LOCAL file and cached STALE prices (FR09 case f)
  const manual = manualPrices[component.id];
  if (manual && Number.isFinite(manual.priceUah) && manual.priceUah > 0) {
    return {
      componentId: component.id,
      unitPriceUah: manual.priceUah,
      source: 'MANUAL',
      seller: null,
      productUrl: null,
      timestamp: manual.enteredAt,
      isAgedOver30Days: false,
    };
  }

  // 3. Curated / CSV-imported LOCAL price file (FR10): lowest price across latest per-seller entries, NO availability label
  const bestLocal = selectBestLocalPrice(localPrices, component.id);
  if (bestLocal && Number.isFinite(bestLocal.priceUah) && bestLocal.priceUah > 0) {
    return {
      componentId: component.id,
      unitPriceUah: bestLocal.priceUah,
      source: 'LOCAL',
      seller: bestLocal.seller,
      productUrl: bestLocal.url,
      timestamp: bestLocal.observedAt,
      isAgedOver30Days: isPriceOlderThan30Days(bestLocal.observedAt, nowMs),
    };
  }

  // 4. Cached STALE snapshot (Bonus B1 extension point)
  if (
    component.offer.freshness === 'STALE' &&
    typeof component.offer.priceUah === 'number' &&
    Number.isFinite(component.offer.priceUah) &&
    component.offer.priceUah > 0
  ) {
    return {
      componentId: component.id,
      unitPriceUah: component.offer.priceUah,
      source: 'STALE',
      seller: component.offer.seller,
      productUrl: component.offer.productUrl,
      timestamp: component.offer.observedAt,
      isAgedOver30Days: isPriceOlderThan30Days(component.offer.observedAt, nowMs),
    };
  }

  // 5. UNKNOWN (zero price records — never treated as 0 ₴)
  return {
    componentId: component.id,
    unitPriceUah: null,
    source: 'UNKNOWN',
    seller: null,
    productUrl: null,
    timestamp: null,
    isAgedOver30Days: false,
  };
}

export function evaluateOfflineBudget(
  entries: BuildEntryDto[],
  catalog: ComponentDto[],
  manualPrices: Record<string, ManualPriceEntry>,
  budgetUah: number | null,
  localPrices: LocalPriceRecord[] = [],
  nowMs: number = Date.now(),
): BudgetEvaluationDto {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const perComponent: Record<string, EffectiveComponentPrice> = {};

  let knownTotalUah = 0;
  let unpricedLineCount = 0;
  let weakestSource: EffectivePriceSource | null = null;
  let oldestObservedAt: string | null = null;
  let earliestManualEnteredAt: string | null = null;
  let hasAgedLocalPrices = false;

  for (const entry of entries) {
    const comp = byId.get(entry.componentId);
    if (!comp) {
      unpricedLineCount += 1;
      continue;
    }
    const qty = Math.max(1, Math.floor(entry.quantity));
    const eff = resolveEffectiveComponentPrice(comp, manualPrices, localPrices, nowMs);
    perComponent[comp.id] = eff;

    if (eff.unitPriceUah === null) {
      unpricedLineCount += 1;
    } else {
      knownTotalUah += eff.unitPriceUah * qty;
      if (weakestSource === null || SOURCE_STRENGTH[eff.source] < SOURCE_STRENGTH[weakestSource]) {
        weakestSource = eff.source;
      }
      if ((eff.source === 'LOCAL' || eff.source === 'STALE') && eff.timestamp) {
        if (!oldestObservedAt || Date.parse(eff.timestamp) < Date.parse(oldestObservedAt)) {
          oldestObservedAt = eff.timestamp;
        }
        if (eff.isAgedOver30Days) {
          hasAgedLocalPrices = true;
        }
      }
      if (eff.source === 'MANUAL' && eff.timestamp) {
        // Matches Claude PR #6 BudgetEvaluator.java:49 (`isBefore`) & CONTRACT.md:80
        if (
          !earliestManualEnteredAt ||
          Date.parse(eff.timestamp) < Date.parse(earliestManualEnteredAt)
        ) {
          earliestManualEnteredAt = eff.timestamp;
        }
      }
    }
  }

  knownTotalUah = Math.round(knownTotalUah * 100) / 100;

  if (budgetUah === null || !Number.isFinite(budgetUah) || budgetUah <= 0) {
    return {
      budgetUah: null,
      knownTotalUah,
      pricesAvailable: knownTotalUah > 0,
      unpricedLineCount,
      fitStatus: 'NO_BUDGET',
      weakestSource,
      oldestObservedAt,
      earliestManualEnteredAt,
      hasAgedLocalPrices,
      qualifierUk:
        unpricedLineCount > 0
          ? `Бюджет не задано · ${unpricedLineCount} поз. без ціни`
          : 'Бюджет не задано',
      perComponent,
      authority: 'LOCAL_SUMMARY',
    };
  }

  let fitStatus: BudgetEvaluationDto['fitStatus'];
  if (knownTotalUah > budgetUah) {
    fitStatus = 'OVER';
  } else if (unpricedLineCount > 0 || entries.length === 0) {
    fitStatus = 'UNKNOWN';
  } else {
    fitStatus = 'FITS';
  }

  const unpricedSuffix =
    unpricedLineCount > 0 ? ` · ще ${unpricedLineCount} поз. без ціни` : '';
  const agedSuffix = hasAgedLocalPrices ? ' · може бути неактуальною' : '';

  let qualifierUk = '';
  if (fitStatus === 'UNKNOWN') {
    if (knownTotalUah === 0) {
      qualifierUk = 'бюджет не перевірено — немає цін';
    } else {
      qualifierUk = `UNKNOWN: ${unpricedLineCount} поз. без ціни (невідома ціна не вважається 0 ₴)`;
    }
  } else if (weakestSource === 'LOCAL') {
    qualifierUk = `${fitStatus} (ціни станом на ${formatIsoDateShortUk(oldestObservedAt)})${agedSuffix}${unpricedSuffix}`;
  } else if (weakestSource === 'STALE') {
    qualifierUk = `${fitStatus} (застарілі дані, найстаріші: ${formatIsoDateShortUk(oldestObservedAt)})${agedSuffix}${unpricedSuffix}`;
  } else if (weakestSource === 'MANUAL') {
    qualifierUk = `${fitStatus} (включає ручні ціни, внесено: ${formatIsoDateShortUk(earliestManualEnteredAt)})${unpricedSuffix}`;
  } else {
    qualifierUk = `${fitStatus}${unpricedSuffix}`;
  }

  return {
    budgetUah,
    knownTotalUah,
    pricesAvailable: knownTotalUah > 0,
    unpricedLineCount,
    fitStatus,
    weakestSource,
    oldestObservedAt,
    earliestManualEnteredAt,
    hasAgedLocalPrices,
    qualifierUk,
    perComponent,
    authority: 'LOCAL_SUMMARY',
  };
}
