import { randomBytes } from 'crypto';
import { CAREER_ROLES, SHARED_PLATFORM_RESOURCES } from '../data/careerCatalog.ts';
import type {
  CareerRoadmap,
  CareerRoleDefinition,
  CoordinatorStudentRecord,
  DailyTaskCategory,
  DailyTaskItem,
  ExperienceLevel,
  LearningResource,
  SkillAssessmentRecord,
  SkillGapResult,
  StudentProject,
  UserProfile,
  UserRole,
} from '../types/career.ts';
import { computeRoadmapProgress } from '../utils/roadmapUtils.ts';
import { pgQuery, withPgTransaction } from './pgDb.ts';

function clampScore(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function generateId(prefix: string): string {
  return `${prefix}_${Date.now()}_${randomBytes(4).toString('hex')}`;
}

function parseJsonArray<T>(val: unknown, fallback: T[] = []): T[] {
  if (Array.isArray(val)) return val as T[];
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? (parsed as T[]) : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

let catalogSeeded = false;

export async function ensureCatalogSeeded(): Promise<void> {
  if (catalogSeeded) return;

  await withPgTransaction(async (client) => {
    for (const role of CAREER_ROLES) {
      await client.query(
        `INSERT INTO career_roles (
          id, title, category, demand_level, salary_range, description, day_in_life,
          required_skills, soft_skills, interview_topics, practical_projects
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb)
        ON CONFLICT (id) DO NOTHING`,
        [
          role.id,
          role.title,
          role.category,
          role.demandLevel,
          role.salaryRange,
          role.description,
          role.dayInLife,
          JSON.stringify(role.requiredSkills),
          JSON.stringify(role.softSkills),
          JSON.stringify(role.interviewTopics),
          JSON.stringify(role.practicalProjects),
        ],
      );

      for (const res of role.resources) {
        await client.query(
          `INSERT INTO learning_resources (
            id, role_id, title, provider, resource_type, topic, url,
            skills_covered, difficulty, estimated_hours, description
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
          ON CONFLICT (id) DO NOTHING`,
          [
            res.id,
            role.id,
            res.title,
            res.provider,
            res.type,
            res.topic,
            res.url,
            JSON.stringify(res.skillsCovered),
            res.difficulty,
            res.estimatedHours,
            res.description,
          ],
        );
      }
    }

    for (const shared of SHARED_PLATFORM_RESOURCES) {
      await client.query(
        `INSERT INTO learning_resources (
          id, role_id, title, provider, resource_type, topic, url,
          skills_covered, difficulty, estimated_hours, description
        ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10)
        ON CONFLICT (id) DO NOTHING`,
        [
          shared.id,
          shared.title,
          shared.provider,
          shared.type,
          shared.topic,
          shared.url,
          JSON.stringify(shared.skillsCovered),
          shared.difficulty,
          shared.estimatedHours,
          shared.description,
        ],
      );
    }
  });

  catalogSeeded = true;
}

interface UserRow {
  uid: string;
  name: string;
  email: string;
  password_hash: string | null;
  role: UserRole;
  requested_role: UserRole;
  college: string;
  branch: string;
  academic_year: string;
  education_details: string;
  experience_level: ExperienceLevel;
  target_role: string;
  study_hours_per_week: number;
  programming_languages: unknown;
  technical_skills: unknown;
  soft_skills: unknown;
  created_at: Date;
  updated_at: Date;
}

interface ProjectRow {
  id: string;
  user_uid: string;
  title: string;
  tech_stack: string;
  description: string;
  link: string | null;
}

interface ResourceStateRow {
  resource_id: string;
  is_saved: boolean;
  is_completed: boolean;
}

function mapUserRowToProfile(
  row: UserRow,
  projects: ProjectRow[],
  resourceStates: ResourceStateRow[],
): UserProfile {
  return {
    uid: row.uid,
    name: row.name,
    email: row.email,
    role: row.role,
    requestedRole: row.requested_role,
    college: row.college,
    branch: row.branch,
    year: row.academic_year,
    educationDetails: row.education_details,
    experienceLevel: row.experience_level,
    targetRole: row.target_role,
    studyHoursPerWeek: row.study_hours_per_week,
    programmingLanguages: parseJsonArray<string>(row.programming_languages),
    technicalSkills: parseJsonArray<string>(row.technical_skills),
    softSkills: parseJsonArray<string>(row.soft_skills),
    projects: projects.map((p) => ({
      id: p.id,
      title: p.title,
      techStack: p.tech_stack,
      description: p.description,
      link: p.link ?? undefined,
    })),
    savedResourceIds: resourceStates.filter((r) => r.is_saved).map((r) => r.resource_id),
    completedResourceIds: resourceStates.filter((r) => r.is_completed).map((r) => r.resource_id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findPgUserAuthByEmail(email: string): Promise<{
  uid: string;
  name: string;
  email: string;
  passwordHash: string | null;
  role: UserRole;
  requestedRole: UserRole;
} | null> {
  const res = await pgQuery<UserRow>(
    `SELECT uid, name, email, password_hash, role, requested_role
     FROM users
     WHERE LOWER(email) = LOWER($1)
     LIMIT 1`,
    [email.trim()],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    uid: row.uid,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    requestedRole: row.requested_role,
  };
}

export async function createPgUser(params: {
  uid?: string;
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  requestedRole: UserRole;
  college: string;
  branch: string;
  year: string;
  targetRole: string;
  experienceLevel: ExperienceLevel;
}): Promise<UserProfile> {
  const uid = params.uid || generateId('usr');
  const inserted = await withPgTransaction(async (client) => {
    const res = await client.query<UserRow>(
      `INSERT INTO users (
        uid, name, email, password_hash, role, requested_role,
        college, branch, academic_year, experience_level, target_role, study_hours_per_week
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 10)
      RETURNING *`,
      [
        uid,
        params.name.trim().slice(0, 120),
        params.email.trim().toLowerCase().slice(0, 160),
        params.passwordHash,
        params.role,
        params.requestedRole,
        params.college.trim().slice(0, 160),
        params.branch.trim().slice(0, 100),
        params.year.trim().slice(0, 40),
        params.experienceLevel,
        params.targetRole.trim().slice(0, 100),
      ],
    );

    if (params.role === 'coordinator') {
      await client.query(
        `INSERT INTO coordinator_grants (uid, email, name, approved_by)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (uid) DO NOTHING`,
        [uid, params.email.trim().toLowerCase().slice(0, 160), params.name.trim().slice(0, 120), 'platform_admin_bootstrap'],
      );
    }

    return res.rows[0];
  });

  return mapUserRowToProfile(inserted, [], []);
}

export async function getPgUserProfile(uid: string): Promise<UserProfile | null> {
  const [userRes, projRes, stateRes] = await Promise.all([
    pgQuery<UserRow>('SELECT * FROM users WHERE uid = $1 LIMIT 1', [uid]),
    pgQuery<ProjectRow>(
      'SELECT id, user_uid, title, tech_stack, description, link FROM user_projects WHERE user_uid = $1 ORDER BY created_at ASC',
      [uid],
    ),
    pgQuery<ResourceStateRow>(
      'SELECT resource_id, is_saved, is_completed FROM user_resource_states WHERE user_uid = $1',
      [uid],
    ),
  ]);

  const row = userRes.rows[0];
  if (!row) return null;
  return mapUserRowToProfile(row, projRes.rows, stateRes.rows);
}

export async function checkPgCoordinatorGrant(uid: string): Promise<boolean> {
  const res = await pgQuery<{ uid: string }>(
    'SELECT uid FROM coordinator_grants WHERE uid = $1 LIMIT 1',
    [uid],
  );
  return Boolean(res.rows[0]);
}

export async function updatePgUserProfile(
  uid: string,
  updates: Partial<Omit<UserProfile, 'uid' | 'email' | 'role' | 'createdAt' | 'updatedAt'>>,
): Promise<UserProfile | null> {
  await withPgTransaction(async (client) => {
    const sets: string[] = ['updated_at = NOW()'];
    const values: unknown[] = [];

    const pushField = (column: string, val: unknown, cast = '') => {
      values.push(val);
      sets.push(`${column} = $${values.length}${cast}`);
    };

    if (updates.name !== undefined) pushField('name', updates.name.trim().slice(0, 120));
    if (updates.college !== undefined) pushField('college', updates.college.trim().slice(0, 160));
    if (updates.branch !== undefined) pushField('branch', updates.branch.trim().slice(0, 100));
    if (updates.year !== undefined) pushField('academic_year', updates.year.trim().slice(0, 40));
    if (updates.educationDetails !== undefined) {
      pushField('education_details', updates.educationDetails.trim().slice(0, 600));
    }
    if (updates.experienceLevel !== undefined) {
      pushField('experience_level', updates.experienceLevel);
    }
    if (updates.targetRole !== undefined) {
      pushField('target_role', updates.targetRole.trim().slice(0, 100));
    }
    if (updates.studyHoursPerWeek !== undefined) {
      pushField(
        'study_hours_per_week',
        Math.max(1, Math.min(80, Math.round(Number(updates.studyHoursPerWeek) || 10))),
      );
    }
    if (updates.programmingLanguages !== undefined) {
      pushField(
        'programming_languages',
        JSON.stringify(updates.programmingLanguages.slice(0, 20)),
        '::jsonb',
      );
    }
    if (updates.technicalSkills !== undefined) {
      pushField(
        'technical_skills',
        JSON.stringify(updates.technicalSkills.slice(0, 30)),
        '::jsonb',
      );
    }
    if (updates.softSkills !== undefined) {
      pushField('soft_skills', JSON.stringify(updates.softSkills.slice(0, 20)), '::jsonb');
    }
    if (updates.requestedRole !== undefined) {
      pushField('requested_role', updates.requestedRole);
    }

    values.push(uid);
    await client.query(
      `UPDATE users SET ${sets.join(', ')} WHERE uid = $${values.length}`,
      values,
    );

    if (updates.projects !== undefined) {
      await client.query('DELETE FROM user_projects WHERE user_uid = $1', [uid]);
      for (let i = 0; i < Math.min(15, updates.projects.length); i += 1) {
        const p: StudentProject = updates.projects[i];
        const projId = (p.id && p.id.slice(0, 128)) || generateId('prj');
        await client.query(
          `INSERT INTO user_projects (id, user_uid, title, tech_stack, description, link)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            projId,
            uid,
            (p.title || 'Project').trim().slice(0, 140),
            (p.techStack || '').trim().slice(0, 240),
            (p.description || '').trim().slice(0, 600),
            p.link ? p.link.trim().slice(0, 300) : null,
          ],
        );
      }
    }
  });

  return getPgUserProfile(uid);
}

export async function togglePgUserResourceState(
  uid: string,
  resourceId: string,
  kind: 'saved' | 'completed',
): Promise<{ savedResourceIds: string[]; completedResourceIds: string[] }> {
  const cleanId = resourceId.trim().slice(0, 128);
  const existing = await pgQuery<ResourceStateRow>(
    `SELECT resource_id, is_saved, is_completed
     FROM user_resource_states
     WHERE user_uid = $1 AND resource_id = $2
     LIMIT 1`,
    [uid, cleanId],
  );

  const current = existing.rows[0];
  const nextSaved = kind === 'saved' ? !(current?.is_saved ?? false) : current?.is_saved ?? false;
  const nextCompleted =
    kind === 'completed' ? !(current?.is_completed ?? false) : current?.is_completed ?? false;

  await pgQuery(
    `INSERT INTO user_resource_states (user_uid, resource_id, is_saved, is_completed, updated_at)
     VALUES ($1, $2, $3, $4, NOW())
     ON CONFLICT (user_uid, resource_id)
     DO UPDATE SET is_saved = $3, is_completed = $4, updated_at = NOW()`,
    [uid, cleanId, nextSaved, nextCompleted],
  );

  const allStates = await pgQuery<ResourceStateRow>(
    'SELECT resource_id, is_saved, is_completed FROM user_resource_states WHERE user_uid = $1',
    [uid],
  );

  return {
    savedResourceIds: allStates.rows.filter((r) => r.is_saved).map((r) => r.resource_id),
    completedResourceIds: allStates.rows.filter((r) => r.is_completed).map((r) => r.resource_id),
  };
}

interface CareerRoleRow {
  id: string;
  title: string;
  category: string;
  demand_level: 'High' | 'Very High';
  salary_range: string;
  description: string;
  day_in_life: string;
  required_skills: unknown;
  soft_skills: unknown;
  interview_topics: unknown;
  practical_projects: unknown;
}

interface LearningResourceRow {
  id: string;
  role_id: string | null;
  title: string;
  provider: string;
  resource_type: LearningResource['type'];
  topic: string;
  url: string;
  skills_covered: unknown;
  difficulty: LearningResource['difficulty'];
  estimated_hours: string | number;
  description: string;
}

export async function listPgCareerRoles(): Promise<CareerRoleDefinition[]> {
  await ensureCatalogSeeded();
  const [rolesRes, resourcesRes] = await Promise.all([
    pgQuery<CareerRoleRow>('SELECT * FROM career_roles ORDER BY title ASC'),
    pgQuery<LearningResourceRow>('SELECT * FROM learning_resources ORDER BY id ASC'),
  ]);

  const resourcesByRole = new Map<string, LearningResource[]>();
  for (const r of resourcesRes.rows) {
    if (!r.role_id) continue;
    const list = resourcesByRole.get(r.role_id) ?? [];
    list.push({
      id: r.id,
      title: r.title,
      provider: r.provider,
      type: r.resource_type,
      topic: r.topic,
      url: r.url,
      skillsCovered: parseJsonArray<string>(r.skills_covered),
      difficulty: r.difficulty,
      estimatedHours: Number(r.estimated_hours) || 1,
      description: r.description,
    });
    resourcesByRole.set(r.role_id, list);
  }

  return rolesRes.rows.map((row) => ({
    id: row.id,
    title: row.title,
    category: row.category,
    demandLevel: row.demand_level,
    salaryRange: row.salary_range,
    description: row.description,
    dayInLife: row.day_in_life,
    requiredSkills: parseJsonArray(row.required_skills),
    softSkills: parseJsonArray<string>(row.soft_skills),
    interviewTopics: parseJsonArray<string>(row.interview_topics),
    practicalProjects: parseJsonArray(row.practical_projects),
    resources: resourcesByRole.get(row.id) ?? [],
  }));
}

export async function listPgLearningResources(): Promise<LearningResource[]> {
  await ensureCatalogSeeded();
  const res = await pgQuery<LearningResourceRow>('SELECT * FROM learning_resources ORDER BY title ASC');
  return res.rows.map((r) => ({
    id: r.id,
    title: r.title,
    provider: r.provider,
    type: r.resource_type,
    topic: r.topic,
    url: r.url,
    skillsCovered: parseJsonArray<string>(r.skills_covered),
    difficulty: r.difficulty,
    estimatedHours: Number(r.estimated_hours) || 1,
    description: r.description,
  }));
}

interface RoadmapRow {
  id: string;
  user_uid: string;
  target_role: string;
  experience_level: ExperienceLevel;
  study_hours_per_week: number;
  summary: string;
  total_duration_weeks: number;
  required_technical_skills: unknown;
  required_soft_skills: unknown;
  ordered_topics: unknown;
  weekly_plan: unknown;
  monthly_milestones: unknown;
  mini_projects: unknown;
  major_projects: unknown;
  capstone_projects: unknown;
  free_resources: unknown;
  interview_prep: unknown;
  completed_task_ids: unknown;
  progress_percent: number;
  created_at: Date;
  updated_at: Date;
}

function mapRoadmapRow(row: RoadmapRow): CareerRoadmap {
  return {
    id: row.id,
    userId: row.user_uid,
    targetRole: row.target_role,
    experienceLevel: row.experience_level,
    studyHoursPerWeek: row.study_hours_per_week,
    summary: row.summary,
    totalDurationWeeks: row.total_duration_weeks,
    requiredTechnicalSkills: parseJsonArray(row.required_technical_skills),
    requiredSoftSkills: parseJsonArray(row.required_soft_skills),
    orderedTopics: parseJsonArray(row.ordered_topics),
    weeklyPlan: parseJsonArray(row.weekly_plan),
    monthlyMilestones: parseJsonArray(row.monthly_milestones),
    miniProjects: parseJsonArray(row.mini_projects),
    majorProjects: parseJsonArray(row.major_projects),
    capstoneProjects: parseJsonArray(row.capstone_projects),
    freeResources: parseJsonArray(row.free_resources),
    interviewPrep: parseJsonArray(row.interview_prep),
    completedTaskIds: parseJsonArray(row.completed_task_ids),
    progressPercent: row.progress_percent,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function insertPgRoadmap(
  uid: string,
  roadmapData: Omit<
    CareerRoadmap,
    'id' | 'userId' | 'completedTaskIds' | 'progressPercent' | 'createdAt' | 'updatedAt'
  >,
): Promise<CareerRoadmap> {
  const id = generateId('rm');
  const res = await pgQuery<RoadmapRow>(
    `INSERT INTO roadmaps (
      id, user_uid, target_role, experience_level, study_hours_per_week, summary, total_duration_weeks,
      required_technical_skills, required_soft_skills, ordered_topics, weekly_plan, monthly_milestones,
      mini_projects, major_projects, capstone_projects, free_resources, interview_prep,
      completed_task_ids, progress_percent
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb,
      $13::jsonb, $14::jsonb, $15::jsonb, $16::jsonb, $17::jsonb,
      '[]'::jsonb, 0
    ) RETURNING *`,
    [
      id,
      uid,
      roadmapData.targetRole.slice(0, 100),
      roadmapData.experienceLevel,
      Math.max(1, Math.min(80, Math.round(Number(roadmapData.studyHoursPerWeek) || 10))),
      roadmapData.summary.slice(0, 1200),
      Math.max(1, Math.min(52, Math.round(Number(roadmapData.totalDurationWeeks) || 6))),
      JSON.stringify((roadmapData.requiredTechnicalSkills ?? []).slice(0, 30)),
      JSON.stringify((roadmapData.requiredSoftSkills ?? []).slice(0, 20)),
      JSON.stringify((roadmapData.orderedTopics ?? []).slice(0, 24)),
      JSON.stringify((roadmapData.weeklyPlan ?? []).slice(0, 24)),
      JSON.stringify((roadmapData.monthlyMilestones ?? []).slice(0, 12)),
      JSON.stringify((roadmapData.miniProjects ?? []).slice(0, 8)),
      JSON.stringify((roadmapData.majorProjects ?? []).slice(0, 8)),
      JSON.stringify((roadmapData.capstoneProjects ?? []).slice(0, 8)),
      JSON.stringify((roadmapData.freeResources ?? []).slice(0, 20)),
      JSON.stringify((roadmapData.interviewPrep ?? []).slice(0, 24)),
    ],
  );
  return mapRoadmapRow(res.rows[0]);
}

export async function listPgRoadmapsByUser(uid: string): Promise<CareerRoadmap[]> {
  const res = await pgQuery<RoadmapRow>(
    'SELECT * FROM roadmaps WHERE user_uid = $1 ORDER BY created_at DESC LIMIT 20',
    [uid],
  );
  return res.rows.map(mapRoadmapRow);
}

export async function getPgRoadmapById(id: string, uid: string): Promise<CareerRoadmap | null> {
  const res = await pgQuery<RoadmapRow>(
    'SELECT * FROM roadmaps WHERE id = $1 AND user_uid = $2 LIMIT 1',
    [id, uid],
  );
  return res.rows[0] ? mapRoadmapRow(res.rows[0]) : null;
}

export async function updatePgRoadmapProgress(
  id: string,
  uid: string,
  completedTaskIds: string[],
  progressPercent?: number,
): Promise<CareerRoadmap | null> {
  const existing = await getPgRoadmapById(id, uid);
  if (!existing) return null;

  const cleanIds = completedTaskIds.slice(0, 250);
  const computedPercent =
    typeof progressPercent === 'number'
      ? clampScore(progressPercent)
      : computeRoadmapProgress(existing, cleanIds).percent;

  const res = await pgQuery<RoadmapRow>(
    `UPDATE roadmaps
     SET completed_task_ids = $1::jsonb, progress_percent = $2, updated_at = NOW()
     WHERE id = $3 AND user_uid = $4
     RETURNING *`,
    [JSON.stringify(cleanIds), computedPercent, id, uid],
  );
  return res.rows[0] ? mapRoadmapRow(res.rows[0]) : null;
}

export async function updatePgRoadmapGoal(
  id: string,
  uid: string,
  studyHoursPerWeek: number,
): Promise<CareerRoadmap | null> {
  const cleanHours = Math.max(1, Math.min(80, Math.round(Number(studyHoursPerWeek) || 10)));
  const res = await pgQuery<RoadmapRow>(
    `UPDATE roadmaps
     SET study_hours_per_week = $1, updated_at = NOW()
     WHERE id = $2 AND user_uid = $3
     RETURNING *`,
    [cleanHours, id, uid],
  );
  return res.rows[0] ? mapRoadmapRow(res.rows[0]) : null;
}

interface DailyTaskRow {
  id: string;
  user_uid: string;
  roadmap_id: string;
  task_date: string;
  title: string;
  category: DailyTaskCategory;
  estimated_minutes: number;
  completed: boolean;
  source_task_id: string | null;
  created_at: Date;
  updated_at: Date;
}

function mapDailyTaskRow(row: DailyTaskRow): DailyTaskItem {
  return {
    id: row.id,
    userId: row.user_uid,
    roadmapId: row.roadmap_id,
    date: row.task_date,
    title: row.title,
    category: row.category,
    estimatedMinutes: row.estimated_minutes,
    completed: row.completed,
    sourceTaskId: row.source_task_id ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function listPgDailyTasksByUser(uid: string): Promise<DailyTaskItem[]> {
  const res = await pgQuery<DailyTaskRow>(
    'SELECT * FROM daily_tasks WHERE user_uid = $1 ORDER BY task_date DESC, created_at DESC LIMIT 120',
    [uid],
  );
  return res.rows.map(mapDailyTaskRow);
}

export async function createPgDailyTask(
  uid: string,
  params: {
    roadmapId: string;
    date: string;
    title: string;
    category: DailyTaskCategory;
    estimatedMinutes: number;
    sourceTaskId?: string;
  },
): Promise<DailyTaskItem | null> {
  const ownedRoadmap = await getPgRoadmapById(params.roadmapId, uid);
  if (!ownedRoadmap) return null;

  const id = generateId('dt');
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(params.date)
    ? params.date
    : new Date().toISOString().slice(0, 10);
  const cleanMinutes = Math.max(5, Math.min(480, Math.round(Number(params.estimatedMinutes) || 30)));

  const res = await pgQuery<DailyTaskRow>(
    `INSERT INTO daily_tasks (
      id, user_uid, roadmap_id, task_date, title, category, estimated_minutes, completed, source_task_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8)
    RETURNING *`,
    [
      id,
      uid,
      params.roadmapId,
      cleanDate,
      params.title.trim().slice(0, 180) || 'Study session',
      params.category,
      cleanMinutes,
      params.sourceTaskId ? params.sourceTaskId.slice(0, 64) : null,
    ],
  );
  return mapDailyTaskRow(res.rows[0]);
}

export async function updatePgDailyTask(
  id: string,
  uid: string,
  updates: Partial<Pick<DailyTaskItem, 'title' | 'category' | 'date' | 'estimatedMinutes' | 'completed'>>,
): Promise<DailyTaskItem | null> {
  const sets: string[] = ['updated_at = NOW()'];
  const values: unknown[] = [];

  if (updates.title !== undefined) {
    values.push(updates.title.trim().slice(0, 180));
    sets.push(`title = $${values.length}`);
  }
  if (updates.category !== undefined) {
    values.push(updates.category);
    sets.push(`category = $${values.length}`);
  }
  if (updates.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(updates.date)) {
    values.push(updates.date);
    sets.push(`task_date = $${values.length}`);
  }
  if (updates.estimatedMinutes !== undefined) {
    values.push(Math.max(5, Math.min(480, Math.round(Number(updates.estimatedMinutes) || 30))));
    sets.push(`estimated_minutes = $${values.length}`);
  }
  if (updates.completed !== undefined) {
    values.push(Boolean(updates.completed));
    sets.push(`completed = $${values.length}`);
  }

  values.push(id, uid);
  const res = await pgQuery<DailyTaskRow>(
    `UPDATE daily_tasks
     SET ${sets.join(', ')}
     WHERE id = $${values.length - 1} AND user_uid = $${values.length}
     RETURNING *`,
    values,
  );
  return res.rows[0] ? mapDailyTaskRow(res.rows[0]) : null;
}

export async function deletePgDailyTask(id: string, uid: string): Promise<boolean> {
  const res = await pgQuery(
    'DELETE FROM daily_tasks WHERE id = $1 AND user_uid = $2 RETURNING id',
    [id, uid],
  );
  return (res.rowCount ?? 0) > 0;
}

interface SkillAssessmentRow {
  id: string;
  user_uid: string;
  target_role: string;
  match_score: number;
  career_readiness_score: number;
  score_components: unknown;
  score_formula_explanation: string;
  jd_source: string;
  matched_skills: unknown;
  weak_skills: unknown;
  missing_skills: unknown;
  extracted_keywords: unknown;
  jd_keywords: unknown;
  breakdown: unknown;
  current_skills: unknown;
  skill_comparisons: unknown;
  prioritized_recommendations: unknown;
  recommendations: unknown;
  created_at: Date;
}

function mapAssessmentRow(row: SkillAssessmentRow): SkillAssessmentRecord {
  return {
    id: row.id,
    userId: row.user_uid,
    targetRole: row.target_role,
    matchScore: row.match_score,
    careerReadinessScore: row.career_readiness_score,
    scoreComponents: parseJsonArray(row.score_components),
    scoreFormulaExplanation: row.score_formula_explanation,
    jdSource: row.jd_source,
    matchedSkills: parseJsonArray(row.matched_skills),
    weakSkills: parseJsonArray(row.weak_skills),
    missingSkills: parseJsonArray(row.missing_skills),
    extractedKeywords: parseJsonArray(row.extracted_keywords),
    jdKeywords: parseJsonArray(row.jd_keywords),
    breakdown: parseJsonArray(row.breakdown),
    currentSkills: parseJsonArray(row.current_skills),
    skillComparisons: parseJsonArray(row.skill_comparisons),
    prioritizedRecommendations: parseJsonArray(row.prioritized_recommendations),
    recommendations: parseJsonArray(row.recommendations),
    createdAt: row.created_at,
  };
}

export async function insertPgSkillAssessment(
  uid: string,
  analysis: SkillGapResult,
): Promise<SkillAssessmentRecord> {
  const id = generateId('sa');
  const res = await pgQuery<SkillAssessmentRow>(
    `INSERT INTO skill_assessments (
      id, user_uid, target_role, match_score, career_readiness_score,
      score_components, score_formula_explanation, jd_source,
      matched_skills, weak_skills, missing_skills,
      extracted_keywords, jd_keywords, breakdown,
      current_skills, skill_comparisons, prioritized_recommendations, recommendations
    ) VALUES (
      $1, $2, $3, $4, $5,
      $6::jsonb, $7, $8,
      $9::jsonb, $10::jsonb, $11::jsonb,
      $12::jsonb, $13::jsonb, $14::jsonb,
      $15::jsonb, $16::jsonb, $17::jsonb, $18::jsonb
    ) RETURNING *`,
    [
      id,
      uid,
      analysis.targetRole.slice(0, 100),
      clampScore(analysis.matchScore),
      clampScore(analysis.careerReadinessScore),
      JSON.stringify((analysis.scoreComponents ?? []).slice(0, 10)),
      (analysis.scoreFormulaExplanation ?? '').slice(0, 600),
      (analysis.jdSource ?? `${analysis.targetRole} Industry Benchmark`).slice(0, 200),
      JSON.stringify((analysis.matchedSkills ?? []).slice(0, 40)),
      JSON.stringify((analysis.weakSkills ?? []).slice(0, 40)),
      JSON.stringify((analysis.missingSkills ?? []).slice(0, 40)),
      JSON.stringify((analysis.extractedKeywords ?? []).slice(0, 60)),
      JSON.stringify((analysis.jdKeywords ?? []).slice(0, 60)),
      JSON.stringify((analysis.breakdown ?? []).slice(0, 10)),
      JSON.stringify((analysis.currentSkills ?? []).slice(0, 50)),
      JSON.stringify((analysis.skillComparisons ?? []).slice(0, 30)),
      JSON.stringify((analysis.prioritizedRecommendations ?? []).slice(0, 20)),
      JSON.stringify((analysis.recommendations ?? []).slice(0, 20)),
    ],
  );
  return mapAssessmentRow(res.rows[0]);
}

export async function listPgSkillAssessmentsByUser(uid: string): Promise<SkillAssessmentRecord[]> {
  const res = await pgQuery<SkillAssessmentRow>(
    'SELECT * FROM skill_assessments WHERE user_uid = $1 ORDER BY created_at DESC LIMIT 15',
    [uid],
  );
  return res.rows.map(mapAssessmentRow);
}

export async function getPgCoordinatorAnalytics(): Promise<CoordinatorStudentRecord[]> {
  const [usersRes, projectsRes, roadmapsRes, assessmentsRes] = await Promise.all([
    pgQuery<UserRow>("SELECT * FROM users WHERE role = 'student' ORDER BY created_at DESC"),
    pgQuery<{ user_uid: string; count: string }>(
      'SELECT user_uid, COUNT(*)::text AS count FROM user_projects GROUP BY user_uid',
    ),
    pgQuery<RoadmapRow>('SELECT * FROM roadmaps ORDER BY created_at DESC'),
    pgQuery<SkillAssessmentRow>(
      `SELECT DISTINCT ON (user_uid) *
       FROM skill_assessments
       ORDER BY user_uid, created_at DESC`,
    ),
  ]);

  const projectCountMap = new Map<string, number>();
  for (const row of projectsRes.rows) {
    projectCountMap.set(row.user_uid, Number(row.count) || 0);
  }

  const roadmapsByUser = new Map<string, CareerRoadmap[]>();
  for (const row of roadmapsRes.rows) {
    const rm = mapRoadmapRow(row);
    const list = roadmapsByUser.get(rm.userId) ?? [];
    list.push(rm);
    roadmapsByUser.set(rm.userId, list);
  }

  const latestAssessmentByUser = new Map<string, SkillAssessmentRecord>();
  for (const row of assessmentsRes.rows) {
    latestAssessmentByUser.set(row.user_uid, mapAssessmentRow(row));
  }

  const records: CoordinatorStudentRecord[] = usersRes.rows.map((user) => {
    const userRoadmaps = roadmapsByUser.get(user.uid) ?? [];
    const activeRm = userRoadmaps[0] ?? null;
    const rmProgress = activeRm
      ? computeRoadmapProgress(activeRm, activeRm.completedTaskIds)
      : { total: 0, completed: 0, percent: 0 };

    const latestAssessment = latestAssessmentByUser.get(user.uid);
    const skillMatchPercent = latestAssessment ? clampScore(latestAssessment.matchScore) : 0;
    const matchedSkillsCount = latestAssessment?.matchedSkills.length ?? 0;
    const missingSkills = latestAssessment?.missingSkills ?? [];
    const projectsCount = projectCountMap.get(user.uid) ?? 0;

    const readinessScore = clampScore(
      skillMatchPercent * 0.5 + rmProgress.percent * 0.4 + Math.min(10, projectsCount * 5),
    );

    const trainingReasons: string[] = [];
    if (readinessScore < 50) trainingReasons.push(`Low readiness (${readinessScore}%)`);
    if (skillMatchPercent < 50) trainingReasons.push(`Skill match ${skillMatchPercent}%`);
    if (rmProgress.percent < 25) trainingReasons.push(`Roadmap progress ${rmProgress.percent}%`);
    if (missingSkills.length >= 4) trainingReasons.push(`${missingSkills.length} missing role skills`);

    const needsTraining =
      readinessScore < 60 || skillMatchPercent < 50 || trainingReasons.length > 0;
    const readinessTier: CoordinatorStudentRecord['readinessTier'] =
      readinessScore >= 75
        ? 'Placement Ready'
        : readinessScore >= 50
          ? 'Developing'
          : 'Needs Training';

    return {
      userId: user.uid,
      studentName: user.name,
      email: user.email,
      college: user.college || 'Not specified',
      branch: user.branch || 'General',
      year: user.academic_year || 'Not specified',
      targetRole: user.target_role || 'Software Developer',
      experienceLevel: user.experience_level,
      studyHoursPerWeek: user.study_hours_per_week,
      programmingLanguages: parseJsonArray<string>(user.programming_languages),
      technicalSkills: parseJsonArray<string>(user.technical_skills),
      softSkills: parseJsonArray<string>(user.soft_skills),
      projectsCount,
      readinessScore,
      skillMatchPercent,
      roadmapProgressPercent: rmProgress.percent,
      completedTasksCount: rmProgress.completed,
      totalTasksCount: rmProgress.total,
      roadmapsCount: userRoadmaps.length,
      matchedSkillsCount,
      missingSkills,
      needsTraining,
      trainingReasons,
      readinessTier,
    };
  });

  return records.sort((a, b) => b.readinessScore - a.readinessScore);
}

export async function listPgPendingCoordinators(): Promise<UserProfile[]> {
  const res = await pgQuery<UserRow>(
    `SELECT * FROM users
     WHERE requested_role = 'coordinator' AND role != 'coordinator'
     ORDER BY created_at DESC
     LIMIT 50`,
  );
  return res.rows.map((row) => mapUserRowToProfile(row, [], []));
}

export async function approvePgCoordinator(adminUid: string, targetUid: string): Promise<boolean> {
  return withPgTransaction(async (client) => {
    const userRes = await client.query<UserRow>('SELECT * FROM users WHERE uid = $1 LIMIT 1', [
      targetUid,
    ]);
    const target = userRes.rows[0];
    if (!target) return false;

    await client.query(
      `INSERT INTO coordinator_grants (uid, email, name, approved_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (uid) DO NOTHING`,
      [target.uid, target.email, target.name, adminUid],
    );

    await client.query(`UPDATE users SET role = 'coordinator', updated_at = NOW() WHERE uid = $1`, [
      target.uid,
    ]);
    return true;
  });
}
