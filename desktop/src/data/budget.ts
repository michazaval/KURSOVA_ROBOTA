import type {
  BudgetEvaluationDto,
  BuildEntryDto,
  ComponentDto,
  EffectiveComponentPrice,
  EffectivePriceSource,
  ManualPriceEntry,
  NetworkMode,
} from '../types/domain';
import { formatObservedAt } from './demoFixtures';

/**
 * PRD v1.1 Offline Budget Flow (FR09, Acceptance Cases (a)-(f)):
 * - Price precedence: LIVE (only ONLINE) > MANUAL (stored with build + enteredAt) > STALE (cached snapshot with observedAt) > UNKNOWN.
 * - DEMO_FIXTURE prices are NEVER treated as live or cached market data for budget calculation.
 * - Line totals multiply by quantity; unpriced counts are per line item.
 * - Unknown price is NEVER treated as zero or as within budget.
 * - Budget fit:
 *   - OVER when known prices alone exceed budget (even with unpriced parts — case (c))
 *   - UNKNOWN when any selected part has unknown price and known total <= budget (case (a), (c))
 *   - FITS only when every selected line has a known price AND total <= budget
 * - Weakest-source qualifier: LIVE > MANUAL > STALE (plain only if all LIVE).
 */

const SOURCE_STRENGTH: Record<EffectivePriceSource, number> = {
  LIVE: 3,
  MANUAL: 2,
  STALE: 1,
  UNKNOWN: 0,
};

export function resolveEffectiveComponentPrice(
  component: ComponentDto,
  manualPrices: Record<string, ManualPriceEntry>,
  networkMode: NetworkMode,
): EffectiveComponentPrice {
  // 1. LIVE offer (only when ONLINE)
  if (
    networkMode === 'ONLINE' &&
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
          : 'Наявність невідома';
    return {
      componentId: component.id,
      unitPriceUah: component.offer.priceUah,
      source: 'LIVE',
      timestamp: component.offer.observedAt,
      availabilityNoteUk,
    };
  }

  // 2. Explicit user-entered MANUAL price overrides any stale snapshot (FR09 case (f))
  const manual = manualPrices[component.id];
  if (manual && Number.isFinite(manual.priceUah) && manual.priceUah > 0) {
    return {
      componentId: component.id,
      unitPriceUah: manual.priceUah,
      source: 'MANUAL',
      timestamp: manual.enteredAt,
    };
  }

  // 3. Cached STALE snapshot (genuine STALE snapshots, or previously LIVE snapshots degraded to STALE when OFFLINE; NEVER DEMO_FIXTURE)
  if (
    (component.offer.freshness === 'STALE' ||
      (networkMode === 'OFFLINE' && component.offer.freshness === 'LIVE')) &&
    typeof component.offer.priceUah === 'number' &&
    Number.isFinite(component.offer.priceUah) &&
    component.offer.priceUah > 0
  ) {
    return {
      componentId: component.id,
      unitPriceUah: component.offer.priceUah,
      source: 'STALE',
      timestamp: component.offer.observedAt,
    };
  }

  // 4. UNKNOWN (including fresh install / DEMO_FIXTURE where no real market price exists)
  return {
    componentId: component.id,
    unitPriceUah: null,
    source: 'UNKNOWN',
    timestamp: null,
  };
}

export function evaluateOfflineBudget(
  entries: BuildEntryDto[],
  catalog: ComponentDto[],
  manualPrices: Record<string, ManualPriceEntry>,
  budgetUah: number | null,
  networkMode: NetworkMode,
): BudgetEvaluationDto {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const perComponent: Record<string, EffectiveComponentPrice> = {};

  let knownTotalUah = 0;
  let unpricedLineCount = 0;
  let weakestSource: EffectivePriceSource | null = null;
  let oldestObservedAt: string | null = null;
  let latestManualEnteredAt: string | null = null;

  for (const entry of entries) {
    const comp = byId.get(entry.componentId);
    if (!comp) {
      unpricedLineCount += 1;
      continue;
    }
    const qty = Math.max(1, Math.floor(entry.quantity));
    const eff = resolveEffectiveComponentPrice(comp, manualPrices, networkMode);
    perComponent[comp.id] = eff;

    if (eff.unitPriceUah === null) {
      unpricedLineCount += 1;
    } else {
      knownTotalUah += eff.unitPriceUah * qty;
      if (weakestSource === null || SOURCE_STRENGTH[eff.source] < SOURCE_STRENGTH[weakestSource]) {
        weakestSource = eff.source;
      }
      if (eff.source === 'STALE' && eff.timestamp) {
        if (!oldestObservedAt || Date.parse(eff.timestamp) < Date.parse(oldestObservedAt)) {
          oldestObservedAt = eff.timestamp;
        }
      }
      if (eff.source === 'MANUAL' && eff.timestamp) {
        if (
          !latestManualEnteredAt ||
          Date.parse(eff.timestamp) > Date.parse(latestManualEnteredAt)
        ) {
          latestManualEnteredAt = eff.timestamp;
        }
      }
    }
  }

  if (budgetUah === null || !Number.isFinite(budgetUah) || budgetUah <= 0) {
    return {
      budgetUah: null,
      knownTotalUah,
      unpricedLineCount,
      fitStatus: 'NO_BUDGET',
      weakestSource,
      oldestObservedAt,
      latestManualEnteredAt,
      qualifierUk:
        unpricedLineCount > 0
          ? `Бюджет не задано · ${unpricedLineCount} поз. без реальної/ручної ціни`
          : 'Бюджет не задано',
      perComponent,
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
  let qualifierUk = '';
  if (fitStatus === 'UNKNOWN') {
    qualifierUk = `UNKNOWN: ${unpricedLineCount} поз. без ціни (невідома ціна не вважається 0 ₴)`;
  } else if (weakestSource === 'STALE') {
    qualifierUk = `${fitStatus} (застарілі дані, найстаріші: ${formatObservedAt(oldestObservedAt)})${unpricedSuffix}`;
  } else if (weakestSource === 'MANUAL') {
    qualifierUk = `${fitStatus} (включає ручні ціни, внесено: ${formatObservedAt(latestManualEnteredAt)})${unpricedSuffix}`;
  } else {
    qualifierUk = `${fitStatus}${unpricedSuffix}`;
  }

  return {
    budgetUah,
    knownTotalUah,
    unpricedLineCount,
    fitStatus,
    weakestSource,
    oldestObservedAt,
    latestManualEnteredAt,
    qualifierUk,
    perComponent,
  };
}
