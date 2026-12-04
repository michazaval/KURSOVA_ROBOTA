/**
 * Domain DTOs aligned 1-to-1 with Claude's Java Contract (PR #6: docs/api/CONTRACT.md & openapi.json)
 * and PRD v1.2 (offline release, FR09 Offline Budget Flow, FR10 Local CSV Prices, B1/B2 extension points).
 */

export type ComponentCategory =
  | 'CPU'
  | 'MOTHERBOARD'
  | 'MEMORY'
  | 'GPU'
  | 'STORAGE'
  | 'PSU'
  | 'CASE'
  | 'COOLER';

export const CATEGORY_ORDER: ComponentCategory[] = [
  'CPU',
  'MOTHERBOARD',
  'GPU',
  'MEMORY',
  'STORAGE',
  'PSU',
  'CASE',
  'COOLER',
];

export const CATEGORY_META: Record<
  ComponentCategory,
  { labelUk: string; shortUk: string; descriptionUk: string; guideStep: number }
> = {
  CPU: {
    labelUk: 'Процесор',
    shortUk: 'CPU',
    descriptionUk: 'Обчислювальний центр системи; визначає платформу та сокет.',
    guideStep: 1,
  },
  MOTHERBOARD: {
    labelUk: 'Материнська плата',
    shortUk: 'Плата',
    descriptionUk: 'Об’єднує всі вузли; повинна збігатися за сокетом і типом пам’яті.',
    guideStep: 2,
  },
  GPU: {
    labelUk: 'Відеокарта',
    shortUk: 'GPU',
    descriptionUk: 'Відповідає за 3D-графіку, ігри та прискорення рендерингу.',
    guideStep: 3,
  },
  MEMORY: {
    labelUk: 'Оперативна пам’ять',
    shortUk: 'RAM',
    descriptionUk: 'Швидка пам’ять для активних програм та ігор (DDR5 / DDR4).',
    guideStep: 4,
  },
  STORAGE: {
    labelUk: 'Накопичувач',
    shortUk: 'SSD',
    descriptionUk: 'Швидкісний NVMe M.2 або SATA накопичувач для ОС, програм та проєктів.',
    guideStep: 4,
  },
  PSU: {
    labelUk: 'Блок живлення',
    shortUk: 'БЖ',
    descriptionUk: 'Стабільне живлення із запасом потужності під пікові навантаження.',
    guideStep: 4,
  },
  CASE: {
    labelUk: 'Корпус',
    shortUk: 'Корпус',
    descriptionUk: 'Габарити для GPU/кулера, продувність і зовнішня архітектура.',
    guideStep: 3,
  },
  COOLER: {
    labelUk: 'Охолодження',
    shortUk: 'Кулер',
    descriptionUk: 'Відведення тепла від процесора (баштове повітря або СВО AIO).',
    guideStep: 2,
  },
};

export type VerificationStatus = 'VERIFIED' | 'UNVERIFIED';

export type ModelArchetype3D =
  | 'cpu-am5'
  | 'cpu-lga1700'
  | 'mobo-atx-dark'
  | 'mobo-atx-proart'
  | 'mobo-atx-lga1700'
  | 'gpu-dual-267'
  | 'gpu-tri-300'
  | 'gpu-tri-336'
  | 'ram-2x'
  | 'ram-4x'
  | 'nvme-bare'
  | 'nvme-heatsink'
  | 'psu-modular'
  | 'case-mesh-atx'
  | 'case-panoramic'
  | 'case-compact-atx'
  | 'cooler-air-dual'
  | 'cooler-aio-360';

/** PriceProvider extension point (PRD v1.2): LOCAL/MANUAL active in v1.2; LIVE/STALE reserved for Bonus B1 */
export type OfferFreshness = 'LOCAL' | 'LIVE' | 'STALE' | 'UNAVAILABLE';

export interface LocalPriceRecord {
  componentId: string;
  priceUah: number;
  seller: string;
  url: string | null;
  observedAt: string; // ISO date or ISO-8601 timestamp
}

export interface MarketOfferDto {
  priceUah: number | null;
  seller: string | null;
  productUrl: string | null;
  inStock: boolean | null;
  observedAt: string | null;
  freshness: OfferFreshness;
}

export interface ManualPriceEntry {
  priceUah: number;
  enteredAt: string;
}

export type StorageInterface = 'NVME_M2' | 'SATA_M2' | 'SATA_25' | 'SATA_35';

export interface ComponentSpecs {
  socket?: string;
  memoryType?: 'DDR5' | 'DDR4' | 'DDR3';
  memorySticks?: number;
  capacityGb?: number;
  speedMhz?: number;
  cores?: number;
  boostGhz?: number;
  tdpW?: number;
  maxPowerW?: number;
  vramGb?: number;
  lengthMm?: number;
  slotsWidth?: number;
  maxGpuLengthMm?: number;
  maxCoolerHeightMm?: number;
  maxRadiatorMm?: number;
  coolerHeightMm?: number;
  radiatorSizeMm?: number;
  coolerType?: 'AIR' | 'AIO' | 'AIO_360';
  wattageW?: number;
  efficiency?: string;
  atx31?: boolean;
  formFactor?: 'ATX' | 'MICRO_ATX' | 'MINI_ITX' | 'E_ATX';
  m2Slots?: number;
  storageInterface?: StorageInterface;
  biosVerifiedFor?: string[];
  supportedCpuIds?: string[];
  cpuGeneration?: string;
}

export interface ComponentDto {
  id: string;
  category: ComponentCategory;
  name: string;
  brand: string;
  manufacturer?: string;
  verification: VerificationStatus;
  sourceUrl?: string | null;
  tierUk: string;
  summaryUk: string;
  model3d: ModelArchetype3D;
  specs: ComponentSpecs;
  offer: MarketOfferDto;
  dataSource: 'JAVA_API';
}

export type RuleSeverity = 'PASS' | 'CONFLICT' | 'WARNING' | 'UNKNOWN' | 'NOT_APPLICABLE';

export interface DiagnosticIssueDto {
  ruleId: string;
  severity: RuleSeverity;
  affectedSlots: ComponentCategory[];
  affectedIds?: string[];
  titleUk: string;
  explanationUk: string;
  recommendationUk?: string;
  source: 'JAVA_API';
}

/**
 * Mirrors Claude PR #6 `CompatibilityReport` (`openapi.json`):
 * `overall` (`CONFLICT > UNKNOWN > WARNING > PASS > NOT_APPLICABLE`),
 * `complete`, `missingCategories`, `results`, `unverifiedComponentIds`, `verifiedCompatible`.
 */
export interface BuildValidationDto {
  overallStatus: RuleSeverity;
  complete: boolean;
  missingCategories: ComponentCategory[];
  verifiedCompatible: boolean;
  unverifiedComponentIds: string[];
  estimatedPowerW: number | null;
  recommendedPsuW: number | null;
  issues: DiagnosticIssueDto[];
  authority: 'JAVA_API';
  evaluatedAt: string;
}

export type BuildSlots = Record<ComponentCategory, string | null>;

/** Mirrors Claude PR #6 `BuildEntry`: `{ componentId, category, quantity }` */
export interface BuildEntryDto {
  componentId: string;
  category: ComponentCategory;
  quantity: number;
}

/**
 * Mirrors Claude PR #6 `PCBuild` + PRD v1.2 FR09 offline budget fields (`budgetUah`, `manualPrices`).
 * Serialized with integer `schemaVersion: 1`.
 */
export interface PCBuildDto {
  schemaVersion: 1;
  id: string;
  name: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  slots: BuildSlots;
  entries: BuildEntryDto[];
  budgetUah: number | null;
  manualPrices: Record<string, ManualPriceEntry>;
}

/** Price source precedence per PRD v1.2 FR09: LIVE (B1) > MANUAL > LOCAL > STALE (B1) > UNKNOWN */
export type EffectivePriceSource = 'LIVE' | 'MANUAL' | 'LOCAL' | 'STALE' | 'UNKNOWN';

export interface EffectiveComponentPrice {
  componentId: string;
  unitPriceUah: number | null;
  source: EffectivePriceSource;
  seller: string | null;
  productUrl: string | null;
  timestamp: string | null; // observedAt for LOCAL/LIVE/STALE, enteredAt for MANUAL
  isAgedOver30Days: boolean;
  availabilityNoteUk?: string; // ONLY populated for B1 LIVE offers; NEVER for LOCAL (FR10)
}

export type BudgetFitStatus = 'FITS' | 'OVER' | 'UNKNOWN' | 'NO_BUDGET';

export interface BudgetEvaluationDto {
  budgetUah: number | null;
  knownTotalUah: number;
  pricesAvailable: boolean;
  unpricedLineCount: number;
  fitStatus: BudgetFitStatus;
  weakestSource: EffectivePriceSource | null;
  oldestObservedAt: string | null;
  earliestManualEnteredAt: string | null;
  hasAgedLocalPrices: boolean;
  qualifierUk: string;
  perComponent: Record<string, EffectiveComponentPrice>;
  authority: 'JAVA_API' | 'LOCAL_SUMMARY';
}

/** Mirrors Claude PR #6 `POST /api/v1/recommendations` (`Purpose` & `RecommendationResult`) */
export type RecommendationPurpose = 'GAMING' | 'WORKSTATION' | 'BALANCED';

export interface RecommendationResultDto {
  purpose: RecommendationPurpose;
  entries: BuildEntryDto[];
  candidates: Partial<Record<ComponentCategory, string[]>>;
  budget: {
    status: string;
    pricesAvailable: boolean;
    unpricedLineCount: number;
    /** FITS/OVER with its weakest price source and date, as required by the PRD offline budget flow. */
    qualifierUk: string | null;
  } | null;
  budgetVerified: boolean;
  unpricedCandidateIds: string[];
  notes: string[];
  savedBuildId: string | null;
}

export interface GlossaryEntry {
  term: string;
  shortUk: string;
  detailUk: string;
}

/**
 * FR14 Upgrade Suggestions DTOs aligned 1-to-1 with Claude's Issue #52 (`452eccd`:
 * `UpgradeResult.java`, `UpgradeProposal.java`, `AttributeGain.java`, `POST /api/v1/builds/{id}/upgrades`)
 * and Issue #54 (Upgrade Suggestions UI).
 */
export interface UpgradeAttributeGainDto {
  attribute: string;
  labelUk: string;
  from: number;
  to: number;
  percent: number;
}

export interface UpgradeProposalDto {
  rank: number;
  category: ComponentCategory;
  fromComponentId: string | null;
  toComponentId: string;
  quantity: number;
  /** Full replacement cost (`unitPrice × quantity`) per Claude UpgradeProposal.java; resale of old part is never assumed. */
  costUah: number | null;
  /** Optional price delta, only if the response carries one. */
  priceDeltaUah: number | null;
  priceSource: EffectivePriceSource;
  priceAsOf: string | null;
  possiblyOutdated: boolean;
  compatibilityStatus: RuleSeverity;
  gains: UpgradeAttributeGainDto[];
  gainPercent: number | null;
  gainPerThousandUah: number | null;
  valueRuleUk: string | null;
  explanationUk: string;
}

export interface UpgradeSuggestionsResultDto {
  authority: 'JAVA_API';
  buildId: string;
  buildRevision: number;
  extraBudgetUah: number | null;
  unpricedSkipped: number;
  proposals: UpgradeProposalDto[];
  notes: string[];
}
