import { auth } from '../lib/firebase.ts';
import type {
  CareerRoadmap,
  CareerRoleDefinition,
  CoordinatorStudentRecord,
  DailyTaskCategory,
  DailyTaskItem,
  ExperienceLevel,
  PracticalProjectIdea,
  RecommendedResource,
  SkillAssessmentRecord,
  SkillGapResult,
  StudentProject,
  UserProfile,
  UserRole,
} from '../types/career.ts';

export type DatabaseMode = 'postgresql' | 'firestore';

// Session Bearer token held strictly in memory (never localStorage/sessionStorage)
let inMemoryApiToken: string | null = null;

export function setApiAuthToken(token: string | null): void {
  inMemoryApiToken = token;
}

export function getApiAuthToken(): string | null {
  return inMemoryApiToken;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  if (inMemoryApiToken) {
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryApiToken}`,
    };
  }
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to run this action.');
  }
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly isRetryable: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.isRetryable = status === 429 || status === 502 || status === 503 || status === 504;
  }
}

function normalizeApiErrorMessage(rawMessage: string, status: number, fallbackError: string): string {
  const trimmed = rawMessage.trim();
  if (!trimmed) {
    if (status === 503 || status === 502 || status === 504) {
      return 'The service is temporarily unavailable due to high demand. Please try again shortly.';
    }
    return fallbackError;
  }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { error?: { code?: number; status?: string; message?: string } };
      if (parsed?.error?.code === 503 || parsed?.error?.status === 'UNAVAILABLE') {
        return 'The AI service is temporarily experiencing high demand. Please try again in a few moments.';
      }
      if (typeof parsed?.error?.message === 'string' && parsed.error.message.trim()) {
        return parsed.error.message.trim();
      }
    } catch {
      // Fall through if not valid JSON
    }
  }
  return trimmed;
}

async function parseJsonResponse<T>(res: Response, fallbackError: string): Promise<T> {
  const rawText = await res.text().catch(() => '');
  let data: Record<string, unknown> = {};
  if (rawText) {
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (parsed && typeof parsed === 'object') {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      // Non-JSON response (e.g. gateway HTML error page)
    }
  }
  if (!res.ok) {
    const serverMsg = typeof data.error === 'string' ? data.error : '';
    const message = normalizeApiErrorMessage(serverMsg, res.status, fallbackError);
    throw new ApiRequestError(message, res.status);
  }
  return data as T;
}

export async function fetchBackendHealth(): Promise<{
  status: string;
  service: string;
  databaseMode: DatabaseMode;
}> {
  const res = await fetch('/api/health');
  return parseJsonResponse(res, 'Failed to check backend health.');
}

export async function fetchCareersApi(): Promise<{
  roles: CareerRoleDefinition[];
  source: string;
}> {
  const res = await fetch('/api/careers');
  return parseJsonResponse(res, 'Failed to load career roles.');
}

export interface PostgresAuthResponse {
  token: string;
  user: UserProfile;
  isPlatformAdmin: boolean;
  isCoordinatorAuthorized: boolean;
}

export async function registerPostgresApi(payload: {
  name: string;
  email: string;
  password: string;
  college: string;
  branch: string;
  year: string;
  requestedRole: UserRole;
  targetRole: string;
  experienceLevel: ExperienceLevel;
}): Promise<PostgresAuthResponse> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Registration failed.');
}

export async function loginPostgresApi(
  email: string,
  password: string,
): Promise<PostgresAuthResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  return parseJsonResponse(res, 'Sign in failed.');
}

export async function fetchAuthMeApi(): Promise<{
  user: UserProfile;
  roadmaps: CareerRoadmap[];
  dailyTasks: DailyTaskItem[];
  skillAssessments: SkillAssessmentRecord[];
  isPlatformAdmin: boolean;
  isCoordinatorAuthorized: boolean;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/auth/me', { headers });
  return parseJsonResponse(res, 'Failed to load authenticated profile.');
}

export async function updateProfileApi(
  updates: Partial<
    Omit<UserProfile, 'uid' | 'email' | 'role' | 'createdAt' | 'updatedAt'>
  >,
): Promise<{
  user: UserProfile;
  analysis: SkillGapResult;
  assessment: SkillAssessmentRecord;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/profile', {
    method: 'PUT',
    headers,
    body: JSON.stringify(updates),
  });
  return parseJsonResponse(res, 'Failed to update profile.');
}

export async function analyzeSkillsApi(payload: {
  targetRole: string;
  experienceLevel: ExperienceLevel;
  programmingLanguages: string[];
  technicalSkills: string[];
  softSkills: string[];
  educationDetails?: string;
  projects: StudentProject[];
  jobDescription?: string;
  save?: boolean;
}): Promise<{
  analysis: SkillGapResult;
  recommendedResources: RecommendedResource[];
  assessment?: SkillAssessmentRecord;
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/skills/analyze', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to analyze skill gaps.');
}

export async function recommendResourcesApi(payload: {
  targetRole: string;
  experienceLevel: ExperienceLevel;
  missingSkills: string[];
  weakSkills: string[];
  programmingLanguages?: string[];
  technicalSkills?: string[];
  softSkills?: string[];
  educationDetails?: string;
  projects?: StudentProject[];
  preferredDifficulty?: ExperienceLevel;
}): Promise<{
  targetRole: string;
  requiredSkills: string[];
  missingSkills: string[];
  weakSkills: string[];
  matchScore?: number;
  recommendedResources: RecommendedResource[];
  practicalProjects: PracticalProjectIdea[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/resources/recommend', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to load learning recommendations.');
}

export async function toggleSavedResourceApi(resourceId: string): Promise<{
  savedResourceIds: string[];
  completedResourceIds: string[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/resources/saved', {
    method: 'POST',
    headers,
    body: JSON.stringify({ resourceId }),
  });
  return parseJsonResponse(res, 'Failed to save resource.');
}

export async function toggleCompletedResourceApi(resourceId: string): Promise<{
  savedResourceIds: string[];
  completedResourceIds: string[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/resources/completed', {
    method: 'POST',
    headers,
    body: JSON.stringify({ resourceId }),
  });
  return parseJsonResponse(res, 'Failed to update resource completion.');
}

export async function generateRoadmapApi(payload: {
  targetRole: string;
  experienceLevel: ExperienceLevel;
  studyHoursPerWeek: number;
  programmingLanguages: string[];
  technicalSkills: string[];
  softSkills: string[];
  missingSkills: string[];
  weakSkills: string[];
  college?: string;
  branch: string;
  year: string;
  educationDetails?: string;
  projects: StudentProject[];
  save?: boolean;
}): Promise<{
  roadmap: CareerRoadmap;
  saved?: boolean;
}> {
  const headers = await getBearerHeaders();
  let res: Response;
  try {
    res = await fetch('/api/roadmap/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiRequestError(
      'Unable to reach the server to generate your roadmap. Please check your connection and try again.',
      503,
    );
  }
  return parseJsonResponse(res, 'Failed to generate career roadmap.');
}

export async function updateRoadmapProgressApi(
  roadmapId: string,
  completedTaskIds: string[],
  progressPercent: number,
): Promise<{ roadmap: CareerRoadmap }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/roadmaps/${encodeURIComponent(roadmapId)}/progress`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ completedTaskIds, progressPercent }),
  });
  return parseJsonResponse(res, 'Failed to update roadmap progress.');
}

export async function updateRoadmapGoalApi(
  roadmapId: string,
  studyHoursPerWeek: number,
): Promise<{ roadmap: CareerRoadmap }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/roadmaps/${encodeURIComponent(roadmapId)}/goal`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ studyHoursPerWeek }),
  });
  return parseJsonResponse(res, 'Failed to update weekly study goal.');
}

export async function createDailyTaskApi(payload: {
  roadmapId: string;
  date: string;
  title: string;
  category: DailyTaskCategory;
  estimatedMinutes: number;
  sourceTaskId?: string;
}): Promise<{ dailyTask: DailyTaskItem }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/daily-tasks', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  return parseJsonResponse(res, 'Failed to create daily task.');
}

export async function updateDailyTaskApi(
  taskId: string,
  updates: Partial<Pick<DailyTaskItem, 'title' | 'category' | 'date' | 'estimatedMinutes' | 'completed'>>,
): Promise<{ dailyTask: DailyTaskItem; updatedRoadmap: CareerRoadmap | null }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/daily-tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(updates),
  });
  return parseJsonResponse(res, 'Failed to update daily task.');
}

export async function deleteDailyTaskApi(taskId: string): Promise<{ ok: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch(`/api/daily-tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    headers,
  });
  return parseJsonResponse(res, 'Failed to delete daily task.');
}

export async function fetchCoordinatorAnalyticsApi(): Promise<{
  students: CoordinatorStudentRecord[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/coordinator/analytics', { headers });
  return parseJsonResponse(res, 'Failed to fetch coordinator analytics.');
}

export async function fetchPendingCoordinatorsApi(): Promise<{
  pending: UserProfile[];
}> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/coordinator/pending', { headers });
  return parseJsonResponse(res, 'Failed to fetch pending coordinator requests.');
}

export async function approveCoordinatorApi(targetUid: string): Promise<{ ok: boolean }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/coordinator/approve', {
    method: 'POST',
    headers,
    body: JSON.stringify({ targetUid }),
  });
  return parseJsonResponse(res, 'Failed to approve coordinator request.');
}
