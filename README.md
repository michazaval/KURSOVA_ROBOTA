# FORGE
**PC Building Studio** · Windows Desktop · Java OOP

> Конфігуратор персонального комп’ютера з перевіркою сумісності комплектуючих

FORGE — навчальний проєкт інтерактивного підбору комплектуючих, перевірки сумісності, візуалізації збірки та порівняння пропозицій українських магазинів.

**Статус:** офлайн-прев’ю для Windows x64. Докази перевірок і незакриті вимоги наведено в [матриці приймань](tests/acceptance.md).

## Як запустити на Windows

1. Завантажте portable ZIP для Windows x64 зі сторінки [Releases](https://github.com/michazaval/KURSOVA_ROBOTA/releases), коли власник опублікує збірку. Звірте SHA-256 із файлом поруч з архівом.
2. Розпакуйте весь ZIP в окрему теку і двічі клацніть **FORGE.exe**. Теки **jre**, **api** та **resources** мають залишатися поруч. Пакет містить Java 21.
3. Якщо SmartScreen попереджає про невідомого видавця, перевірте джерело та контрольну суму. Для перевіреного архіву оберіть «Докладніше» → «Все одно виконати».
4. FORGE працює офлайн. Збірки, каталог та імпортовані ціни зберігаються у **%APPDATA%\forge\data**. Для повного перенесення закрийте FORGE і скопіюйте профіль **%APPDATA%\forge** цілком. Поточний вибір збірки та її бюджет зберігаються у профілі Electron поряд із текою data.

Відомі обмеження зібраного прев’ю наведено в [CHANGELOG](CHANGELOG.md). Стан вимог до 1.0 зафіксовано в [чернетці приміток](docs/RELEASE-1.0.md).

### Запуск із вихідного коду

Потрібні JDK 21, Maven 3.9+ та Node.js 22. Запустіть у PowerShell із кореня репозиторію.

```powershell
mvn -B clean install
cd desktop
npm ci
npm run build
$env:FORGE_API_JAR = (Resolve-Path ..\desktop-api\target\forge-desktop-api-0.1.0-SNAPSHOT.jar).Path
npx electron .
```

Команди збірки та діагностики наведено в [docs/BUILD.md](docs/BUILD.md).

## Product vision
- **Studio:** immersive 3D-конфігуратор з анімованим складанням, розбиранням та інтерактивними інструкціями.
- **Workspace:** практичний каталог, порівняння, діагностика, ціни та компактний 3D-перегляд; спільний стан збірки зі Studio.
- **Compatibility:** Java-правила апаратної, фізичної та електричної сумісності; оцінки охолодження й продуктивності з явними обмеженнями.
- **Market:** актуалізація цін у гривнях, наявність, прямі посилання, історія цін — за доступності дозволених джерел.
- **Copilot:** Qwen на окремому сервері з RTX 2070; пояснення перевірених результатів Java, RAG, контрольовані інструменти.
- **Academy:** пояснення для початківців, покрокові гайди та експертний режим.

## Architecture
Java 21 + Spring Boot (локальний API та серверні модулі); React + TypeScript + Electron; Three.js / React Three Fiber; Tailwind CSS, Motion; JSON / Jackson для каталогу та збереження збірок; SQLite для кешу та історії цін — лише з бонусом B1. Остаточні версії залежностей визначаються після технічного spike.

Курсова версія працює повністю офлайн, ціни — з локального файлу з датою, графіка лише Ultra. Живі ціни магазинів і Copilot на сервері з Cloudflare Tunnel — відкладені бонуси після P0 (PRD v1.2). Бюджет нових витрат — 0 €, ціль першої версії — 96 годин інтенсивної розробки, P0 — до 48-ї години (не гарантія повного Ultimate). Модель не є джерелом істини для сумісності.

## Documentation
- [PRD](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [UML-діаграми](docs/UML.md) · [Збірка та запуск](docs/BUILD.md)
- [Design brief](docs/DESIGN.md)
- [Roadmap](docs/ROADMAP.md)
- [Data and AI](docs/DATA_AI.md)
- [Academic requirements](docs/ACADEMIC.md)
- [Agent instructions](AGENTS.md)
- [Contribution guide](CONTRIBUTING.md)

## Development
Потрібні JDK 21 і Maven 3.9+. Збірка й тести Java-ядра та локального API:
```
mvn install
```
Повні інструкції (збірка, тести, запуск API, пакування): [docs/BUILD.md](docs/BUILD.md). Контракт локального API:
[docs/api/CONTRACT.md](docs/api/CONTRACT.md). Діаграми класів (UML, Mermaid): [docs/UML.md](docs/UML.md).

Проєкт для курсової роботи. Ліцензія на поширення ще не визначена.
