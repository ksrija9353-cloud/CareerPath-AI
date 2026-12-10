import 'dotenv/config';
import express from 'express';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { CAREER_ROLES } from './src/data/careerCatalog.ts';
import {
  hashPassword,
  PLATFORM_ADMIN_EMAIL,
  requireAdminRole,
  requireApiAuth,
  requireCoordinatorRole,
  requirePostgres,
  signSessionToken,
  verifyPassword,
  type ApiAuthRequest,
} from './src/server/authService.ts';
import {
  analyzeSkillGap,
  findCareerRole,
  recommendLearningResources,
} from './src/server/nlpEngine.ts';
import { DatabaseQueryError, isPostgresConfigured } from './src/server/pgDb.ts';
import {
  approvePgCoordinator,
  checkPgCoordinatorGrant,
  createPgDailyTask,
  createPgUser,
  deletePgDailyTask,
  findPgUserAuthByEmail,
  getPgCoordinatorAnalytics,
  getPgRoadmapById,
  getPgUserProfile,
  insertPgRoadmap,
  insertPgSkillAssessment,
  listPgCareerRoles,
  listPgDailyTasksByUser,
  listPgLearningResources,
  listPgPendingCoordinators,
  listPgRoadmapsByUser,
  listPgSkillAssessmentsByUser,
  togglePgUserResourceState,
  updatePgDailyTask,
  updatePgRoadmapGoal,
  updatePgRoadmapProgress,
  updatePgUserProfile,
} from './src/server/pgRepo.ts';
import type {
  DailyTaskCategory,
  ExperienceLevel,
  StudentProject,
  UserRole,
} from './src/types/career.ts';
import { computeRoadmapProgress } from './src/utils/roadmapUtils.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function sanitizeProjects(raw: unknown): StudentProject[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 15).map((p: Record<string, unknown>, idx: number) => ({
    id: typeof p?.id === 'string' && p.id.trim() ? p.id.slice(0, 128) : `p-${idx + 1}`,
    title: typeof p?.title === 'string' ? p.title.slice(0, 120) : '',
    techStack: typeof p?.techStack === 'string' ? p.techStack.slice(0, 200) : '',
    description: typeof p?.description === 'string' ? p.description.slice(0, 500) : '',
    link: typeof p?.link === 'string' && p.link.trim() ? p.link.slice(0, 240) : undefined,
  }));
}

function sanitizeStringArray(raw: unknown, maxLen = 30): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.trim().slice(0, 80))
    .slice(0, maxLen);
}

function handleRouteError(res: express.Response, err: unknown, fallbackMessage: string) {
  if (err instanceof DatabaseQueryError) {
    const status = err.code === '23505' ? 409 : err.code === '42P01' ? 503 : 400;
    return res.status(status).json({ error: err.message });
  }
  console.error(fallbackMessage, err);
  return res.status(500).json({ error: fallbackMessage });
}

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'CareerPath AI',
    databaseMode: isPostgresConfigured() ? 'postgresql' : 'firestore',
  });
});

// Public Career Explorer catalog (reads seeded SQL catalog in PostgreSQL mode)
app.get('/api/careers', async (_req, res) => {
  if (isPostgresConfigured()) {
    try {
      const roles = await listPgCareerRoles();
      return res.json({ roles, source: 'postgresql' });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to load career roles from PostgreSQL.');
    }
  }
  return res.json({ roles: CAREER_ROLES, source: 'catalog' });
});

// ============================================================================
// Authentication & Session Endpoints (PostgreSQL)
// ============================================================================

app.post('/api/auth/register', requirePostgres, async (req, res) => {
  try {
    const body = req.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const college = typeof body.college === 'string' ? body.college.trim() : '';
    const branch =
      typeof body.branch === 'string' && body.branch.trim()
        ? body.branch.trim()
        : 'Computer Science & Engineering';
    const year =
      typeof body.year === 'string' && body.year.trim() ? body.year.trim() : '3rd Year';
    const requestedRole: UserRole =
      body.requestedRole === 'coordinator' ? 'coordinator' : 'student';
    const targetRole =
      typeof body.targetRole === 'string' && body.targetRole.trim()
        ? findCareerRole(body.targetRole).title
        : 'Software Developer';
    const experienceLevel: ExperienceLevel =
      body.experienceLevel === 'Intermediate' || body.experienceLevel === 'Advanced'
        ? body.experienceLevel
        : 'Beginner';

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please provide your full name (minimum 2 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }
    if (!college) {
      return res.status(400).json({ error: 'Please provide your college or university name.' });
    }

    const existing = await findPgUserAuthByEmail(email);
    if (existing) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    // Enforce least privilege: never trust client-supplied coordinator role unless admin bootstrap email
    const isAdmin = email === PLATFORM_ADMIN_EMAIL.toLowerCase();
    const assignedRole: UserRole =
      requestedRole === 'coordinator' && isAdmin ? 'coordinator' : 'student';

    const passwordHash = hashPassword(password);
    const createdUser = await createPgUser({
      name,
      email,
      passwordHash,
      role: assignedRole,
      requestedRole,
      college,
      branch,
      year,
      targetRole,
      experienceLevel,
    });

    const token = signSessionToken({
      uid: createdUser.uid,
      email: createdUser.email,
      role: createdUser.role,
    });

    return res.status(201).json({
      token,
      user: createdUser,
      isPlatformAdmin: isAdmin,
      isCoordinatorAuthorized: isAdmin || createdUser.role === 'coordinator',
    });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to register user account.');
  }
});

app.post('/api/auth/login', requirePostgres, async (req, res) => {
  try {
    const body = req.body ?? {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Valid email and password are required.' });
    }

    const authRecord = await findPgUserAuthByEmail(email);
    if (!authRecord || !verifyPassword(password, authRecord.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const profile = await getPgUserProfile(authRecord.uid);
    if (!profile) {
      return res.status(401).json({ error: 'Account profile could not be loaded.' });
    }

    const isAdmin = profile.email.toLowerCase() === PLATFORM_ADMIN_EMAIL.toLowerCase();
    const hasGrant =
      profile.role === 'coordinator' || (await checkPgCoordinatorGrant(profile.uid));
    const effectiveRole: UserRole = isAdmin || hasGrant ? 'coordinator' : profile.role;
    const normalizedProfile = { ...profile, role: effectiveRole };

    const token = signSessionToken({
      uid: normalizedProfile.uid,
      email: normalizedProfile.email,
      role: effectiveRole,
    });

    return res.json({
      token,
      user: normalizedProfile,
      isPlatformAdmin: isAdmin,
      isCoordinatorAuthorized: isAdmin || hasGrant,
    });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to sign in.');
  }
});

app.get('/api/auth/me', requirePostgres, requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const uid = req.apiUser!.uid;
    const [profile, roadmaps, dailyTasks, skillAssessments, hasGrant] = await Promise.all([
      getPgUserProfile(uid),
      listPgRoadmapsByUser(uid),
      listPgDailyTasksByUser(uid),
      listPgSkillAssessmentsByUser(uid),
      checkPgCoordinatorGrant(uid),
    ]);

    if (!profile) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const isAdmin = req.apiUser!.isAdmin;
    const effectiveRole: UserRole = isAdmin || hasGrant ? 'coordinator' : profile.role;

    return res.json({
      user: { ...profile, role: effectiveRole },
      roadmaps,
      dailyTasks,
      skillAssessments,
      isPlatformAdmin: isAdmin,
      isCoordinatorAuthorized: isAdmin || hasGrant || effectiveRole === 'coordinator',
    });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to load authenticated workspace.');
  }
});

// ============================================================================
// Student Profile Endpoints (PostgreSQL)
// ============================================================================

app.get('/api/profile', requirePostgres, requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const profile = await getPgUserProfile(req.apiUser!.uid);
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found.' });
    }
    return res.json({ user: profile });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to load profile.');
  }
});

app.put('/api/profile', requirePostgres, requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const uid = req.apiUser!.uid;

    const updates: Record<string, unknown> = {};
    if (typeof body.name === 'string') {
      if (!body.name.trim()) {
        return res.status(400).json({ error: 'Name cannot be empty.' });
      }
      updates.name = body.name.trim();
    }
    if (typeof body.college === 'string') updates.college = body.college.trim();
    if (typeof body.branch === 'string') updates.branch = body.branch.trim();
    if (typeof body.year === 'string') updates.year = body.year.trim();
    if (typeof body.educationDetails === 'string') {
      updates.educationDetails = body.educationDetails.trim();
    }
    if (
      body.experienceLevel === 'Beginner' ||
      body.experienceLevel === 'Intermediate' ||
      body.experienceLevel === 'Advanced'
    ) {
      updates.experienceLevel = body.experienceLevel;
    }
    if (typeof body.targetRole === 'string' && body.targetRole.trim()) {
      updates.targetRole = findCareerRole(body.targetRole).title;
    }
    if (body.studyHoursPerWeek !== undefined) {
      const hrs = Number(body.studyHoursPerWeek);
      if (!Number.isFinite(hrs) || hrs < 1 || hrs > 80) {
        return res.status(400).json({ error: 'studyHoursPerWeek must be between 1 and 80.' });
      }
      updates.studyHoursPerWeek = Math.round(hrs);
    }
    if (body.programmingLanguages !== undefined) {
      updates.programmingLanguages = sanitizeStringArray(body.programmingLanguages, 20);
    }
    if (body.technicalSkills !== undefined) {
      updates.technicalSkills = sanitizeStringArray(body.technicalSkills, 30);
    }
    if (body.softSkills !== undefined) {
      updates.softSkills = sanitizeStringArray(body.softSkills, 20);
    }
    if (body.projects !== undefined) {
      updates.projects = sanitizeProjects(body.projects);
    }

    const updated = await updatePgUserProfile(uid, updates);
    if (!updated) {
      return res.status(404).json({ error: 'Profile not found.' });
    }

    const analysis = analyzeSkillGap({
      targetRole: updated.targetRole,
      experienceLevel: updated.experienceLevel,
      programmingLanguages: updated.programmingLanguages,
      technicalSkills: updated.technicalSkills,
      softSkills: updated.softSkills,
      educationDetails: updated.educationDetails,
      projects: updated.projects,
    });
    const assessment = await insertPgSkillAssessment(uid, analysis);

    return res.json({ user: updated, analysis, assessment });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to update profile.');
  }
});

// ============================================================================
// NLP Skill Gap Analysis & Saved Assessments
// ============================================================================

app.post('/api/skills/analyze', requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const targetRole = typeof body.targetRole === 'string' ? body.targetRole : 'Software Developer';
    const experienceLevel: ExperienceLevel =
      body.experienceLevel === 'Intermediate' || body.experienceLevel === 'Advanced'
        ? body.experienceLevel
        : 'Beginner';
    const programmingLanguages = sanitizeStringArray(body.programmingLanguages, 20);
    const technicalSkills = sanitizeStringArray(body.technicalSkills, 30);
    const softSkills = sanitizeStringArray(body.softSkills, 20);
    const educationDetails =
      typeof body.educationDetails === 'string' ? body.educationDetails.slice(0, 600) : '';
    const jobDescription =
      typeof body.jobDescription === 'string' ? body.jobDescription.slice(0, 4000) : '';
    const projects = sanitizeProjects(body.projects);

    const analysis = analyzeSkillGap({
      targetRole,
      experienceLevel,
      programmingLanguages,
      technicalSkills,
      softSkills,
      educationDetails,
      projects,
      jobDescription,
    });

    const recommendedResources = recommendLearningResources(
      analysis.targetRole,
      experienceLevel,
      analysis.missingSkills,
      analysis.weakSkills,
    );

    let assessment = undefined;
    if (isPostgresConfigured() && req.apiUser?.authProvider === 'postgres' && body.save !== false) {
      assessment = await insertPgSkillAssessment(req.apiUser.uid, analysis);
    }

    return res.json({ analysis, recommendedResources, assessment });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to analyze skill gaps.');
  }
});

app.get(
  '/api/skills/assessments',
  requirePostgres,
  requireApiAuth,
  async (req: ApiAuthRequest, res) => {
    try {
      const assessments = await listPgSkillAssessmentsByUser(req.apiUser!.uid);
      return res.json({ assessments });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to load skill assessments.');
    }
  },
);

// ============================================================================
// Learning Resources Catalog, Recommendations & Student Bookmark/Done State
// ============================================================================

app.get('/api/resources', requirePostgres, requireApiAuth, async (_req, res) => {
  try {
    const resources = await listPgLearningResources();
    return res.json({ resources });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to load learning resources.');
  }
});

app.post('/api/resources/recommend', requireApiAuth, (req: ApiAuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const targetRole = typeof body.targetRole === 'string' ? body.targetRole : 'Software Developer';
    const experienceLevel: ExperienceLevel =
      body.experienceLevel === 'Intermediate' || body.experienceLevel === 'Advanced'
        ? body.experienceLevel
        : 'Beginner';
    const preferredDifficulty: ExperienceLevel | undefined =
      body.preferredDifficulty === 'Beginner' ||
      body.preferredDifficulty === 'Intermediate' ||
      body.preferredDifficulty === 'Advanced'
        ? body.preferredDifficulty
        : undefined;

    let missingSkills = sanitizeStringArray(body.missingSkills, 30);
    let weakSkills = sanitizeStringArray(body.weakSkills, 30);

    const role = findCareerRole(targetRole);
    let computedMatchScore: number | undefined;

    const hasProfileContext =
      Array.isArray(body.programmingLanguages) ||
      Array.isArray(body.technicalSkills) ||
      Array.isArray(body.softSkills);

    if (missingSkills.length === 0 && weakSkills.length === 0 && hasProfileContext) {
      const programmingLanguages = sanitizeStringArray(body.programmingLanguages, 20);
      const technicalSkills = sanitizeStringArray(body.technicalSkills, 30);
      const softSkills = sanitizeStringArray(body.softSkills, 20);
      const educationDetails =
        typeof body.educationDetails === 'string' ? body.educationDetails.slice(0, 600) : '';
      const projects = sanitizeProjects(body.projects);

      const roleGap = analyzeSkillGap({
        targetRole: role.title,
        experienceLevel,
        programmingLanguages,
        technicalSkills,
        softSkills,
        educationDetails,
        projects,
      });
      missingSkills = roleGap.missingSkills;
      weakSkills = roleGap.weakSkills;
      computedMatchScore = roleGap.matchScore;
    }

    const recommendedResources = recommendLearningResources(
      role.title,
      experienceLevel,
      missingSkills,
      weakSkills,
      preferredDifficulty,
    );

    res.json({
      targetRole: role.title,
      requiredSkills: role.requiredSkills.map((s) => s.name),
      missingSkills,
      weakSkills,
      matchScore: computedMatchScore,
      recommendedResources,
      practicalProjects: role.practicalProjects,
    });
  } catch (err) {
    console.error('Resource recommendation error:', err);
    res.status(500).json({ error: 'Failed to compute recommendations.' });
  }
});

app.post(
  '/api/resources/saved',
  requirePostgres,
  requireApiAuth,
  async (req: ApiAuthRequest, res) => {
    try {
      const resourceId =
        typeof req.body?.resourceId === 'string' ? req.body.resourceId.trim() : '';
      if (!resourceId || resourceId.length > 128) {
        return res.status(400).json({ error: 'Valid resourceId is required.' });
      }
      const states = await togglePgUserResourceState(req.apiUser!.uid, resourceId, 'saved');
      return res.json(states);
    } catch (err) {
      return handleRouteError(res, err, 'Failed to update saved resource state.');
    }
  },
);

app.post(
  '/api/resources/completed',
  requirePostgres,
  requireApiAuth,
  async (req: ApiAuthRequest, res) => {
    try {
      const resourceId =
        typeof req.body?.resourceId === 'string' ? req.body.resourceId.trim() : '';
      if (!resourceId || resourceId.length > 128) {
        return res.status(400).json({ error: 'Valid resourceId is required.' });
      }
      const states = await togglePgUserResourceState(req.apiUser!.uid, resourceId, 'completed');
      return res.json(states);
    } catch (err) {
      return handleRouteError(res, err, 'Failed to update completed resource state.');
    }
  },
);

// ============================================================================
// Gemini AI Career Roadmap Generator & PostgreSQL Roadmap CRUD
// ============================================================================

interface VerifiedResourceCandidate {
  title: string;
  provider: string;
  type: string;
  url: string;
  focusArea: string;
}

const SHARED_PLACEMENT_RESOURCES: VerifiedResourceCandidate[] = [
  {
    title: 'Striver A2Z DSA Course & Sheet',
    provider: 'takeUforward',
    type: 'Free Course',
    url: 'https://takeuforward.org/strivers-a2z-dsa-course/strivers-a2z-dsa-course-sheet-2/',
    focusArea: 'DSA & Coding Interviews',
  },
  {
    title: 'NeetCode 150 Roadmap',
    provider: 'NeetCode',
    type: 'Coding Practice',
    url: 'https://neetcode.io/roadmap',
    focusArea: 'Pattern-Based DSA Practice',
  },
  {
    title: 'LeetCode Problemset',
    provider: 'LeetCode',
    type: 'Coding Practice',
    url: 'https://leetcode.com/problemset/',
    focusArea: 'Algorithm & SQL Practice',
  },
  {
    title: 'GeeksforGeeks Quantitative & Logical Aptitude',
    provider: 'GeeksforGeeks',
    type: 'Coding Practice',
    url: 'https://www.geeksforgeeks.org/aptitude-questions-and-answers/',
    focusArea: 'Placement Aptitude Prep',
  },
  {
    title: 'IndiaBIX Aptitude & Reasoning Practice',
    provider: 'IndiaBIX',
    type: 'Coding Practice',
    url: 'https://www.indiabix.com/',
    focusArea: 'Quantitative & Verbal Aptitude',
  },
  {
    title: 'Tech Interview Handbook',
    provider: 'GitHub Open Source',
    type: 'Documentation',
    url: 'https://www.techinterviewhandbook.org/',
    focusArea: 'Technical & Behavioral Interviews',
  },
  {
    title: 'Developer Roadmaps',
    provider: 'roadmap.sh',
    type: 'Documentation',
    url: 'https://roadmap.sh/',
    focusArea: 'Role Architecture & Topic Order',
  },
];

function buildVerifiedResourcePool(roleTitle: string): VerifiedResourceCandidate[] {
  const role = findCareerRole(roleTitle);
  const roleItems: VerifiedResourceCandidate[] = role.resources.map((r) => ({
    title: r.title,
    provider: r.provider,
    type: r.type,
    url: r.url,
    focusArea: r.skillsCovered.slice(0, 2).join(', ') || role.title,
  }));
  const seen = new Set<string>();
  const combined: VerifiedResourceCandidate[] = [];
  for (const item of [...roleItems, ...SHARED_PLACEMENT_RESOURCES]) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      combined.push(item);
    }
  }
  return combined;
}

app.post('/api/roadmap/generate', requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const targetRoleInput = typeof body.targetRole === 'string' ? body.targetRole : 'Software Developer';
    const role = findCareerRole(targetRoleInput);
    const experienceLevel: ExperienceLevel =
      body.experienceLevel === 'Intermediate' || body.experienceLevel === 'Advanced'
        ? body.experienceLevel
        : 'Beginner';
    const studyHoursNum = Number(body.studyHoursPerWeek);
    const studyHoursPerWeek = Number.isFinite(studyHoursNum)
      ? Math.max(2, Math.min(60, Math.round(studyHoursNum)))
      : 10;
    const programmingLanguages = sanitizeStringArray(body.programmingLanguages, 20);
    const technicalSkills = sanitizeStringArray(body.technicalSkills, 30);
    const softSkills = sanitizeStringArray(body.softSkills, 20);
    const missingSkills = sanitizeStringArray(body.missingSkills, 20);
    const weakSkills = sanitizeStringArray(body.weakSkills, 20);
    const college = typeof body.college === 'string' ? body.college.slice(0, 120) : '';
    const branch = typeof body.branch === 'string' ? body.branch.slice(0, 100) : 'Computer Science';
    const year = typeof body.year === 'string' ? body.year.slice(0, 40) : '3rd Year';
    const educationDetails =
      typeof body.educationDetails === 'string' ? body.educationDetails.slice(0, 500) : '';
    const projects = sanitizeProjects(body.projects).slice(0, 10);

    const targetWeeks = experienceLevel === 'Beginner' ? 8 : experienceLevel === 'Intermediate' ? 6 : 4;
    const targetMonths = Math.max(1, Math.ceil(targetWeeks / 4));
    const verifiedPool = buildVerifiedResourcePool(role.title);
    const verifiedByUrl = new Map(verifiedPool.map((r) => [r.url, r]));

    const ai = getGeminiClient();

    const projectsContext = projects.length
      ? projects.map((p) => `${p.title} (${p.techStack || 'general'})`).join('; ')
      : 'None listed yet';

    const verifiedLinksPrompt = verifiedPool
      .map((r) => `- ${r.title} (${r.provider}, ${r.type}): ${r.url} [Focus: ${r.focusArea}]`)
      .join('\n');

    const prompt = `Create a personalized, placement-ready career preparation roadmap for a college student.
Target Job Role: ${role.title}
Academic Context: ${college ? `${college}, ` : ''}${branch}, ${year}${educationDetails ? ` (${educationDetails})` : ''}
Current Experience Level: ${experienceLevel}
Available Study Hours Per Week: ${studyHoursPerWeek} hours
Existing Programming Languages: ${programmingLanguages.length ? programmingLanguages.join(', ') : 'None listed yet'}
Existing Technical Skills: ${technicalSkills.length ? technicalSkills.join(', ') : 'None listed yet'}
Existing Soft Skills: ${softSkills.length ? softSkills.join(', ') : 'None listed yet'}
Existing Projects: ${projectsContext}
Identified Missing Skills (High Priority): ${missingSkills.length ? missingSkills.join(', ') : role.requiredSkills.map((s) => s.name).join(', ')}
Weak / Partial Skills to Strengthen: ${weakSkills.length ? weakSkills.join(', ') : 'None'}
Role Soft Skills Benchmark: ${role.softSkills.join(', ')}
Role Interview Topics: ${role.interviewTopics.join(', ')}

Include all 8 required roadmap components cleanly:
1. requiredTechnicalSkills (8-10 industry skills tailored to ${role.title} & student gaps) and requiredSoftSkills (4-6 workplace/interview skills).
2. orderedTopics (8-12 topics sorted in strict prerequisite learning order with order 1..N, phase name, and concise description).
3. weeklyPlan: exactly ${targetWeeks} weekly entries (weekNumber 1 to ${targetWeeks}) scaled realistically to ${studyHoursPerWeek} hrs/week. Include scheduleSummary (how the ${studyHoursPerWeek} hrs are split across study, coding practice, and building), topics, a concrete practicalExercise (coding exercise), and 3-4 actionable tasks ('study' | 'practice' | 'project') whose estimatedHours sum close to ${studyHoursPerWeek}.
4. miniProjects (2 focused 3-6 hour mini-projects) and majorProjects (2 placement-portfolio major projects), each with difficulty ('Beginner' | 'Intermediate' | 'Advanced'), skillsCovered, and 2-3 deliverables.
5. freeResources: choose 6 best-fit verified free resources ONLY from the Verified Free Links list below (use their exact URLs verbatim, tailoring focusArea to the student's gaps):
${verifiedLinksPrompt}
6. interviewPrep: 6-9 concrete preparation items covering ALL three categories ('DSA', 'Aptitude', 'Interview') tailored to ${role.title} campus placements.
7. monthlyMilestones: ${targetMonths} measurable placement readiness milestones.

Keep all text crisp, practical, and free of filler.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an experienced technical placement mentor and engineering hiring manager creating structured, realistic college placement roadmaps.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            totalDurationWeeks: { type: Type.INTEGER },
            requiredTechnicalSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            requiredSoftSkills: { type: Type.ARRAY, items: { type: Type.STRING } },
            orderedTopics: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  order: { type: Type.INTEGER },
                  topic: { type: Type.STRING },
                  phase: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ['order', 'topic', 'phase', 'description'],
              },
            },
            weeklyPlan: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  weekNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  milestone: { type: Type.STRING },
                  scheduleSummary: { type: Type.STRING },
                  topics: { type: Type.ARRAY, items: { type: Type.STRING } },
                  practicalExercise: { type: Type.STRING },
                  tasks: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        title: { type: Type.STRING },
                        type: { type: Type.STRING },
                        estimatedHours: { type: Type.NUMBER },
                      },
                      required: ['id', 'title', 'type', 'estimatedHours'],
                    },
                  },
                },
                required: [
                  'weekNumber',
                  'title',
                  'milestone',
                  'scheduleSummary',
                  'topics',
                  'practicalExercise',
                  'tasks',
                ],
              },
            },
            monthlyMilestones: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  monthNumber: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  focus: { type: Type.STRING },
                  deliverable: { type: Type.STRING },
                },
                required: ['monthNumber', 'title', 'focus', 'deliverable'],
              },
            },
            miniProjects: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  skillsCovered: { type: Type.ARRAY, items: { type: Type.STRING } },
                  difficulty: { type: Type.STRING },
                  deliverables: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['title', 'description', 'skillsCovered', 'difficulty', 'deliverables'],
              },
            },
            majorProjects: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  skillsCovered: { type: Type.ARRAY, items: { type: Type.STRING } },
                  difficulty: { type: Type.STRING },
                  deliverables: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['title', 'description', 'skillsCovered', 'difficulty', 'deliverables'],
              },
            },
            freeResources: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  provider: { type: Type.STRING },
                  type: { type: Type.STRING },
                  url: { type: Type.STRING },
                  focusArea: { type: Type.STRING },
                },
                required: ['title', 'provider', 'type', 'url', 'focusArea'],
              },
            },
            interviewPrep: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  title: { type: Type.STRING },
                  details: { type: Type.STRING },
                },
                required: ['category', 'title', 'details'],
              },
            },
          },
          required: [
            'summary',
            'totalDurationWeeks',
            'requiredTechnicalSkills',
            'requiredSoftSkills',
            'orderedTopics',
            'weeklyPlan',
            'monthlyMilestones',
            'miniProjects',
            'majorProjects',
            'freeResources',
            'interviewPrep',
          ],
        },
      },
    });

    const rawJson = (response.text ?? '').trim();
    if (!rawJson) {
      return res.status(502).json({ error: 'Gemini returned an empty roadmap response.' });
    }

    const parsed = JSON.parse(rawJson);

    const normalizedTechSkills = Array.isArray(parsed.requiredTechnicalSkills)
      ? parsed.requiredTechnicalSkills.map((s: unknown) => String(s).slice(0, 80)).slice(0, 20)
      : role.requiredSkills.map((s) => s.name);

    const normalizedSoftSkills = Array.isArray(parsed.requiredSoftSkills)
      ? parsed.requiredSoftSkills.map((s: unknown) => String(s).slice(0, 80)).slice(0, 12)
      : role.softSkills;

    const normalizedOrderedTopics = Array.isArray(parsed.orderedTopics)
      ? parsed.orderedTopics.slice(0, 20).map((item: Record<string, unknown>, idx: number) => ({
          order: typeof item.order === 'number' ? item.order : idx + 1,
          topic: String(item.topic ?? `Topic ${idx + 1}`).slice(0, 120),
          phase: String(item.phase ?? 'Core Foundation').slice(0, 80),
          description: String(item.description ?? '').slice(0, 240),
        }))
      : [];

    const normalizedWeeklyPlan = Array.isArray(parsed.weeklyPlan)
      ? parsed.weeklyPlan.slice(0, 24).map((week: Record<string, unknown>, wIdx: number) => {
          const weekNum = typeof week.weekNumber === 'number' ? week.weekNumber : wIdx + 1;
          const rawTasks = Array.isArray(week.tasks) ? week.tasks : [];
          return {
            weekNumber: weekNum,
            title: String(week.title ?? `Week ${weekNum}`).slice(0, 140),
            milestone: String(week.milestone ?? '').slice(0, 240),
            scheduleSummary: String(
              week.scheduleSummary ?? `${studyHoursPerWeek} hrs balanced across study, coding, and building`,
            ).slice(0, 240),
            topics: Array.isArray(week.topics)
              ? week.topics.map((t: unknown) => String(t).slice(0, 100)).slice(0, 8)
              : [],
            practicalExercise: String(week.practicalExercise ?? '').slice(0, 320),
            tasks: rawTasks.slice(0, 8).map((task: Record<string, unknown>, tIdx: number) => ({
              id: `w${weekNum}-t${tIdx + 1}`,
              title: String(task.title ?? `Task ${tIdx + 1}`).slice(0, 180),
              type:
                task.type === 'practice' || task.type === 'project'
                  ? (task.type as 'practice' | 'project')
                  : ('study' as const),
              estimatedHours:
                typeof task.estimatedHours === 'number' && task.estimatedHours > 0
                  ? Number(task.estimatedHours.toFixed(1))
                  : 2,
            })),
          };
        })
      : [];

    const normalizedMonthly = Array.isArray(parsed.monthlyMilestones)
      ? parsed.monthlyMilestones.slice(0, 12).map((m: Record<string, unknown>, mIdx: number) => ({
          monthNumber: typeof m.monthNumber === 'number' ? m.monthNumber : mIdx + 1,
          title: String(m.title ?? `Month ${mIdx + 1}`).slice(0, 140),
          focus: String(m.focus ?? '').slice(0, 260),
          deliverable: String(m.deliverable ?? '').slice(0, 260),
        }))
      : [];

    const normalizeProject = (
      p: Record<string, unknown>,
      idPrefix: string,
      idx: number,
      defaultDifficulty: ExperienceLevel,
    ) => ({
      id: `${idPrefix}-${idx + 1}`,
      title: String(p.title ?? 'Project').slice(0, 140),
      description: String(p.description ?? '').slice(0, 360),
      skillsCovered: Array.isArray(p.skillsCovered)
        ? p.skillsCovered.map((s: unknown) => String(s).slice(0, 80)).slice(0, 8)
        : [],
      difficulty: (
        p.difficulty === 'Beginner' || p.difficulty === 'Intermediate' || p.difficulty === 'Advanced'
          ? p.difficulty
          : defaultDifficulty
      ) as ExperienceLevel,
      deliverables: Array.isArray(p.deliverables)
        ? p.deliverables.map((d: unknown) => String(d).slice(0, 120)).slice(0, 5)
        : [],
    });

    const normalizedMiniProjects = Array.isArray(parsed.miniProjects)
      ? parsed.miniProjects
          .slice(0, 6)
          .map((p: Record<string, unknown>, idx: number) =>
            normalizeProject(p, 'mini', idx, 'Beginner'),
          )
      : [];

    const normalizedMajorProjects = Array.isArray(parsed.majorProjects)
      ? parsed.majorProjects
          .slice(0, 6)
          .map((p: Record<string, unknown>, idx: number) =>
            normalizeProject(p, 'major', idx, 'Intermediate'),
          )
      : [];

    const normalizedCapstoneProjects = [...normalizedMajorProjects, ...normalizedMiniProjects].slice(0, 6);

    const rawFreeResources = Array.isArray(parsed.freeResources) ? parsed.freeResources : [];
    const seenResourceUrls = new Set<string>();
    const normalizedFreeResources: VerifiedResourceCandidate[] = [];

    for (const item of rawFreeResources) {
      const candidateUrl = typeof item?.url === 'string' ? item.url.trim() : '';
      const matched = verifiedByUrl.get(candidateUrl);
      if (matched && !seenResourceUrls.has(matched.url)) {
        seenResourceUrls.add(matched.url);
        normalizedFreeResources.push({
          title: matched.title,
          provider: matched.provider,
          type: matched.type,
          url: matched.url,
          focusArea: String(item.focusArea || matched.focusArea).slice(0, 140),
        });
      }
    }
    for (const fallbackItem of verifiedPool) {
      if (normalizedFreeResources.length >= 6) break;
      if (!seenResourceUrls.has(fallbackItem.url)) {
        seenResourceUrls.add(fallbackItem.url);
        normalizedFreeResources.push(fallbackItem);
      }
    }

    const normalizedInterviewPrep = Array.isArray(parsed.interviewPrep)
      ? parsed.interviewPrep.slice(0, 15).map((item: Record<string, unknown>, idx: number) => {
          const rawCat = String(item.category ?? '').toLowerCase();
          const category: 'DSA' | 'Aptitude' | 'Interview' = rawCat.includes('aptitude')
            ? 'Aptitude'
            : rawCat.includes('dsa') || rawCat.includes('algorithm')
              ? 'DSA'
              : 'Interview';
          return {
            id: `prep-${idx + 1}`,
            category,
            title: String(item.title ?? `Prep Topic ${idx + 1}`).slice(0, 140),
            details: String(item.details ?? '').slice(0, 320),
          };
        })
      : [];

    const roadmapPayload = {
      targetRole: role.title,
      experienceLevel,
      studyHoursPerWeek,
      summary: String(parsed.summary ?? '').slice(0, 1100),
      totalDurationWeeks:
        typeof parsed.totalDurationWeeks === 'number'
          ? parsed.totalDurationWeeks
          : normalizedWeeklyPlan.length,
      requiredTechnicalSkills: normalizedTechSkills,
      requiredSoftSkills: normalizedSoftSkills,
      orderedTopics: normalizedOrderedTopics,
      weeklyPlan: normalizedWeeklyPlan,
      monthlyMilestones: normalizedMonthly,
      miniProjects: normalizedMiniProjects,
      majorProjects: normalizedMajorProjects,
      capstoneProjects: normalizedCapstoneProjects,
      freeResources: normalizedFreeResources,
      interviewPrep: normalizedInterviewPrep,
    };

    if (isPostgresConfigured() && req.apiUser?.authProvider === 'postgres' && body.save !== false) {
      const savedRoadmap = await insertPgRoadmap(req.apiUser.uid, roadmapPayload);
      return res.status(201).json({ roadmap: savedRoadmap, saved: true });
    }

    return res.json({ roadmap: roadmapPayload, saved: false });
  } catch (err: unknown) {
    console.error('Gemini roadmap generation failed:', err);
    const rawMsg = err instanceof Error ? err.message : 'Failed to generate roadmap via Gemini AI.';
    const lower = rawMsg.toLowerCase();
    if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
      return res.status(403).json({
        error: 'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.',
      });
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      return res.status(429).json({
        error: 'Gemini API quota reached. Please retry shortly or verify billing/quota in Settings > Secrets.',
      });
    }
    return res.status(502).json({ error: rawMsg });
  }
});

app.get('/api/roadmaps', requirePostgres, requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const roadmaps = await listPgRoadmapsByUser(req.apiUser!.uid);
    return res.json({ roadmaps });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to fetch roadmaps.');
  }
});

app.post('/api/roadmaps', requirePostgres, requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const body = req.body ?? {};
    if (typeof body.targetRole !== 'string' || !Array.isArray(body.weeklyPlan)) {
      return res.status(400).json({ error: 'Valid roadmap payload with targetRole and weeklyPlan is required.' });
    }
    const saved = await insertPgRoadmap(req.apiUser!.uid, {
      targetRole: findCareerRole(body.targetRole).title,
      experienceLevel:
        body.experienceLevel === 'Intermediate' || body.experienceLevel === 'Advanced'
          ? body.experienceLevel
          : 'Beginner',
      studyHoursPerWeek: Number(body.studyHoursPerWeek) || 10,
      summary: typeof body.summary === 'string' ? body.summary : '',
      totalDurationWeeks: Number(body.totalDurationWeeks) || body.weeklyPlan.length || 6,
      requiredTechnicalSkills: Array.isArray(body.requiredTechnicalSkills) ? body.requiredTechnicalSkills : [],
      requiredSoftSkills: Array.isArray(body.requiredSoftSkills) ? body.requiredSoftSkills : [],
      orderedTopics: Array.isArray(body.orderedTopics) ? body.orderedTopics : [],
      weeklyPlan: body.weeklyPlan,
      monthlyMilestones: Array.isArray(body.monthlyMilestones) ? body.monthlyMilestones : [],
      miniProjects: Array.isArray(body.miniProjects) ? body.miniProjects : [],
      majorProjects: Array.isArray(body.majorProjects) ? body.majorProjects : [],
      capstoneProjects: Array.isArray(body.capstoneProjects) ? body.capstoneProjects : [],
      freeResources: Array.isArray(body.freeResources) ? body.freeResources : [],
      interviewPrep: Array.isArray(body.interviewPrep) ? body.interviewPrep : [],
    });
    return res.status(201).json({ roadmap: saved });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to save roadmap.');
  }
});

app.patch(
  '/api/roadmaps/:id/progress',
  requirePostgres,
  requireApiAuth,
  async (req: ApiAuthRequest, res) => {
    try {
      const roadmapId = req.params.id;
      const completedTaskIds = sanitizeStringArray(req.body?.completedTaskIds, 250);
      const progressPercent =
        typeof req.body?.progressPercent === 'number' ? req.body.progressPercent : undefined;

      const updated = await updatePgRoadmapProgress(
        roadmapId,
        req.apiUser!.uid,
        completedTaskIds,
        progressPercent,
      );
      if (!updated) {
        return res.status(404).json({ error: 'Roadmap not found.' });
      }
      return res.json({ roadmap: updated });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to update roadmap progress.');
    }
  },
);

app.patch(
  '/api/roadmaps/:id/goal',
  requirePostgres,
  requireApiAuth,
  async (req: ApiAuthRequest, res) => {
    try {
      const studyHours = Number(req.body?.studyHoursPerWeek);
      if (!Number.isFinite(studyHours) || studyHours < 1 || studyHours > 80) {
        return res.status(400).json({ error: 'studyHoursPerWeek must be between 1 and 80.' });
      }
      const updated = await updatePgRoadmapGoal(req.params.id, req.apiUser!.uid, studyHours);
      if (!updated) {
        return res.status(404).json({ error: 'Roadmap not found.' });
      }
      return res.json({ roadmap: updated });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to update weekly study goal.');
    }
  },
);

// ============================================================================
// Daily Study Tasks Endpoints (PostgreSQL)
// ============================================================================

const VALID_TASK_CATEGORIES = new Set<DailyTaskCategory>([
  'Topic Study',
  'Coding Practice',
  'Project Build',
  'Interview Prep',
]);

app.get('/api/daily-tasks', requirePostgres, requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const dailyTasks = await listPgDailyTasksByUser(req.apiUser!.uid);
    return res.json({ dailyTasks });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to fetch daily tasks.');
  }
});

app.post('/api/daily-tasks', requirePostgres, requireApiAuth, async (req: ApiAuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const roadmapId = typeof body.roadmapId === 'string' ? body.roadmapId.trim() : '';
    const date = typeof body.date === 'string' ? body.date.trim() : '';
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const category: DailyTaskCategory = VALID_TASK_CATEGORIES.has(body.category)
      ? body.category
      : 'Topic Study';
    const estimatedMinutes = Number(body.estimatedMinutes) || 30;
    const sourceTaskId = typeof body.sourceTaskId === 'string' ? body.sourceTaskId.trim() : undefined;

    if (!roadmapId || !title) {
      return res.status(400).json({ error: 'roadmapId and title are required.' });
    }

    const created = await createPgDailyTask(req.apiUser!.uid, {
      roadmapId,
      date,
      title,
      category,
      estimatedMinutes,
      sourceTaskId,
    });
    if (!created) {
      return res.status(404).json({ error: 'Target roadmap not found.' });
    }
    return res.status(201).json({ dailyTask: created });
  } catch (err) {
    return handleRouteError(res, err, 'Failed to create daily task.');
  }
});

app.patch(
  '/api/daily-tasks/:id',
  requirePostgres,
  requireApiAuth,
  async (req: ApiAuthRequest, res) => {
    try {
      const body = req.body ?? {};
      const uid = req.apiUser!.uid;
      const updatedTask = await updatePgDailyTask(req.params.id, uid, {
        title: typeof body.title === 'string' ? body.title : undefined,
        category: VALID_TASK_CATEGORIES.has(body.category) ? body.category : undefined,
        date: typeof body.date === 'string' ? body.date : undefined,
        estimatedMinutes:
          typeof body.estimatedMinutes === 'number' ? body.estimatedMinutes : undefined,
        completed: typeof body.completed === 'boolean' ? body.completed : undefined,
      });

      if (!updatedTask) {
        return res.status(404).json({ error: 'Daily task not found.' });
      }

      let updatedRoadmap = null;
      if (typeof body.completed === 'boolean' && updatedTask.sourceTaskId) {
        const roadmap = await getPgRoadmapById(updatedTask.roadmapId, uid);
        if (roadmap) {
          const isAlreadyDone = roadmap.completedTaskIds.includes(updatedTask.sourceTaskId);
          if (body.completed !== isAlreadyDone) {
            const nextIds = body.completed
              ? [...roadmap.completedTaskIds, updatedTask.sourceTaskId]
              : roadmap.completedTaskIds.filter((id) => id !== updatedTask.sourceTaskId);
            const nextPercent = computeRoadmapProgress(roadmap, nextIds).percent;
            updatedRoadmap = await updatePgRoadmapProgress(roadmap.id, uid, nextIds, nextPercent);
          }
        }
      }

      return res.json({ dailyTask: updatedTask, updatedRoadmap });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to update daily task.');
    }
  },
);

app.delete(
  '/api/daily-tasks/:id',
  requirePostgres,
  requireApiAuth,
  async (req: ApiAuthRequest, res) => {
    try {
      const deleted = await deletePgDailyTask(req.params.id, req.apiUser!.uid);
      if (!deleted) {
        return res.status(404).json({ error: 'Daily task not found.' });
      }
      return res.json({ ok: true });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to delete daily task.');
    }
  },
);

// ============================================================================
// Placement Coordinator Analytics & RBAC Endpoints (PostgreSQL)
// ============================================================================

app.get(
  '/api/coordinator/analytics',
  requirePostgres,
  requireApiAuth,
  requireCoordinatorRole,
  async (_req: ApiAuthRequest, res) => {
    try {
      const students = await getPgCoordinatorAnalytics();
      return res.json({ students });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to compute placement coordinator analytics.');
    }
  },
);

app.get(
  '/api/coordinator/pending',
  requirePostgres,
  requireApiAuth,
  requireAdminRole,
  async (_req: ApiAuthRequest, res) => {
    try {
      const pending = await listPgPendingCoordinators();
      return res.json({ pending });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to fetch pending coordinator requests.');
    }
  },
);

app.post(
  '/api/coordinator/approve',
  requirePostgres,
  requireApiAuth,
  requireAdminRole,
  async (req: ApiAuthRequest, res) => {
    try {
      const targetUid = typeof req.body?.targetUid === 'string' ? req.body.targetUid.trim() : '';
      if (!targetUid) {
        return res.status(400).json({ error: 'targetUid is required.' });
      }
      const approved = await approvePgCoordinator(req.apiUser!.uid, targetUid);
      if (!approved) {
        return res.status(404).json({ error: 'Target user not found.' });
      }
      return res.json({ ok: true });
    } catch (err) {
      return handleRouteError(res, err, 'Failed to approve coordinator request.');
    }
  },
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `CareerPath AI server running on http://0.0.0.0:${PORT} (mode: ${isPostgresConfigured() ? 'postgresql' : 'firestore'})`,
    );
  });
}

startServer();
