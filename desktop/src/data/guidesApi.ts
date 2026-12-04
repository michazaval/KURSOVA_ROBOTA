import type { ComponentCategory } from '../types/domain';
import { CATEGORY_ORDER } from '../types/domain';

/**
 * Offline Guides & Glossary API client aligned 1-to-1 with Claude PR #34 (`GuideController.java`,
 * `Guide.java`, `GuideStep.java`, `GlossaryEntry.java`, `docs/api/CONTRACT.md`, FR08).
 */

export type GuideAudience = 'BEGINNER' | 'EXPERT';

export interface GuideSummaryDto {
  id: string;
  title: string;
  summary: string;
  audience: GuideAudience;
  stepCount: number;
}

export interface GuideStepDto {
  id: string;
  title: string;
  category: ComponentCategory | null;
  why: string;
  whatToCheck: string[];
  ruleIds: string[];
  glossaryIds: string[];
}

export interface GuideDto {
  id: string;
  title: string;
  summary: string;
  audience: GuideAudience;
  steps: GuideStepDto[];
}

export interface GuideStepProgressDto {
  stepId: string;
  done: boolean | null;
}

export interface GuideProgressDto {
  guideId: string;
  buildId: string;
  steps: GuideStepProgressDto[];
}

export interface ApiGlossaryEntryDto {
  id: string;
  term: string;
  shortText: string;
  detail: string;
  aliases: string[];
  related: string[];
}

export type GuidesApiResult<T> = { ok: true; data: T } | { ok: false; status: number; errorUk: string };

const VALID_CATEGORIES = new Set<string>(CATEGORY_ORDER);
const MAX_GLOSSARY_QUERY_LEN = 100;

function isStringArray(val: unknown): val is string[] {
  return Array.isArray(val) && val.every((x) => typeof x === 'string');
}

function parseGuideSummary(raw: unknown): GuideSummaryDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (
    typeof o.id !== 'string' ||
    typeof o.title !== 'string' ||
    typeof o.summary !== 'string' ||
    (o.audience !== 'BEGINNER' && o.audience !== 'EXPERT') ||
    typeof o.stepCount !== 'number' ||
    !Number.isInteger(o.stepCount) ||
    o.stepCount < 1
  ) {
    return null;
  }
  return {
    id: o.id,
    title: o.title,
    summary: o.summary,
    audience: o.audience,
    stepCount: o.stepCount,
  };
}

function parseGuideStep(raw: unknown): GuideStepDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const category =
    o.category === null || o.category === undefined
      ? null
      : typeof o.category === 'string' && VALID_CATEGORIES.has(o.category)
        ? (o.category as ComponentCategory)
        : undefined;
  if (
    typeof o.id !== 'string' ||
    typeof o.title !== 'string' ||
    category === undefined ||
    typeof o.why !== 'string' ||
    !isStringArray(o.whatToCheck) ||
    !isStringArray(o.ruleIds) ||
    !isStringArray(o.glossaryIds)
  ) {
    return null;
  }
  return {
    id: o.id,
    title: o.title,
    category,
    why: o.why,
    whatToCheck: o.whatToCheck,
    ruleIds: o.ruleIds,
    glossaryIds: o.glossaryIds,
  };
}

function parseGuide(raw: unknown): GuideDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (
    typeof o.id !== 'string' ||
    typeof o.title !== 'string' ||
    typeof o.summary !== 'string' ||
    (o.audience !== 'BEGINNER' && o.audience !== 'EXPERT') ||
    !Array.isArray(o.steps) ||
    o.steps.length === 0
  ) {
    return null;
  }
  const steps: GuideStepDto[] = [];
  for (const s of o.steps) {
    const parsed = parseGuideStep(s);
    if (!parsed) return null;
    steps.push(parsed);
  }
  return {
    id: o.id,
    title: o.title,
    summary: o.summary,
    audience: o.audience,
    steps,
  };
}

function parseGlossaryEntry(raw: unknown): ApiGlossaryEntryDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (
    typeof o.id !== 'string' ||
    typeof o.term !== 'string' ||
    typeof o.shortText !== 'string' ||
    typeof o.detail !== 'string' ||
    !isStringArray(o.aliases) ||
    !isStringArray(o.related)
  ) {
    return null;
  }
  return {
    id: o.id,
    term: o.term,
    shortText: o.shortText,
    detail: o.detail,
    aliases: o.aliases,
    related: o.related,
  };
}

function parseGuideProgress(raw: unknown): GuideProgressDto | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.guideId !== 'string' || typeof o.buildId !== 'string' || !Array.isArray(o.steps)) {
    return null;
  }
  const steps: GuideStepProgressDto[] = [];
  for (const item of o.steps) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const s = item as Record<string, unknown>;
    if (typeof s.stepId !== 'string') return null;
    const done = s.done === null || s.done === undefined ? null : typeof s.done === 'boolean' ? s.done : undefined;
    if (done === undefined) return null;
    steps.push({ stepId: s.stepId, done });
  }
  return { guideId: o.guideId, buildId: o.buildId, steps };
}

async function getJson(
  path: string,
  signal?: AbortSignal,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; errorUk: string }> {
  if (signal?.aborted) {
    return { ok: false, status: 0, errorUk: 'Запит скасовано.' };
  }
  const apiRequest = typeof window !== 'undefined' ? window.forgeBridge?.apiRequest : undefined;
  if (!apiRequest) {
    return {
      ok: false,
      status: 503,
      errorUk: 'Локальний міст Electron (forgeBridge) недоступний.',
    };
  }
  try {
    const res = await apiRequest({ method: 'GET', path });
    if (signal?.aborted) {
      return { ok: false, status: 0, errorUk: 'Запит скасовано.' };
    }
    if (res.status < 200 || res.status >= 300) {
      let detail = '';
      try {
        const p = JSON.parse(res.body) as { detail?: unknown };
        if (typeof p.detail === 'string') detail = p.detail;
      } catch {
        // Ignore non-JSON error
      }
      return {
        ok: false,
        status: res.status,
        errorUk: detail
          ? `Не вдалося завантажити дані довідника (HTTP ${res.status}): ${detail}`
          : `Локальний Java API повернув помилку HTTP ${res.status} для ${path}.`,
      };
    }
    return { ok: true, data: JSON.parse(res.body) as unknown };
  } catch {
    return {
      ok: false,
      status: 0,
      errorUk: 'Збій обміну з локальним сервісом довідників Java Core.',
    };
  }
}

export async function fetchGuidesList(
  signal?: AbortSignal,
): Promise<GuidesApiResult<GuideSummaryDto[]>> {
  const res = await getJson('/api/v1/guides', signal);
  if (!res.ok) return res;
  if (!Array.isArray(res.data)) {
    return { ok: false, status: 500, errorUk: 'Некоректний формат списку гідів від Java API.' };
  }
  const out: GuideSummaryDto[] = [];
  for (const item of res.data) {
    const parsed = parseGuideSummary(item);
    if (!parsed) {
      return { ok: false, status: 500, errorUk: 'Пошкоджений запис гіда у відповіді Java API.' };
    }
    out.push(parsed);
  }
  return { ok: true, data: out };
}

export async function fetchGuideById(
  id: string,
  signal?: AbortSignal,
): Promise<GuidesApiResult<GuideDto>> {
  const res = await getJson(`/api/v1/guides/${encodeURIComponent(id)}`, signal);
  if (!res.ok) return res;
  const parsed = parseGuide(res.data);
  if (!parsed) {
    return { ok: false, status: 500, errorUk: 'Некоректний формат покрокового гіда від Java API.' };
  }
  return { ok: true, data: parsed };
}

export async function fetchGuideProgress(
  guideId: string,
  buildId: string,
  signal?: AbortSignal,
): Promise<GuidesApiResult<GuideProgressDto>> {
  const res = await getJson(
    `/api/v1/guides/${encodeURIComponent(guideId)}/progress?buildId=${encodeURIComponent(buildId)}`,
    signal,
  );
  if (!res.ok) return res;
  const parsed = parseGuideProgress(res.data);
  if (!parsed) {
    return { ok: false, status: 500, errorUk: 'Некоректний формат прогресу гіда від Java API.' };
  }
  return { ok: true, data: parsed };
}

export async function fetchGlossaryEntries(
  query = '',
  signal?: AbortSignal,
): Promise<GuidesApiResult<ApiGlossaryEntryDto[]>> {
  const trimmed = query.trim().slice(0, MAX_GLOSSARY_QUERY_LEN);
  const path =
    trimmed.length > 0
      ? `/api/v1/glossary?q=${encodeURIComponent(trimmed)}`
      : '/api/v1/glossary';
  const res = await getJson(path, signal);
  if (!res.ok) return res;
  if (!Array.isArray(res.data)) {
    return { ok: false, status: 500, errorUk: 'Некоректний формат глосарію від Java API.' };
  }
  const out: ApiGlossaryEntryDto[] = [];
  for (const item of res.data) {
    const parsed = parseGlossaryEntry(item);
    if (!parsed) {
      return { ok: false, status: 500, errorUk: 'Пошкоджений термін глосарію у відповіді Java API.' };
    }
    out.push(parsed);
  }
  return { ok: true, data: out };
}

export async function fetchGlossaryTermById(
  id: string,
  signal?: AbortSignal,
): Promise<GuidesApiResult<ApiGlossaryEntryDto>> {
  const res = await getJson(`/api/v1/glossary/${encodeURIComponent(id)}`, signal);
  if (!res.ok) return res;
  const parsed = parseGlossaryEntry(res.data);
  if (!parsed) {
    return { ok: false, status: 500, errorUk: 'Некоректний формат терміна глосарію.' };
  }
  return { ok: true, data: parsed };
}
