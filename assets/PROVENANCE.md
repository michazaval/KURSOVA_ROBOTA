# FORGE — 3D & Visual Asset Provenance Registry

**Статус:** M1 Design Sprint & Ultra 3D Prototype
**Власник напряму:** Antigravity (UI/UX, Frontend & 3D Lead)
**Бюджет:** €0 (0 нових витрат; лише оригінальні та вільні пермісивні ресурси)

## 1. 3D-моделі та процедурні PBR-асети

На етапі 0–4h (M1) усі апаратні вузли реалізовано як **оригінальні параметричні PBR-складання** у Three.js (`desktop/src/scene/components3d.ts` та `desktop/src/scene/materials.ts`). Такий підхід дозволяє:
- Точно змінювати фізичні габарити вузлів відповідно до специфікацій каталогу (наприклад, довжина відеокарти 267 мм vs 336 мм, висота баштового кулера vs 360 мм AIO, 2 vs 4 модулі DDR5, форма кришки AM5 vs LGA1700).
- Уникати неліцензованих сторонніх `.glb` або важких бінарних файлів у Git.
- Забезпечити стабільну продуктивність Ultra-рівня (єдині інстанси матеріалів, процедурні environment-карти `PMREMGenerator`, мінімум draw calls).

| Asset ID | Назва / Категорія | Тип / Джерело | Автор | Ліцензія | Орієнтовний бюджет полігонів | Примітка щодо точності |
|---|---|---|---|---|---|---|
| `forge-env-studio-v1` | Procedural Multi-Softbox Studio HDRI (`PMREM`) | Оригінальний код (`desktop/src/scene/materials.ts`) | FORGE Team (Antigravity) | MIT (оригінал проєкту) | N/A (256×256 PMREM cubemap) | Студійне освітлення Ultra |
| `forge-case-mesh-atx` | Корпус Mid-Tower Anodized Mesh ATX | Оригінальна процедурна геометрія (`components3d.ts`) | FORGE Team (Antigravity) | MIT | ~3 400 tris | Орієнтовна 3D-геометрія |
| `forge-case-panoramic` | Корпус Panoramic Dual-Glass Showcase | Оригінальна процедурна геометрія (`components3d.ts`) | FORGE Team (Antigravity) | MIT | ~3 800 tris | Орієнтовна 3D-геометрія |
| `forge-mobo-atx-v1` | Материнська плата ATX (AM5 / LGA1700 варіанти) | Оригінальна процедурна геометрія + canvas PCB-текстура | FORGE Team (Antigravity) | MIT | ~4 600 tris | Орієнтовна 3D-геометрія |
| `forge-cpu-ihs-v1` | Процесор (AM5 notched IHS / LGA1700 rect IHS) | Оригінальна процедурна геометрія + canvas маркування | FORGE Team (Antigravity) | MIT | ~680 tris | Орієнтовна 3D-геометрія |
| `forge-cooler-air-dual` | Баштовий кулер Dual-Tower Air + 6 мідних трубок | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~5 200 tris | Орієнтовна 3D-геометрія |
| `forge-cooler-aio-360` | СВО AIO (помпа, шланги `TubeGeometry`, радіатор) | Оригінальна процедурна геометрія | FORGE Team | MIT | Залежить від кількості вентиляторів | Номінальний монтажний розмір із Java-каталогу |
| `forge-gpu-dual-267` | Відеокарта 2-Fan Compact (267 мм, 2.5 слота) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~4 100 tris | Орієнтовна 3D-геометрія |
| `forge-gpu-tri-336` | Відеокарта 3-Fan Flagship (336 мм, 3.5 слота) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~5 900 tris | Орієнтовна 3D-геометрія |
| `forge-ram-ddr5` | Модулі DDR5 (2×16 / 4×16 ГБ із радіаторами) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~1 600 tris (4 модулі) | Орієнтовна 3D-геометрія |
| `forge-nvme-m2` | Накопичувач M.2 2280 NVMe з радіатором | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~420 tris | Орієнтовна 3D-геометрія |
| `forge-psu-modular` | Модульний БЖ + 24-pin та 12VHPWR/PCIe кабелі | Оригінальна процедурна геометрія (`TubeGeometry`) | FORGE Team (Antigravity) | MIT | ~2 900 tris | Орієнтовна 3D-геометрія |
| `forge-fans-chassis` | Корпусні вентилятори (3×120 мм фронт + 1×120 мм тил) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~4 800 tris | Орієнтовна 3D-геометрія |

**Фактичний виміряний бюджет повного кадру (включно з 2048×2048 shadow pass, `ExtrudeGeometry` фасками, `InstancedMesh` оптимізацією та 4× MSAA + Bloom):** `559` draw calls (Hero, −42% від початкових 964), `117 548` трикутників у кадрі на `RTX 2070` при **144 FPS (`6.9 ms`, `p95 7.0 ms`)**; 0 зовнішніх завантажень текстур або шрифтів у runtime (100% автономність OFFLINE).

Для AIO типорозмір монтування і схема вентиляторів відповідають класу радіатора з каталогу. Зокрема, [ARCTIC Liquid Freezer III 240](https://www.arctic.de/en/Liquid-Freezer-III-240/ACFRE00134A) має вентилятори 2 × 120 мм. Монтажний розмір 240 мм і повна довжина корпусу з торцевими камерами (277 мм у цього виробу) — різні характеристики. Модель показує першу. Для відсутнього або непідтримуваного розміру використовується типова процедурна геометрія 360 мм.

## 2. Іконки та шрифти

| Ресурс | Джерело | Ліцензія | Offline-поведінка |
|---|---|---|---|
| `lucide-react` | https://lucide.dev | ISC License | Збирається локально у bundle |
| Custom FORGE Geometric SVG Icons | Оригінальні SVG у `desktop/src/components/Icons.tsx` | MIT | Вбудовані у код |
| Inter, JetBrains Mono (`@fontsource/*`) | Локальні npm-пакети Fontsource (WOFF2 у bundle) | SIL Open Font License 1.1 | 100% локальне завантаження OFFLINE без зовнішніх мережевих запитів |

## 3. План розширення (P1 / M5)
За потреби підключення зовнішніх `.glb` моделей (наприклад, деталізовані корпуси або кастомні радіатори) допускаються лише ресурси з ліцензією **CC0** або **CC-BY 4.0** (із записом атрибуції у цьому файлі), стиснені через Draco/Meshopt, без платних бібліотек і без торговельних марок третіх сторін без дозволу.
