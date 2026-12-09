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
| `forge-mobo-atx-v1` | Материнські плати ATX, Micro-ATX та Mini-ITX (AM5 / LGA1700) | Оригінальна процедурна геометрія + canvas PCB-текстура | FORGE Team (Antigravity) | MIT | ~4 600 tris | Орієнтовна 3D-геометрія |
| `forge-cpu-ihs-v1` | Процесор (AM5 notched IHS / LGA1700 rect IHS) | Оригінальна процедурна геометрія + canvas маркування | FORGE Team (Antigravity) | MIT | ~680 tris | Орієнтовна 3D-геометрія |
| `forge-cooler-air-dual` | Повітряні кулери, включно з однобаштовим Arctic Freezer 36 | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~5 200 tris | Орієнтовна 3D-геометрія |
| `forge-cooler-aio-360` | СВО AIO 120–420 мм з монтажним розміром каталогу | Оригінальна процедурна геометрія | FORGE Team | MIT | Залежить від кількості вентиляторів | Розмір монтажу та габарит радіатора розрізняються |
| `forge-gpu-dual-267` | Відеокарта 2-Fan Compact (267 мм, 2.5 слота) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~4 100 tris | Орієнтовна 3D-геометрія |
| `forge-gpu-tri-336` | Відеокарта 3-Fan Flagship (336 мм, 3.5 слота) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~5 900 tris | Орієнтовна 3D-геометрія |
| `forge-ram-ddr5` | Модулі DDR5 (2×16 / 4×16 ГБ із радіаторами) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~1 600 tris (4 модулі) | Орієнтовна 3D-геометрія |
| `forge-nvme-m2` | Накопичувач M.2 2280 NVMe з радіатором | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~420 tris | Орієнтовна 3D-геометрія |
| `forge-psu-modular` | Модульний БЖ + 24-pin та 12VHPWR/PCIe кабелі | Оригінальна процедурна геометрія (`TubeGeometry`) | FORGE Team (Antigravity) | MIT | ~2 900 tris | Орієнтовна 3D-геометрія |
| `forge-fans-chassis` | Корпусні вентилятори (3×120 мм фронт + 1×120 мм тил) | Оригінальна процедурна геометрія | FORGE Team (Antigravity) | MIT | ~4 800 tris | Орієнтовна 3D-геометрія |

**Історичний вимір прототипу, перед Design 1.0 (включно з 2048×2048 shadow pass, `ExtrudeGeometry` фасками, `InstancedMesh` оптимізацією та 4× MSAA + Bloom):** `559` draw calls (Hero, −42% від початкових 964), `117 548` трикутників у кадрі на `RTX 2070` при **144 FPS (`6.9 ms`, `p95 7.0 ms`)**; 0 зовнішніх завантажень текстур або шрифтів у runtime (100% автономність OFFLINE).

Геометрія Design 1.0 залишається ілюстративною. Вона не замінює діагностику сумісності Java. Для вибраних моделей типорозміри й зовнішні ознаки звірено зі специфікаціями виробників:

- Розміри корпусів радіаторів Liquid Freezer III та схеми вентиляторів. [240](https://www.arctic.de/en/Liquid-Freezer-III-240/ACFRE00134A), [280](https://www.arctic.de/en/Liquid-Freezer-III-280/), [360](https://www.arctic.de/en/Liquid-Freezer-III-360/ACFRE00136A), [420](https://www.arctic.de/en/Liquid-Freezer-III-420).
- Однобаштовий Freezer 36 з двома вентиляторами в конфігурації push-pull. [ARCTIC Freezer 36](https://www.arctic.de/en/Freezer-36).
- Висота та дифузор модулів Fury Beast. [Звичайний модуль](https://www.kingston.com/datasheets/KF560C36BBE2K2-32.pdf), [варіант RGB](https://www.kingston.com/unitedkingdom/en/memory/gaming/kingston-fury-beast-ddr5-rgb-memory).
- Фронтальні панелі Define й North та габарит Torrent. Бічна панель Студії лишається прозорим оглядовим зрізом для демонстрації вмісту. [Define 7 Compact](https://www.fractal-design.com/products/cases/define-series/define-7-compact/define-7-compact-black-solid/), [North](https://www.fractal-design.com/products/cases/north-series/north/north-charcoal-black/), [Torrent](https://www.fractal-design.com/products/cases/torrent-series/torrent/torrent-black-solid/).

Фон повноекранної Студії `desktop/src/scene/assets/studio-cyclorama.webp` створено вбудованим ImageGen для FORGE. Вихідне зображення 1536 × 1024 перекодовано у WebP і включено до збірки. Компактний перегляд та резервний фон використовують локальний Canvas. Підлогове світло лишається окремою процедурною текстурою.

<details>
<summary>Промпт генерації фону</summary>

Ultra-refined landscape 3:2 photographic backdrop plate for a flagship black PC tower configurator, a restraint-first high-end industrial design product launch. Show ONLY an empty seamless studio with an impeccably smooth satin-matte graphite cyclorama. The scene must feel like the blank stage in a world-class commercial product film. Very deep warm neutral charcoal base, a large feather-soft controlled warm silver light gradient falling from upper center-right across the empty backdrop behind the future black tower, with a tiny tone of warm champagne at its edge, almost monochrome. No brown room, no visible wall texture, no plaster, no brick, no concrete grain, no speckling, no vignette rings, no wall line, no architectural elements. The light transition should feel completely optically smooth and should occupy the sides of the composition, but keep the center subtly luminous enough for separation from a black object. Darker outer 12 percent. The lower fifth is the softly lit dark satin studio floor, continuous with the wall, barely discernible curved horizon, no shiny reflections or pools of orange. Restrained depth from controlled photographic lighting and no other visual decoration. No product, no PC, no stand or podium, no people, no furniture, no text, no logos, no luminaires, no exaggerated dramatic beams or spotlights. The picture will sit behind a large interactive computer and behind a dark UI. For a premium finished app the backdrop should stay quiet, pristine, and dark enough to let the hardware lead.

</details>

## 2. Іконки та шрифти

| Ресурс | Джерело | Ліцензія | Offline-поведінка |
|---|---|---|---|
| `lucide-react` | https://lucide.dev | ISC License | Збирається локально у bundle |
| Custom FORGE Geometric SVG Icons | Оригінальні SVG у `desktop/src/components/Icons.tsx` | MIT | Вбудовані у код |
| Inter, Manrope, JetBrains Mono (`@fontsource/*`) | Локальні npm-пакети Fontsource (WOFF2 у bundle) | SIL Open Font License 1.1 | 100% локальне завантаження OFFLINE без зовнішніх мережевих запитів |

## 3. План розширення (P1 / M5)
За потреби підключення зовнішніх `.glb` моделей (наприклад, деталізовані корпуси або кастомні радіатори) допускаються лише ресурси з ліцензією **CC0** або **CC-BY 4.0** (із записом атрибуції у цьому файлі), стиснені через Draco/Meshopt, без платних бібліотек і без торговельних марок третіх сторін без дозволу.
