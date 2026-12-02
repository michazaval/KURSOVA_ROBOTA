import { resolveEffectiveComponentPrice } from './budget';
import { formatIsoDateShortUk } from './localPrices';
import type {
  ComponentCategory,
  ComponentDto,
  EffectivePriceSource,
  LocalPriceRecord,
  ManualPriceEntry,
  PCBuildDto,
  UpgradeProposalDto,
  UpgradeSuggestionsResultDto,
} from '../types/domain';

const UPGRADE_CATEGORIES: ComponentCategory[] = ['GPU', 'CPU', 'MEMORY', 'STORAGE'];

function scoreComponentTier(item: ComponentDto): { score: number; metricUk: string } {
  switch (item.category) {
    case 'GPU': {
      const vram = item.specs.vramGb ?? 0;
      const pwr = item.specs.maxPowerW ?? 0;
      return {
        score: vram * 10 + pwr * 0.15,
        metricUk: vram > 0 ? `${vram} ГБ VRAM` : 'вищий клас GPU',
      };
    }
    case 'CPU': {
      const cores = item.specs.cores ?? 0;
      const boost = item.specs.boostGhz ?? 0;
      return {
        score: cores * 8 + boost * 12,
        metricUk: cores > 0 ? `${cores} ядер${boost ? ` / ${boost} ГГц` : ''}` : 'вищий клас CPU',
      };
    }
    case 'MEMORY': {
      const cap = item.specs.capacityGb ?? 0;
      const speed = item.specs.speedMhz ?? 0;
      return {
        score: cap * 2 + speed * 0.005,
        metricUk: cap > 0 ? `${cap} ГБ${speed ? ` (${speed} MT/s)` : ''}` : 'більший обсяг ОЗП',
      };
    }
    case 'STORAGE': {
      const cap = item.specs.capacityGb ?? 0;
      const nvmeBonus = item.specs.storageInterface === 'NVME_M2' ? 25 : 0;
      return {
        score: cap * 0.04 + nvmeBonus,
        metricUk:
          cap > 0
            ? `${cap >= 1000 ? `${cap / 1000} ТБ` : `${cap} ГБ`}${item.specs.storageInterface === 'NVME_M2' ? ' NVMe M.2' : ''}`
            : 'швидший накопичувач',
      };
    }
    default:
      return { score: 0, metricUk: '' };
  }
}

function pickWeakestUpgradeSource(
  fromSource: EffectivePriceSource,
  toSource: EffectivePriceSource,
): EffectivePriceSource {
  const rank: Record<EffectivePriceSource, number> = {
    UNKNOWN: 0,
    STALE: 1,
    LOCAL: 2,
    MANUAL: 3,
    LIVE: 4,
  };
  return rank[fromSource] <= rank[toSource] ? fromSource : toSource;
}

/**
 * Deterministic contract-preview fallback used ONLY while Java endpoint
 * `POST /api/v1/builds/{id}/upgrades` (#52) is not yet deployed (HTTP 404/405/501).
 * Uses strictly real catalog items, real Java `compatibleWith` IDs, and real known
 * local/manual prices without fabricating any prices or totals.
 */
export function buildContractPreviewUpgrades(params: {
  build: PCBuildDto;
  catalog: ComponentDto[];
  localPrices: LocalPriceRecord[];
  compatibleByCategory: Partial<Record<ComponentCategory, Set<string>>>;
  extraBudgetUah: number | null;
  nowMs?: number;
}): UpgradeSuggestionsResultDto {
  const { build, catalog, localPrices, compatibleByCategory, extraBudgetUah, nowMs = Date.now() } =
    params;

  interface RankedCandidate {
    proposal: Omit<UpgradeProposalDto, 'rank'>;
    sortScore: number;
  }
  const candidates: RankedCandidate[] = [];
  let skippedUnpricedForBudget = 0;

  for (const category of UPGRADE_CATEGORIES) {
    const compatIds = compatibleByCategory[category];
    if (!compatIds || compatIds.size === 0) continue;

    const currentId = build.slots[category];
    const currentComp = currentId ? (catalog.find((c) => c.id === currentId) ?? null) : null;
    const currentTier = currentComp ? scoreComponentTier(currentComp) : { score: 0, metricUk: '' };
    const currentPrice = currentComp
      ? resolveEffectiveComponentPrice(currentComp, build.manualPrices, localPrices, nowMs)
      : null;

    const catItems = catalog.filter(
      (c) => c.category === category && c.id !== currentId && compatIds.has(c.id),
    );

    let bestForCategory: RankedCandidate | null = null;
    for (const cand of catItems) {
      const candTier = scoreComponentTier(cand);
      const gain = candTier.score - currentTier.score;
      if (gain <= 0) continue;

      const candPrice = resolveEffectiveComponentPrice(
        cand,
        build.manualPrices as Record<string, ManualPriceEntry>,
        localPrices,
        nowMs,
      );

      let priceDeltaUah: number | null = null;
      let priceSource: EffectivePriceSource = 'UNKNOWN';
      let priceAsOf: string | null = null;
      let possiblyOutdated = false;

      if (currentComp === null) {
        if (candPrice.unitPriceUah !== null) {
          priceDeltaUah = candPrice.unitPriceUah;
          priceSource = candPrice.source;
          priceAsOf = candPrice.timestamp;
          possiblyOutdated = candPrice.isAgedOver30Days;
        }
      } else if (currentPrice?.unitPriceUah !== null && currentPrice && candPrice.unitPriceUah !== null) {
        priceDeltaUah = Math.round((candPrice.unitPriceUah - currentPrice.unitPriceUah) * 100) / 100;
        priceSource = pickWeakestUpgradeSource(currentPrice.source, candPrice.source);
        const dates = [currentPrice.timestamp, candPrice.timestamp].filter(
          (d): d is string => typeof d === 'string' && d.length > 0,
        );
        priceAsOf = dates.sort()[0] ?? null;
        possiblyOutdated = currentPrice.isAgedOver30Days || candPrice.isAgedOver30Days;
      }

      if (extraBudgetUah !== null) {
        if (priceDeltaUah === null) {
          skippedUnpricedForBudget += 1;
          continue;
        }
        if (priceDeltaUah > extraBudgetUah) {
          continue;
        }
      }

      // Transparent value rule: attribute gain per 1000 UAH when positive delta is known, otherwise pure gain
      const valueScore =
        priceDeltaUah !== null && priceDeltaUah > 0
          ? (gain / (priceDeltaUah / 1000)) * 10
          : gain;

      const fromLabel = currentComp ? `${currentComp.name} (${currentTier.metricUk})` : 'порожній слот';
      const priceNoteUk =
        priceDeltaUah !== null
          ? priceSource === 'LOCAL'
            ? `Різниця за локальним файлом цін (ціна станом на ${formatIsoDateShortUk(priceAsOf)}).`
            : priceSource === 'MANUAL'
              ? 'Різниця розрахована з урахуванням ручних цін (FR09).'
              : 'Різниця за відомими цінами.'
          : 'Ціна невідома — доплата не припускається.';

      const explanationUk = `Заміна ${fromLabel} на ${cand.name} (${candTier.metricUk}). Перевірено через Java What-If (без CONFLICT). ${priceNoteUk}`;
      const valueRuleUk =
        priceDeltaUah !== null && priceDeltaUah > 0
          ? `Приріст характеристик / ₴ (індекс ${valueScore.toFixed(1)})`
          : `Приріст характеристик (+${gain.toFixed(0)} балів; ціна невідома або без доплати)`;

      const item: RankedCandidate = {
        sortScore: valueScore,
        proposal: {
          category,
          fromComponentId: currentId,
          toComponentId: cand.id,
          priceDeltaUah,
          priceSource,
          priceAsOf,
          possiblyOutdated,
          // Java What-If (`compatibleWith`) guarantees no CONFLICT; full PASS/WARNING is revalidated upon apply
          compatibilityStatus: 'UNKNOWN',
          valueRuleUk,
          explanationUk,
        },
      };

      if (!bestForCategory || item.sortScore > bestForCategory.sortScore) {
        bestForCategory = item;
      }
    }

    if (bestForCategory) {
      candidates.push(bestForCategory);
    }
  }

  candidates.sort((a, b) => b.sortScore - a.sortScore);
  const top3: UpgradeProposalDto[] = candidates.slice(0, 3).map((c, idx) => ({
    ...c.proposal,
    rank: idx + 1,
  }));

  const notes: string[] = [
    'Режим попереднього перегляду на поточному контракті (Java compatibleWith + відомі локальні/ручні ціни). Після злиття Java API #52 панель автоматично використає POST /api/v1/builds/{id}/upgrades.',
  ];
  if (top3.length === 0) {
    notes.push(
      extraBudgetUah !== null && skippedUnpricedForBudget > 0
        ? 'Не вдалося підібрати апгрейд у межах додаткового бюджету — для частини кандидатів відсутні ціни (невідома ціна не вважається 0 ₴).'
        : 'Сумісних однокомпонентних апгрейдів вищого рівня у поточному каталозі та бюджеті не знайдено.',
    );
  }

  return {
    authority: 'CONTRACT_PREVIEW',
    extraBudgetUah,
    proposals: top3,
    notes,
  };
}
