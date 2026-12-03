import { LOCAL_PRICE_HEADER } from './localPrices';

/**
 * Standardized Ukrainian error & empty-state messages with concrete next actions (PRD v1.2, #67).
 * Never fabricates demo components, prices, or compatibility verdicts.
 */

export interface EmptyStateMessage {
  titleUk: string;
  detailUk: string;
  nextActionUk: string;
}

export const JAVA_START_CHECKLIST_UK: readonly string[] = [
  'Розпакуйте архів FORGE повністю — поруч із FORGE.exe мають бути тека jre/ та файл api/forge-desktop-api.jar.',
  'Перевірте, що Windows SmartScreen або антивірус не заблокували запуск FORGE.exe чи java.exe.',
  'Натисніть «Повторити підключення» нижче — після старту сервісу каталог і збірка завантажаться автоматично.',
];

export const BUILD_IMPORT_NEXT_ACTION_UK =
  'Поточну збірку не змінено. Перевірте структуру файлу (schemaVersion: 1) або оберіть інший JSON.';

export const CSV_IMPORT_NEXT_ACTION_UK = `Попередні ціни збережено. Очікуваний заголовок із роздільником ";": ${LOCAL_PRICE_HEADER}`;

export const NO_PRICES_NEXT_ACTION_UK =
  'Невідома ціна ніколи не прирівнюється до 0 ₴ — імпортуйте CSV або введіть ручну ціну.';

export const STUDIO_NO_PRICES_HINT_UK =
  'Ціни не задано — імпортуйте CSV у верхній панелі або введіть ручну ціну в інспекторі.';

export const PARTIAL_PRICES_NEXT_ACTION_UK =
  'Додайте ручну ціну для позицій без ціни або імпортуйте оновлений CSV.';

export interface NoUpgradeContext {
  isEmptyBuild?: boolean;
  hasConflict?: boolean;
  unpricedSkipped?: number;
  extraBudgetUah?: number | null;
  overBudgetCount?: number;
}

/**
 * Standardized Ukrainian empty-state guidance when FR14 upgrade advisor returns 0 proposals.
 * Mirrors `UpgradeAdvisor.java` (PR #57) and `UpgradePanel.tsx` (PR #59) so every empty outcome
 * states an honest reason and a concrete next action.
 */
export function describeNoUpgradeState(ctx: NoUpgradeContext): EmptyStateMessage {
  if (ctx.isEmptyBuild) {
    return {
      titleUk: 'Немає компонентів для апгрейду',
      detailUk: 'Збірка порожня — спершу додайте комплектуючі, щоб шукати сумісні покращення.',
      nextActionUk: 'Оберіть деталі в «Робочій області» або скористайтеся «Гідом» для стартової конфігурації.',
    };
  }
  if (ctx.hasConflict) {
    return {
      titleUk: 'Спершу виправте конфлікти сумісності',
      detailUk:
        'У поточній збірці є CONFLICT, тому покращення пропонуються лише без нових проблем сумісності.',
      nextActionUk: 'Відкрийте вкладку «Діагностика», замініть несумісний вузол і повторіть пошук апгрейдів.',
    };
  }
  if ((ctx.unpricedSkipped ?? 0) > 0) {
    const hasBudgetLimit =
      (ctx.overBudgetCount ?? 0) > 0 ||
      (typeof ctx.extraBudgetUah === 'number' && Number.isFinite(ctx.extraBudgetUah) && ctx.extraBudgetUah > 0);
    return {
      titleUk: 'Сумісних апгрейдів за відомими цінами не знайдено',
      detailUk: `Пропущено кращих сумісних компонентів без відомої ціни: ${ctx.unpricedSkipped}. FORGE не оцінює апгрейди без реальних цін.`,
      nextActionUk: hasBudgetLimit
        ? 'Імпортуйте CSV-файл локальних цін або збільште ліміт бюджету на заміну.'
        : 'Імпортуйте CSV-файл локальних цін або введіть ручні ціни, щоб врахувати пропущені моделі.',
    };
  }
  if (
    (ctx.overBudgetCount ?? 0) > 0 ||
    (typeof ctx.extraBudgetUah === 'number' && Number.isFinite(ctx.extraBudgetUah) && ctx.extraBudgetUah > 0)
  ) {
    return {
      titleUk: 'Жодне покращення не вкладається в заданий ліміт',
      detailUk: 'У каталозі немає сумісної заміни вищого рівня в межах указаної суми за відомими цінами.',
      nextActionUk: 'Збільште ліміт вартості заміни або залиште поле порожнім, щоб побачити всі доступні варіанти.',
    };
  }
  return {
    titleUk: 'Сумісних покращень у каталозі не знайдено',
    detailUk:
      'Поточна конфігурація вже використовує найвищі сумісні моделі серед позицій із відомими цінами (або для кращих моделей немає цін).',
    nextActionUk: 'Додайте нові компоненти в редакторі каталогу (FR02) або імпортуйте актуальний CSV цін.',
  };
}
