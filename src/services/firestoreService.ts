import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import type {
  CareerRoadmap,
  CoordinatorStudentRecord,
  DailyTaskCategory,
  DailyTaskItem,
  ReadinessSummary,
  SkillAssessmentRecord,
  SkillGapResult,
  UserProfile,
} from '../types/career.ts';
import { computeRoadmapProgress } from '../utils/roadmapUtils.ts';

function clampScore(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val)));
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createUserProfile(
  uid: string,
  profile: Omit<UserProfile, 'uid' | 'createdAt' | 'updatedAt'>,
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const payload = {
      uid,
      name: profile.name.trim().slice(0, 120),
      email: profile.email.trim().slice(0, 160),
      role: profile.role,
      requestedRole: profile.requestedRole,
      college: profile.college.trim().slice(0, 160),
      branch: profile.branch.trim().slice(0, 100),
      year: profile.year.trim().slice(0, 40),
      educationDetails: (profile.educationDetails ?? '').trim().slice(0, 600),
      experienceLevel: profile.experienceLevel,
      targetRole: profile.targetRole.trim().slice(0, 100),
      studyHoursPerWeek: Math.max(1, Math.min(80, Number(profile.studyHoursPerWeek) || 10)),
      programmingLanguages: profile.programmingLanguages.slice(0, 20),
      technicalSkills: profile.technicalSkills.slice(0, 30),
      softSkills: profile.softSkills.slice(0, 20),
      projects: profile.projects.slice(0, 15),
      savedResourceIds: (profile.savedResourceIds ?? []).slice(0, 100),
      completedResourceIds: (profile.completedResourceIds ?? []).slice(0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(doc(db, 'users', uid), payload);
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  updates: Partial<
    Omit<UserProfile, 'uid' | 'email' | 'role' | 'createdAt' | 'updatedAt'>
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const cleanUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.name !== undefined) cleanUpdates.name = updates.name.trim().slice(0, 120);
    if (updates.college !== undefined) cleanUpdates.college = updates.college.trim().slice(0, 160);
    if (updates.branch !== undefined) cleanUpdates.branch = updates.branch.trim().slice(0, 100);
    if (updates.year !== undefined) cleanUpdates.year = updates.year.trim().slice(0, 40);
    if (updates.educationDetails !== undefined) {
      cleanUpdates.educationDetails = updates.educationDetails.trim().slice(0, 600);
    }
    if (updates.experienceLevel !== undefined) {
      cleanUpdates.experienceLevel = updates.experienceLevel;
    }
    if (updates.targetRole !== undefined) {
      cleanUpdates.targetRole = updates.targetRole.trim().slice(0, 100);
    }
    if (updates.studyHoursPerWeek !== undefined) {
      cleanUpdates.studyHoursPerWeek = Math.max(1, Math.min(80, Number(updates.studyHoursPerWeek) || 10));
    }
    if (updates.programmingLanguages !== undefined) {
      cleanUpdates.programmingLanguages = updates.programmingLanguages.slice(0, 20);
    }
    if (updates.technicalSkills !== undefined) {
      cleanUpdates.technicalSkills = updates.technicalSkills.slice(0, 30);
    }
    if (updates.softSkills !== undefined) {
      cleanUpdates.softSkills = updates.softSkills.slice(0, 20);
    }
    if (updates.projects !== undefined) {
      cleanUpdates.projects = updates.projects.slice(0, 15);
    }
    if (updates.savedResourceIds !== undefined) {
      cleanUpdates.savedResourceIds = updates.savedResourceIds.slice(0, 100);
    }
    if (updates.completedResourceIds !== undefined) {
      cleanUpdates.completedResourceIds = updates.completedResourceIds.slice(0, 100);
    }
    if (updates.requestedRole !== undefined) {
      cleanUpdates.requestedRole = updates.requestedRole;
    }

    await updateDoc(doc(db, 'users', uid), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncReadinessSummary(params: {
  profile: UserProfile;
  skillMatchPercent: number;
  matchedSkillsCount: number;
  missingSkills: string[];
  roadmap: CareerRoadmap | null;
}): Promise<ReadinessSummary> {
  const { profile, skillMatchPercent, matchedSkillsCount, missingSkills, roadmap } = params;
  const path = `readinessSummaries/${profile.uid}`;

  const progress = computeRoadmapProgress(roadmap, roadmap?.completedTaskIds ?? []);
  const totalTasksCount = progress.total;
  const completedTasksCount = progress.completed;
  const roadmapProgressPercent = roadmap ? clampScore(roadmap.progressPercent) : 0;
  const cleanSkillMatch = clampScore(skillMatchPercent);
  const projectBonus = Math.min(10, profile.projects.length * 5);
  const readinessScore = clampScore(
    cleanSkillMatch * 0.5 + roadmapProgressPercent * 0.4 + projectBonus,
  );

  const payload = {
    userId: profile.uid,
    studentName: profile.name.slice(0, 120),
    college: profile.college.slice(0, 160),
    branch: profile.branch.slice(0, 100),
    year: profile.year.slice(0, 40),
    targetRole: profile.targetRole.slice(0, 100),
    experienceLevel: profile.experienceLevel,
    readinessScore,
    skillMatchPercent: cleanSkillMatch,
    roadmapProgressPercent,
    completedTasksCount,
    totalTasksCount,
    matchedSkillsCount,
    missingSkills: missingSkills.slice(0, 20),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'readinessSummaries', profile.uid), payload);
    return { ...payload, updatedAt: new Date() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchStudentRoadmaps(uid: string): Promise<CareerRoadmap[]> {
  const path = 'roadmaps';
  try {
    const q = query(
      collection(db, 'roadmaps'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CareerRoadmap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGeneratedRoadmap(
  uid: string,
  roadmapData: Omit<
    CareerRoadmap,
    'id' | 'userId' | 'completedTaskIds' | 'progressPercent' | 'createdAt' | 'updatedAt'
  >,
): Promise<CareerRoadmap> {
  const roadmapId = `rm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `roadmaps/${roadmapId}`;

  const payload = {
    id: roadmapId,
    userId: uid,
    targetRole: roadmapData.targetRole.slice(0, 100),
    experienceLevel: roadmapData.experienceLevel,
    studyHoursPerWeek: Math.max(1, Math.min(80, Number(roadmapData.studyHoursPerWeek) || 10)),
    summary: roadmapData.summary.slice(0, 1200),
    totalDurationWeeks: Math.max(1, Math.min(52, Number(roadmapData.totalDurationWeeks) || 6)),
    requiredTechnicalSkills: (roadmapData.requiredTechnicalSkills ?? []).slice(0, 30),
    requiredSoftSkills: (roadmapData.requiredSoftSkills ?? []).slice(0, 20),
    orderedTopics: (roadmapData.orderedTopics ?? []).slice(0, 24),
    weeklyPlan: roadmapData.weeklyPlan.slice(0, 24),
    monthlyMilestones: roadmapData.monthlyMilestones.slice(0, 12),
    miniProjects: (roadmapData.miniProjects ?? []).slice(0, 8),
    majorProjects: (roadmapData.majorProjects ?? []).slice(0, 8),
    capstoneProjects: roadmapData.capstoneProjects.slice(0, 8),
    freeResources: (roadmapData.freeResources ?? []).slice(0, 20),
    interviewPrep: (roadmapData.interviewPrep ?? []).slice(0, 24),
    completedTaskIds: [] as string[],
    progressPercent: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'roadmaps', roadmapId), payload);
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRoadmapProgress(
  roadmapId: string,
  completedTaskIds: string[],
  progressPercent: number,
): Promise<void> {
  const path = `roadmaps/${roadmapId}`;
  try {
    await updateDoc(doc(db, 'roadmaps', roadmapId), {
      completedTaskIds: completedTaskIds.slice(0, 200),
      progressPercent: clampScore(progressPercent),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRoadmapStudyGoal(
  roadmapId: string,
  studyHoursPerWeek: number,
): Promise<void> {
  const path = `roadmaps/${roadmapId}`;
  try {
    const cleanHours = Math.max(1, Math.min(80, Math.round(Number(studyHoursPerWeek) || 10)));
    await updateDoc(doc(db, 'roadmaps', roadmapId), {
      studyHoursPerWeek: cleanHours,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchDailyTasks(uid: string): Promise<DailyTaskItem[]> {
  const path = 'dailyTasks';
  try {
    const q = query(
      collection(db, 'dailyTasks'),
      where('userId', '==', uid),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DailyTaskItem)
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createDailyTask(
  uid: string,
  params: {
    roadmapId: string;
    date: string;
    title: string;
    category: DailyTaskCategory;
    estimatedMinutes: number;
    sourceTaskId?: string;
  },
): Promise<DailyTaskItem> {
  const dailyTaskId = `dt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `dailyTasks/${dailyTaskId}`;
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(params.date)
    ? params.date
    : new Date().toISOString().slice(0, 10);
  const cleanMinutes = Math.max(5, Math.min(480, Math.round(Number(params.estimatedMinutes) || 30)));

  const payload: Record<string, unknown> = {
    id: dailyTaskId,
    userId: uid,
    roadmapId: params.roadmapId,
    date: cleanDate,
    title: params.title.trim().slice(0, 180) || 'Study session',
    category: params.category,
    estimatedMinutes: cleanMinutes,
    completed: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.sourceTaskId) {
    payload.sourceTaskId = params.sourceTaskId.slice(0, 64);
  }

  try {
    await setDoc(doc(db, 'dailyTasks', dailyTaskId), payload);
    return {
      id: dailyTaskId,
      userId: uid,
      roadmapId: params.roadmapId,
      date: cleanDate,
      title: String(payload.title),
      category: params.category,
      estimatedMinutes: cleanMinutes,
      completed: false,
      sourceTaskId: params.sourceTaskId ? params.sourceTaskId.slice(0, 64) : undefined,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDailyTask(
  taskId: string,
  updates: Partial<Pick<DailyTaskItem, 'title' | 'category' | 'date' | 'estimatedMinutes' | 'completed'>>,
): Promise<void> {
  const path = `dailyTasks/${taskId}`;
  try {
    const cleanUpdates: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.title !== undefined) {
      cleanUpdates.title = updates.title.trim().slice(0, 180);
    }
    if (updates.category !== undefined) {
      cleanUpdates.category = updates.category;
    }
    if (updates.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(updates.date)) {
      cleanUpdates.date = updates.date;
    }
    if (updates.estimatedMinutes !== undefined) {
      cleanUpdates.estimatedMinutes = Math.max(
        5,
        Math.min(480, Math.round(Number(updates.estimatedMinutes) || 30)),
      );
    }
    if (updates.completed !== undefined) {
      cleanUpdates.completed = Boolean(updates.completed);
    }

    await updateDoc(doc(db, 'dailyTasks', taskId), cleanUpdates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDailyTask(taskId: string): Promise<void> {
  const path = `dailyTasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'dailyTasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchSkillAssessments(uid: string): Promise<SkillAssessmentRecord[]> {
  const path = 'skillAssessments';
  try {
    const q = query(
      collection(db, 'skillAssessments'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(10),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SkillAssessmentRecord);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveSkillAssessment(
  uid: string,
  analysis: SkillGapResult,
): Promise<SkillAssessmentRecord> {
  const assessmentId = `sa_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `skillAssessments/${assessmentId}`;

  const payload = {
    id: assessmentId,
    userId: uid,
    targetRole: analysis.targetRole.slice(0, 100),
    matchScore: clampScore(analysis.matchScore),
    careerReadinessScore: clampScore(analysis.careerReadinessScore),
    scoreComponents: (analysis.scoreComponents ?? []).slice(0, 10),
    scoreFormulaExplanation: (analysis.scoreFormulaExplanation ?? '').slice(0, 600),
    jdSource: (analysis.jdSource ?? `${analysis.targetRole} Industry Benchmark`).slice(0, 200),
    matchedSkills: analysis.matchedSkills.slice(0, 40),
    missingSkills: analysis.missingSkills.slice(0, 40),
    weakSkills: analysis.weakSkills.slice(0, 40),
    extractedKeywords: (analysis.extractedKeywords ?? []).slice(0, 60),
    jdKeywords: (analysis.jdKeywords ?? []).slice(0, 60),
    breakdown: (analysis.breakdown ?? []).slice(0, 10),
    currentSkills: (analysis.currentSkills ?? []).slice(0, 50),
    skillComparisons: (analysis.skillComparisons ?? []).slice(0, 30),
    prioritizedRecommendations: (analysis.prioritizedRecommendations ?? []).slice(0, 20),
    recommendations: analysis.recommendations.slice(0, 20),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'skillAssessments', assessmentId), payload);
    return { ...payload, createdAt: new Date() };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function checkCoordinatorGrant(uid: string): Promise<boolean> {
  const path = `coordinators/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'coordinators', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function fetchAllReadinessSummaries(): Promise<ReadinessSummary[]> {
  const path = 'readinessSummaries';
  try {
    const q = query(collection(db, 'readinessSummaries'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ReadinessSummary);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCoordinatorCohortData(): Promise<CoordinatorStudentRecord[]> {
  try {
    const [usersSnap, summariesSnap, roadmapsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(100))),
      getDocs(query(collection(db, 'readinessSummaries'), limit(100))),
      getDocs(query(collection(db, 'roadmaps'), limit(100))),
    ]);

    const users = usersSnap.docs.map((d) => d.data() as UserProfile);
    const summariesByUser = new Map<string, ReadinessSummary>();
    for (const d of summariesSnap.docs) {
      const s = d.data() as ReadinessSummary;
      summariesByUser.set(s.userId, s);
    }

    const roadmapsByUser = new Map<string, CareerRoadmap[]>();
    for (const d of roadmapsSnap.docs) {
      const r = d.data() as CareerRoadmap;
      const list = roadmapsByUser.get(r.userId) ?? [];
      list.push(r);
      roadmapsByUser.set(r.userId, list);
    }

    const studentUsers = users.filter((u) => u.role === 'student');
    const seenIds = new Set<string>();
    const records: CoordinatorStudentRecord[] = [];

    const buildRecord = (user: UserProfile | null, summary: ReadinessSummary | null): CoordinatorStudentRecord => {
      const uid = user?.uid ?? summary?.userId ?? '';
      const userRoadmaps = roadmapsByUser.get(uid) ?? [];
      const activeRm = userRoadmaps[0] ?? null;
      const rmProgress = activeRm
        ? computeRoadmapProgress(activeRm, activeRm.completedTaskIds)
        : null;

      const roadmapProgressPercent = rmProgress
        ? rmProgress.percent
        : summary?.roadmapProgressPercent ?? 0;
      const completedTasksCount = rmProgress
        ? rmProgress.completed
        : summary?.completedTasksCount ?? 0;
      const totalTasksCount = rmProgress
        ? rmProgress.total
        : summary?.totalTasksCount ?? 0;

      const skillMatchPercent = summary?.skillMatchPercent ?? 0;
      const projectsCount = user?.projects?.length ?? 0;
      const readinessScore =
        summary?.readinessScore ??
        clampScore(skillMatchPercent * 0.5 + roadmapProgressPercent * 0.4 + Math.min(10, projectsCount * 5));

      const missingSkills = summary?.missingSkills ?? [];
      const trainingReasons: string[] = [];
      if (readinessScore < 50) trainingReasons.push(`Low readiness (${readinessScore}%)`);
      if (skillMatchPercent < 50) trainingReasons.push(`Skill match ${skillMatchPercent}%`);
      if (roadmapProgressPercent < 25) trainingReasons.push(`Roadmap progress ${roadmapProgressPercent}%`);
      if (missingSkills.length >= 4) trainingReasons.push(`${missingSkills.length} missing role skills`);

      const needsTraining = readinessScore < 60 || skillMatchPercent < 50 || trainingReasons.length > 0;
      const readinessTier: CoordinatorStudentRecord['readinessTier'] =
        readinessScore >= 75
          ? 'Placement Ready'
          : readinessScore >= 50
            ? 'Developing'
            : 'Needs Training';

      return {
        userId: uid,
        studentName: user?.name ?? summary?.studentName ?? 'Student',
        email: user?.email ?? '',
        college: user?.college ?? summary?.college ?? 'Not specified',
        branch: user?.branch ?? summary?.branch ?? 'General',
        year: user?.year ?? summary?.year ?? 'Not specified',
        targetRole: user?.targetRole ?? summary?.targetRole ?? 'Software Developer',
        experienceLevel: user?.experienceLevel ?? summary?.experienceLevel ?? 'Beginner',
        studyHoursPerWeek: user?.studyHoursPerWeek ?? activeRm?.studyHoursPerWeek ?? 10,
        programmingLanguages: user?.programmingLanguages ?? [],
        technicalSkills: user?.technicalSkills ?? [],
        softSkills: user?.softSkills ?? [],
        projectsCount,
        readinessScore,
        skillMatchPercent,
        roadmapProgressPercent,
        completedTasksCount,
        totalTasksCount,
        roadmapsCount: userRoadmaps.length,
        matchedSkillsCount: summary?.matchedSkillsCount ?? 0,
        missingSkills,
        needsTraining,
        trainingReasons,
        readinessTier,
      };
    };

    for (const user of studentUsers) {
      seenIds.add(user.uid);
      records.push(buildRecord(user, summariesByUser.get(user.uid) ?? null));
    }

    // Also include any readiness summaries whose user wasn't in studentUsers (e.g. legacy/edge cases)
    for (const summary of summariesByUser.values()) {
      if (!seenIds.has(summary.userId)) {
        const matchedUser = users.find((u) => u.uid === summary.userId) ?? null;
        if (!matchedUser || matchedUser.role === 'student') {
          records.push(buildRecord(matchedUser, summary));
        }
      }
    }

    return records.sort((a, b) => b.readinessScore - a.readinessScore);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users | readinessSummaries | roadmaps');
  }
}

export async function fetchPendingCoordinatorRequests(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(
      collection(db, 'users'),
      where('requestedRole', '==', 'coordinator'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as UserProfile)
      .filter((u) => u.role !== 'coordinator');
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function approveCoordinatorRequest(
  adminUid: string,
  targetUser: UserProfile,
): Promise<void> {
  const grantPath = `coordinators/${targetUser.uid}`;
  const userPath = `users/${targetUser.uid}`;
  try {
    await setDoc(doc(db, 'coordinators', targetUser.uid), {
      uid: targetUser.uid,
      email: targetUser.email,
      name: targetUser.name,
      approvedBy: adminUid,
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'users', targetUser.uid), {
      role: 'coordinator',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${grantPath} | ${userPath}`);
  }
}
