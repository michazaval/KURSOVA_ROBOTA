# FORGE — Матеріали для живого захисту (#56)

Цей каталог містить редаговану 12-слайдову презентацію українською мовою у візуальній системі **01 Obsidian Monolith**, побудовану виключно на реальних скриншотах та перевірених метриках збірки FORGE.

## Склад матеріалів
- **[`presentation.html`](presentation.html)** — повністю автономна інтерактивна HTML-презентація (12 слайдів, 16:9, нуль зовнішніх CDN/шрифтів, працює 100% офлайн).
  - Навігація: `←` / `→`, `Space`, `PageUp` / `PageDown`, `Home` / `End`.
  - Повноекранний режим: клавіша `F` або кнопка «Повний екран».
  - Експорт у PDF: `Ctrl+P` / «Друк у PDF» (кожен слайд автоматично розміщується на окремій сторінці `1280×720` без панелі керування).
- **[`slides.md`](slides.md)** — текстова Markdown-версія тих самих 12 слайдів із нотатками доповідача для швидкого редагування або конвертації (Marp / Slidev / Pandoc).
- **[`assets/`](assets/)** — 5 реальних PNG-скриншотів (`1440×834`), знятих із реальної збірки **`develop` (`54cc09b`)** (Electron 45.5.0 + живий Spring Boot `forge-desktop-api-0.1.0-SNAPSHOT.jar` із чистим `--data-dir`, засіяним реальним 61-компонентним каталогом `data/catalog/catalog.json`, без моків і без вигаданих цін — ціни чесно показані як `UNKNOWN`, бо файл цін іще не злитий у `develop`; GPU RTX 2070):
  1. `01-studio-hero.png` — режим «Студія» (`Ryzen 9 7900X Box` + `ASUS ROG STRIX B650E-F` + `MSI RTX 5080 16G` + `Define 7 Compact` + `Arctic LF III 240`, 8/8 `PASS`, телеметрія `541 draws / 113 684 tris / 60 FPS`, ціни `UNKNOWN`);
  2. `02-studio-exploded.png` — режим «Розбір» (`Exploded View`, `342 draws / 74 642 tris / 57 FPS`);
  3. `03-workspace-catalog.png` — режим «Робоча область» (реальний каталог відеокарт `MSI RTX 5050–5080`, What-If `Без CONFLICT` / `CONFLICT`, діагностика `PASS`, ціни `UNKNOWN`);
  4. `04-diagnostics-conflict.png` — реальний `CONFLICT` від Java `FormFactorRule` («Корпус не підтримує плати формату ATX.»: ATX-плата у Micro-ATX корпусі `Fractal Design Pop Mini Air RGB`, червоне підсвічування плати в 3D);
  5. `05-beginner-guide.png` — офлайн-гід `BeginnerGuide` із живим викликом Java `POST /api/v1/recommendations` (`GAMING`) на 61-компонентному каталозі («бюджет не перевірено — немає цін»).
