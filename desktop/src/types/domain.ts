/**
 * Domain DTOs aligned 1-to-1 with Claude's Java Contract (PR #6: docs/api/CONTRACT.md & openapi.json)
 * and PRD v1.1 (FR09 Offline Budget Flow & FR12 Connectivity Validation).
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
    descriptionUk: 'Швидкісний NVMe M.2 накопичувач для ОС, програм та проєктів.',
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
    descriptionUk: 'Відведення тепла від процесора (баштове повітря або 360 мм AIO).',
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

export type OfferFreshness = 'LIVE' | 'STALE' | 'UNAVAILABLE' | 'DEMO_FIXTURE';

export interface MarketOfferDto {
  priceUah: number | null;
  seller: string | null;
  productUrl: string | null;
  inStock: boolean | null;
  observedAt: string | null;
  freshness: OfferFreshness;
  noteUk?: string;
}

export interface ManualPriceEntry {
  priceUah: number;
  enteredAt: string;
}

export interface ComponentSpecs {
  socket?: string;
  memoryType?: 'DDR5' | 'DDR4';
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
  readSpeedMb?: number;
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
  dataSource: 'JAVA_API' | 'DEMO_FIXTURE';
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
  source: 'JAVA_API' | 'DEMO_FIXTURE_PREVIEW';
}

export interface BuildValidationDto {
  overallStatus: RuleSeverity;
  complete: boolean;
  missingCategories: ComponentCategory[];
  verifiedCompatible: boolean;
  unverifiedComponentIds: string[];
  estimatedPowerW: number;
  recommendedPsuW: number;
  totalPriceUah: number;
  missingPriceCount: number;
  issues: DiagnosticIssueDto[];
  authority: 'JAVA_API' | 'DEMO_FIXTURE_PREVIEW';
  evaluatedAt: string;
}

export type BuildSlots = Record<ComponentCategory, string | null>;

export interface BuildEntryDto {
  componentId: string;
  category: ComponentCategory;
  quantity: number;
}

/**
 * Matches Claude's PR #6 build JSON document (`schemaVersion: 1`, `entries[]`, `revision`)
 * extended with PRD v1.1 FR09 `manualPrices` + `budgetUah` roundtrip.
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

export type NetworkMode = 'ONLINE' | 'OFFLINE';

export type OfflineReason = 'unreachable' | 'invalid_response' | 'incompatible' | null;

export type RemoteServiceState = 'ok' | 'down' | 'unavailable';

export interface ServiceHealthDto {
  networkMode: NetworkMode;
  offlineReason: OfflineReason;
  remoteStatus: 'ok' | 'degraded' | null;
  localJavaAvailable: boolean;
  marketService: RemoteServiceState;
  copilotService: RemoteServiceState;
  clockSkewDetected: boolean;
  retriesStopped: boolean;
  lastCheckedAt: string | null;
  retryInSeconds: number | null;
  detailUk: string;
}

export type EffectivePriceSource = 'LIVE' | 'MANUAL' | 'STALE' | 'UNKNOWN';

export interface EffectiveComponentPrice {
  componentId: string;
  unitPriceUah: number | null;
  source: EffectivePriceSource;
  timestamp: string | null;
  availabilityNoteUk?: string;
}

export type BudgetFitStatus = 'FITS' | 'OVER' | 'UNKNOWN' | 'NO_BUDGET';

export interface BudgetEvaluationDto {
  budgetUah: number | null;
  knownTotalUah: number;
  unpricedLineCount: number;
  fitStatus: BudgetFitStatus;
  weakestSource: EffectivePriceSource | null;
  oldestObservedAt: string | null;
  latestManualEnteredAt: string | null;
  qualifierUk: string;
  perComponent: Record<string, EffectiveComponentPrice>;
}

export interface GlossaryEntry {
  term: string;
  shortUk: string;
  detailUk: string;
}

export interface CopilotProposalDto {
  id: string;
  baseRevision: number;
  summaryUk: string;
  rationaleUk: string;
  changes: Array<{
    slot: ComponentCategory;
    fromComponentId: string | null;
    toComponentId: string;
  }>;
  source: 'JAVA_COPILOT' | 'DEMO_SIMULATION_PREVIEW';
}
