import { resolveEffectiveComponentPrice } from './budget';
import { formatIsoDateShortUk } from './localPrices';
import type {
  ComponentCategory,
  ComponentDto,
  EffectivePriceSource,
  LocalPriceRecord,
  ManualPriceEntry,
  PCBuildDto,
  UpgradeAttributeGainDto,
  UpgradeProposalDto,
  UpgradeSuggestionsResultDto,
} from '../types/domain';

export const UPGRADE_PREVIEW_CATEGORIES: ComponentCategory[] = ['GPU', 'CPU', 'MEMORY', 'STORAGE'];

function scoreComponentTier(item: ComponentDto): { score: number; metricUk: string } {
  switch (item.category) {
    case 'GPU': {
      const vram = item.specs.vramGb ?? 0;
      const pwr = item.specs.tdpW ?? item.specs.maxPowerW ?? 0;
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

function buildAttributeGains(currentComp: ComponentDto | null, cand: ComponentDto): UpgradeAttributeGainDto[] {
  if (!currentComp) return [];
  const gains: UpgradeAttributeGainDto[] = [];
  const pushIfGain = (attribute: string, labelUk: string, from?: number, to?: number) => {
    if (typeof from === 'number' && typeof to === 'number' && from > 0 && to > from) {
      gains.push({
        attribute,
        labelUk,
        from,
        to,
        percent: Math.round(((to - from) / from) * 1000) / 10,
      });
    }
  };
  if (cand.category === 'GPU') {
    pushIfGain('vramGb', 'VRAM (ГБ)', currentComp.specs.vramGb, cand.specs.vramGb);
  } else if (cand.category === 'CPU') {
    pushIfGain('cores', 'Ядра', currentComp.specs.cores, cand.specs.cores);
    pushIfGain('boostGhz', 'Частота (ГГц)', currentComp.specs.boostGhz, cand.specs.boostGhz);
  } else if (cand.category === 'MEMORY') {
    pushIfGain('capacityGb', 'Обсяг ОЗП (ГБ)', currentComp.specs.capacityGb, cand.specs.capacityGb);
    pushIfGain('speedMhz', 'Частота (MT/s)', currentComp.specs.speedMhz, cand.specs.speedMhz);
  } else if (cand.category === 'STORAGE') {
    pushIfGain('capacityGb', 'Обсяг (ГБ)', currentComp.specs.capacityGb, cand.specs.capacityGb);
  }
  return gains;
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
  let unpricedSkipped = 0;

  for (const category of UPGRADE_PREVIEW_CATEGORIES) {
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

      const costUah = candPrice.unitPriceUah;
      let priceDeltaUah: number | null = null;
      let priceSource: EffectivePriceSource = 'UNKNOWN';
      let priceAsOf: string | null = null;
      let possiblyOutdated = false;

      if (currentComp === null) {
        if (costUah !== null) {
          priceDeltaUah = costUah;
          priceSource = candPrice.source;
          priceAsOf = candPrice.timestamp;
          possiblyOutdated = candPrice.isAgedOver30Days;
        }
      } else if (currentPrice?.unitPriceUah !== null && currentPrice && costUah !== null) {
        priceDeltaUah = Math.round((costUah - currentPrice.unitPriceUah) * 100) / 100;
        priceSource = pickWeakestUpgradeSource(currentPrice.source, candPrice.source);
        const dates = [currentPrice.timestamp, candPrice.timestamp].filter(
          (d): d is string => typeof d === 'string' && d.length > 0,
        );
        priceAsOf = dates.sort()[0] ?? null;
        possiblyOutdated = currentPrice.isAgedOver30Days || candPrice.isAgedOver30Days;
      } else if (costUah !== null) {
        priceSource = candPrice.source;
        priceAsOf = candPrice.timestamp;
        possiblyOutdated = candPrice.isAgedOver30Days;
      }

      if (extraBudgetUah !== null) {
        if (costUah === null) {
          unpricedSkipped += 1;
          continue;
        }
        // Align with Claude #52 rule: extraBudgetUah limits cost of the replacement (no resale assumed)
        if (costUah > extraBudgetUah) {
          continue;
        }
      }

      const gains = buildAttributeGains(currentComp, cand);
      const avgGainPct =
        gains.length > 0
          ? Math.round((gains.reduce((s, g) => s + g.percent, 0) / gains.length) * 10) / 10
          : null;
      const gainPerThousandUah =
        avgGainPct !== null && costUah !== null && costUah > 0
          ? Math.round((avgGainPct / (costUah / 1000)) * 100) / 100
          : null;

      const valueScore =
        gainPerThousandUah !== null
          ? gainPerThousandUah
          : costUah !== null && costUah > 0
            ? (gain / (costUah / 1000)) * 10
            : gain;

      const fromLabel = currentComp ? `${currentComp.name} (${currentTier.metricUk})` : 'порожній слот';
      const priceNoteUk =
        costUah !== null
          ? priceSource === 'LOCAL'
            ? `Вартість заміни за локальним файлом (ціна станом на ${formatIsoDateShortUk(priceAsOf)}).`
            : priceSource === 'MANUAL'
              ? 'Вартість розрахована за ручною ціною (FR09).'
              : 'Вартість за відомими цінами.'
          : 'Ціна невідома — вартість заміни не припускається.';

      const explanationUk = `Заміна ${fromLabel} на ${cand.name} (${candTier.metricUk}). Перевірено через Java What-If (без CONFLICT). ${priceNoteUk}`;
      const valueRuleUk =
        avgGainPct !== null && gainPerThousandUah !== null
          ? `+${avgGainPct.toFixed(1)}% за атрибутами · ${gainPerThousandUah.toFixed(2)}% / 1 000 ₴`
          : `Приріст характеристик (+${gain.toFixed(0)} балів; порівняння атрибутів каталогу)`;

      const item: RankedCandidate = {
        sortScore: valueScore,
        proposal: {
          category,
          fromComponentId: currentId,
          toComponentId: cand.id,
          quantity: 1,
          costUah,
          priceDeltaUah,
          priceSource,
          priceAsOf,
          possiblyOutdated,
          compatibilityStatus: 'UNKNOWN',
          gains,
          gainPercent: avgGainPct,
          gainPerThousandUah,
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
  if (unpricedSkipped > 0) {
    notes.push(
      `Пропущено сумісних кандидатів без ціни: ${unpricedSkipped} (невідома ціна не вважається 0 ₴).`,
    );
  }
  if (top3.length === 0) {
    notes.push(
      'Сумісних однокомпонентних апгрейдів вищого рівня у поточному каталозі та бюджеті не знайдено.',
    );
  }

  return {
    authority: 'CONTRACT_PREVIEW',
    buildId: build.id,
    buildRevision: build.revision,
    extraBudgetUah,
    unpricedSkipped,
    proposals: top3,
    notes,
  };
}
