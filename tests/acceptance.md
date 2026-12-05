# FORGE — матрица приёмки

База требований — PRD v1.2 в `develop` и решение владельца в #3 о превью. Начало 01.12.2026 20:46 по Киеву. Каждый критерий требует фактического прогона и записи результата. Критерии — в первых двух таблицах, фактическое состояние и доказательства — в разделе «Состояние на `develop`».

| Час | Дата и время, Киев | Приёмка |
|---|---|---|
| 4 | 02.12 00:46 | Согласование локального контракта Java и Electron IPC. |
| 30 | 03.12 02:46 | PR с реальным каталогом и отдельные небольшие PR с локальными ценами по #17. Ревью Claude. |
| 36 | 03.12 08:46 | GitHub pre-release v0.1-preview. Windows portable ZIP с Java, интегрированные Java API и Obsidian UI. Внешний PASS #6/#10 до merge. Бюджет и цены включать после merge нужных PR с данными, указывать фактическое покрытие и результат smoke. |
| 40 | 03.12 12:46 | P0 code-complete и решение installer/portable. |
| 48 | 03.12 20:46 | Офлайн-сборка и доказательства FR01–FR10. |
| 72 | 04.12 20:46 | Решение по B2 после прохождения P0, с учётом B1. |
| 88 | 05.12 12:46 | Feature freeze, P1 и NFR01. В релиз входят только завершённые и проверенные бонусы. |
| 96 | 05.12 20:46 | Release candidate и отчёт с фактическими прогонами. |

| ID | Приоритет | Как принять |
|---|---|---|
| FR01 | P0 | Чистая Windows-VM без Java и IDE. Распаковать portable ZIP и запустить двойным кликом. Проверить встроенный Java runtime, закрытие без оставшегося процесса и повторный запуск; для финала допускается installer или раскрытый portable fallback. |
| FR02 | P0 | В поставке 60–100 реальных моделей, по ≥7 в каждой из 8 стандартных категорий, URL производителя, статус верификации, значимые поля заполнены или неизвестны. Проверить CRUD, дубли ID, неверную единицу и битый JSON, сравнить каталог до и после отклонения. |
| FR03 | P0 | Совместить текст, два диапазона, сортировку и совместимые позиции. Сверить ID и порядок, проверить пустую выдачу. |
| FR04 | P0 | Создать, изменить, дублировать, удалить, сохранить и загрузить сборку. После рестарта сверить ID, количество и выбор. Испорченный импорт не меняет сохранённые данные. |
| FR05 | P0 | Просмотреть Java-модель, инкапсуляцию, полиморфизм правил. Проверить AM5/LGA1700, DDR, габариты, разъёмы/БП, накопители и отсутствие данных BIOS. Сверить статусы и причины по каждому правилу. |
| FR06 | P0 | Переключать Studio ↔ Workspace после изменения сборки, фильтров и выбранного компонента. Проверить общий state и сохранение выбора. |
| FR07 | P0 | На Windows повернуть, приблизить и выбрать компонент, изменить конфигурацию и показать exploded view. Проверить Ultra, reduced motion и спокойное указание приближённой геометрии. |
| FR08 | P0 | Отключить сеть, завершить путь новичка и открыть локальные гайды. Проверить редактирование в режиме эксперта и отклонение конфликтующих деталей. |
| FR09 | P0 h48 | (a) Нет цен → совместимый подбор по назначению, UNKNOWN, без ценового итога и фильтра. (b) LOCAL → FITS/OVER с датой; записи старше 30 дней помечены. (c) Смешанные цены → частичная сумма, число непроставленных строк. При бюджете 10 000 UAH, известной сумме 8 000 UAH и одной строке без цены ожидается UNKNOWN; при известной сумме 11 000 UAH с той же пропущенной ценой ожидается OVER. (d) Только MANUAL → FITS/OVER с manual и enteredAt. (e) JSON roundtrip сохраняет ручную цену, источник и дату. (f) MANUAL побеждает LOCAL, итог помечается по слабейшему источнику. (g) Невалидный CSV отклоняется без потери данных. Проверить количество, tie-break по ID, отсутствие подходящей сборки и UNKNOWN совместимость. |
| FR10 | P0 h48 | Для полного PASS сверить множества ID каталога и CSV. Для каждой поставляемой цены проверить UAH, продавца, точный URL и observedAt по модели. Для частичного превью указать число покрытых ID и проверить честный статус «ціна невідома» на позиции без подтверждённой цены. Импорт UTF-8 с или без BOM и заголовком: `componentId;priceUah;seller;url;observedAt`. Проверить обе десятичные формы, ISO дату, обязательный URL в поставке и необязательный в импорте. Дубли компонента/продавца: только новейшая дата, затем минимум по продавцам. Проверить транзакционный отказ при неизвестном ID, неверном разделителе, отрицательной цене или дате. LOCAL не показывает наличие. |
| FR11 | Bonus B2 | Повторить RTX 2070 с реальными Java tool calls, проверкой недоверенного текста и недопустимого вызова, стримингом, отменой, подтверждением, повторной Java-валидацией и отказом сервера. |
| FR12a | Bonus B2 | Отрицательные health-фикстуры → OFFLINE, редиректы не выполняются, таймаут не блокирует правки, incompatible прекращает retry до рестарта. |
| FR12b | Bonus B2 | HTTPS health владельца: анонимный 200 JSON с no-store, без challenge, up/down клиента и закрытый raw inference. |
| FR12c | Bonus B2 | Mock health + snapshot: ok/degraded ONLINE с отдельным состоянием сервисов, reconnect/backoff, атомарное обновление каталога и сохранение последней валидной версии и сборки. |
| FR13 | P1 | Проверить съёмные панели, пресеты камеры и анимацию сборки. |
| FR14 | P1 / Bonus B1 | Проверить upgrade и value ranking по известным ценам. История и сравнение продавцов только при B1. |
| FR15 | Вне scope v1.2 | Расширенный каталог и FPS-прогноз исключены. |
| NFR01 | | Записать FPS и распределение frame time на Windows с GPU/драйвером, разрешением и сценой. Сверить 60 FPS для обычного UI. |
| NFR02 | | На согласованном SSD замерить холодный запуск и p95 по 30 операциям фильтрации и валидации. Предлагаемые цели 10 с / 200 мс / 300 мс. |
| NFR03 | Bonus B2 | Задержать remote health и оборвать соединение. Проверить отзывчивость UI, отмену и лимит backoff. |
| NFR04 | | В portable-профиле проверить отсутствие внешних сетевых запросов, отсутствие секретов в логах, узкий IPC, loopback Java и безопасные ссылки. Для B2 дополнительно проверить TLS, auth, лимиты, loopback inference и отказ недопустимых LLM-операций. |
| NFR05 | | Пройти основной сценарий клавиатурой, проверить фокус, контраст, reduced motion, пропуск интро и украинские строки. |
| NFR06 | | Аудит происхождения ассетов и лицензий, сборка из чистого checkout по инструкции, фактические логи и скриншоты. |

## Состояние на `develop` `7453b29` (03.12.2026, около 20:00 по Киеву)

Все прогоны ниже — Linux x86_64, JDK 21, Maven 3.9.12, Node 22.14.0. **Ни один критерий не проверен на Windows**, поэтому «PASS (авто)» означает только пройденные автоматические и API-проверки, а не финальную приёмку.

| Прогон | Результат |
|---|---|
| `mvn -B clean install` | BUILD SUCCESS; core 197 (3 пропущены: все `CuratedBudgetFlowTest`, нет файла цен), desktop-api 25 |
| `cd desktop && npm ci && npm run typecheck && npm test && npm run build` | успешно; Vitest 47/47 в 6 файлах |
| `electron . --forge-smoke-test --forge-smoke-java` с собранным jar | `FORGE_ELECTRON_SMOKE_OK`, `apiStatus 200` |
| E2E Electron + Java из PR #51 (`a878f6b`, **не влит**) поверх `develop` | 2/2 (journey 1 и 2) |
| `python3 packaging/installer/test_uninstall_manifest.py` | 3 теста OK |

| ID | Состояние | Доказательства в `develop` | Чего не хватает |
|---|---|---|---|
| FR01 | PENDING | `packaging/build-portable.sh`, `build-installer.sh`, `docs/PACKAGING.md`; `javaApi.test.ts` «prefers the bundled JRE and jar next to the executable». Черновой (не опубликованный) pre-release v0.1-preview из `54cc09b`, ZIP SHA-256 `d5e95e988a34838b11eff053da6b5527080fea4a712c4013a940f7a1de552582` | Запуск на чистой Windows (#24) не выполнялся; архив старше текущего `develop` и без цен |
| FR02 | PASS (авто) | `CuratedDataTest`, `CuratedMotherboardTest`: 61 модель, 7–9 в каждой из 8 категорий, у всех URL и `VERIFIED`; `DesktopApiIntegrationTest.catalogCrudValidatesAndNeverDamagesExistingData`; `JsonPersistenceTest.failedImportLeavesMemoryAndFileUnchanged`; `catalogCrud.test.tsx` | URL производителей повторно по сети не открывались |
| FR03 | PASS (авто) | `SearchServiceTest`, `CompatibleOnlyRegressionTest`, `DesktopApiIntegrationTest.searchCombinesCategoryRangeEqualsAndSort`. Живой запрос: CPU, текст `ryzen`, ядра 8–16, boost 5,2–6, сортировка по boost по убыванию, совместимые с B650E-E → `7900x-box` (5,6), `7700x-box` (5,4), `7700-tray` (5,3); несуществующий текст → пусто | — |
| FR04 | **ЧАСТИЧНО** | `DesktopApiIntegrationTest.buildsSurviveRestartAndExportImportRoundTrips`, `buildLifecycleWithCompatibilityAndStaleRevision`; `JsonPersistenceTest.corruptedBuildFileIsReportedAndOthersStillLoad`; живой прогон API: дублирование, удаление, состав и ручная цена после рестарта | В интерфейсе одна сборка: **нет действий «дублировать», «удалить», «новая сборка»** (поиск по `desktop/src`; в ветках #47, #44, #59, #71 тоже не найдено) |
| FR05 | PASS (авто) | `CompatibilityRulesTest` (в т. ч. `am5CpuOnLga1700BoardIsConflictWithExplanation`, `ddr4KitOnDdr5BoardIsConflict`, `tooLongGpuIsConflictAndExactFitPasses`, `missingEightPinIsConflict`, `tooManyNvmeDrivesIsConflict`, `missingBiosDataIsUnknown`), `CompatibilityEngineTest`, `ReviewRegressionTest`, `UmlConsistencyTest` | — |
| FR06 | **ЧАСТИЧНО** | `uiIntegration.test.tsx` (переход в Studio с тем же вердиктом бюджета); journey 2 в E2E #51 | Проверка сохранения фильтров и выбора при многократном переключении живёт в невлитом #51; на Windows не проверено |
| FR07 | PENDING | Smoke Electron; в E2E #51 проверяется наличие canvas. В Vitest 3D заменён заглушкой | Ручная проверка orbit/zoom/выбор/exploded на Windows; полировка и тест батчинга — PR #44 (не влит) |
| FR08 | **ЧАСТИЧНО** | `GuideServiceTest`, `DesktopApiIntegrationTest.guidesAndGlossaryAreServedOffline`; `uiIntegration.test.tsx` «wires FR09 Java POST /api/v1/recommendations inside BeginnerGuide…»; `NoOutboundNetworkTest` | Пошаговые гайды и поиск по глоссарию в интерфейсе — PR #47 (не влит) |
| FR09 | **ЧАСТИЧНО** | (a)–(g): `LocalPriceTest` (`a_…`, `b_…`, `c_…`, `d_and_f_…`, `e_…`, `g_…`), `BudgetEvaluatorTest` (`a_…`–`f_…`), `DesktopApiIntegrationTest.csvPriceImportDrivesBudgetWithLocalSourceAndRejectsBadFiles`, `manualPricesDriveBudgetAndSurviveExport`, `storeAndFixtures.test.ts` case (a)–(d/e/f); `BudgetAwareRecommendationTest`. Живой пример из таблицы: бюджет 10 000, одна строка без цены → при известных 8 000 `UNKNOWN`, при 11 000 `OVER` | (b) на поставляемом файле цен: `CuratedBudgetFlowTest` пропущен в `develop`; со стеком цен `55f5cb2` (не влит) 3/3 проходили |
| FR10 | **НЕ ВЫПОЛНЕНО** | Импорт: `LocalPriceTest.importAcceptsCommaDecimalsBomCrlfAndOptionalUrl`, `shippedFileRequiresUrl`, `latestObservedAtWinsPerSellerAndLowestSellerPriceIsUsed`, `g_invalidCsvIsRejectedAndLeavesPriorPricesIntact`, `thirtyDayBoundaryIsInclusiveOfDay30`. Живой прогон: неизвестный ID, запятая-разделитель, отрицательная цена, неверная дата → 400, прежняя цена на месте | **В `develop` нет поставляемого файла цен.** В стеке #40–#50 (`55f5cb2`) 36 цен на 36 из 61 модели: после его влития остаётся частичное покрытие (25 без цены) |
| FR13 | ЧАСТИЧНО (P1) | Базовые скрытие стекла, пресеты камеры и exploded view в `develop` (автотеста 3D нет) | PR #44; визуальная проверка на Windows |
| FR14 | ЧАСТИЧНО (P1) | `UpgradeAdvisorTest`, `DesktopApiIntegrationTest.upgradeSuggestionsUseKnownPricesAndLeaveTheBuildUntouched` | Панель апгрейдов — PR #59 поверх #44 (не влиты) |
| NFR01 | PENDING | — | Замеры на эталонной Windows; Linux-замеры есть только в PR #44 |
| NFR02 | PENDING | — | Холодный старт и p95 по 30 операциям не измерялись |
| NFR04 | ЧАСТИЧНО | `ApiGuardFilterTest`, `NoOutboundNetworkTest`, `apiClientAndElectron.test.ts` (sandbox, allowlist IPC, безопасные ссылки) | Наблюдение сети на Windows; ограничения пакетной Java и проверка отправителя IPC — PR #63 (не влит) |
| NFR05 | ЧАСТИЧНО | Украинский интерфейс и reduced motion в коде | Прохождение сценария клавиатурой, фокус и контраст на Windows |
| NFR06 | ЧАСТИЧНО | `docs/BUILD.md`; сборка из клона репозитория по командам выше; `data/catalog/README.md` | Аудит лицензий ассетов, скриншоты |

### Отложенные бонусы — не являются условиями релиза

| Бонус | Требования | Состояние |
|---|---|---|
| B1 — живые цены | история и сравнение продавцов из FR14, journey 3 | **Отложен.** В коде только точки расширения; `/api/v1/offers/**` отвечает 501 (`DesktopApiIntegrationTest.localHealthReportsServiceAndNoNetworkRoutesExist`) |
| B2 — Qwen, сервер, туннель | FR11, FR12a, FR12b, FR12c, NFR03, journey 4 | **Отложен.** В `core` есть только классификатор ответа health (`HealthClassifierTest`), сетевого клиента нет; `/api/v1/assistant/**` отвечает 501 |

## Smoke v0.1-preview на Windows

Для превью выполнить [чек-лист из десяти шагов в #24](https://github.com/michazaval/KURSOVA_ROBOTA/issues/24#issuecomment-7347786279).
Записать SHA-256 артефакта, Windows build, результат по каждому шагу и итоговый вердикт PASS/NO PASS. До прогона состояние PENDING. Черновой архив из `54cc09b` не содержит цен и более поздних изменений `develop`: после влития цен его нужно пересобрать и проверять новый.
В релизных заметках h36 явно пометить сборку как `preview, not final`. Перечислить вошедшие в конкретный ZIP функции и данные, а также отсутствующие возможности. Полный P0 критерий проверяется на h48.

Health-фикстуры [B2](fixtures/bonus-b2/health/README.md) относятся к #4 и не выполняются как условие офлайн-превью или P0 h48.
