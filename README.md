# FORGE
**PC Building Studio** · Windows Desktop · Java OOP

> Конфігуратор персонального комп’ютера з перевіркою сумісності комплектуючих

FORGE — навчальний проєкт інтерактивного підбору комплектуючих, перевірки сумісності, візуалізації збірки та порівняння пропозицій українських магазинів.

**Статус:** M0 — проєктування. Нижче описано цільовий функціонал, а не готову програму.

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

## Як запустити на Windows

Опублікованого релізу ще немає, а збірку **не перевіряли на справжній Windows-машині** (усі перевірки — на Linux).

### Готовий portable-архів `FORGE-<версія>-win-x64.zip`
1. Розпакуйте архів **повністю** в теку з правом запису. Не запускайте програму з вікна ZIP.
2. Двічі клацніть `FORGE.exe`. Java вже в архіві (тека `jre`), окремо нічого встановлювати не потрібно.
3. Програма не підписана: якщо з’явиться SmartScreen («Windows protected your PC»), відкрийте «More info» і натисніть
   «Run anyway» (в українській Windows назви можуть відрізнятися).
4. Дані (каталог, збірки, імпортовані ціни) лежать у `%APPDATA%\FORGE\data`. Щоб почати з чистого стану, закрийте FORGE
   і видаліть або перейменуйте цю теку (профіль від ранішої збірки зберігає свій старий каталог).

Архів збирається скриптом `packaging/build-portable.sh` на Linux, див. [docs/BUILD.md](docs/BUILD.md).

### Запуск із вихідного коду
Потрібні JDK 21 (команда `java` у `PATH`), Maven 3.9+ і Node.js 22. У PowerShell з кореня репозиторію:
```powershell
mvn -B clean install
cd desktop
npm ci
npm run build
$env:FORGE_API_JAR = (Resolve-Path ..\desktop-api\target\forge-desktop-api-0.1.0-SNAPSHOT.jar).Path
npx electron .
```
При запуску з коду дані лежать окремо від архіву, у `%APPDATA%\forge-desktop\data`.

Якщо замість каталогу з’явився екран «Локальний сервіс Java Core недоступний»: для архіву перевірте, що поруч із
`FORGE.exe` є `jre\` та `api\forge-desktop-api.jar`; для запуску з коду — `java -version` і змінну `FORGE_API_JAR`.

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
