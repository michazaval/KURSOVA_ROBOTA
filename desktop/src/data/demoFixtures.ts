import type {
  BuildSlots,
  BuildValidationDto,
  ComponentDto,
  DiagnosticIssueDto,
  GlossaryEntry,
  PCBuildDto,
} from '../types/domain';
import { CATEGORY_ORDER } from '../types/domain';

/**
 * EXPLICITLY LABELED DEMO FIXTURES (M1 Design Sprint / Offline Prototype).
 * Authoritative catalog, compatibility engine and real Ukrainian market offers
 * live exclusively in Java Core / API (owned by Claude, Issue #1).
 * Prices below are demo-only reference fixtures, NEVER represented as live shop data.
 */
export const DEMO_FIXTURE_NOTICE_UK =
  'Локальні демо-фікстури (M1): ціни та прев’ю перевірки є демонстраційними до підключення Java API (#1, Claude).';

const FIXTURE_STAMP = '2026-12-01T18:00:00Z';

export const DEMO_CATALOG: ComponentDto[] = [
  // === CPU ===
  {
    id: 'cpu-r7-7800x3d',
    category: 'CPU',
    name: 'AMD Ryzen 7 7800X3D',
    brand: 'AMD',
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
      priceUah: 17490,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
      noteUk: 'Демо-орієнтир до підключення Java Market API',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cpu-r5-7600x',
    category: 'CPU',
    name: 'AMD Ryzen 5 7600X',
    brand: 'AMD',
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
      priceUah: 9290,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
      noteUk: 'Демо-орієнтир до підключення Java Market API',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cpu-r9-9900x',
    category: 'CPU',
    name: 'AMD Ryzen 9 9900X',
    brand: 'AMD',
    tierUk: 'Робоча станція · Zen 5 AM5',
    summaryUk: '12 ядер / 24 потоки, до 5.6 ГГц; потребує підтвердженої версії BIOS на платах 600-ї серії.',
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
      priceUah: 19890,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cpu-i7-14700k',
    category: 'CPU',
    name: 'Intel Core i7-14700K',
    brand: 'Intel',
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
      priceUah: 16990,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === MOTHERBOARD ===
  {
    id: 'mb-b650-tomahawk',
    category: 'MOTHERBOARD',
    name: 'MSI MAG B650 TOMAHAWK WIFI',
    brand: 'MSI',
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
      priceUah: 8990,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'mb-x670e-proart',
    category: 'MOTHERBOARD',
    name: 'ASUS ProArt X670E-CREATOR WIFI',
    brand: 'ASUS',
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
      priceUah: 18490,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'mb-z790-aorus',
    category: 'MOTHERBOARD',
    name: 'GIGABYTE Z790 AORUS ELITE AX',
    brand: 'GIGABYTE',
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
      priceUah: 10890,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === GPU ===
  {
    id: 'gpu-4070s-dual',
    category: 'GPU',
    name: 'ASUS Dual GeForce RTX 4070 SUPER 12GB',
    brand: 'ASUS',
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
      priceUah: 28990,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'gpu-4080s-proart',
    category: 'GPU',
    name: 'ASUS ProArt GeForce RTX 4080 SUPER 16GB',
    brand: 'ASUS',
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
      priceUah: 47990,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'gpu-4090-suprim',
    category: 'GPU',
    name: 'MSI GeForce RTX 4090 SUPRIM X 24GB',
    brand: 'MSI',
    tierUk: 'Флагман 4K / AI · 336 мм',
    summaryUk: '24 ГБ GDDR6X, 3.5 слота, довжина 336 мм, 450 Вт TDP; потребує просторого корпусу та БЖ 850+ Вт.',
    model3d: 'gpu-tri-336',
    specs: {
      vramGb: 24,
      lengthMm: 336,
      slotsWidth: 3.5,
      tdpW: 450,
    },
    offer: {
      priceUah: 86990,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === RAM ===
  {
    id: 'ram-ddr5-32-6000',
    category: 'RAM',
    name: 'G.SKILL Trident Z5 Neo 32GB (2×16GB) DDR5-6000',
    brand: 'G.SKILL',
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
      priceUah: 5190,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ram-ddr5-64-6000',
    category: 'RAM',
    name: 'Corsair Dominator Titanium 64GB (4×16GB) DDR5-6000',
    brand: 'Corsair',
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
      priceUah: 11890,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ram-ddr4-32-3600',
    category: 'RAM',
    name: 'Kingston FURY Renegade 32GB (2×16GB) DDR4-3600',
    brand: 'Kingston',
    tierUk: 'Попереднє покоління · DDR4',
    summaryUk: '2×16 ГБ DDR4-3600 CL16 (несумісна з DDR5-платами — корисно для перевірки правил).',
    model3d: 'ram-2x',
    specs: {
      memoryType: 'DDR4',
      memorySticks: 2,
      capacityGb: 32,
      speedMhz: 3600,
      tdpW: 10,
    },
    offer: {
      priceUah: 3290,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === STORAGE ===
  {
    id: 'ssd-990pro-2tb',
    category: 'STORAGE',
    name: 'Samsung 990 PRO 2TB NVMe M.2',
    brand: 'Samsung',
    tierUk: 'Флагман PCIe 4.0',
    summaryUk: '2 ТБ, читання до 7450 МБ/с, M.2 2280, висока витривалість TBW.',
    model3d: 'nvme-heatsink',
    specs: {
      capacityGb: 2000,
      readSpeedMb: 7450,
      tdpW: 8,
    },
    offer: {
      priceUah: 7490,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ssd-kc3000-1tb',
    category: 'STORAGE',
    name: 'Kingston KC3000 1TB NVMe M.2',
    brand: 'Kingston',
    tierUk: 'Швидкий базовий · 1 ТБ',
    summaryUk: '1 ТБ PCIe 4.0, читання до 7000 МБ/с, низькопрофільний графеновий тепловідвід.',
    model3d: 'nvme-bare',
    specs: {
      capacityGb: 1000,
      readSpeedMb: 7000,
      tdpW: 6,
    },
    offer: {
      priceUah: 3890,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'ssd-sn850x-4tb',
    category: 'STORAGE',
    name: 'WD_BLACK SN850X 4TB Heatsink NVMe',
    brand: 'Western Digital',
    tierUk: 'Медіа / 3D архів · 4 ТБ',
    summaryUk: '4 ТБ PCIe 4.0 із масивним алюмінієвим радіатором, до 7300 МБ/с.',
    model3d: 'nvme-heatsink',
    specs: {
      capacityGb: 4000,
      readSpeedMb: 7300,
      tdpW: 9,
    },
    offer: {
      priceUah: 13990,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === PSU ===
  {
    id: 'psu-rm850x',
    category: 'PSU',
    name: 'Corsair RM850x ATX 3.1 (850W)',
    brand: 'Corsair',
    tierUk: '80+ Gold · Повністю модульний',
    summaryUk: '850 Вт, нативний кабель 12V-2x6, напівпасивний режим Zero RPM.',
    model3d: 'psu-modular',
    specs: {
      wattageW: 850,
      efficiency: '80+ Gold',
      atx31: true,
    },
    offer: {
      priceUah: 6590,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'psu-hx1000i',
    category: 'PSU',
    name: 'Corsair HX1000i ATX 3.1 (1000W)',
    brand: 'Corsair',
    tierUk: '80+ Platinum · Флагманський запас',
    summaryUk: '1000 Вт, цифровий контроль напруги, 12V-2x6 для систем із RTX 4090.',
    model3d: 'psu-modular',
    specs: {
      wattageW: 1000,
      efficiency: '80+ Platinum',
      atx31: true,
    },
    offer: {
      priceUah: 10490,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'psu-650-bronze',
    category: 'PSU',
    name: 'be quiet! System Power 10 (650W)',
    brand: 'be quiet!',
    tierUk: '80+ Bronze · Базовий',
    summaryUk: '650 Вт, підходить для систем середнього класу (недостатньо для 450 Вт флагманів).',
    model3d: 'psu-modular',
    specs: {
      wattageW: 650,
      efficiency: '80+ Bronze',
      atx31: false,
    },
    offer: {
      priceUah: 2990,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === CASE ===
  {
    id: 'case-north-mesh',
    category: 'CASE',
    name: 'Fractal Design North Charcoal TG',
    brand: 'Fractal Design',
    tierUk: 'Архітектурний Mid-Tower · ATX',
    summaryUk: 'Продувний фасад із рейками, загартоване скло, GPU до 355 мм, кулер до 170 мм.',
    model3d: 'case-mesh-atx',
    specs: {
      formFactor: 'ATX',
      maxGpuLengthMm: 355,
      maxCoolerHeightMm: 170,
    },
    offer: {
      priceUah: 6890,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'case-o11-panoramic',
    category: 'CASE',
    name: 'Lian Li O11 Vision Panoramic',
    brand: 'Lian Li',
    tierUk: 'Панорамна вітрина · Dual Glass',
    summaryUk: 'Подвійне безрамкове скло, простір під GPU до 410 мм та 360 мм радіатор.',
    model3d: 'case-panoramic',
    specs: {
      formFactor: 'ATX',
      maxGpuLengthMm: 410,
      maxCoolerHeightMm: 174,
    },
    offer: {
      priceUah: 7690,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'case-compact-315',
    category: 'CASE',
    name: 'NZXT H5 Compact Studio',
    brand: 'NZXT',
    tierUk: 'Компактний ATX · Ліміт GPU 315 мм',
    summaryUk: 'Стриманий компактний ATX; максимальна довжина GPU 315 мм, висота кулера 165 мм.',
    model3d: 'case-compact-atx',
    specs: {
      formFactor: 'ATX',
      maxGpuLengthMm: 315,
      maxCoolerHeightMm: 165,
    },
    offer: {
      priceUah: 4290,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },

  // === COOLER ===
  {
    id: 'cool-aio-360',
    category: 'COOLER',
    name: 'ARCTIC Liquid Freezer III 360 Black',
    brand: 'ARCTIC',
    tierUk: 'СВО 360 мм · Максимальне відведення',
    summaryUk: '360 мм радіатор, 3×120 мм вентилятори, обплетені шланги, тиха помпа.',
    model3d: 'cooler-aio-360',
    specs: {
      coolerType: 'AIO_360',
      coolerHeightMm: 68,
      tdpW: 18,
    },
    offer: {
      priceUah: 4890,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cool-nh-d15',
    category: 'COOLER',
    name: 'Noctua NH-D15 chromax.black',
    brand: 'Noctua',
    tierUk: 'Двосекційна башта · 165 мм',
    summaryUk: '6 мідних теплових трубок, два 140/120 мм ротори, висота 165 мм, еталонна тиша.',
    model3d: 'cooler-air-dual',
    specs: {
      coolerType: 'AIR',
      coolerHeightMm: 165,
      tdpW: 6,
    },
    offer: {
      priceUah: 5190,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
  {
    id: 'cool-tower-172',
    category: 'COOLER',
    name: 'DeepCool ASSASSIN IV Studio',
    brand: 'DeepCool',
    tierUk: 'Висока башта · 172 мм',
    summaryUk: 'Монолітний чорний куб-радіатор висотою 172 мм — потребує корпусу з запасом >172 мм.',
    model3d: 'cooler-air-dual',
    specs: {
      coolerType: 'AIR',
      coolerHeightMm: 172,
      tdpW: 8,
    },
    offer: {
      priceUah: 4490,
      seller: 'DEMO FIXTURE',
      productUrl: null,
      inStock: null,
      observedAt: FIXTURE_STAMP,
      freshness: 'DEMO_FIXTURE',
    },
    dataSource: 'DEMO_FIXTURE',
  },
];

export const DEFAULT_DEMO_BUILD: PCBuildDto = {
  schemaVersion: '1.0',
  id: 'build-forge-studio-01',
  name: 'FORGE Studio Reference AM5',
  updatedAt: FIXTURE_STAMP,
  slots: {
    CPU: 'cpu-r7-7800x3d',
    MOTHERBOARD: 'mb-x670e-proart',
    GPU: 'gpu-4080s-proart',
    RAM: 'ram-ddr5-64-6000',
    STORAGE: 'ssd-990pro-2tb',
    PSU: 'psu-rm850x',
    CASE: 'case-north-mesh',
    COOLER: 'cool-aio-360',
  },
};

export interface BeginnerPreset {
  id: string;
  titleUk: string;
  subtitleUk: string;
  budgetRangeUk: string;
  explanationUk: string;
  slots: BuildSlots;
}

export const BEGINNER_PRESETS: BeginnerPreset[] = [
  {
    id: 'preset-balanced-1440p',
    titleUk: 'Оптимальний 1440p + Навчання',
    subtitleUk: 'Тиха збалансована платформа AM5 без зайвих витрат',
    budgetRangeUk: '~68 000 ₴ (демо-орієнтир)',
    explanationUk:
      'Ryzen 5 7600X + RTX 4070 SUPER забезпечують високий FPS у 1440p та запас на апгрейд платформи AM5. Баштовий кулер NH-D15 працює тихо й не потребує обслуговування.',
    slots: {
      CPU: 'cpu-r5-7600x',
      MOTHERBOARD: 'mb-b650-tomahawk',
      GPU: 'gpu-4070s-dual',
      RAM: 'ram-ddr5-32-6000',
      STORAGE: 'ssd-kc3000-1tb',
      PSU: 'psu-rm850x',
      CASE: 'case-north-mesh',
      COOLER: 'cool-nh-d15',
    },
  },
  {
    id: 'preset-creator-studio',
    titleUk: '3D-графіка, Монтаж та 4K',
    subtitleUk: 'ProArt AM5 + 64 ГБ DDR5 + 360 мм AIO',
    budgetRangeUk: '~118 000 ₴ (демо-орієнтир)',
    explanationUk:
      '64 ГБ DDR5 у чотирьох модулях та 16 ГБ VRAM у RTX 4080 SUPER комфортні для Blender, Unreal/Three.js і монтажу 4K. 360 мм СВО стабільно тримає низькі температури під тривалим рендером.',
    slots: {
      CPU: 'cpu-r7-7800x3d',
      MOTHERBOARD: 'mb-x670e-proart',
      GPU: 'gpu-4080s-proart',
      RAM: 'ram-ddr5-64-6000',
      STORAGE: 'ssd-990pro-2tb',
      PSU: 'psu-rm850x',
      CASE: 'case-north-mesh',
      COOLER: 'cool-aio-360',
    },
  },
  {
    id: 'preset-flagship-panoramic',
    titleUk: 'Флагманська вітрина 4K / AI',
    subtitleUk: 'Панорамний корпус + RTX 4090 + 1000 Вт Platinum',
    budgetRangeUk: '~163 000 ₴ (демо-орієнтир)',
    explanationUk:
      'Панорамний корпус O11 Vision має запас 410 мм під 336-мм флагман RTX 4090, а блок живлення 1000 Вт ATX 3.1 покриває пікові навантаження із безпечним запасом.',
    slots: {
      CPU: 'cpu-r7-7800x3d',
      MOTHERBOARD: 'mb-x670e-proart',
      GPU: 'gpu-4090-suprim',
      RAM: 'ram-ddr5-64-6000',
      STORAGE: 'ssd-sn850x-4tb',
      PSU: 'psu-hx1000i',
      CASE: 'case-o11-panoramic',
      COOLER: 'cool-aio-360',
    },
  },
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
    term: 'Габарити GPU та висота кулера (мм)',
    shortUk: 'Фізичні обмеження внутрішнього простору корпусу.',
    detailUk:
      'Якщо довжина відеокарти (наприклад, 336 мм) перевищує ліміт корпусу (315 мм), карта не поміститься або впреться у фронтальні вентилятори.',
  },
  {
    term: 'Статус UNKNOWN (BIOS / Дані)',
    shortUk: 'Відсутність підтверджених даних не дорівнює сумісності.',
    detailUk:
      'За стандартом FORGE (FR05), якщо версія BIOS плати для нового покоління процесора не підтверджена у каталозі, система чесно показує UNKNOWN замість хибного PASS.',
  },
];

export function getComponentById(
  catalog: ComponentDto[],
  id: string | null | undefined,
): ComponentDto | null {
  if (!id) return null;
  return catalog.find((item) => item.id === id) ?? null;
}

/**
 * UI-ONLY DEMO FIXTURE PREVIEW EVALUATOR.
 * Clearly tagged `authority: 'DEMO_FIXTURE_PREVIEW'`.
 * Replaced 100% by `POST /api/v1/builds/validate` when Claude's Java API (#1) is running.
 */
export function evaluateDemoFixturePreview(
  slots: BuildSlots,
  catalog: ComponentDto[],
): BuildValidationDto {
  const cpu = getComponentById(catalog, slots.CPU);
  const mobo = getComponentById(catalog, slots.MOTHERBOARD);
  const gpu = getComponentById(catalog, slots.GPU);
  const ram = getComponentById(catalog, slots.RAM);
  const storage = getComponentById(catalog, slots.STORAGE);
  const psu = getComponentById(catalog, slots.PSU);
  const pcCase = getComponentById(catalog, slots.CASE);
  const cooler = getComponentById(catalog, slots.COOLER);

  const selected = [cpu, mobo, gpu, ram, storage, psu, pcCase, cooler].filter(
    (c): c is ComponentDto => c !== null,
  );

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
    (cpu?.specs.tdpW ?? 0) +
    (gpu?.specs.tdpW ?? 0) +
    (ram?.specs.tdpW ?? 0) +
    (storage?.specs.tdpW ?? 0) +
    (cooler?.specs.tdpW ?? 0);
  const recommendedPsuW = Math.ceil((estimatedPowerW * 1.35) / 50) * 50;

  const issues: DiagnosticIssueDto[] = [];

  // 1. CPU <-> Motherboard Socket
  if (cpu && mobo) {
    if (cpu.specs.socket && mobo.specs.socket && cpu.specs.socket !== mobo.specs.socket) {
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

      // BIOS verification check -> UNKNOWN when unverified (FR05 acceptance example)
      if (
        cpu.specs.cpuGeneration &&
        mobo.specs.biosVerifiedFor &&
        !mobo.specs.biosVerifiedFor.includes(cpu.specs.cpuGeneration)
      ) {
        issues.push({
          ruleId: 'PREVIEW_BIOS_VERSION',
          severity: 'UNKNOWN',
          affectedSlots: ['CPU', 'MOTHERBOARD'],
          titleUk: `Непідтверджена версія BIOS для ${cpu.specs.cpuGeneration}`,
          explanationUk: `У каталозі не підтверджено заводську версію BIOS плати ${mobo.name} для ${cpu.name}. Може знадобитись оновлення через BIOS Flashback.`,
          recommendationUk: 'Перевірте версію BIOS у специфікації виробника (статус не вважається PASS).',
          source: 'DEMO_FIXTURE_PREVIEW',
        });
      }
    }
  }

  // 2. RAM <-> Motherboard memory type
  if (ram && mobo) {
    if (ram.specs.memoryType !== mobo.specs.memoryType) {
      issues.push({
        ruleId: 'PREVIEW_RAM_TYPE',
        severity: 'CONFLICT',
        affectedSlots: ['RAM', 'MOTHERBOARD'],
        titleUk: `Несумісний стандарт пам’яті: ${ram.specs.memoryType} на платі ${mobo.specs.memoryType}`,
        explanationUk: `Модулі ${ram.name} (${ram.specs.memoryType}) фізично не підходять у слоти ${mobo.specs.memoryType}.`,
        recommendationUk: `Оберіть комплект ${mobo.specs.memoryType}.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    } else {
      issues.push({
        ruleId: 'PREVIEW_RAM_TYPE',
        severity: 'PASS',
        affectedSlots: ['RAM', 'MOTHERBOARD'],
        titleUk: `Пам’ять ${ram.specs.memoryType} сумісна`,
        explanationUk: `${ram.specs.capacityGb} ГБ (${ram.specs.memorySticks}×) коректно підтримується платою.`,
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    }
  }

  // 3. GPU Length <-> Case Clearance
  if (gpu && pcCase) {
    const gpuLen = gpu.specs.lengthMm;
    const maxLen = pcCase.specs.maxGpuLengthMm;
    if (gpuLen && maxLen) {
      if (gpuLen > maxLen) {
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
  }

  // 4. Cooler Height <-> Case Clearance
  if (cooler && pcCase && cooler.specs.coolerType === 'AIR') {
    const h = cooler.specs.coolerHeightMm;
    const maxH = pcCase.specs.maxCoolerHeightMm;
    if (h && maxH && h > maxH) {
      issues.push({
        ruleId: 'PREVIEW_COOLER_CLEARANCE',
        severity: 'CONFLICT',
        affectedSlots: ['COOLER', 'CASE'],
        titleUk: `Кулер (${h} мм) вищий за ліміт корпусу (${maxH} мм)`,
        explanationUk: `Бокова скляна панель корпусу ${pcCase.name} не закриється з баштою ${cooler.name}.`,
        recommendationUk: 'Оберіть 360 мм AIO, кулер до 165 мм або ширший корпус.',
        source: 'DEMO_FIXTURE_PREVIEW',
      });
    }
  }

  // 5. PSU Headroom
  if (psu) {
    const watt = psu.specs.wattageW ?? 0;
    if (watt < estimatedPowerW) {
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

  // Overall severity precedence: CONFLICT > UNKNOWN > WARNING > PASS > NA
  let overallStatus: BuildValidationDto['overallStatus'] = 'NA';
  if (issues.some((i) => i.severity === 'CONFLICT')) {
    overallStatus = 'CONFLICT';
  } else if (issues.some((i) => i.severity === 'UNKNOWN')) {
    overallStatus = 'UNKNOWN';
  } else if (issues.some((i) => i.severity === 'WARNING')) {
    overallStatus = 'WARNING';
  } else if (issues.length > 0) {
    overallStatus = 'PASS';
  }

  return {
    overallStatus,
    estimatedPowerW,
    recommendedPsuW,
    totalPriceUah,
    missingPriceCount,
    issues,
    authority: 'DEMO_FIXTURE_PREVIEW',
    evaluatedAt: new Date().toISOString(),
  };
}

export function serializeBuildJson(build: PCBuildDto): string {
  return JSON.stringify(build, null, 2);
}

export function parseBuildJson(
  raw: string,
  catalog: ComponentDto[],
): { ok: true; build: PCBuildDto } | { ok: false; errorUk: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, errorUk: 'Пошкоджений JSON-файл: не вдалося розпарсити структуру.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, errorUk: 'Некоректний формат збірки: очікується JSON-об’єкт.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== '1.0') {
    return {
      ok: false,
      errorUk: `Непідтримувана версія схеми "${String(obj.schemaVersion ?? 'відсутня')}" (очікується "1.0").`,
    };
  }

  if (!obj.slots || typeof obj.slots !== 'object') {
    return { ok: false, errorUk: 'У файлі відсутній блок "slots" із комплектуючими.' };
  }

  const rawSlots = obj.slots as Record<string, unknown>;
  const validIds = new Set(catalog.map((c) => c.id));
  const cleanSlots = {} as BuildSlots;

  for (const cat of CATEGORY_ORDER) {
    const val = rawSlots[cat];
    if (val === null || val === undefined) {
      cleanSlots[cat] = null;
    } else if (typeof val === 'string' && validIds.has(val)) {
      const comp = catalog.find((c) => c.id === val);
      if (comp && comp.category === cat) {
        cleanSlots[cat] = val;
      } else {
        return {
          ok: false,
          errorUk: `Компонент "${val}" не належить до категорії ${cat}.`,
        };
      }
    } else {
      return {
        ok: false,
        errorUk: `Невідомий ідентифікатор компонента "${String(val)}" у слоті ${cat}.`,
      };
    }
  }

  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 80)
      : 'Імпортована збірка FORGE';
  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 64)
      : `build-import-${Date.now()}`;

  return {
    ok: true,
    build: {
      schemaVersion: '1.0',
      id,
      name,
      updatedAt: new Date().toISOString(),
      slots: cleanSlots,
    },
  };
}

export function isCandidateCompatibleInPreview(
  candidate: ComponentDto,
  currentSlots: BuildSlots,
  catalog: ComponentDto[],
): boolean {
  const nextSlots: BuildSlots = {
    ...currentSlots,
    [candidate.category]: candidate.id,
  };
  const result = evaluateDemoFixturePreview(nextSlots, catalog);
  return !result.issues.some(
    (issue) =>
      issue.severity === 'CONFLICT' && issue.affectedSlots.includes(candidate.category),
  );
}

export function formatUah(amount: number | null): string {
  if (amount === null) return 'Ціна недоступна';
  return `${new Intl.NumberFormat('uk-UA').format(amount)} ₴`;
}
