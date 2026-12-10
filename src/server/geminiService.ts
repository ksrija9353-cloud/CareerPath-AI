import {
  GoogleGenAI,
  type GenerateContentConfig,
  type GenerateContentResponse,
} from '@google/genai';

export const DEFAULT_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-hydrogen',
] as const;

export interface ModelAttemptRecord {
  model: string;
  status: number;
  reason: string;
}

export interface ClassifiedGeminiError {
  httpStatus: number;
  retryable: boolean;
  switchModelImmediately: boolean;
  userMessage: string;
  detailMessage: string;
  upstreamCode?: number;
  upstreamStatus?: string;
}

export class GeminiGenerationError extends Error {
  readonly httpStatus: number;
  readonly retryable: boolean;
  readonly triedModels: ModelAttemptRecord[];

  constructor(
    message: string,
    httpStatus: number,
    retryable = false,
    triedModels: ModelAttemptRecord[] = [],
  ) {
    super(message);
    this.name = 'GeminiGenerationError';
    this.httpStatus = httpStatus;
    this.retryable = retryable;
    this.triedModels = triedModels;
  }
}

export function resolveGeminiModels(env: NodeJS.ProcessEnv = process.env): string[] {
  const primary = env.GEMINI_MODEL?.trim();
  const configuredFallbacks = (env.GEMINI_FALLBACK_MODELS ?? '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const candidates = [
    ...(primary ? [primary] : []),
    ...configuredFallbacks,
    ...DEFAULT_GEMINI_MODELS,
  ];

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const model of candidates) {
    if (!seen.has(model)) {
      seen.add(model);
      ordered.push(model);
    }
  }
  return ordered;
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiGenerationError(
      'AI roadmap service is not configured on the server. Please set GEMINI_API_KEY.',
      503,
      false,
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 22_000,
      retryOptions: {
        attempts: 1,
      },
    },
  });
}

function tryParseJsonPayload(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart === -1) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(jsonStart)) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function classifyGeminiError(err: unknown): ClassifiedGeminiError {
  if (err instanceof GeminiGenerationError) {
    return {
      httpStatus: err.httpStatus,
      retryable: err.retryable,
      switchModelImmediately: false,
      userMessage: err.message,
      detailMessage: err.message,
    };
  }

  const errObj = (err && typeof err === 'object' ? err : {}) as {
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
    error?: unknown;
    code?: unknown;
    name?: unknown;
  };

  const rawMessage =
    typeof errObj.message === 'string'
      ? errObj.message
      : err instanceof Error
        ? err.message
        : String(err ?? 'Unknown Gemini error');

  const parsedBody = tryParseJsonPayload(rawMessage);
  const nestedError =
    parsedBody?.error && typeof parsedBody.error === 'object'
      ? (parsedBody.error as Record<string, unknown>)
      : parsedBody;

  const upstreamCode =
    typeof errObj.status === 'number'
      ? errObj.status
      : typeof errObj.statusCode === 'number'
        ? errObj.statusCode
        : typeof nestedError?.code === 'number'
          ? nestedError.code
          : undefined;

  const upstreamStatus =
    typeof nestedError?.status === 'string' ? nestedError.status : undefined;

  const detailMessage =
    typeof nestedError?.message === 'string' && nestedError.message.trim()
      ? nestedError.message.trim()
      : rawMessage;

  const lower = `${detailMessage} ${upstreamStatus ?? ''} ${rawMessage}`.toLowerCase();

  if (
    upstreamCode === 401 ||
    upstreamCode === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return {
      httpStatus: 403,
      retryable: false,
      switchModelImmediately: false,
      userMessage:
        'Gemini API key is invalid or unauthorized. Please verify GEMINI_API_KEY in your server environment.',
      detailMessage,
      upstreamCode,
      upstreamStatus,
    };
  }

  if (
    upstreamCode === 404 ||
    upstreamStatus === 'NOT_FOUND' ||
    lower.includes('is not found for api version') ||
    lower.includes('not_found')
  ) {
    return {
      httpStatus: 503,
      retryable: true,
      switchModelImmediately: true,
      userMessage:
        'The configured AI model is currently unavailable. Please try again shortly.',
      detailMessage,
      upstreamCode,
      upstreamStatus,
    };
  }

  if (
    upstreamCode === 503 ||
    upstreamStatus === 'UNAVAILABLE' ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('unavailable')
  ) {
    return {
      httpStatus: 503,
      retryable: true,
      switchModelImmediately: false,
      userMessage:
        'The AI roadmap generator is temporarily experiencing high demand. Please try again in a few moments.',
      detailMessage,
      upstreamCode,
      upstreamStatus,
    };
  }

  if (
    upstreamCode === 429 ||
    upstreamStatus === 'RESOURCE_EXHAUSTED' ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  ) {
    return {
      httpStatus: 429,
      retryable: true,
      switchModelImmediately: false,
      userMessage:
        'Gemini AI rate limit or quota was temporarily reached. Please wait a moment and try again.',
      detailMessage,
      upstreamCode,
      upstreamStatus,
    };
  }

  if (
    upstreamCode === 500 ||
    upstreamCode === 502 ||
    upstreamCode === 504 ||
    upstreamStatus === 'INTERNAL' ||
    upstreamStatus === 'DEADLINE_EXCEEDED' ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborterror') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
  ) {
    return {
      httpStatus: 503,
      retryable: true,
      switchModelImmediately: false,
      userMessage:
        'The AI service timed out or was temporarily unreachable. Please try again shortly.',
      detailMessage,
      upstreamCode,
      upstreamStatus,
    };
  }

  if (upstreamCode === 400 || upstreamStatus === 'INVALID_ARGUMENT') {
    return {
      httpStatus: 400,
      retryable: false,
      switchModelImmediately: false,
      userMessage:
        'The roadmap request could not be processed by the AI service. Please review your inputs and try again.',
      detailMessage,
      upstreamCode,
      upstreamStatus,
    };
  }

  return {
    httpStatus: 502,
    retryable: false,
    switchModelImmediately: false,
    userMessage: 'Failed to generate roadmap via Gemini AI. Please try again.',
    detailMessage,
    upstreamCode,
    upstreamStatus,
  };
}

export function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith('```')) {
    return trimmed;
  }
  return trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

export function parseRoadmapJsonText(rawText: string): Record<string, unknown> {
  const cleaned = stripJsonCodeFences(rawText);
  if (!cleaned) {
    throw new GeminiGenerationError(
      'Gemini returned an empty roadmap response. Please try again.',
      503,
      true,
    );
  }
  try {
    const parsed = JSON.parse(cleaned) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected JSON object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new GeminiGenerationError(
      'The AI service returned an incomplete response. Please try again.',
      503,
      true,
    );
  }
}

const EXCLUDED_MODEL_PATTERNS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'audio',
  'image',
  'robotics',
  'computer-use',
  'live',
  'aqa',
  'bisect',
];

export function isEligibleTextModel(modelName: string, supportedActions?: string[]): boolean {
  const shortName = modelName.replace(/^models\//, '').toLowerCase();
  if (!shortName.startsWith('gemini-')) return false;
  if (EXCLUDED_MODEL_PATTERNS.some((pat) => shortName.includes(pat))) return false;
  if (supportedActions && supportedActions.length > 0) {
    return supportedActions.includes('generateContent');
  }
  return true;
}

async function defaultListModels(): Promise<string[]> {
  const client = getGeminiClient();
  const pager = await client.models.list({ config: { pageSize: 50 } });
  const discovered: string[] = [];
  for await (const m of pager) {
    if (!m.name) continue;
    if (isEligibleTextModel(m.name, m.supportedActions)) {
      discovered.push(m.name.replace(/^models\//, ''));
    }
    if (discovered.length >= 25) break;
  }
  return discovered;
}

export interface GenerateRoadmapJsonOptions {
  contents: string;
  config: GenerateContentConfig;
  models?: string[];
  maxRetriesPerModel?: number;
  fallbackRetriesPerModel?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  totalBudgetMs?: number;
  generateFn?: (params: {
    model: string;
    contents: string;
    config: GenerateContentConfig;
  }) => Promise<Pick<GenerateContentResponse, 'text'>>;
  listModelsFn?: () => Promise<string[]>;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => number;
  randomFn?: () => number;
}

export interface GenerateRoadmapJsonResult {
  parsed: Record<string, unknown>;
  modelUsed: string;
  attempts: number;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateRoadmapJsonWithFallback(
  options: GenerateRoadmapJsonOptions,
): Promise<GenerateRoadmapJsonResult> {
  const initialModels = options.models?.length ? [...options.models] : resolveGeminiModels();
  const maxRetriesPrimary = options.maxRetriesPerModel ?? 1;
  const maxRetriesFallback = options.fallbackRetriesPerModel ?? 0;
  const baseDelayMs = options.baseDelayMs ?? 600;
  const maxDelayMs = options.maxDelayMs ?? 3000;
  const totalBudgetMs = options.totalBudgetMs ?? 55_000;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const nowFn = options.nowFn ?? Date.now;
  const randomFn = options.randomFn ?? Math.random;

  const generateFn =
    options.generateFn ??
    ((params) => getGeminiClient().models.generateContent(params));
  const listModelsFn = options.listModelsFn ?? (options.generateFn ? undefined : defaultListModels);

  const startedAt = nowFn();
  let totalAttempts = 0;
  const state: { lastError: ClassifiedGeminiError | null } = { lastError: null };
  const triedModels: ModelAttemptRecord[] = [];
  const attemptedModelSet = new Set<string>();

  const tryModels = async (modelList: string[], isDiscoveryPass: boolean) => {
    for (let mIdx = 0; mIdx < modelList.length; mIdx++) {
      const model = modelList[mIdx];
      if (attemptedModelSet.has(model)) continue;
      attemptedModelSet.add(model);

      const retriesAllowed =
        !isDiscoveryPass && mIdx === 0 ? maxRetriesPrimary : maxRetriesFallback;

      for (let attempt = 0; attempt <= retriesAllowed; attempt++) {
        const elapsed = nowFn() - startedAt;
        if (totalAttempts > 0 && elapsed >= totalBudgetMs) {
          return null;
        }

        totalAttempts++;
        try {
          const response = await generateFn({
            model,
            contents: options.contents,
            config: options.config,
          });
          const parsed = parseRoadmapJsonText(response.text ?? '');
          return { parsed, modelUsed: model, attempts: totalAttempts };
        } catch (err: unknown) {
          const classified = classifyGeminiError(err);
          state.lastError = classified;
          triedModels.push({
            model,
            status: classified.upstreamCode ?? classified.httpStatus,
            reason: classified.upstreamStatus ?? classified.detailMessage.slice(0, 80),
          });

          console.warn(
            `Gemini attempt failed (model=${model}, attempt=${attempt + 1}/${retriesAllowed + 1}, status=${classified.upstreamCode ?? classified.httpStatus}): ${classified.detailMessage}`,
          );

          if (!classified.retryable) {
            throw new GeminiGenerationError(
              classified.userMessage,
              classified.httpStatus,
              false,
              triedModels,
            );
          }

          if (classified.switchModelImmediately) {
            break;
          }

          const hasMoreRetriesOnModel = attempt < retriesAllowed;
          if (!hasMoreRetriesOnModel) {
            break;
          }

          const expDelay = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
          const jitter = Math.round(randomFn() * Math.min(350, expDelay * 0.4));
          const delayMs = expDelay + jitter;
          const remainingBudget = totalBudgetMs - (nowFn() - startedAt);

          if (remainingBudget <= delayMs + 2000) {
            return null;
          }

          await sleepFn(delayMs);
        }
      }

      if (nowFn() - startedAt >= totalBudgetMs) {
        return null;
      }
    }
    return undefined;
  };

  const primaryPassResult = await tryModels(initialModels, false);
  if (primaryPassResult) {
    return primaryPassResult;
  }

  // If static models all failed with retryable errors and budget remains, discover active models via API
  if (listModelsFn && nowFn() - startedAt < totalBudgetMs - 4000) {
    try {
      const discovered = await listModelsFn();
      const freshCandidates = discovered.filter((m) => !attemptedModelSet.has(m)).slice(0, 3);
      if (freshCandidates.length > 0) {
        const discoveryResult = await tryModels(freshCandidates, true);
        if (discoveryResult) {
          return discoveryResult;
        }
      }
    } catch (listErr) {
      console.warn(
        'Gemini models.list fallback discovery failed:',
        listErr instanceof Error ? listErr.message : listErr,
      );
    }
  }

  if (state.lastError) {
    throw new GeminiGenerationError(
      state.lastError.userMessage,
      state.lastError.httpStatus,
      state.lastError.retryable,
      triedModels,
    );
  }

  throw new GeminiGenerationError(
    'The AI roadmap generator is temporarily unavailable. Please try again shortly.',
    503,
    true,
    triedModels,
  );
}
