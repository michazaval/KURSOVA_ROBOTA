import { parseJavaComponentToDto } from '../data/apiClient';
import {
  isPriceOlderThan30Days,
  mergeLocalPriceRecords,
  parsePriceCsv,
  selectBestLocalPrice,
} from '../data/localPrices';
import type { ComponentDto, LocalPriceRecord } from '../types/domain';

/**
 * Test-only fixtures aligned 1-to-1 with Claude PR #6 (`data/samples/catalog.sample.json` &
 * `docs/api/openapi.json`). NEVER imported by runtime production code (PRD v1.2 / Issue #2).
 */

export const RAW_JAVA_CATALOG_ITEMS: Array<Record<string, unknown>> = [
  {
    id: 'cpu-ryzen-7-7800x3d',
    category: 'CPU',
    name: 'AMD Ryzen 7 7800X3D',
    manufacturer: 'AMD',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-7-7800x3d.html',
    socket: 'AM5',
    cores: 8,
    threads: 16,
    boostClockGhz: 5.0,
    tdpW: 120,
    memoryTypes: ['DDR5'],
    integratedGraphics: true,
  },
  {
    id: 'cpu-ryzen-9-7950x',
    category: 'CPU',
    name: 'AMD Ryzen 9 7950X',
    manufacturer: 'AMD',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/7000-series/amd-ryzen-9-7950x.html',
    socket: 'AM5',
    cores: 16,
    threads: 32,
    boostClockGhz: 5.7,
    tdpW: 170,
    memoryTypes: ['DDR5'],
    integratedGraphics: true,
  },
  {
    id: 'cpu-ryzen-5-5600',
    category: 'CPU',
    name: 'AMD Ryzen 5 5600',
    manufacturer: 'AMD',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.amd.com/en/products/processors/desktops/ryzen/5000-series/amd-ryzen-5-5600.html',
    socket: 'AM4',
    cores: 6,
    threads: 12,
    boostClockGhz: 4.4,
    tdpW: 65,
    memoryTypes: ['DDR4'],
    integratedGraphics: false,
  },
  {
    id: 'cpu-intel-i7-14700k',
    category: 'CPU',
    name: 'Intel Core i7-14700K',
    manufacturer: 'Intel',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.intel.com/content/www/us/en/products/sku/236783.html',
    socket: 'LGA1700',
    cores: 20,
    threads: 28,
    boostClockGhz: 5.6,
    tdpW: 253,
    memoryTypes: ['DDR4', 'DDR5'],
    integratedGraphics: true,
  },
  {
    id: 'mb-asus-b650e-f',
    category: 'MOTHERBOARD',
    name: 'ASUS ROG STRIX B650E-F GAMING WIFI',
    manufacturer: 'ASUS',
    verification: 'VERIFIED',
    sourceUrl: 'https://rog.asus.com/motherboards/rog-strix/rog-strix-b650e-f-gaming-wifi-model/',
    socket: 'AM5',
    chipset: 'B650E',
    formFactor: 'ATX',
    memoryType: 'DDR5',
    memorySlots: 4,
    maxMemoryGb: 192,
    m2Slots: 3,
    sataPorts: 4,
    supportedCpuIds: ['cpu-ryzen-7-7800x3d', 'cpu-ryzen-9-7950x'],
  },
  {
    id: 'mb-msi-z790-tomahawk',
    category: 'MOTHERBOARD',
    name: 'MSI MAG Z790 TOMAHAWK WIFI',
    manufacturer: 'MSI',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.msi.com/Motherboard/MAG-Z790-TOMAHAWK-WIFI',
    socket: 'LGA1700',
    chipset: 'Z790',
    formFactor: 'ATX',
    memoryType: 'DDR5',
    memorySlots: 4,
    maxMemoryGb: 192,
    m2Slots: 4,
    sataPorts: 7,
    supportedCpuIds: ['cpu-intel-i7-14700k'],
  },
  {
    id: 'ram-gskill-32-ddr5',
    category: 'MEMORY',
    name: 'G.Skill Trident Z5 Neo 32GB (2x16GB) DDR5-6000',
    manufacturer: 'G.Skill',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.gskill.com/product/165/393/1661410171/F5-6000J3038F16GX2-TZ5N',
    memoryType: 'DDR5',
    modules: 2,
    capacityPerModuleGb: 16,
    speedMts: 6000,
  },
  {
    id: 'ram-corsair-64-ddr5',
    category: 'MEMORY',
    name: 'Corsair Dominator Titanium 64GB (2x32GB) DDR5-6000',
    manufacturer: 'Corsair',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.corsair.com/us/en/p/memory/cmp64gx5m2b6000z30',
    memoryType: 'DDR5',
    modules: 2,
    capacityPerModuleGb: 32,
    speedMts: 6000,
  },
  {
    id: 'ram-kingston-32-ddr4',
    category: 'MEMORY',
    name: 'Kingston Fury Beast 32GB (2x16GB) DDR4-3600',
    manufacturer: 'Kingston',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.kingston.com/en/memory/gaming/kingston-fury-beast-ddr4-memory',
    memoryType: 'DDR4',
    modules: 2,
    capacityPerModuleGb: 16,
    speedMts: 3600,
  },
  {
    id: 'gpu-rtx-4070-super',
    category: 'GPU',
    name: 'NVIDIA GeForce RTX 4070 SUPER FE',
    manufacturer: 'NVIDIA',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4070-family/',
    gpuChip: 'AD104',
    vramGb: 12,
    lengthMm: 244,
    boardPowerW: 220,
    powerConnectors: { PCIE_12V_2X6: 1 },
  },
  {
    id: 'gpu-rtx-4090-strix',
    category: 'GPU',
    name: 'ASUS ROG Strix GeForce RTX 4090 OC',
    manufacturer: 'ASUS',
    verification: 'VERIFIED',
    sourceUrl: 'https://rog.asus.com/graphics-cards/rog-strix/rog-strix-rtx4090-o24g-gaming-model/',
    gpuChip: 'AD102',
    vramGb: 24,
    lengthMm: 358,
    boardPowerW: 450,
    powerConnectors: { PCIE_12V_2X6: 1 },
  },
  {
    id: 'ssd-samsung-990-pro-2tb',
    category: 'STORAGE',
    name: 'Samsung 990 PRO 2TB NVMe M.2',
    manufacturer: 'Samsung',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.samsung.com/us/computing/memory-storage/solid-state-drives/990-pro-2tb/',
    storageInterface: 'NVME_M2',
    capacityGb: 2000,
  },
  {
    id: 'hdd-wd-blue-4tb',
    category: 'STORAGE',
    name: 'WD Blue 4TB SATA 3.5"',
    manufacturer: 'Western Digital',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.westerndigital.com/products/internal-drives/wd-blue-desktop-sata-hdd',
    storageInterface: 'SATA_35',
    capacityGb: 4000,
  },
  {
    id: 'psu-seasonic-650',
    category: 'PSU',
    name: 'Seasonic Focus GX-650',
    manufacturer: 'Seasonic',
    verification: 'VERIFIED',
    sourceUrl: 'https://seasonic.com/focus-gx',
    wattage: 650,
    efficiency: '80+ Gold',
    formFactor: 'ATX',
    connectors: { ATX_24PIN: 1, EPS_8PIN: 2, PCIE_8PIN: 2 },
  },
  {
    id: 'psu-seasonic-1000-atx31',
    category: 'PSU',
    name: 'Seasonic Vertex GX-1000 ATX 3.1',
    manufacturer: 'Seasonic',
    verification: 'VERIFIED',
    sourceUrl: 'https://seasonic.com/vertex-gx',
    wattage: 1000,
    efficiency: '80+ Gold',
    formFactor: 'ATX',
    connectors: { ATX_24PIN: 1, EPS_8PIN: 2, PCIE_8PIN: 3, PCIE_12V_2X6: 1 },
  },
  {
    id: 'case-fractal-north',
    category: 'CASE',
    name: 'Fractal Design North Charcoal',
    manufacturer: 'Fractal Design',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.fractal-design.com/products/cases/north/north/',
    motherboardFormFactors: ['ATX', 'MICRO_ATX', 'MINI_ITX'],
    psuFormFactors: ['ATX'],
    maxGpuLengthMm: 340,
    maxCoolerHeightMm: 170,
    radiatorSizesMm: [240, 280],
  },
  {
    id: 'case-lianli-o11-evo',
    category: 'CASE',
    name: 'Lian Li O11 Dynamic EVO RGB',
    manufacturer: 'Lian Li',
    verification: 'VERIFIED',
    sourceUrl: 'https://lian-li.com/product/o11d-evo-rgb/',
    motherboardFormFactors: ['E_ATX', 'ATX', 'MICRO_ATX', 'MINI_ITX'],
    psuFormFactors: ['ATX'],
    maxGpuLengthMm: 420,
    maxCoolerHeightMm: 167,
    radiatorSizesMm: [240, 280, 360],
  },
  {
    id: 'cooler-noctua-d15',
    category: 'COOLER',
    name: 'Noctua NH-D15 chromax.black',
    manufacturer: 'Noctua',
    verification: 'VERIFIED',
    sourceUrl: 'https://noctua.at/en/nh-d15-chromax-black',
    coolerType: 'AIR',
    sockets: ['AM5', 'AM4', 'LGA1700'],
    heightMm: 165,
  },
  {
    id: 'cooler-arctic-lf3-360',
    category: 'COOLER',
    name: 'ARCTIC Liquid Freezer III 360',
    manufacturer: 'ARCTIC',
    verification: 'VERIFIED',
    sourceUrl: 'https://www.arctic.de/en/Liquid-Freezer-III-360/',
    coolerType: 'AIO',
    sockets: ['AM5', 'AM4', 'LGA1700'],
    radiatorSizeMm: 360,
  },
];

export const TEST_CATALOG: ComponentDto[] = RAW_JAVA_CATALOG_ITEMS.map((raw) => {
  const dto = parseJavaComponentToDto(raw);
  if (!dto) throw new Error(`Invalid test fixture: ${String(raw.id)}`);
  return dto;
});

interface MockBuildRecord {
  id: string;
  name: string;
  revision: number;
  entries: Array<{ componentId: string; category: string; quantity: number }>;
  manualPrices: Record<string, { priceUah: number; enteredAt: string }>;
}

/**
 * In-memory simulator of Claude PR #6 Java `desktop-api` over `window.forgeBridge.localApiRequest`.
 */
export function createMockJavaBridge(options?: {
  available?: boolean;
  guidesAvailable?: boolean;
  catalogItems?: Array<Record<string, unknown>>;
}) {
  let available = options?.available ?? true;
  let guidesAvailable = options?.guidesAvailable ?? true;
  const items: Array<Record<string, unknown>> = (
    options?.catalogItems ?? RAW_JAVA_CATALOG_ITEMS
  ).map((i) => ({ ...i }));
  const byId = new Map<string, Record<string, unknown>>(items.map((i) => [String(i.id), i]));
  const builds = new Map<string, MockBuildRecord>();
  let nextBuildId = 1;
  let storedPrices: LocalPriceRecord[] = [];

  const ID_RE = /^[a-z0-9][a-z0-9-]{1,63}$/;
  const VALID_CATS = new Set(['CPU', 'MOTHERBOARD', 'MEMORY', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER']);

  const validateRawComponent = (
    raw: Record<string, unknown>,
  ): { ok: true; item: Record<string, unknown> } | { ok: false; detail: string } => {
    const id = typeof raw.id === 'string' ? raw.id : '';
    if (!ID_RE.test(id)) {
      return { ok: false, detail: `id must match ^[a-z0-9][a-z0-9-]{1,63}$: ${id}` };
    }
    const cat = typeof raw.category === 'string' ? raw.category : '';
    if (!VALID_CATS.has(cat)) {
      return { ok: false, detail: `Unsupported category: ${cat}` };
    }
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name) return { ok: false, detail: 'name is required' };
    const manufacturer = typeof raw.manufacturer === 'string' ? raw.manufacturer.trim() : '';
    if (!manufacturer) return { ok: false, detail: 'manufacturer is required' };
    const verification = raw.verification === 'VERIFIED' ? 'VERIFIED' : 'UNVERIFIED';
    const sourceUrl = typeof raw.sourceUrl === 'string' ? raw.sourceUrl.trim() : '';
    if (sourceUrl) {
      try {
        const u = new URL(sourceUrl);
        if (u.protocol !== 'https:' || u.username || u.password) {
          return { ok: false, detail: 'sourceUrl must be an absolute https URL without credentials' };
        }
      } catch {
        return { ok: false, detail: 'sourceUrl is not a valid URL' };
      }
    }
    if (verification === 'VERIFIED' && !sourceUrl) {
      return { ok: false, detail: `VERIFIED component ${id} requires sourceUrl` };
    }
    if (cat === 'CPU') {
      const cores = typeof raw.cores === 'number' ? raw.cores : undefined;
      const threads = typeof raw.threads === 'number' ? raw.threads : undefined;
      if (cores !== undefined && (cores <= 0 || cores > 256 || !Number.isInteger(cores))) {
        return { ok: false, detail: `cores must be in 1..256: ${cores}` };
      }
      if (cores !== undefined && threads !== undefined && threads < cores) {
        return { ok: false, detail: 'threads must be >= cores' };
      }
      const tdpW = typeof raw.tdpW === 'number' ? raw.tdpW : undefined;
      if (tdpW !== undefined && (tdpW <= 0 || tdpW > 1000 || !Number.isInteger(tdpW))) {
        return { ok: false, detail: `tdpW must be in 1..1000: ${tdpW}` };
      }
    }
    if (cat === 'COOLER' && raw.coolerType === 'AIR' && raw.radiatorSizeMm !== undefined) {
      return { ok: false, detail: 'AIR cooler cannot declare radiatorSizeMm' };
    }
    return { ok: true, item: { ...raw, id, category: cat, name, manufacturer, verification } };
  };

  const mockGuides = [
    {
      id: 'beginner-first-build',
      title: 'Перша збірка ПК: крок за кроком',
      summary: 'Послідовний вибір усіх 8 категорій комплектуючих із перевіркою сумісності.',
      audience: 'BEGINNER',
      steps: [
        {
          id: 'goal',
          title: 'Визначте мету й бюджет',
          category: null,
          why: 'Мета визначає пріоритет бюджету між CPU і відеокартою.',
          whatToCheck: ['Оберіть сценарій: ігри, робота чи збалансований.', 'Вкажіть бюджет опціонально.'],
          ruleIds: [],
          glossaryIds: ['socket'],
        },
        {
          id: 'cpu',
          title: 'Процесор',
          category: 'CPU',
          why: 'Процесор визначає платформу: його сокет диктує, яка материнська плата підійде.',
          whatToCheck: ['Запамʼятайте сокет процесора.', 'Перевірте кількість ядер і TDP.'],
          ruleIds: ['socket'],
          glossaryIds: ['socket', 'tdp'],
        },
        {
          id: 'motherboard',
          title: 'Материнська плата',
          category: 'MOTHERBOARD',
          why: 'Плата поєднує всі вузли й повинна збігатися з CPU за сокетом.',
          whatToCheck: ['Сокет плати дорівнює сокету процесора.', 'Перевірте тип памʼяті DDR4/DDR5.'],
          ruleIds: ['socket', 'memory'],
          glossaryIds: ['socket', 'bios'],
        },
        {
          id: 'memory',
          title: 'Оперативна памʼять',
          category: 'MEMORY',
          why: 'Покоління DDR має збігатися з материнською платою.',
          whatToCheck: ['DDR4 або DDR5.', 'Кількість модулів не перевищує слоти плати.'],
          ruleIds: ['memory'],
          glossaryIds: ['ddr'],
        },
        {
          id: 'gpu',
          title: 'Відеокарта',
          category: 'GPU',
          why: 'Відеокарта визначає продуктивність у 3D та іграх і повинна вміститися в корпус.',
          whatToCheck: ['Довжина карти у мм.', 'Споживання енергії у Вт.'],
          ruleIds: ['gpu-clearance'],
          glossaryIds: ['tdp'],
        },
        {
          id: 'storage',
          title: 'Накопичувач',
          category: 'STORAGE',
          why: 'NVMe M.2 забезпечує швидкий запуск системи й програм.',
          whatToCheck: ['Інтерфейс M.2 або SATA.', 'Обсяг у ГБ.'],
          ruleIds: [],
          glossaryIds: ['nvme'],
        },
        {
          id: 'case',
          title: 'Корпус',
          category: 'CASE',
          why: 'Корпус задає фізичні обмеження для плати, GPU та кулера.',
          whatToCheck: ['Запас довжини під відеокарту.', 'Підтримка форм-фактора плати.'],
          ruleIds: ['gpu-clearance'],
          glossaryIds: ['form-factor'],
        },
        {
          id: 'cooler',
          title: 'Охолодження процесора',
          category: 'COOLER',
          why: 'Відводить тепло від процесора й має підходити до сокета та корпусу.',
          whatToCheck: ['Підтримка сокета.', 'Висота кулера або розмір радіатора.'],
          ruleIds: [],
          glossaryIds: ['tdp'],
        },
        {
          id: 'psu',
          title: 'Блок живлення',
          category: 'PSU',
          why: 'Забезпечує стабільне живлення із запасом потужності.',
          whatToCheck: ['Потужність у Вт із запасом.', 'Наявні розʼєми живлення GPU.'],
          ruleIds: ['power'],
          glossaryIds: ['tdp'],
        },
        {
          id: 'review',
          title: 'Перевірка й збереження',
          category: null,
          why: 'Переконайтесь, що Java Core не має конфліктів, і збережіть збірку у JSON.',
          whatToCheck: ['Перевірте вердикт сумісності.', 'Збережіть файл JSON для повторного відкриття.'],
          ruleIds: ['socket', 'power'],
          glossaryIds: ['bios'],
        },
      ],
    },
    {
      id: 'expert-compatibility-checklist',
      title: 'Чекліст перевірки сумісності',
      summary: 'Швидка перевірка вузьких місць сумісності для досвідчених користувачів.',
      audience: 'EXPERT',
      steps: [
        {
          id: 'sockets-bios',
          title: 'Сокет і BIOS',
          category: null,
          why: 'Навіть при однаковому сокеті BIOS може не підтверджувати новий CPU.',
          whatToCheck: ['Перевірте статус правила bios.'],
          ruleIds: ['socket'],
          glossaryIds: ['socket', 'bios'],
        },
      ],
    },
  ];

  const mockGlossary = [
    {
      id: 'bios',
      term: 'BIOS / UEFI',
      shortText: 'Мікропрограма материнської плати, що запускає компʼютер.',
      detail: 'Нові процесори можуть вимагати оновлення BIOS; без даних FORGE показує Невідомо.',
      aliases: ['UEFI', 'прошивка'],
      related: ['socket'],
    },
    {
      id: 'ddr',
      term: 'DDR4 / DDR5',
      shortText: 'Покоління оперативної памʼяті, фізично несумісні між собою.',
      detail: 'Модулі DDR5 не встановлюються в слоти DDR4 і навпаки.',
      aliases: ['RAM', 'ОЗП'],
      related: ['socket'],
    },
    {
      id: 'form-factor',
      term: 'Форм-фактор',
      shortText: 'Стандартні розміри материнської плати або блока живлення.',
      detail: 'Корпус підтримує конкретний перелік форм-факторів (ATX, Micro-ATX, Mini-ITX).',
      aliases: ['ATX', 'mATX'],
      related: [],
    },
    {
      id: 'nvme',
      term: 'NVMe M.2',
      shortText: 'Швидкісний твердотільний накопичувач у компактному слоті M.2.',
      detail: 'Підключається напряму до шини PCIe без кабелів живлення й даних.',
      aliases: ['SSD', 'M.2'],
      related: [],
    },
    {
      id: 'socket',
      term: 'Сокет',
      shortText: 'Розʼєм на материнській платі, у який встановлюється процесор.',
      detail: 'Процесор і плата повинні мати однаковий сокет (наприклад, AM5 або LGA1700).',
      aliases: ['CPU socket', 'AM5', 'LGA1700'],
      related: ['bios'],
    },
    {
      id: 'tdp',
      term: 'TDP',
      shortText: 'Номінальне тепловиділення компонента у ватах.',
      detail: 'Допомагає підібрати охолодження та оцінити потрібну потужність блока живлення.',
      aliases: ['PPT', 'PL2', 'Ват'],
      related: [],
    },
  ];

  const evaluateBuild = (rec: MockBuildRecord) => {
    const resolved = rec.entries
      .map((e) => byId.get(e.componentId))
      .filter((x): x is Record<string, unknown> => Boolean(x));
    const findCat = (cat: string) => resolved.find((c) => c.category === cat);
    const cpu = findCat('CPU');
    const mb = findCat('MOTHERBOARD');
    const mem = findCat('MEMORY');
    const gpu = findCat('GPU');
    const psu = findCat('PSU');
    const pcCase = findCat('CASE');

    const results: Array<Record<string, unknown>> = [];
    if (cpu && mb) {
      const ok = cpu.socket === mb.socket;
      results.push({
        ruleId: 'socket',
        status: ok ? 'PASS' : 'CONFLICT',
        message: ok
          ? `Сокети CPU (${String(cpu.socket)}) та плати узгоджені`
          : `Несумісні сокети: CPU ${String(cpu.socket)} vs плата ${String(mb.socket)}`,
        affectedIds: [String(cpu.id), String(mb.id)],
        evidence: { cpuSocket: String(cpu.socket), mbSocket: String(mb.socket) },
      });
    }
    if (mem && mb) {
      const ok = mem.memoryType === mb.memoryType;
      results.push({
        ruleId: 'memory',
        status: ok ? 'PASS' : 'CONFLICT',
        message: ok
          ? `Тип пам’яті ${String(mem.memoryType)} підтримується`
          : `Плата підтримує ${String(mb.memoryType)}, а не ${String(mem.memoryType)}`,
        affectedIds: [String(mem.id), String(mb.id)],
        evidence: {},
      });
    }
    if (gpu && pcCase) {
      const gpuLen = Number(gpu.lengthMm ?? 0);
      const maxLen = Number(pcCase.maxGpuLengthMm ?? 999);
      const ok = gpuLen <= maxLen;
      results.push({
        ruleId: 'gpu-clearance',
        status: ok ? 'PASS' : 'CONFLICT',
        message: ok
          ? `Відеокарта ${gpuLen} мм вміщується у корпус (до ${maxLen} мм)`
          : `Відеокарта ${gpuLen} мм довша за ліміт корпусу ${maxLen} мм`,
        affectedIds: [String(gpu.id), String(pcCase.id)],
        evidence: {},
      });
    }

    const hasUnknownDraw =
      (cpu && cpu.tdpW === undefined) || (gpu && gpu.boardPowerW === undefined);
    const drawW = hasUnknownDraw
      ? null
      : (cpu ? Number(cpu.tdpW ?? 0) : 0) + (gpu ? Number(gpu.boardPowerW ?? 0) : 0) + 60;
    const psuW = psu ? Number(psu.wattage ?? 0) : 0;
    if (psu) {
      const ok = drawW !== null && psuW >= drawW;
      results.push({
        ruleId: 'power',
        status: drawW === null ? 'UNKNOWN' : ok ? 'PASS' : 'CONFLICT',
        message:
          drawW === null
            ? 'Потужність невідома'
            : ok
              ? `Потужності БЖ ${psuW} Вт достатньо`
              : `БЖ ${psuW} Вт замало для ~${drawW} Вт`,
        affectedIds: [String(psu.id)],
        evidence: drawW !== null ? { estimatedDrawW: String(drawW), psuWattageW: String(psuW) } : {},
      });
    }

    const presentCats = new Set(resolved.map((c) => String(c.category)));
    const allCats = ['CPU', 'MOTHERBOARD', 'MEMORY', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER'];
    const missingCategories = allCats.filter((c) => !presentCats.has(c));
    const hasConflict = results.some((r) => r.status === 'CONFLICT');
    const hasUnknown = results.some((r) => r.status === 'UNKNOWN');
    const overall = hasConflict ? 'CONFLICT' : hasUnknown ? 'UNKNOWN' : 'PASS';
    const complete = missingCategories.length === 0;
    const unverifiedComponentIds = resolved
      .filter((c) => c.verification !== 'VERIFIED')
      .map((c) => String(c.id));

    return {
      overall,
      complete,
      missingCategories,
      verifiedCompatible: overall === 'PASS' && complete && unverifiedComponentIds.length === 0,
      unverifiedComponentIds,
      estimatedPowerDrawW: drawW,
      results,
    };
  };

  const makeView = (rec: MockBuildRecord) => ({
    build: {
      schemaVersion: 1,
      id: rec.id,
      name: rec.name,
      revision: rec.revision,
      entries: rec.entries,
      manualPrices: rec.manualPrices,
    },
    compatibility: evaluateBuild(rec),
  });

  const apiRequest = async (req: {
    method: string;
    path: string;
    body?: string;
    contentType?: string;
  }) => {
    if (!available) {
      return { status: 503, body: '{"code":"java-unavailable"}', contentType: 'application/json' };
    }

    const method = req.method.toUpperCase();
    const [pathname, queryStr] = req.path.split('?');
    const params = new URLSearchParams(queryStr ?? '');
    let parsedBody: Record<string, unknown> = {};
    if (req.body && (req.contentType ?? 'application/json').includes('json')) {
      try {
        const parsed = JSON.parse(req.body) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return {
            status: 400,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              status: 400,
              code: 'malformed-request',
              detail: 'Expected JSON object',
            }),
          };
        }
        parsedBody = parsed as Record<string, unknown>;
      } catch {
        return {
          status: 400,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            status: 400,
            code: 'malformed-request',
            detail: 'Malformed JSON body',
          }),
        };
      }
    }

    if (method === 'GET' && pathname === '/api/v1/health') {
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          service: 'forge-desktop-api',
          status: 'UP',
          apiVersion: '1',
          catalogSize: items.length,
          buildLoadProblems: [],
        }),
      };
    }

    if (method === 'GET' && pathname === '/api/v1/prices') {
      const best: Record<string, unknown> = {};
      const seen = new Set(storedPrices.map((p) => p.componentId));
      for (const cid of seen) {
        const b = selectBestLocalPrice(storedPrices, cid);
        if (b) {
          best[cid] = {
            unitPriceUah: b.priceUah,
            source: 'LOCAL',
            asOf: `${b.observedAt}T00:00:00Z`,
            availability: null,
            merchant: b.seller,
            productUrl: b.url,
            possiblyOutdated: isPriceOlderThan30Days(b.observedAt),
          };
        }
      }
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          rows: storedPrices.length,
          pricedComponents: Object.keys(best).length,
          best,
        }),
      };
    }

    const compPricesMatch = pathname.match(/^\/api\/v1\/prices\/([^/]+)$/);
    if (method === 'GET' && compPricesMatch && compPricesMatch[1] !== 'import') {
      const cid = decodeURIComponent(compPricesMatch[1]);
      const rows = storedPrices
        .filter((p) => p.componentId === cid)
        .sort((a, b) => a.priceUah - b.priceUah);
      const b = selectBestLocalPrice(storedPrices, cid);
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          componentId: cid,
          best: b
            ? {
                unitPriceUah: b.priceUah,
                source: 'LOCAL',
                asOf: `${b.observedAt}T00:00:00Z`,
                availability: null,
                merchant: b.seller,
                productUrl: b.url,
                possiblyOutdated: isPriceOlderThan30Days(b.observedAt),
              }
            : null,
          rows,
        }),
      };
    }

    if (method === 'POST' && pathname === '/api/v1/prices/import') {
      const parsed = parsePriceCsv(req.body ?? '', new Set(byId.keys()), { requireUrl: false });
      if (!parsed.ok) {
        return {
          status: 400,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 400, code: 'invalid-document', detail: parsed.errorUk }),
        };
      }
      storedPrices = mergeLocalPriceRecords(storedPrices, parsed.records);
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ imported: parsed.records.length, totalRows: storedPrices.length }),
      };
    }

    if (method === 'GET' && pathname === '/api/v1/catalog/components') {
      const cat = params.get('category');
      const compatBuildId = params.get('compatibleWith');
      let out = cat ? items.filter((i) => i.category === cat) : items;

      if (compatBuildId && builds.has(compatBuildId)) {
        const base = builds.get(compatBuildId)!;
        out = out.filter((cand) => {
          const candCat = String(cand.category);
          const candidateEntries = [
            ...base.entries.filter((e) => e.category !== candCat),
            { componentId: String(cand.id), category: candCat, quantity: 1 },
          ];
          const report = evaluateBuild({ ...base, entries: candidateEntries });
          return report.overall !== 'CONFLICT';
        });
      }

      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: out, total: out.length }),
      };
    }

    if (method === 'POST' && pathname === '/api/v1/catalog/components') {
      const checked = validateRawComponent(parsedBody);
      if (!checked.ok) {
        return {
          status: 400,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 400, code: 'validation', detail: checked.detail }),
        };
      }
      const id = String(checked.item.id);
      if (byId.has(id)) {
        return {
          status: 409,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            status: 409,
            code: 'duplicate-id',
            detail: `Duplicate component id: ${id}`,
          }),
        };
      }
      items.push(checked.item);
      byId.set(id, checked.item);
      return {
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(checked.item),
      };
    }

    const compMatch = pathname.match(/^\/api\/v1\/catalog\/components\/([^/]+)$/);
    if (compMatch) {
      const id = decodeURIComponent(compMatch[1]);
      if (method === 'GET') {
        const found = byId.get(id);
        if (!found) {
          return {
            status: 404,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 404, code: 'not-found', detail: `Component ${id} not found` }),
          };
        }
        return { status: 200, contentType: 'application/json', body: JSON.stringify(found) };
      }
      if (method === 'PUT') {
        const existing = byId.get(id);
        if (!existing) {
          return {
            status: 404,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 404, code: 'not-found', detail: `Component ${id} not found` }),
          };
        }
        const checked = validateRawComponent(parsedBody);
        if (!checked.ok) {
          return {
            status: 400,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 400, code: 'validation', detail: checked.detail }),
          };
        }
        if (String(checked.item.id) !== id) {
          return {
            status: 400,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              status: 400,
              code: 'validation',
              detail: `Body id ${String(checked.item.id)} does not match path id ${id}`,
            }),
          };
        }
        if (existing.category !== checked.item.category) {
          return {
            status: 400,
            contentType: 'application/problem+json',
            body: JSON.stringify({
              status: 400,
              code: 'validation',
              detail: `Component ${id} is ${String(existing.category)} and cannot be replaced by ${String(checked.item.category)}`,
            }),
          };
        }
        const idx = items.findIndex((i) => i.id === id);
        if (idx >= 0) items[idx] = checked.item;
        byId.set(id, checked.item);
        return { status: 200, contentType: 'application/json', body: JSON.stringify(checked.item) };
      }
      if (method === 'DELETE') {
        if (!byId.has(id)) {
          return {
            status: 404,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 404, code: 'not-found', detail: `Component ${id} not found` }),
          };
        }
        byId.delete(id);
        const idx = items.findIndex((i) => i.id === id);
        if (idx >= 0) items.splice(idx, 1);
        return { status: 204, contentType: null, body: '' };
      }
    }

    if (method === 'GET' && pathname === '/api/v1/catalog/export') {
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ schemaVersion: 1, components: items }),
      };
    }

    if (method === 'POST' && pathname === '/api/v1/catalog/import') {
      const mode = params.get('mode') ?? 'ADD_ONLY';
      if (mode !== 'ADD_ONLY' && mode !== 'UPSERT') {
        return {
          status: 400,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 400, code: 'malformed-request', detail: `Invalid mode ${mode}` }),
        };
      }
      if (parsedBody.schemaVersion !== 1 || !Array.isArray(parsedBody.components)) {
        return {
          status: 400,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            status: 400,
            code: 'invalid-document',
            detail: 'Catalog document must have schemaVersion: 1 and components array',
          }),
        };
      }
      // All-or-nothing validation pass before mutating state
      const staged: Array<Record<string, unknown>> = [];
      const seenInBatch = new Set<string>();
      for (const entry of parsedBody.components) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          return {
            status: 400,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 400, code: 'invalid-document', detail: 'Invalid component entry' }),
          };
        }
        const checked = validateRawComponent(entry as Record<string, unknown>);
        if (!checked.ok) {
          return {
            status: 400,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 400, code: 'validation', detail: checked.detail }),
          };
        }
        const cid = String(checked.item.id);
        if (seenInBatch.has(cid)) {
          return {
            status: 409,
            contentType: 'application/problem+json',
            body: JSON.stringify({ status: 409, code: 'duplicate-id', detail: `Duplicate id in batch: ${cid}` }),
          };
        }
        seenInBatch.add(cid);
        const existing = byId.get(cid);
        if (existing) {
          if (mode === 'ADD_ONLY') {
            return {
              status: 409,
              contentType: 'application/problem+json',
              body: JSON.stringify({ status: 409, code: 'duplicate-id', detail: `Component ${cid} already exists` }),
            };
          }
          if (existing.category !== checked.item.category) {
            return {
              status: 400,
              contentType: 'application/problem+json',
              body: JSON.stringify({
                status: 400,
                code: 'validation',
                detail: `Component ${cid} category mismatch`,
              }),
            };
          }
        }
        staged.push(checked.item);
      }
      // Commit atomically
      for (const item of staged) {
        const cid = String(item.id);
        const idx = items.findIndex((i) => i.id === cid);
        if (idx >= 0) items[idx] = item;
        else items.push(item);
        byId.set(cid, item);
      }
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ imported: staged.length, catalogSize: items.length }),
      };
    }

    if (method === 'POST' && pathname === '/api/v1/recommendations') {
      const body = parsedBody as { purpose?: string; budgetUah?: number };
      const purpose = body.purpose ?? 'BALANCED';
      const isHeavy = purpose === 'WORKSTATION' || purpose === 'GAMING';
      const entries = [
        { componentId: isHeavy ? 'cpu-ryzen-9-7950x' : 'cpu-ryzen-7-7800x3d', category: 'CPU', quantity: 1 },
        { componentId: 'mb-asus-b650e-f', category: 'MOTHERBOARD', quantity: 1 },
        { componentId: isHeavy ? 'ram-corsair-64-ddr5' : 'ram-gskill-32-ddr5', category: 'MEMORY', quantity: 1 },
        { componentId: isHeavy ? 'gpu-rtx-4090-strix' : 'gpu-rtx-4070-super', category: 'GPU', quantity: 1 },
        { componentId: 'ssd-samsung-990-pro-2tb', category: 'STORAGE', quantity: 1 },
        { componentId: 'psu-seasonic-1000-atx31', category: 'PSU', quantity: 1 },
        { componentId: isHeavy ? 'case-lianli-o11-evo' : 'case-fractal-north', category: 'CASE', quantity: 1 },
        { componentId: isHeavy ? 'cooler-arctic-lf3-360' : 'cooler-noctua-d15', category: 'COOLER', quantity: 1 },
      ];
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          recommendation: {
            purpose,
            entries,
            candidates: { CPU: ['cpu-ryzen-7-7800x3d', 'cpu-ryzen-9-7950x'] },
            compatibility: evaluateBuild({ id: 'rec', name: 'Rec', revision: 0, entries, manualPrices: {} }),
            budget: null,
            budgetVerified: false,
            unpricedCandidateIds: entries.map((e) => e.componentId),
            notes: ['Підібрано детермінованою стратегією Java Core (бюджет не перевірено — немає цін).'],
          },
          savedBuildId: null,
        }),
      };
    }

    if (method === 'GET' && pathname === '/api/v1/builds') {
      return {
        status: 200, contentType: 'application/json',
        body: JSON.stringify([...builds.values()].map(({ id, name, entries }) => ({
          id, name, itemCount: entries.reduce((sum, entry) => sum + entry.quantity, 0),
        }))),
      };
    }

    const libraryMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/(export|duplicate)$/);
    if (libraryMatch) {
      const source = builds.get(libraryMatch[1]);
      if (!source) return { status: 404, body: '{}', contentType: 'application/json' };
      if (method === 'GET' && libraryMatch[2] === 'export') {
        return {
          status: 200, contentType: 'application/json',
          body: JSON.stringify({ schemaVersion: 1, build: makeView(source).build }),
        };
      }
      if (method === 'POST' && libraryMatch[2] === 'duplicate') {
        const id = `b-mock-${nextBuildId++}`;
        const copy = {
          id, name: source.name + ' (копія)', revision: 0,
          entries: structuredClone(source.entries), manualPrices: structuredClone(source.manualPrices),
        };
        builds.set(id, copy);
        return { status: 201, body: JSON.stringify(makeView(copy)), contentType: 'application/json' };
      }
    }

    if (method === 'POST' && pathname === '/api/v1/builds') {
      const body = parsedBody as { name?: string };
      if (!body.name || body.name.trim().length === 0) {
        return { status: 400, body: '{"code":"validation"}', contentType: 'application/json' };
      }
      const id = `b-mock-${nextBuildId++}`;
      const rec: MockBuildRecord = {
        id,
        name: body.name,
        revision: 0,
        entries: [],
        manualPrices: {},
      };
      builds.set(id, rec);
      return {
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(makeView(rec)),
      };
    }

    const buildMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)$/);
    if (buildMatch) {
      const id = decodeURIComponent(buildMatch[1]);
      const rec = builds.get(id);
      if (!rec) {
        return { status: 404, body: '{}', contentType: 'application/json' };
      }
      if (method === 'GET') {
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeView(rec)),
        };
      }
      if (method === 'DELETE') {
        builds.delete(id);
        return { status: 204, body: '', contentType: null };
      }
      if (method === 'PATCH') {
        const body = parsedBody as { name?: string; expectedRevision?: number };
        if (typeof body.name !== 'string' || body.name.trim().length === 0) {
          return { status: 400, body: '{"code":"validation"}', contentType: 'application/json' };
        }
        if (body.expectedRevision !== undefined && body.expectedRevision !== rec.revision) {
          return { status: 409, body: '{}', contentType: 'application/json' };
        }
        rec.name = body.name;
        rec.revision += 1;
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeView(rec)),
        };
      }
    }

    const itemsMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/items$/);
    if (itemsMatch && method === 'POST') {
      const id = decodeURIComponent(itemsMatch[1]);
      const rec = builds.get(id);
      if (!rec) return { status: 404, body: '{}', contentType: 'application/json' };
      const body = parsedBody as {
        componentId: string;
        quantity: number;
        expectedRevision?: number;
        replaceComponentId?: string;
        restoredManualPrice?: { priceUah: number; enteredAt: string };
      };
      if (body.expectedRevision !== undefined && body.expectedRevision !== rec.revision) {
        return { status: 409, body: '{}', contentType: 'application/json' };
      }
      const comp = byId.get(body.componentId);
      if (!comp) return { status: 400, body: '{}', contentType: 'application/json' };
      const cat = String(comp.category);
      if (body.replaceComponentId !== undefined) {
        const index = rec.entries.findIndex((entry) => entry.componentId === body.replaceComponentId);
        if (index < 0 || rec.entries[index].category !== cat
          || rec.entries.some((entry) => entry.componentId === body.componentId)) {
          return { status: 400, body: '{}', contentType: 'application/json' };
        }
        rec.entries[index] = { ...rec.entries[index], componentId: body.componentId };
        delete rec.manualPrices[body.replaceComponentId];
        if (body.restoredManualPrice) rec.manualPrices[body.componentId] = body.restoredManualPrice;
        rec.revision += 1;
        return { status: 200, contentType: 'application/json', body: JSON.stringify(makeView(rec)) };
      }
      if (cat === 'STORAGE'
        && rec.entries.filter((entry) => entry.category === cat).reduce((total, entry) => total + entry.quantity, 0)
          + (body.quantity ?? 1) > 16) {
        return { status: 400, body: '{}', contentType: 'application/json' };
      }
      const isSingleSlot = ['CPU', 'MOTHERBOARD', 'PSU', 'CASE', 'COOLER'].includes(cat);
      if (isSingleSlot) {
        rec.entries = rec.entries.filter((e) => e.category !== cat);
      }
      rec.entries.push({
        componentId: body.componentId,
        category: cat,
        quantity: body.quantity ?? 1,
      });
      rec.revision += 1;
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeView(rec)),
      };
    }

    const itemMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/items\/([^/]+)$/);
    if (itemMatch) {
      const id = decodeURIComponent(itemMatch[1]);
      const cid = decodeURIComponent(itemMatch[2]);
      const rec = builds.get(id);
      if (!rec) return { status: 404, body: '{}', contentType: 'application/json' };
      if (method === 'DELETE') {
        rec.entries = rec.entries.filter((e) => e.componentId !== cid);
        rec.revision += 1;
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeView(rec)),
        };
      }
      if (method === 'PUT') {
        const body = parsedBody as { quantity: number; expectedRevision?: number };
        if (body.expectedRevision !== undefined && body.expectedRevision !== rec.revision) {
          return { status: 409, body: '{}', contentType: 'application/json' };
        }
        const entry = rec.entries.find((e) => e.componentId === cid);
        if (!entry) return { status: 404, body: '{}', contentType: 'application/json' };
        entry.quantity = body.quantity;
        rec.revision += 1;
        return {
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(makeView(rec)),
        };
      }
    }

    const manualMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/manual-prices\/([^/]+)$/);
    if (manualMatch && (method === 'PUT' || method === 'DELETE')) {
      const id = decodeURIComponent(manualMatch[1]);
      const cid = decodeURIComponent(manualMatch[2]);
      const rec = builds.get(id);
      if (!rec) return { status: 404, body: '{}', contentType: 'application/json' };
      if (method === 'DELETE') {
        if (!(cid in rec.manualPrices)) {
          return { status: 404, body: '{}', contentType: 'application/json' };
        }
        delete rec.manualPrices[cid];
      } else {
        const body = parsedBody as { priceUah?: number; expectedRevision?: number };
        if (body.expectedRevision !== undefined && body.expectedRevision !== rec.revision) {
          return { status: 409, body: '{}', contentType: 'application/json' };
        }
        rec.manualPrices[cid] = {
          priceUah: Number(body.priceUah),
          enteredAt: new Date().toISOString(),
        };
      }
      rec.revision += 1;
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(makeView(rec)),
      };
    }

    const compatMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/compatibility$/);
    if (compatMatch && method === 'GET') {
      const id = decodeURIComponent(compatMatch[1]);
      const rec = builds.get(id);
      if (!rec) return { status: 404, body: '{}', contentType: 'application/json' };
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(evaluateBuild(rec)),
      };
    }

    const budgetMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/budget$/);
    if (budgetMatch && method === 'GET') {
      const id = decodeURIComponent(budgetMatch[1]);
      const rec = builds.get(id);
      if (!rec) return { status: 404, body: '{}', contentType: 'application/json' };
      const budgetParam = params.get('budgetUah');
      const budgetUah = budgetParam ? Number(budgetParam) : NaN;
      if (!Number.isFinite(budgetUah) || budgetUah <= 0) {
        return {
          status: 400,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 400, code: 'validation', detail: 'budgetUah must be > 0' }),
        };
      }
      let knownTotal = 0;
      let pricedCount = 0;
      let unpricedLineCount = 0;
      const unpricedComponentIds: string[] = [];
      let includesLocal = false;
      let includesManual = false;
      let anyPossiblyOutdated = false;
      let oldestLocalObservedAt: string | null = null;
      let earliestManualEnteredAt: string | null = null;

      const lines = rec.entries.map((entry) => {
        const manual = rec.manualPrices[entry.componentId];
        if (manual) {
          includesManual = true;
          if (!earliestManualEnteredAt || manual.enteredAt < earliestManualEnteredAt) {
            earliestManualEnteredAt = manual.enteredAt;
          }
          const lineTotalUah = Math.round(manual.priceUah * entry.quantity * 100) / 100;
          knownTotal += lineTotalUah;
          pricedCount += 1;
          return {
            componentId: entry.componentId,
            category: entry.category,
            quantity: entry.quantity,
            price: {
              unitPriceUah: manual.priceUah,
              source: 'MANUAL',
              asOf: manual.enteredAt,
              availability: null,
              merchant: null,
              productUrl: null,
              possiblyOutdated: false,
            },
            lineTotalUah,
          };
        }
        const best = selectBestLocalPrice(storedPrices, entry.componentId);
        if (best) {
          includesLocal = true;
          const aged = isPriceOlderThan30Days(best.observedAt);
          if (aged) anyPossiblyOutdated = true;
          const asOf = `${best.observedAt}T00:00:00Z`;
          if (!oldestLocalObservedAt || asOf < oldestLocalObservedAt) {
            oldestLocalObservedAt = asOf;
          }
          const lineTotalUah = Math.round(best.priceUah * entry.quantity * 100) / 100;
          knownTotal += lineTotalUah;
          pricedCount += 1;
          return {
            componentId: entry.componentId,
            category: entry.category,
            quantity: entry.quantity,
            price: {
              unitPriceUah: best.priceUah,
              source: 'LOCAL',
              asOf,
              availability: null,
              merchant: best.seller,
              productUrl: best.url,
              possiblyOutdated: aged,
            },
            lineTotalUah,
          };
        }
        unpricedLineCount += 1;
        unpricedComponentIds.push(entry.componentId);
        return {
          componentId: entry.componentId,
          category: entry.category,
          quantity: entry.quantity,
          price: null,
          lineTotalUah: null,
        };
      });

      const pricesAvailable = pricedCount > 0;
      const roundedTotal = pricesAvailable ? Math.round(knownTotal * 100) / 100 : null;
      let status: 'FITS' | 'OVER' | 'UNKNOWN';
      if (!pricesAvailable) {
        status = 'UNKNOWN';
      } else if (roundedTotal! > budgetUah) {
        status = 'OVER';
      } else if (unpricedLineCount > 0) {
        status = 'UNKNOWN';
      } else {
        status = 'FITS';
      }

      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          budgetUah,
          status,
          knownTotalUah: roundedTotal,
          unpricedLineCount,
          unpricedComponentIds,
          pricesAvailable,
          provenance: {
            allLive: false,
            includesLocal,
            oldestLocalObservedAt,
            anyPossiblyOutdated,
            includesStale: false,
            oldestStaleObservedAt: null,
            includesManual,
            earliestManualEnteredAt,
          },
          lines,
        }),
      };
    }

    if (method === 'GET' && pathname === '/api/v1/guides') {
      if (!guidesAvailable) {
        return {
          status: 503,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 503, code: 'internal', detail: 'Guides unavailable' }),
        };
      }
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          mockGuides.map((g) => ({
            id: g.id,
            title: g.title,
            summary: g.summary,
            audience: g.audience,
            stepCount: g.steps.length,
          })),
        ),
      };
    }

    const guideProgMatch = pathname.match(/^\/api\/v1\/guides\/([^/]+)\/progress$/);
    if (guideProgMatch && method === 'GET') {
      const gid = decodeURIComponent(guideProgMatch[1]);
      const bid = params.get('buildId') ?? '';
      const guide = mockGuides.find((g) => g.id === gid);
      const rec = builds.get(bid);
      if (!guide || !rec) {
        return { status: 404, body: '{"code":"not-found"}', contentType: 'application/problem+json' };
      }
      const present = new Set(rec.entries.map((e) => e.category));
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          guideId: guide.id,
          buildId: rec.id,
          steps: guide.steps.map((s) => ({
            stepId: s.id,
            done: s.category === null ? null : present.has(s.category),
          })),
        }),
      };
    }

    const guideMatch = pathname.match(/^\/api\/v1\/guides\/([^/]+)$/);
    if (guideMatch && method === 'GET') {
      if (!guidesAvailable) {
        return {
          status: 503,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 503, code: 'internal', detail: 'Guides unavailable' }),
        };
      }
      const gid = decodeURIComponent(guideMatch[1]);
      const guide = mockGuides.find((g) => g.id === gid);
      if (!guide) {
        return { status: 404, body: '{"code":"not-found"}', contentType: 'application/problem+json' };
      }
      return { status: 200, contentType: 'application/json', body: JSON.stringify(guide) };
    }

    if (method === 'GET' && pathname === '/api/v1/glossary') {
      if (!guidesAvailable) {
        return {
          status: 503,
          contentType: 'application/problem+json',
          body: JSON.stringify({ status: 503, code: 'internal', detail: 'Glossary unavailable' }),
        };
      }
      const q = (params.get('q') ?? '').trim().toLowerCase();
      const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
      const filtered =
        tokens.length === 0
          ? mockGlossary
          : mockGlossary.filter((entry) => {
              const hay = `${entry.term} ${entry.aliases.join(' ')} ${entry.shortText}`.toLowerCase();
              return tokens.every((t) => hay.includes(t));
            });
      return { status: 200, contentType: 'application/json', body: JSON.stringify(filtered) };
    }

    const glossaryMatch = pathname.match(/^\/api\/v1\/glossary\/([^/]+)$/);
    if (glossaryMatch && method === 'GET') {
      const tid = decodeURIComponent(glossaryMatch[1]);
      const term = mockGlossary.find((t) => t.id === tid);
      if (!term) {
        return { status: 404, body: '{"code":"not-found"}', contentType: 'application/problem+json' };
      }
      return { status: 200, contentType: 'application/json', body: JSON.stringify(term) };
    }
    return { status: 404, body: '{}', contentType: 'application/json' };
  };

  return {
    setAvailable: (v: boolean) => {
      available = v;
    },
    setGuidesAvailable: (v: boolean) => {
      guidesAvailable = v;
    },
    bridge: {
      apiRequest,
      openExternalUrl: async () => ({ ok: true }),
      platform: 'linux',
    },
  };
}
