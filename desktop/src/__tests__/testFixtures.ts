import { parseJavaComponentToDto } from '../data/apiClient';
import type { ComponentDto } from '../types/domain';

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
    socket: 'AM5',
    cores: 8,
    threads: 16,
    baseClockGhz: 4.2,
    boostClockGhz: 5.0,
    tdpW: 120,
    integratedGraphics: true,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'cpu-ryzen-9-7950x',
    category: 'CPU',
    name: 'AMD Ryzen 9 7950X',
    manufacturer: 'AMD',
    socket: 'AM5',
    cores: 16,
    threads: 32,
    baseClockGhz: 4.5,
    boostClockGhz: 5.7,
    tdpW: 170,
    integratedGraphics: true,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'cpu-ryzen-5-5600',
    category: 'CPU',
    name: 'AMD Ryzen 5 5600',
    manufacturer: 'AMD',
    socket: 'AM4',
    cores: 6,
    threads: 12,
    baseClockGhz: 3.5,
    boostClockGhz: 4.4,
    tdpW: 65,
    integratedGraphics: false,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'cpu-intel-i7-14700k',
    category: 'CPU',
    name: 'Intel Core i7-14700K',
    manufacturer: 'Intel',
    socket: 'LGA1700',
    cores: 20,
    threads: 28,
    baseClockGhz: 3.4,
    boostClockGhz: 5.6,
    tdpW: 253,
    integratedGraphics: true,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'mb-asus-b650e-f',
    category: 'MOTHERBOARD',
    name: 'ASUS ROG STRIX B650E-F GAMING WIFI',
    manufacturer: 'ASUS',
    socket: 'AM5',
    chipset: 'B650E',
    formFactor: 'ATX',
    memoryType: 'DDR5',
    memorySlots: 4,
    maxMemoryGb: 192,
    m2Slots: 3,
    sataPorts: 4,
    pcieX16Slots: 2,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'mb-msi-z790-tomahawk',
    category: 'MOTHERBOARD',
    name: 'MSI MAG Z790 TOMAHAWK WIFI',
    manufacturer: 'MSI',
    socket: 'LGA1700',
    chipset: 'Z790',
    formFactor: 'ATX',
    memoryType: 'DDR5',
    memorySlots: 4,
    maxMemoryGb: 192,
    m2Slots: 4,
    sataPorts: 7,
    pcieX16Slots: 2,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'ram-gskill-32-ddr5',
    category: 'MEMORY',
    name: 'G.Skill Trident Z5 Neo 32GB (2x16GB) DDR5-6000',
    manufacturer: 'G.Skill',
    memoryType: 'DDR5',
    modules: 2,
    totalCapacityGb: 32,
    speedMhz: 6000,
    heightMm: 42,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'ram-corsair-64-ddr5',
    category: 'MEMORY',
    name: 'Corsair Dominator Titanium 64GB (2x32GB) DDR5-6000',
    manufacturer: 'Corsair',
    memoryType: 'DDR5',
    modules: 2,
    totalCapacityGb: 64,
    speedMhz: 6000,
    heightMm: 57,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'ram-kingston-32-ddr4',
    category: 'MEMORY',
    name: 'Kingston Fury Beast 32GB (2x16GB) DDR4-3600',
    manufacturer: 'Kingston',
    memoryType: 'DDR4',
    modules: 2,
    totalCapacityGb: 32,
    speedMhz: 3600,
    heightMm: 34,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'gpu-rtx-4070-super',
    category: 'GPU',
    name: 'NVIDIA GeForce RTX 4070 SUPER FE',
    manufacturer: 'NVIDIA',
    vramGb: 12,
    lengthMm: 244,
    slotWidth: 2,
    boardPowerW: 220,
    recommendedPsuW: 650,
    powerConnector: '16-pin',
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'gpu-rtx-4090-strix',
    category: 'GPU',
    name: 'ASUS ROG Strix GeForce RTX 4090 OC',
    manufacturer: 'ASUS',
    vramGb: 24,
    lengthMm: 358,
    slotWidth: 3.5,
    boardPowerW: 450,
    recommendedPsuW: 1000,
    powerConnector: '16-pin',
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'ssd-samsung-990-pro-2tb',
    category: 'STORAGE',
    name: 'Samsung 990 PRO 2TB NVMe M.2',
    manufacturer: 'Samsung',
    interfaceType: 'NVME_M2',
    formFactor: 'M.2 2280',
    capacityGb: 2000,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'ssd-wd-sn850x-4tb',
    category: 'STORAGE',
    name: 'WD_BLACK SN850X 4TB NVMe M.2',
    manufacturer: 'Western Digital',
    interfaceType: 'NVME_M2',
    formFactor: 'M.2 2280',
    capacityGb: 4000,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'psu-seasonic-650',
    category: 'PSU',
    name: 'Seasonic Focus GX-650',
    manufacturer: 'Seasonic',
    wattage: 650,
    efficiency: '80+ Gold',
    formFactor: 'ATX',
    modular: 'FULL',
    lengthMm: 140,
    connectors: { ATX_24PIN: 1, EPS_8PIN: 2, PCIE_8PIN: 2 },
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'psu-seasonic-1000-atx31',
    category: 'PSU',
    name: 'Seasonic Vertex GX-1000 ATX 3.1',
    manufacturer: 'Seasonic',
    wattage: 1000,
    efficiency: '80+ Gold',
    formFactor: 'ATX',
    modular: 'FULL',
    lengthMm: 160,
    connectors: { ATX_24PIN: 1, EPS_8PIN: 2, PCIE_8PIN: 3, PCIE_12V_2X6: 1 },
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'case-fractal-north',
    category: 'CASE',
    name: 'Fractal Design North Charcoal',
    manufacturer: 'Fractal Design',
    motherboardFormFactors: ['ATX', 'MICRO_ATX', 'MINI_ITX'],
    maxGpuLengthMm: 340,
    maxCoolerHeightMm: 170,
    maxPsuLengthMm: 255,
    radiatorSizesMm: [240, 280],
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'case-lianli-o11-evo',
    category: 'CASE',
    name: 'Lian Li O11 Dynamic EVO RGB',
    manufacturer: 'Lian Li',
    motherboardFormFactors: ['E_ATX', 'ATX', 'MICRO_ATX', 'MINI_ITX'],
    maxGpuLengthMm: 420,
    maxCoolerHeightMm: 167,
    maxPsuLengthMm: 220,
    radiatorSizesMm: [240, 280, 360],
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'cooler-noctua-d15',
    category: 'COOLER',
    name: 'Noctua NH-D15 chromax.black',
    manufacturer: 'Noctua',
    coolerType: 'AIR',
    supportedSockets: ['AM5', 'AM4', 'LGA1700'],
    heightMm: 165,
    maxTdpW: 250,
    verificationStatus: 'VERIFIED',
  },
  {
    id: 'cooler-arctic-lf3-360',
    category: 'COOLER',
    name: 'ARCTIC Liquid Freezer III 360',
    manufacturer: 'ARCTIC',
    coolerType: 'AIO',
    supportedSockets: ['AM5', 'AM4', 'LGA1700'],
    radiatorSizeMm: 360,
    maxTdpW: 320,
    verificationStatus: 'VERIFIED',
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
}

/**
 * In-memory simulator of Claude PR #6 Java `desktop-api` over `window.forgeBridge.localApiRequest`.
 */
export function createMockJavaBridge(options?: {
  available?: boolean;
  catalogItems?: Array<Record<string, unknown>>;
}) {
  let available = options?.available ?? true;
  const items = options?.catalogItems ?? RAW_JAVA_CATALOG_ITEMS;
  const byId = new Map<string, Record<string, unknown>>(items.map((i) => [String(i.id), i]));
  const builds = new Map<string, MockBuildRecord>();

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
        ruleId: 'memory-type',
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
        ruleId: 'gpu-length',
        status: ok ? 'PASS' : 'CONFLICT',
        message: ok
          ? `Відеокарта ${gpuLen} мм вміщується у корпус (до ${maxLen} мм)`
          : `Відеокарта ${gpuLen} мм довша за ліміт корпусу ${maxLen} мм`,
        affectedIds: [String(gpu.id), String(pcCase.id)],
        evidence: {},
      });
    }

    const drawW =
      (cpu ? Number(cpu.tdpW ?? 65) : 0) + (gpu ? Number(gpu.boardPowerW ?? 0) : 0) + 60;
    const psuW = psu ? Number(psu.wattage ?? 0) : 0;
    if (psu) {
      const ok = psuW >= drawW;
      results.push({
        ruleId: 'power',
        status: ok ? 'PASS' : 'CONFLICT',
        message: ok ? `Потужності БЖ ${psuW} Вт достатньо` : `БЖ ${psuW} Вт замало для ~${drawW} Вт`,
        affectedIds: [String(psu.id)],
        evidence: { estimatedDrawW: String(drawW), psuWattageW: String(psuW) },
      });
    }

    const presentCats = new Set(resolved.map((c) => String(c.category)));
    const allCats = ['CPU', 'MOTHERBOARD', 'MEMORY', 'GPU', 'STORAGE', 'PSU', 'CASE', 'COOLER'];
    const missingCategories = allCats.filter((c) => !presentCats.has(c));
    const hasConflict = results.some((r) => r.status === 'CONFLICT');
    const overall = hasConflict ? 'CONFLICT' : 'PASS';
    const complete = missingCategories.length === 0;
    const unverifiedComponentIds = resolved
      .filter((c) => c.verificationStatus === 'UNVERIFIED')
      .map((c) => String(c.id));

    return {
      overall,
      complete,
      missingCategories,
      verifiedCompatible: overall === 'PASS' && complete && unverifiedComponentIds.length === 0,
      unverifiedComponentIds,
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
    },
    compatibility: evaluateBuild(rec),
  });

  const localApiRequest = async (req: {
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    path: string;
    body?: unknown;
  }) => {
    if (!available) {
      return { ok: false, status: 0, bodyText: '', contentType: null };
    }

    const [pathname, queryStr] = req.path.split('?');
    const params = new URLSearchParams(queryStr ?? '');

    if (req.method === 'GET' && pathname === '/api/v1/health') {
      return {
        ok: true,
        status: 200,
        contentType: 'application/json',
        bodyText: JSON.stringify({
          status: 'UP',
          apiVersion: '1',
          catalogSize: items.length,
          buildLoadProblems: [],
        }),
      };
    }

    if (req.method === 'GET' && pathname === '/api/v1/catalog/components') {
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
        ok: true,
        status: 200,
        contentType: 'application/json',
        bodyText: JSON.stringify({ items: out, total: out.length }),
      };
    }

    if (req.method === 'POST' && pathname === '/api/v1/builds') {
      const body = (req.body ?? {}) as { name?: string };
      const id = `b-mock-${builds.size + 1}`;
      const rec: MockBuildRecord = {
        id,
        name: body.name ?? 'Build',
        revision: 0,
        entries: [],
      };
      builds.set(id, rec);
      return {
        ok: true,
        status: 201,
        contentType: 'application/json',
        bodyText: JSON.stringify(makeView(rec)),
      };
    }

    const buildMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)$/);
    if (buildMatch) {
      const id = decodeURIComponent(buildMatch[1]);
      const rec = builds.get(id);
      if (!rec) {
        return { ok: false, status: 404, bodyText: '{}', contentType: 'application/json' };
      }
      if (req.method === 'GET') {
        return {
          ok: true,
          status: 200,
          contentType: 'application/json',
          bodyText: JSON.stringify(makeView(rec)),
        };
      }
      if (req.method === 'PATCH') {
        const body = (req.body ?? {}) as { name?: string; expectedRevision?: number };
        if (body.expectedRevision !== undefined && body.expectedRevision !== rec.revision) {
          return { ok: false, status: 409, bodyText: '{}', contentType: 'application/json' };
        }
        if (typeof body.name === 'string') rec.name = body.name;
        rec.revision += 1;
        return {
          ok: true,
          status: 200,
          contentType: 'application/json',
          bodyText: JSON.stringify(makeView(rec)),
        };
      }
    }

    const itemsMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/items$/);
    if (itemsMatch && req.method === 'POST') {
      const id = decodeURIComponent(itemsMatch[1]);
      const rec = builds.get(id);
      if (!rec) return { ok: false, status: 404, bodyText: '{}', contentType: 'application/json' };
      const body = (req.body ?? {}) as {
        componentId: string;
        quantity: number;
        expectedRevision?: number;
      };
      if (body.expectedRevision !== undefined && body.expectedRevision !== rec.revision) {
        return { ok: false, status: 409, bodyText: '{}', contentType: 'application/json' };
      }
      const comp = byId.get(body.componentId);
      if (!comp) return { ok: false, status: 400, bodyText: '{}', contentType: 'application/json' };
      rec.entries.push({
        componentId: body.componentId,
        category: String(comp.category),
        quantity: body.quantity ?? 1,
      });
      rec.revision += 1;
      return {
        ok: true,
        status: 200,
        contentType: 'application/json',
        bodyText: JSON.stringify(makeView(rec)),
      };
    }

    const itemMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/items\/([^/]+)$/);
    if (itemMatch) {
      const id = decodeURIComponent(itemMatch[1]);
      const cid = decodeURIComponent(itemMatch[2]);
      const rec = builds.get(id);
      if (!rec) return { ok: false, status: 404, bodyText: '{}', contentType: 'application/json' };
      if (req.method === 'DELETE') {
        rec.entries = rec.entries.filter((e) => e.componentId !== cid);
        rec.revision += 1;
        return {
          ok: true,
          status: 200,
          contentType: 'application/json',
          bodyText: JSON.stringify(makeView(rec)),
        };
      }
      if (req.method === 'PUT') {
        const body = (req.body ?? {}) as { quantity: number; expectedRevision?: number };
        if (body.expectedRevision !== undefined && body.expectedRevision !== rec.revision) {
          return { ok: false, status: 409, bodyText: '{}', contentType: 'application/json' };
        }
        const entry = rec.entries.find((e) => e.componentId === cid);
        if (!entry) return { ok: false, status: 404, bodyText: '{}', contentType: 'application/json' };
        entry.quantity = body.quantity;
        rec.revision += 1;
        return {
          ok: true,
          status: 200,
          contentType: 'application/json',
          bodyText: JSON.stringify(makeView(rec)),
        };
      }
    }

    const compatMatch = pathname.match(/^\/api\/v1\/builds\/([^/]+)\/compatibility$/);
    if (compatMatch && req.method === 'GET') {
      const id = decodeURIComponent(compatMatch[1]);
      const rec = builds.get(id);
      if (!rec) return { ok: false, status: 404, bodyText: '{}', contentType: 'application/json' };
      return {
        ok: true,
        status: 200,
        contentType: 'application/json',
        bodyText: JSON.stringify(evaluateBuild(rec)),
      };
    }

    return { ok: false, status: 404, bodyText: '{}', contentType: 'application/json' };
  };

  return {
    setAvailable: (v: boolean) => {
      available = v;
    },
    bridge: {
      localApiRequest,
      openExternalUrl: async () => ({ ok: true }),
      platform: 'linux',
    },
  };
}
