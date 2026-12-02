import type {
  BuildEntryDto,
  BuildSlots,
  BuildValidationDto,
  ComponentCategory,
  ComponentDto,
  DiagnosticIssueDto,
  GlossaryEntry,
  ManualPriceEntry,
  PCBuildDto,
  RuleSeverity,
} from '../types/domain';
import { CATEGORY_ORDER } from '../types/domain';

/**
 * EXPLICITLY LABELED DEMO FIXTURES (Offline Prototype).
 * Authoritative catalog, compatibility engine and real Ukrainian market offers
 * live exclusively in Java Core / API (owned by Claude, Issue #1 / PR #6).
 * Per PRD v1.1 FR09, fixture components carry `verification: 'UNVERIFIED'` and
 * `offer.freshness: 'UNAVAILABLE'` (`priceUah: null`) — invented fixture prices
 * are NEVER shipped or shown as market data.
 */
export const DEMO_FIXTURE_NOTICE_UK =
  'Локальні демо-фікстури: специфікації UNVERIFIED, прев’ю перевірки демонстраційне до підключення Java API (#1, Claude).';

const FIXTURE_STAMP = '2026-12-01T18:00:00Z';

export const DEMO_CATALOG: ComponentDto[] = [
  // === CPU ===
  {
    id: 'cpu-r7-7800x3d',
    category: 'CPU',
    name: 'AMD Ryzen 7 7800X3D',
    brand: 'AMD',
    manufacturer: 'AMD',
    verification: 'UNVERIFIED',
    tierUk: 'Ігровий флагман · AM5',
    summaryUk: '8 ядер / 16 потоків, 96 МБ 3D V-Cache, до 5.0 ГГц, 120 Вт TDP.',
    model3d: 'cpu-am5',
    specs: {
      socket: 'AM5',
      memoryType: 'DDR5',
      cores: 8,
      boostGhz: 5.0,
      tdpW: 120,
      cpuGeneration: 'Ryzen 7000',
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cpu-r5-7600x',
    category: 'CPU',
    name: 'AMD Ryzen 5 7600X',
    brand: 'AMD',
    manufacturer: 'AMD',
    verification: 'UNVERIFIED',
    tierUk: 'Оптимальний баланс · AM5',
    summaryUk: '6 ядер / 12 потоків, до 5.3 ГГц, висока ефективність на AM5.',
    model3d: 'cpu-am5',
    specs: {
      socket: 'AM5',
      memoryType: 'DDR5',
      cores: 6,
      boostGhz: 5.3,
      tdpW: 105,
      cpuGeneration: 'Ryzen 7000',
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cpu-r9-9900x',
    category: 'CPU',
    name: 'AMD Ryzen 9 9900X',
    brand: 'AMD',
    manufacturer: 'AMD',
    verification: 'UNVERIFIED',
    tierUk: 'Робоча станція · Zen 5 AM5',
    summaryUk:
      '12 ядер / 24 потоки, до 5.6 ГГц; потребує підтвердженої версії BIOS на платах 600-ї серії.',
    model3d: 'cpu-am5',
    specs: {
      socket: 'AM5',
      memoryType: 'DDR5',
      cores: 12,
      boostGhz: 5.6,
      tdpW: 120,
      cpuGeneration: 'Ryzen 9000',
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cpu-i7-14700k',
    category: 'CPU',
    name: 'Intel Core i7-14700K',
    brand: 'Intel',
    manufacturer: 'Intel',
    verification: 'UNVERIFIED',
    tierUk: 'Гібридна продуктивність · LGA1700',
    summaryUk: '20 ядер (8P+12E), до 5.6 ГГц, високий піковий TDP 253 Вт.',
    model3d: 'cpu-lga1700',
    specs: {
      socket: 'LGA1700',
      memoryType: 'DDR5',
      cores: 20,
      boostGhz: 5.6,
      tdpW: 253,
      cpuGeneration: 'Intel 14th',
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === MOTHERBOARD ===
  {
    id: 'mb-b650-tomahawk',
    category: 'MOTHERBOARD',
    name: 'MSI MAG B650 TOMAHAWK WIFI',
    brand: 'MSI',
    manufacturer: 'MSI',
    verification: 'UNVERIFIED',
    tierUk: 'Інженерний стандарт · AM5 ATX',
    summaryUk: 'Сокет AM5, DDR5 до 7600+, 14+2+1 фаз VRM, 3×M.2, Wi-Fi 6E.',
    model3d: 'mobo-atx-dark',
    specs: {
      socket: 'AM5',
      memoryType: 'DDR5',
      formFactor: 'ATX',
      m2Slots: 3,
      biosVerifiedFor: ['Ryzen 7000'],
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'mb-x670e-proart',
    category: 'MOTHERBOARD',
    name: 'ASUS ProArt X670E-CREATOR WIFI',
    brand: 'ASUS',
    manufacturer: 'ASUS',
    verification: 'UNVERIFIED',
    tierUk: 'Студійна серія · AM5 ATX',
    summaryUk: 'Сокет AM5, 4×M.2, подвійний USB4, 10Gb LAN, анодовані радіатори.',
    model3d: 'mobo-atx-proart',
    specs: {
      socket: 'AM5',
      memoryType: 'DDR5',
      formFactor: 'ATX',
      m2Slots: 4,
      biosVerifiedFor: ['Ryzen 7000'],
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'mb-z790-aorus',
    category: 'MOTHERBOARD',
    name: 'GIGABYTE Z790 AORUS ELITE AX',
    brand: 'GIGABYTE',
    manufacturer: 'GIGABYTE',
    verification: 'UNVERIFIED',
    tierUk: 'Платформа Intel · LGA1700 ATX',
    summaryUk: 'Сокет LGA1700, DDR5, 16+1+2 VRM, 4×M.2 PCIe 4.0, Wi-Fi 6E.',
    model3d: 'mobo-atx-lga1700',
    specs: {
      socket: 'LGA1700',
      memoryType: 'DDR5',
      formFactor: 'ATX',
      m2Slots: 4,
      biosVerifiedFor: ['Intel 14th'],
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === GPU ===
  {
    id: 'gpu-4070s-dual',
    category: 'GPU',
    name: 'ASUS Dual GeForce RTX 4070 SUPER 12GB',
    brand: 'ASUS',
    manufacturer: 'ASUS',
    verification: 'UNVERIFIED',
    tierUk: '1440p Ultra · Компакт 267 мм',
    summaryUk: '12 ГБ GDDR6X, 2 вентилятори, довжина 267 мм, 220 Вт TDP.',
    model3d: 'gpu-dual-267',
    specs: {
      vramGb: 12,
      lengthMm: 267,
      slotsWidth: 2.5,
      tdpW: 220,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'gpu-4080s-proart',
    category: 'GPU',
    name: 'ASUS ProArt GeForce RTX 4080 SUPER 16GB',
    brand: 'ASUS',
    manufacturer: 'ASUS',
    verification: 'UNVERIFIED',
    tierUk: '4K & 3D Studio · 300 мм',
    summaryUk: '16 ГБ GDDR6X, 3 вентилятори, стриманий алюмінієвий кожух 300 мм, 320 Вт TDP.',
    model3d: 'gpu-tri-300',
    specs: {
      vramGb: 16,
      lengthMm: 300,
      slotsWidth: 2.5,
      tdpW: 320,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'gpu-4090-suprim',
    category: 'GPU',
    name: 'MSI GeForce RTX 4090 SUPRIM X 24GB',
    brand: 'MSI',
    manufacturer: 'MSI',
    verification: 'UNVERIFIED',
    tierUk: 'Флагман 4K / AI · 336 мм',
    summaryUk:
      '24 ГБ GDDR6X, 3.5 слота, довжина 336 мм, 450 Вт TDP; потребує просторого корпусу та БЖ 850+ Вт.',
    model3d: 'gpu-tri-336',
    specs: {
      vramGb: 24,
      lengthMm: 336,
      slotsWidth: 3.5,
      tdpW: 450,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === MEMORY (aligned with Claude PR #6 Category.MEMORY) ===
  {
    id: 'ram-ddr5-32-6000',
    category: 'MEMORY',
    name: 'G.SKILL Trident Z5 Neo 32GB (2×16GB) DDR5-6000',
    brand: 'G.SKILL',
    manufacturer: 'G.SKILL',
    verification: 'UNVERIFIED',
    tierUk: 'Оптимум AM5 · CL30',
    summaryUk: '2×16 ГБ DDR5-6000 CL30, профіль AMD EXPO, анодовані радіатори.',
    model3d: 'ram-2x',
    specs: {
      memoryType: 'DDR5',
      memorySticks: 2,
      capacityGb: 32,
      speedMhz: 6000,
      tdpW: 12,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ram-ddr5-64-6000',
    category: 'MEMORY',
    name: 'Corsair Dominator Titanium 64GB (4×16GB) DDR5-6000',
    brand: 'Corsair',
    manufacturer: 'Corsair',
    verification: 'UNVERIFIED',
    tierUk: 'Робоча станція · 4 модулі',
    summaryUk: '4×16 ГБ DDR5-6000 CL30, фрезеровані алюмінієві радіатори, 4 зайняті DIMM.',
    model3d: 'ram-4x',
    specs: {
      memoryType: 'DDR5',
      memorySticks: 4,
      capacityGb: 64,
      speedMhz: 6000,
      tdpW: 20,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ram-ddr4-32-3600',
    category: 'MEMORY',
    name: 'Kingston FURY Renegade 32GB (2×16GB) DDR4-3600',
    brand: 'Kingston',
    manufacturer: 'Kingston',
    verification: 'UNVERIFIED',
    tierUk: 'Попереднє покоління · DDR4',
    summaryUk:
      '2×16 ГБ DDR4-3600 CL16 (несумісна з DDR5-платами — корисно для перевірки правил).',
    model3d: 'ram-2x',
    specs: {
      memoryType: 'DDR4',
      memorySticks: 2,
      capacityGb: 32,
      speedMhz: 3600,
      tdpW: 10,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === STORAGE ===
  {
    id: 'ssd-990pro-2tb',
    category: 'STORAGE',
    name: 'Samsung 990 PRO 2TB NVMe M.2',
    brand: 'Samsung',
    manufacturer: 'Samsung',
    verification: 'UNVERIFIED',
    tierUk: 'Флагман PCIe 4.0',
    summaryUk: '2 ТБ, читання до 7450 МБ/с, M.2 2280, висока витривалість TBW.',
    model3d: 'nvme-heatsink',
    specs: {
      capacityGb: 2000,
      readSpeedMb: 7450,
      tdpW: 8,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ssd-kc3000-1tb',
    category: 'STORAGE',
    name: 'Kingston KC3000 1TB NVMe M.2',
    brand: 'Kingston',
    manufacturer: 'Kingston',
    verification: 'UNVERIFIED',
    tierUk: 'Швидкий базовий · 1 ТБ',
    summaryUk: '1 ТБ PCIe 4.0, читання до 7000 МБ/с, низькопрофільний графеновий тепловідвід.',
    model3d: 'nvme-bare',
    specs: {
      capacityGb: 1000,
      readSpeedMb: 7000,
      tdpW: 6,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ssd-sn850x-4tb',
    category: 'STORAGE',
    name: 'WD_BLACK SN850X 4TB Heatsink NVMe',
    brand: 'Western Digital',
    manufacturer: 'Western Digital',
    verification: 'UNVERIFIED',
    tierUk: 'Медіа / 3D архів · 4 ТБ',
    summaryUk: '4 ТБ PCIe 4.0 із масивним алюмінієвим радіатором, до 7300 МБ/с.',
    model3d: 'nvme-heatsink',
    specs: {
      capacityGb: 4000,
      readSpeedMb: 7300,
      tdpW: 9,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === PSU ===
  {
    id: 'psu-rm850x',
    category: 'PSU',
    name: 'Corsair RM850x ATX 3.1 (850W)',
    brand: 'Corsair',
    manufacturer: 'Corsair',
    verification: 'UNVERIFIED',
    tierUk: '80+ Gold · Повністю модульний',
    summaryUk: '850 Вт, нативний кабель 12V-2x6, напівпасивний режим Zero RPM.',
    model3d: 'psu-modular',
    specs: {
      wattageW: 850,
      efficiency: '80+ Gold',
      atx31: true,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'psu-hx1000i',
    category: 'PSU',
    name: 'Corsair HX1000i ATX 3.1 (1000W)',
    brand: 'Corsair',
    manufacturer: 'Corsair',
    verification: 'UNVERIFIED',
    tierUk: '80+ Platinum · Флагманський запас',
    summaryUk: '1000 Вт, цифровий контроль напруги, 12V-2x6 для систем із RTX 4090.',
    model3d: 'psu-modular',
    specs: {
      wattageW: 1000,
      efficiency: '80+ Platinum',
      atx31: true,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'psu-650-bronze',
    category: 'PSU',
    name: 'be quiet! System Power 10 (650W)',
    brand: 'be quiet!',
    manufacturer: 'be quiet!',
    verification: 'UNVERIFIED',
    tierUk: '80+ Bronze · Базовий',
    summaryUk: '650 Вт, підходить для систем середнього класу (недостатньо для 450 Вт флагманів).',
    model3d: 'psu-modular',
    specs: {
      wattageW: 650,
      efficiency: '80+ Bronze',
      atx31: false,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === CASE ===
  {
    id: 'case-north-mesh',
    category: 'CASE',
    name: 'Fractal Design North Charcoal TG',
    brand: 'Fractal Design',
    manufacturer: 'Fractal Design',
    verification: 'UNVERIFIED',
    tierUk: 'Архітектурний Mid-Tower · ATX',
    summaryUk:
      'Продувний фасад із рейками, загартоване скло, GPU до 355 мм, кулер до 170 мм, AIO 360 мм.',
    model3d: 'case-mesh-atx',
    specs: {
      formFactor: 'ATX',
      maxGpuLengthMm: 355,
      maxCoolerHeightMm: 170,
      maxRadiatorMm: 360,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'case-o11-panoramic',
    category: 'CASE',
    name: 'Lian Li O11 Vision Panoramic',
    brand: 'Lian Li',
    manufacturer: 'Lian Li',
    verification: 'UNVERIFIED',
    tierUk: 'Панорамна вітрина · Dual Glass',
    summaryUk:
      'Подвійне безрамкове скло, простір під GPU до 410 мм, кулер до 174 мм та 360 мм радіатор.',
    model3d: 'case-panoramic',
    specs: {
      formFactor: 'ATX',
      maxGpuLengthMm: 410,
      maxCoolerHeightMm: 174,
      maxRadiatorMm: 360,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'case-compact-315',
    category: 'CASE',
    name: 'NZXT H5 Compact Studio',
    brand: 'NZXT',
    manufacturer: 'NZXT',
    verification: 'UNVERIFIED',
    tierUk: 'Компактний ATX · Ліміт GPU 315 мм',
    summaryUk: 'Стриманий компактний ATX; ліміт GPU 315 мм, кулер до 165 мм, радіатор до 240 мм.',
    model3d: 'case-compact-atx',
    specs: {
      formFactor: 'ATX',
      maxGpuLengthMm: 315,
      maxCoolerHeightMm: 165,
      maxRadiatorMm: 240,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === COOLER ===
  {
    id: 'cool-aio-360',
    category: 'COOLER',
    name: 'ARCTIC Liquid Freezer III 360 Black',
    brand: 'ARCTIC',
    manufacturer: 'ARCTIC',
    verification: 'UNVERIFIED',
    tierUk: 'СВО 360 мм · Максимальне відведення',
    summaryUk: '360 мм радіатор, 3×120 мм вентилятори, обплетені шланги, тиха помпа.',
    model3d: 'cooler-aio-360',
    specs: {
      coolerType: 'AIO_360',
      coolerHeightMm: 68,
      tdpW: 18,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cool-nh-d15',
    category: 'COOLER',
    name: 'Noctua NH-D15 chromax.black',
    brand: 'Noctua',
    manufacturer: 'Noctua',
    verification: 'UNVERIFIED',
    tierUk: 'Двосекційна башта · 165 мм',
    summaryUk: '6 мідних теплових трубок, два 140/120 мм ротори, висота 165 мм, еталонна тиша.',
    model3d: 'cooler-air-dual',
    specs: {
      coolerType: 'AIR',
      coolerHeightMm: 165,
      tdpW: 6,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cool-tower-172',
    category: 'COOLER',
    name: 'DeepCool ASSASSIN IV Studio',
    brand: 'DeepCool',
    manufacturer: 'DeepCool',
    verification: 'UNVERIFIED',
    tierUk: 'Висока башта · 172 мм',
    summaryUk:
      'Монолітний чорний куб-радіатор висотою 172 мм — потребує корпусу з запасом >172 мм.',
    model3d: 'cooler-air-dual',
    specs: {
      coolerType: 'AIR',
      coolerHeightMm: 172,
      tdpW: 8,
    },
    offer: {
      priceUah: null,
      seller: null,
      productUrl: null,
      inStock: null,
      observedAt: null,
      freshness: 'UNAVAILABLE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
];

export function slotsToEntries(slots: BuildSlots): BuildEntryDto[] {
  const entries: BuildEntryDto[] = [];
  for (const cat of CATEGORY_ORDER) {
    const id = slots[cat];
    if (id) {
      entries.push({ componentId: id, category: cat, quantity: 1 });
    }
  }
  return entries;
}

export function entriesToSlots(entries: BuildEntryDto[]): BuildSlots {
  const slots: BuildSlots = {
    CPU: null,
    MOTHERBOARD: null,
    GPU: null,
    MEMORY: null,
    STORAGE: null,
    PSU: null,
    CASE: null,
    COOLER: null,
  };
  for (const e of entries) {
    if (!slots[e.category]) {
      slots[e.category] = e.componentId;
    }
  }
  return slots;
}

const DEFAULT_SLOTS: BuildSlots = {
  CPU: 'cpu-r7-7800x3d',
  MOTHERBOARD: 'mb-x670e-proart',
  GPU: 'gpu-4080s-proart',
  MEMORY: 'ram-ddr5-64-6000',
  STORAGE: 'ssd-990pro-2tb',
  PSU: 'psu-rm850x',
  CASE: 'case-north-mesh',
  COOLER: 'cool-aio-360',
};

export const DEFAULT_DEMO_BUILD: PCBuildDto = {
  schemaVersion: 1,
  id: 'build-forge-studio-01',
  name: 'FORGE Studio Reference AM5',
  revision: 0,
  createdAt: FIXTURE_STAMP,
  updatedAt: FIXTURE_STAMP,
  slots: DEFAULT_SLOTS,
  entries: slotsToEntries(DEFAULT_SLOTS),
  budgetUah: null,
  manualPrices: {},
};

export function getComponentById(
  catalog: ComponentDto[],
  id: string | null | undefined,
): ComponentDto | null {
  if (!id) return null;
  return catalog.find((item) => item.id === id) ?? null;
}

export interface BeginnerPreset {
  id: string;
  titleUk: string;
  subtitleUk: string;
  budgetRangeUk: string;
  explanationUk: string;
  slots: BuildSlots;
}

function makePreset(
  id: string,
  titleUk: string,
  subtitleUk: string,
  profileBadgeUk: string,
  explanationUk: string,
  slots: BuildSlots,
): BeginnerPreset {
  return {
    id,
    titleUk,
    subtitleUk,
    budgetRangeUk: profileBadgeUk,
    explanationUk,
    slots,
  };
}

export const BEGINNER_PRESETS: BeginnerPreset[] = [
  makePreset(
    'preset-balanced-1440p',
    'Оптимальний 1440p + Навчання',
    'Тиха збалансована платформа AM5 без зайвих витрат',
    'AM5 · 1440p',
    'Ryzen 5 7600X + RTX 4070 SUPER забезпечують високий FPS у 1440p та запас на апгрейд платформи AM5. Баштовий кулер NH-D15 працює тихо й не потребує обслуговування.',
    {
      CPU: 'cpu-r5-7600x',
      MOTHERBOARD: 'mb-b650-tomahawk',
      GPU: 'gpu-4070s-dual',
      MEMORY: 'ram-ddr5-32-6000',
      STORAGE: 'ssd-kc3000-1tb',
      PSU: 'psu-rm850x',
      CASE: 'case-north-mesh',
      COOLER: 'cool-nh-d15',
    },
  ),
  makePreset(
    'preset-creator-studio',
    '3D-графіка, Монтаж та 4K',
    'ProArt AM5 + 64 ГБ DDR5 + 360 мм AIO',
    'AM5 · 4K Studio',
    '64 ГБ DDR5 у чотирьох модулях та 16 ГБ VRAM у RTX 4080 SUPER комфортні для Blender, Unreal/Three.js і монтажу 4K. 360 мм СВО стабільно тримає низькі температури під тривалим рендером.',
    {
      CPU: 'cpu-r7-7800x3d',
      MOTHERBOARD: 'mb-x670e-proart',
      GPU: 'gpu-4080s-proart',
      MEMORY: 'ram-ddr5-64-6000',
      STORAGE: 'ssd-990pro-2tb',
      PSU: 'psu-rm850x',
      CASE: 'case-north-mesh',
      COOLER: 'cool-aio-360',
    },
  ),
  makePreset(
    'preset-flagship-panoramic',
    'Флагманська вітрина 4K / AI',
    'Панорамний корпус + RTX 4090 + 1000 Вт Platinum',
    'AM5 · Флагман',
    'Панорамний корпус O11 Vision має запас 410 мм під 336-мм флагман RTX 4090, а блок живлення 1000 Вт ATX 3.1 покриває пікові навантаження із безпечним запасом.',
    {
      CPU: 'cpu-r7-7800x3d',
      MOTHERBOARD: 'mb-x670e-proart',
      GPU: 'gpu-4090-suprim',
      MEMORY: 'ram-ddr5-64-6000',
      STORAGE: 'ssd-sn850x-4tb',
      PSU: 'psu-hx1000i',
      CASE: 'case-o11-panoramic',
      COOLER: 'cool-aio-360',
    },
  ),
];

export const GLOSSARY_ENTRIES: GlossaryEntry[] = [
  {
    term: 'Сокет (AM5 / LGA1700)',
    shortUk: 'Фізичний роз’єм процесора на материнській платі.',
    detailUk:
      'Процесор і материнська плата повинні мати однаковий сокет. Встановлення AM5 у LGA1700 фізично неможливе — рушій сумісності FORGE фіксує це як критичний CONFLICT.',
  },
  {
    term: 'TDP та запас БЖ (Вт)',
    shortUk: 'Тепловиділення вузлів і рекомендована потужність блока живлення.',
    detailUk:
      'Окрім суми номінальних TDP процесора й відеокарти, враховуються пікові стрибки споживання та запас 25–30% для тихої й стабільної роботи блока живлення.',
  },
  {
    term: 'Габарити GPU та радіатор СВО (мм)',
    shortUk: 'Фізичні обмеження внутрішнього простору корпусу.',
    detailUk:
      'Якщо довжина відеокарти (наприклад, 336 мм) або радіатор СВО (360 мм) перевищують ліміт корпусу, вузол фізично не поміститься.',
  },
  {
    term: 'Статус UNKNOWN та UNVERIFIED',
    shortUk: 'Відсутність підтверджених даних ніколи не дорівнює PASS.',
    detailUk:
      'За стандартом FORGE (FR05 / Claude CONTRACT.md), збірка вважається повністю сумісною лише при verifiedCompatible=true (PASS + повний склад), а неперевірені специфікації завжди позначаються явно.',
  },
];

const SEVERITY_RANK: Record<RuleSeverity, number> = {
  NOT_APPLICABLE: 0,
  PASS: 1,
  WARNING: 2,
  UNKNOWN: 3,
  CONFLICT: 4,
};

/**
 * UI-ONLY DEMO FIXTURE PREVIEW EVALUATOR aligned with Claude PR #6 CompatibilityReport shape.
 * Replaced 100% by Claude's Java API (`GET /api/v1/builds/{id}/compatibility`) when local API is running.
 */
export function evaluateDemoFixturePreview(
  slots: BuildSlots,
  catalog: ComponentDto[],
): BuildValidationDto {
  const cpu = getComponentById(catalog, slots.CPU);
  const mobo = getComponentById(catalog, slots.MOTHERBOARD);
  const gpu = getComponentById(catalog, slots.GPU);
  const memory = getComponentById(catalog, slots.MEMORY);
  const storage = getComponentById(catalog, slots.STORAGE);
  const psu = getComponentById(catalog, slots.PSU);
  const pcCase = getComponentById(catalog, slots.CASE);
  const cooler = getComponentById(catalog, slots.COOLER);

  const selected = [cpu, mobo, gpu, memory, storage, psu, pcCase, cooler].filter(
    (c): c is ComponentDto => c !== null,
  );
  const missingCategories: ComponentCategory[] = CATEGORY_ORDER.filter((c) => !slots[c]);
  const complete = missingCategories.length === 0;
  const unverifiedComponentIds = selected
    .filter((c) => c.verification !== 'VERIFIED')
    .map((c) => c.id);

  let totalPriceUah = 0;
  let missingPriceCount = 0;
  for (const item of selected) {
    if (item.offer.priceUah !== null) {
      totalPriceUah += item.offer.priceUah;
    } else {
      missingPriceCount += 1;
    }
  }

  const baseSystemW = 45;
  const estimatedPowerW =
    baseSystemW +
    (cpu?.specs.maxPowerW ?? cpu?.specs.tdpW ?? 0) +
    (gpu?.specs.tdpW ?? 0) +
    (memory?.specs.tdpW ?? 0) +
    (storage?.specs.tdpW ?? 0) +
    (cooler?.specs.tdpW ?? 0);
  const recommendedPsuW = Math.ceil((estimatedPowerW * 1.35) / 50) * 50;

  const issues: DiagnosticIssueDto[] = [];

  // 1. CPU <-> Motherboard Socket & BIOS
  if (cpu && mobo) {
    if (!cpu.specs.socket || !mobo.specs.socket) {
      issues.push({
        ruleId: 'PREVIEW_CPU_MOBO_SOCKET',
        severity: 'UNKNOWN',
        affectedSlots: ['CPU', 'MOTHERBOARD'],
        titleUk: 'Недостатньо даних про сокет процесора або плати',
        explanationUk: 'У каталозі відсутнє поле сокета — сумісність не може бути підтверджена як PASS.',
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else if (cpu.specs.socket !== mobo.specs.socket) {
      issues.push({
        ruleId: 'PREVIEW_CPU_MOBO_SOCKET',
        severity: 'CONFLICT',
        affectedSlots: ['CPU', 'MOTHERBOARD'],
        titleUk: `Несумісні сокети: ${cpu.specs.socket} ↔ ${mobo.specs.socket}`,
        explanationUk: `${cpu.name} (${cpu.specs.socket}) не підтримується платою ${mobo.name} (${mobo.specs.socket}).`,
        recommendationUk: `Оберіть материнську плату з сокетом ${cpu.specs.socket} або замініть процесор.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else {
      issues.push({
        ruleId: 'PREVIEW_CPU_MOBO_SOCKET',
        severity: 'PASS',
        affectedSlots: ['CPU', 'MOTHERBOARD'],
        titleUk: `Сокет узгоджено (${cpu.specs.socket})`,
        explanationUk: `Процесор і материнська плата використовують спільну платформу ${cpu.specs.socket}.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });

      const biosVerified = mobo.specs.supportedCpuIds
        ? mobo.specs.supportedCpuIds.includes(cpu.id)
        : Boolean(
            cpu.specs.cpuGeneration &&
              mobo.specs.biosVerifiedFor &&
              mobo.specs.biosVerifiedFor.includes(cpu.specs.cpuGeneration),
          );
      if (!biosVerified) {
        issues.push({
          ruleId: 'PREVIEW_BIOS_VERSION',
          severity: 'UNKNOWN',
          affectedSlots: ['CPU', 'MOTHERBOARD'],
          titleUk: `Непідтверджена версія BIOS для ${cpu.specs.cpuGeneration ?? cpu.name}`,
          explanationUk: `У каталозі не підтверджено заводську версію BIOS плати ${mobo.name} для ${cpu.name}. Може знадобитись оновлення через BIOS Flashback.`,
          recommendationUk:
            'Перевірте версію BIOS у специфікації виробника (статус не вважається PASS).',
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      }
    }
  }

  // 2. MEMORY <-> Motherboard memory type
  if (memory && mobo) {
    if (!memory.specs.memoryType || !mobo.specs.memoryType) {
      issues.push({
        ruleId: 'PREVIEW_MEMORY_TYPE',
        severity: 'UNKNOWN',
        affectedSlots: ['MEMORY', 'MOTHERBOARD'],
        titleUk: 'Відсутні дані про стандарт оперативної пам’яті',
        explanationUk: 'Неможливо підтвердити сумісність DDR без явної специфікації обох вузлів.',
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else if (memory.specs.memoryType !== mobo.specs.memoryType) {
      issues.push({
        ruleId: 'PREVIEW_MEMORY_TYPE',
        severity: 'CONFLICT',
        affectedSlots: ['MEMORY', 'MOTHERBOARD'],
        titleUk: `Несумісний стандарт пам’яті: ${memory.specs.memoryType} на платі ${mobo.specs.memoryType}`,
        explanationUk: `Модулі ${memory.name} (${memory.specs.memoryType}) фізично не підходять у слоти ${mobo.specs.memoryType}.`,
        recommendationUk: `Оберіть комплект ${mobo.specs.memoryType}.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else {
      issues.push({
        ruleId: 'PREVIEW_MEMORY_TYPE',
        severity: 'PASS',
        affectedSlots: ['MEMORY', 'MOTHERBOARD'],
        titleUk: `Пам’ять ${memory.specs.memoryType} сумісна`,
        explanationUk: `${memory.specs.capacityGb} ГБ (${memory.specs.memorySticks}×) коректно підтримується платою.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    }
  }

  // 3. GPU Length <-> Case Clearance
  if (gpu && pcCase) {
    const gpuLen = gpu.specs.lengthMm;
    const maxLen = pcCase.specs.maxGpuLengthMm;
    if (!gpuLen || !maxLen) {
      issues.push({
        ruleId: 'PREVIEW_GPU_CLEARANCE',
        severity: 'UNKNOWN',
        affectedSlots: ['GPU', 'CASE'],
        titleUk: 'Непідтверджені габарити GPU або корпусу',
        explanationUk: 'Відсутні точні розміри в мм — фізичний зазор не підтверджено.',
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else if (gpuLen > maxLen) {
      issues.push({
        ruleId: 'PREVIEW_GPU_CLEARANCE',
        severity: 'CONFLICT',
        affectedSlots: ['GPU', 'CASE'],
        titleUk: `Відеокарта (${gpuLen} мм) не поміщається в корпус (макс. ${maxLen} мм)`,
        explanationUk: `${gpu.name} перевищує внутрішній ліміт корпусу ${pcCase.name} на ${gpuLen - maxLen} мм.`,
        recommendationUk: 'Замініть корпус на просторіший (355–410 мм) або оберіть компактнішу GPU.',
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else if (maxLen - gpuLen <= 20) {
      issues.push({
        ruleId: 'PREVIEW_GPU_CLEARANCE',
        severity: 'WARNING',
        affectedSlots: ['GPU', 'CASE'],
        titleUk: `Мінімальний запас довжини GPU (${maxLen - gpuLen} мм)`,
        explanationUk: `Карта ${gpuLen} мм стає впритул до ліміту ${maxLen} мм корпусу ${pcCase.name}.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else {
      issues.push({
        ruleId: 'PREVIEW_GPU_CLEARANCE',
        severity: 'PASS',
        affectedSlots: ['GPU', 'CASE'],
        titleUk: `Габарити відеокарти в нормі (${gpuLen} / ${maxLen} мм)`,
        explanationUk: `Вільний запас у корпусі становить ${maxLen - gpuLen} мм.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    }
  }

  // 4. Cooler Height & AIO Radiator <-> Case Clearance
  if (cooler && pcCase) {
    if (cooler.specs.coolerType === 'AIR') {
      const h = cooler.specs.coolerHeightMm;
      const maxH = pcCase.specs.maxCoolerHeightMm;
      if (!h || !maxH) {
        issues.push({
          ruleId: 'PREVIEW_COOLER_CLEARANCE',
          severity: 'UNKNOWN',
          affectedSlots: ['COOLER', 'CASE'],
          titleUk: 'Непідтверджена висота кулера або корпусу',
          explanationUk: 'Відсутні дані про висоту кулера або зазор корпусу в мм.',
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      } else if (h > maxH) {
        issues.push({
          ruleId: 'PREVIEW_COOLER_CLEARANCE',
          severity: 'CONFLICT',
          affectedSlots: ['COOLER', 'CASE'],
          titleUk: `Кулер (${h} мм) вищий за ліміт корпусу (${maxH} мм)`,
          explanationUk: `Бокова скляна панель корпусу ${pcCase.name} не закриється з баштою ${cooler.name}.`,
          recommendationUk: 'Оберіть сумісну СВО, кулер до 165 мм або ширший корпус.',
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      } else {
        issues.push({
          ruleId: 'PREVIEW_COOLER_CLEARANCE',
          severity: 'PASS',
          affectedSlots: ['COOLER', 'CASE'],
          titleUk: `Висота кулера сумісна (${h} / ${maxH} мм)`,
          explanationUk: `Запас до скляної панелі корпусу становить ${maxH - h} мм.`,
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      }
    } else if (cooler.specs.coolerType === 'AIO_360' || cooler.specs.coolerType === 'AIO') {
      const requiredRad =
        cooler.specs.radiatorSizeMm ?? (cooler.specs.coolerType === 'AIO_360' ? 360 : undefined);
      const maxRad = pcCase.specs.maxRadiatorMm;
      if (!requiredRad || !maxRad) {
        issues.push({
          ruleId: 'PREVIEW_RADIATOR_CLEARANCE',
          severity: 'UNKNOWN',
          affectedSlots: ['COOLER', 'CASE'],
          titleUk: 'Непідтверджена підтримка радіатора СВО корпусом',
          explanationUk: `У каталозі не вказано розмір радіатора СВО або ліміт корпусу ${pcCase.name}.`,
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      } else if (maxRad < requiredRad) {
        issues.push({
          ruleId: 'PREVIEW_RADIATOR_CLEARANCE',
          severity: 'CONFLICT',
          affectedSlots: ['COOLER', 'CASE'],
          titleUk: `СВО ${requiredRad} мм не підтримується корпусом (макс. ${maxRad} мм)`,
          explanationUk: `${pcCase.name} підтримує радіатори до ${maxRad} мм, тоді як ${cooler.name} потребує ${requiredRad} мм.`,
          recommendationUk: `Оберіть корпус із підтримкою ${requiredRad} мм або сумісний кулер.`,
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      } else {
        issues.push({
          ruleId: 'PREVIEW_RADIATOR_CLEARANCE',
          severity: 'PASS',
          affectedSlots: ['COOLER', 'CASE'],
          titleUk: `Радіатор ${requiredRad} мм підтримується корпусом`,
          explanationUk: `${pcCase.name} підтримує радіатори до ${maxRad} мм.`,
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      }
    } else {
      issues.push({
        ruleId: 'PREVIEW_COOLER_TYPE',
        severity: 'UNKNOWN',
        affectedSlots: ['COOLER', 'CASE'],
        titleUk: 'Невідомий тип системи охолодження',
        explanationUk:
          'У специфікації кулера відсутній тип (AIR / AIO) — сумісність із корпусом не підтверджено.',
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    }
  }

  // 5. PSU Headroom
  if (psu) {
    const watt = psu.specs.wattageW;
    if (!watt) {
      issues.push({
        ruleId: 'PREVIEW_PSU_POWER',
        severity: 'UNKNOWN',
        affectedSlots: ['PSU'],
        titleUk: 'Не вказана потужність блока живлення',
        explanationUk: 'Неможливо оцінити енергобюджет без номінальної потужності БЖ у Вт.',
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else if (watt < estimatedPowerW) {
      issues.push({
        ruleId: 'PREVIEW_PSU_POWER',
        severity: 'CONFLICT',
        affectedSlots: ['PSU', 'GPU', 'CPU'],
        titleUk: `Недостатня потужність БЖ (${watt} Вт < ${estimatedPowerW} Вт)`,
        explanationUk: `Орієнтовне споживання системи (${estimatedPowerW} Вт) перевищує номінал блока живлення.`,
        recommendationUk: `Рекомендовано щонайменше ${recommendedPsuW} Вт (ATX 3.1).`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else if (watt < recommendedPsuW) {
      issues.push({
        ruleId: 'PREVIEW_PSU_POWER',
        severity: 'WARNING',
        affectedSlots: ['PSU', 'GPU'],
        titleUk: `Малий запас потужності БЖ (${watt} Вт, бажано ${recommendedPsuW} Вт)`,
        explanationUk: `Система працюватиме близько до межі при пікових стрибках відеокарти (~${estimatedPowerW} Вт).`,
        recommendationUk: `Оберіть БЖ від ${recommendedPsuW} Вт для тихої роботи та стабільності.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else {
      issues.push({
        ruleId: 'PREVIEW_PSU_POWER',
        severity: 'PASS',
        affectedSlots: ['PSU'],
        titleUk: `Енергобюджет забезпечено (${estimatedPowerW} / ${watt} Вт)`,
        explanationUk: `Запас потужності становить ${Math.round(((watt - estimatedPowerW) / watt) * 100)}%.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    }
  }

  let overallStatus: RuleSeverity = 'NOT_APPLICABLE';
  for (const issue of issues) {
    if (SEVERITY_RANK[issue.severity] > SEVERITY_RANK[overallStatus]) {
      overallStatus = issue.severity;
    }
  }

  return {
    overallStatus,
    complete,
    missingCategories,
    verifiedCompatible: overallStatus === 'PASS' && complete && unverifiedComponentIds.length === 0,
    unverifiedComponentIds,
    estimatedPowerW,
    recommendedPsuW,
    totalPriceUah,
    missingPriceCount,
    issues,
    authority: 'DEMO_FIXTURE_PREVIEW',
    evaluatedAt: new Date().toISOString(),
  };
}

export function evaluateCandidateSeverityInPreview(
  candidate: ComponentDto,
  currentSlots: BuildSlots,
  catalog: ComponentDto[],
): RuleSeverity {
  const nextSlots: BuildSlots = {
    ...currentSlots,
    [candidate.category]: candidate.id,
  };
  const result = evaluateDemoFixturePreview(nextSlots, catalog);
  let worst: RuleSeverity = 'PASS';
  for (const issue of result.issues) {
    if (!issue.affectedSlots.includes(candidate.category)) continue;
    if (SEVERITY_RANK[issue.severity] > SEVERITY_RANK[worst]) {
      worst = issue.severity;
    }
  }
  return worst;
}

/**
 * Serializes build to Claude PR #6 compatible JSON document (`schemaVersion: 1`, `build.entries[]`, `revision`)
 * preserving PRD v1.1 FR09 `budgetUah` and `manualPrices` (acceptance case (e)).
 */
export function serializeBuildJson(build: PCBuildDto): string {
  const doc = {
    schemaVersion: 1,
    build: {
      id: build.id,
      name: build.name,
      revision: build.revision,
      createdAt: build.createdAt,
      updatedAt: build.updatedAt,
      entries: build.entries,
      budgetUah: build.budgetUah,
      manualPrices: build.manualPrices,
    },
  };
  return JSON.stringify(doc, null, 2);
}

function normalizeCategory(raw: unknown): ComponentCategory | null {
  if (raw === 'RAM') return 'MEMORY'; // backward-compatible import alias
  if (typeof raw === 'string' && (CATEGORY_ORDER as string[]).includes(raw)) {
    return raw as ComponentCategory;
  }
  return null;
}

// Exact Java BuildEntry.maxQuantity() limits (PR #6 core/domain/BuildEntry.java)
const CATEGORY_MAX_QTY: Record<ComponentCategory, number> = {
  CPU: 1,
  MOTHERBOARD: 1,
  PSU: 1,
  CASE: 1,
  COOLER: 1,
  GPU: 4,
  MEMORY: 8,
  STORAGE: 16,
};
const VALID_BUILD_ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;

function parseManualPrices(
  raw: unknown,
  validIds: Set<string>,
  allowUnknownCatalogIds: boolean,
): { ok: true; manualPrices: Record<string, ManualPriceEntry> } | { ok: false; errorUk: string } {
  if (raw === undefined || raw === null) return { ok: true, manualPrices: {} };
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errorUk: 'Некоректний формат поля manualPrices.' };
  }
  const out: Record<string, ManualPriceEntry> = {};
  for (const [compId, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!allowUnknownCatalogIds && !validIds.has(compId)) {
      return { ok: false, errorUk: `Невідомий компонент "${compId}" у manualPrices.` };
    }
    if (!val || typeof val !== 'object' || Array.isArray(val)) {
      return { ok: false, errorUk: `Некоректний запис ручної ціни для "${compId}".` };
    }
    const entry = val as Record<string, unknown>;
    if (
      typeof entry.priceUah !== 'number' ||
      !Number.isFinite(entry.priceUah) ||
      entry.priceUah <= 0 ||
      typeof entry.enteredAt !== 'string' ||
      Number.isNaN(Date.parse(entry.enteredAt))
    ) {
      return { ok: false, errorUk: `Некоректна сума або дата ручної ціни для "${compId}".` };
    }
    out[compId] = { priceUah: Math.round(entry.priceUah), enteredAt: entry.enteredAt };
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
    return { ok: false, errorUk: 'Пошкоджений JSON-файл: не вдалося розпарсити структуру.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, errorUk: 'Некоректний формат збірки: очікується JSON-об’єкт.' };
  }

  const root = parsed as Record<string, unknown>;
  if (root.schemaVersion !== 1) {
    return {
      ok: false,
      errorUk: `Непідтримувана версія схеми "${String(root.schemaVersion ?? 'відсутня')}" (очікується ціле число 1 згідно з Java Contract).`,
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
        compId.trim().length === 0 ||
        (!allowUnknown && !validIds.has(compId)) ||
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
      if (seenIds.has(compId)) {
        return {
          ok: false,
          errorUk: `Дублікат компонента "${compId}" у масиві "entries".`,
        };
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

  const manualRes = parseManualPrices(b.manualPrices, validIds, allowUnknown);
  if (!manualRes.ok) return manualRes;

  let budgetUah: number | null = null;
  if (b.budgetUah !== undefined && b.budgetUah !== null) {
    if (typeof b.budgetUah !== 'number' || !Number.isFinite(b.budgetUah) || b.budgetUah <= 0) {
      return { ok: false, errorUk: 'Некоректне значення бюджету budgetUah.' };
    }
    budgetUah = Math.round(b.budgetUah);
  }

  const name =
    typeof b.name === 'string' && b.name.trim().length > 0
      ? b.name.trim().slice(0, 80)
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

  return {
    ok: true,
    build: {
      schemaVersion: 1,
      id,
      name,
      revision,
      createdAt: typeof b.createdAt === 'string' ? b.createdAt : nowIso,
      updatedAt: nowIso,
      slots: entriesToSlots(cleanEntries),
      entries: cleanEntries,
      budgetUah,
      manualPrices: manualRes.manualPrices,
    },
  };
}

export function formatUah(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return 'Ціна недоступна';
  return `${new Intl.NumberFormat('uk-UA').format(amount)} ₴`;
}

export function formatObservedAt(iso: string | null): string {
  if (!iso) return 'час невідомий';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'час невідомий';
  return new Intl.DateTimeFormat('uk-UA', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
