import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AuthPortal } from './components/AuthPortal.tsx';
import { CareerExplorerView } from './components/CareerExplorerView.tsx';
import { CoordinatorDashboardView } from './components/CoordinatorDashboardView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingHomePage } from './components/LandingHomePage.tsx';
import { LearningResourcesView } from './components/LearningResourcesView.tsx';
import { OverviewDashboard } from './components/OverviewDashboard.tsx';
import { ProgressTrackerView } from './components/ProgressTrackerView.tsx';
import { RoadmapGeneratorView } from './components/RoadmapGeneratorView.tsx';
import { Sidebar, type NavTabId } from './components/Sidebar.tsx';
import { SkillGapAnalyzerView } from './components/SkillGapAnalyzerView.tsx';
import { StudentProfileView } from './components/StudentProfileView.tsx';
import { TopBar } from './components/TopBar.tsx';
import { auth } from './lib/firebase.ts';
import {
  analyzeSkillsApi,
  createDailyTaskApi,
  deleteDailyTaskApi,
  fetchAuthMeApi,
  fetchBackendHealth,
  generateRoadmapApi,
  getApiAuthToken,
  setApiAuthToken,
  toggleCompletedResourceApi,
  toggleSavedResourceApi,
  updateDailyTaskApi,
  updateProfileApi,
  updateRoadmapGoalApi,
  updateRoadmapProgressApi,
  type DatabaseMode,
  type PostgresAuthResponse,
} from './services/apiService.ts';
import {
  checkCoordinatorGrant,
  createDailyTask,
  createUserProfile,
  deleteDailyTask,
  fetchDailyTasks,
  fetchSkillAssessments,
  fetchStudentRoadmaps,
  fetchUserProfile,
  saveGeneratedRoadmap,
  saveSkillAssessment,
  syncReadinessSummary,
  updateDailyTask,
  updateRoadmapProgress,
  updateRoadmapStudyGoal,
  updateUserProfile,
} from './services/firestoreService.ts';
import type {
  CareerRoadmap,
  DailyTaskCategory,
  DailyTaskItem,
  ExperienceLevel,
  ReadinessSummary,
  SkillAssessmentRecord,
  SkillGapResult,
  UserProfile,
  UserRole,
} from './types/career.ts';
import { computeRoadmapProgress } from './utils/roadmapUtils.ts';

const PLATFORM_ADMIN_EMAIL = 'ksrija9353@gmail.com';

function buildLocalReadinessSummary(params: {
  profile: UserProfile;
  skillMatchPercent: number;
  matchedSkillsCount: number;
  missingSkills: string[];
  roadmap: CareerRoadmap | null;
}): ReadinessSummary {
  const { profile, skillMatchPercent, matchedSkillsCount, missingSkills, roadmap } = params;
  const progress = computeRoadmapProgress(roadmap, roadmap?.completedTaskIds ?? []);
  const roadmapProgressPercent = roadmap ? Math.max(0, Math.min(100, Math.round(roadmap.progressPercent))) : 0;
  const cleanSkillMatch = Math.max(0, Math.min(100, Math.round(skillMatchPercent)));
  const projectBonus = Math.min(10, profile.projects.length * 5);
  const readinessScore = Math.max(
    0,
    Math.min(100, Math.round(cleanSkillMatch * 0.5 + roadmapProgressPercent * 0.4 + projectBonus)),
  );
  return {
    userId: profile.uid,
    studentName: profile.name,
    college: profile.college,
    branch: profile.branch,
    year: profile.year,
    targetRole: profile.targetRole,
    experienceLevel: profile.experienceLevel,
    readinessScore,
    skillMatchPercent: cleanSkillMatch,
    roadmapProgressPercent,
    completedTasksCount: progress.completed,
    totalTasksCount: progress.total,
    matchedSkillsCount,
    missingSkills: missingSkills.slice(0, 20),
    updatedAt: new Date(),
  };
}

function recordToSkillGapResult(record: SkillAssessmentRecord): SkillGapResult {
  return {
    targetRole: record.targetRole,
    matchScore: record.matchScore,
    careerReadinessScore: record.careerReadinessScore ?? record.matchScore,
    scoreComponents: record.scoreComponents ?? [],
    scoreFormulaExplanation:
      record.scoreFormulaExplanation ??
      'Career Readiness Score = 70% Weighted Technical Skill Match + 15% Soft-Skill Alignment + 15% Applied Project Evidence.',
    jdSource: record.jdSource,
    matchedSkills: record.matchedSkills,
    weakSkills: record.weakSkills,
    missingSkills: record.missingSkills,
    extractedKeywords: record.extractedKeywords ?? [],
    jdKeywords: record.jdKeywords ?? [],
    breakdown: record.breakdown ?? [],
    currentSkills: record.currentSkills ?? [],
    skillComparisons: record.skillComparisons ?? [],
    prioritizedRecommendations: record.prioritizedRecommendations ?? [],
    recommendations: record.recommendations,
  };
}

function MainWorkspace() {
  const [databaseMode, setDatabaseMode] = useState<DatabaseMode>('firestore');
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isCoordinatorGrant, setIsCoordinatorGrant] = useState(false);
  const [pgIsPlatformAdmin, setPgIsPlatformAdmin] = useState(false);
  const [pgCoordinatorAuthorized, setPgCoordinatorAuthorized] = useState(false);
  const [roadmaps, setRoadmaps] = useState<CareerRoadmap[]>([]);
  const [activeRoadmap, setActiveRoadmap] = useState<CareerRoadmap | null>(null);
  const [dailyTasks, setDailyTasks] = useState<DailyTaskItem[]>([]);
  const [skillAssessments, setSkillAssessments] = useState<SkillAssessmentRecord[]>([]);
  const [latestAnalysis, setLatestAnalysis] = useState<SkillGapResult | null>(null);
  const [readinessSummary, setReadinessSummary] = useState<ReadinessSummary | null>(null);

  const [pageView, setPageView] = useState<'landing' | 'auth' | 'workspace'>('landing');
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [preferredRoleOnSignup, setPreferredRoleOnSignup] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');
  const [roadmapRoleOverride, setRoadmapRoleOverride] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const isPlatformAdmin =
    databaseMode === 'postgresql'
      ? pgIsPlatformAdmin
      : Boolean(firebaseUser?.emailVerified) && firebaseUser?.email === PLATFORM_ADMIN_EMAIL;
  const isCoordinatorAuthorized =
    databaseMode === 'postgresql'
      ? pgCoordinatorAuthorized || pgIsPlatformAdmin || profile?.role === 'coordinator'
      : isPlatformAdmin || isCoordinatorGrant || profile?.role === 'coordinator';

  const loadUserWorkspace = useCallback(async (user: User) => {
    if (!user.emailVerified) {
      setProfile(null);
      return;
    }

    setLoadingWorkspace(true);
    try {
      const [userProf, grantExists] = await Promise.all([
        fetchUserProfile(user.uid),
        checkCoordinatorGrant(user.uid),
      ]);

      setIsCoordinatorGrant(grantExists);
      setProfile(userProf);

      if (!userProf) {
        return;
      }

      const [savedRoadmaps, savedAssessments, savedDailyTasks] = await Promise.all([
        fetchStudentRoadmaps(user.uid),
        fetchSkillAssessments(user.uid),
        fetchDailyTasks(user.uid),
      ]);

      setRoadmaps(savedRoadmaps);
      setSkillAssessments(savedAssessments);
      setDailyTasks(savedDailyTasks);
      const primaryRoadmap = savedRoadmaps[0] ?? null;
      setActiveRoadmap(primaryRoadmap);

      let analysisToUse: SkillGapResult | null = null;
      const latestRecord = savedAssessments[0];
      if (latestRecord) {
        analysisToUse = {
          targetRole: latestRecord.targetRole,
          matchScore: latestRecord.matchScore,
          careerReadinessScore: latestRecord.careerReadinessScore ?? latestRecord.matchScore,
          scoreComponents: latestRecord.scoreComponents ?? [],
          scoreFormulaExplanation:
            latestRecord.scoreFormulaExplanation ??
            'Career Readiness Score = 70% Weighted Technical Skill Match + 15% Soft-Skill Alignment + 15% Applied Project Evidence.',
          jdSource: latestRecord.jdSource,
          matchedSkills: latestRecord.matchedSkills,
          weakSkills: latestRecord.weakSkills,
          missingSkills: latestRecord.missingSkills,
          extractedKeywords: latestRecord.extractedKeywords ?? [],
          jdKeywords: latestRecord.jdKeywords ?? [],
          breakdown: latestRecord.breakdown ?? [],
          currentSkills: latestRecord.currentSkills ?? [],
          skillComparisons: latestRecord.skillComparisons ?? [],
          prioritizedRecommendations: latestRecord.prioritizedRecommendations ?? [],
          recommendations: latestRecord.recommendations,
        };
      }

      // Compute fresh NLP breakdown on load for instant visualization
      try {
        const { analysis } = await analyzeSkillsApi({
          targetRole: userProf.targetRole,
          experienceLevel: userProf.experienceLevel,
          programmingLanguages: userProf.programmingLanguages,
          technicalSkills: userProf.technicalSkills,
          softSkills: userProf.softSkills,
          educationDetails: userProf.educationDetails,
          projects: userProf.projects,
        });
        analysisToUse = analysis;
      } catch {
        // Keep stored assessment if API is transiently unavailable
      }

      setLatestAnalysis(analysisToUse);

      const summary = await syncReadinessSummary({
        profile: userProf,
        skillMatchPercent: analysisToUse?.matchScore ?? 0,
        matchedSkillsCount: analysisToUse?.matchedSkills.length ?? 0,
        missingSkills: analysisToUse?.missingSkills ?? [],
        roadmap: primaryRoadmap,
      });
      setReadinessSummary(summary);

      if (
        (userProf.role === 'coordinator' || user.email === PLATFORM_ADMIN_EMAIL) &&
        userProf.requestedRole === 'coordinator'
      ) {
        setActiveTab('coordinator');
      }

      setPageView((current) => (current === 'auth' ? 'workspace' : current));
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const loadPostgresWorkspace = useCallback(async () => {
    setLoadingWorkspace(true);
    try {
      const data = await fetchAuthMeApi();
      setProfile(data.user);
      setPgIsPlatformAdmin(data.isPlatformAdmin);
      setPgCoordinatorAuthorized(data.isCoordinatorAuthorized);
      setRoadmaps(data.roadmaps);
      setDailyTasks(data.dailyTasks);
      setSkillAssessments(data.skillAssessments);

      const primaryRoadmap = data.roadmaps[0] ?? null;
      setActiveRoadmap(primaryRoadmap);

      let analysisToUse: SkillGapResult | null = data.skillAssessments[0]
        ? recordToSkillGapResult(data.skillAssessments[0])
        : null;

      try {
        const { analysis } = await analyzeSkillsApi({
          targetRole: data.user.targetRole,
          experienceLevel: data.user.experienceLevel,
          programmingLanguages: data.user.programmingLanguages,
          technicalSkills: data.user.technicalSkills,
          softSkills: data.user.softSkills,
          educationDetails: data.user.educationDetails,
          projects: data.user.projects,
          save: false,
        });
        analysisToUse = analysis;
      } catch {
        // Keep stored assessment if unavailable
      }

      setLatestAnalysis(analysisToUse);
      setReadinessSummary(
        buildLocalReadinessSummary({
          profile: data.user,
          skillMatchPercent: analysisToUse?.matchScore ?? 0,
          matchedSkillsCount: analysisToUse?.matchedSkills.length ?? 0,
          missingSkills: analysisToUse?.missingSkills ?? [],
          roadmap: primaryRoadmap,
        }),
      );

      if (
        (data.isCoordinatorAuthorized || data.isPlatformAdmin) &&
        data.user.requestedRole === 'coordinator'
      ) {
        setActiveTab('coordinator');
      }
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const handlePostgresAuthenticated = async (authData: PostgresAuthResponse) => {
    setApiAuthToken(authData.token);
    setProfile(authData.user);
    setPgIsPlatformAdmin(authData.isPlatformAdmin);
    setPgCoordinatorAuthorized(authData.isCoordinatorAuthorized);
    await loadPostgresWorkspace();
    if (preferredRoleOnSignup) {
      setRoadmapRoleOverride(preferredRoleOnSignup);
      setActiveTab('roadmap');
      setPreferredRoleOnSignup(null);
    }
    setPageView('workspace');
  };

  useEffect(() => {
    let active = true;
    let unsubscribeFirebase: (() => void) | undefined;

    const initApp = async () => {
      let mode: DatabaseMode = 'firestore';
      try {
        const health = await fetchBackendHealth();
        mode = health.databaseMode;
      } catch {
        mode = 'firestore';
      }
      if (!active) return;
      setDatabaseMode(mode);

      if (mode === 'postgresql') {
        if (getApiAuthToken()) {
          await loadPostgresWorkspace();
        }
        if (active) setAuthReady(true);
        return;
      }

      unsubscribeFirebase = onAuthStateChanged(auth, (user) => {
        setFirebaseUser(user);
        setAuthReady(true);
        if (user) {
          void loadUserWorkspace(user);
        } else {
          setProfile(null);
          setRoadmaps([]);
          setActiveRoadmap(null);
          setDailyTasks([]);
          setSkillAssessments([]);
          setLatestAnalysis(null);
          setReadinessSummary(null);
          setIsCoordinatorGrant(false);
        }
      });
    };

    void initApp();
    return () => {
      active = false;
      if (unsubscribeFirebase) unsubscribeFirebase();
    };
  }, [loadUserWorkspace, loadPostgresWorkspace]);

  const handleCompleteOnboarding = async (payload: {
    name: string;
    college: string;
    branch: string;
    year: string;
    requestedRole: UserRole;
    targetRole: string;
    experienceLevel: ExperienceLevel;
  }) => {
    if (!firebaseUser) return;
    const assignedRole: UserRole =
      payload.requestedRole === 'coordinator' && firebaseUser.email === PLATFORM_ADMIN_EMAIL
        ? 'coordinator'
        : 'student';

    const created = await createUserProfile(firebaseUser.uid, {
      name: payload.name,
      email: firebaseUser.email ?? '',
      role: assignedRole,
      requestedRole: payload.requestedRole,
      college: payload.college,
      branch: payload.branch,
      year: payload.year,
      educationDetails: '',
      experienceLevel: payload.experienceLevel,
      targetRole: payload.targetRole,
      studyHoursPerWeek: 10,
      programmingLanguages: [],
      technicalSkills: [],
      softSkills: [],
      projects: [],
    });

    setProfile(created);
    await loadUserWorkspace(firebaseUser);
    if (preferredRoleOnSignup) {
      setRoadmapRoleOverride(preferredRoleOnSignup);
      setActiveTab('roadmap');
      setPreferredRoleOnSignup(null);
    }
    setPageView('workspace');
  };

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const updatedUser = auth.currentUser;
    setFirebaseUser(updatedUser);
    if (updatedUser.emailVerified) {
      await loadUserWorkspace(updatedUser);
    }
  };

  const handleSaveProfile = async (
    updates: Partial<
      Omit<UserProfile, 'uid' | 'email' | 'role' | 'createdAt' | 'updatedAt'>
    >,
  ) => {
    if (!profile) return;

    if (databaseMode === 'postgresql') {
      const { user, analysis, assessment } = await updateProfileApi(updates);
      setProfile(user);
      setLatestAnalysis(analysis);
      setSkillAssessments((prev) => [assessment, ...prev].slice(0, 15));
      setReadinessSummary(
        buildLocalReadinessSummary({
          profile: user,
          skillMatchPercent: analysis.matchScore,
          matchedSkillsCount: analysis.matchedSkills.length,
          missingSkills: analysis.missingSkills,
          roadmap: activeRoadmap,
        }),
      );
      return;
    }

    if (!firebaseUser) return;
    await updateUserProfile(profile.uid, updates);
    const merged: UserProfile = { ...profile, ...updates };
    setProfile(merged);

    const { analysis } = await analyzeSkillsApi({
      targetRole: merged.targetRole,
      experienceLevel: merged.experienceLevel,
      programmingLanguages: merged.programmingLanguages,
      technicalSkills: merged.technicalSkills,
      softSkills: merged.softSkills,
      educationDetails: merged.educationDetails,
      projects: merged.projects,
    });
    setLatestAnalysis(analysis);
    await saveSkillAssessment(profile.uid, analysis);

    const summary = await syncReadinessSummary({
      profile: merged,
      skillMatchPercent: analysis.matchScore,
      matchedSkillsCount: analysis.matchedSkills.length,
      missingSkills: analysis.missingSkills,
      roadmap: activeRoadmap,
    });
    setReadinessSummary(summary);
  };

  const handleRunSkillAnalysis = async (
    roleTitle: string,
    jobDescription?: string,
  ): Promise<SkillGapResult> => {
    if (!profile) {
      throw new Error('Profile not loaded.');
    }
    const { analysis, assessment } = await analyzeSkillsApi({
      targetRole: roleTitle,
      experienceLevel: profile.experienceLevel,
      programmingLanguages: profile.programmingLanguages,
      technicalSkills: profile.technicalSkills,
      softSkills: profile.softSkills,
      educationDetails: profile.educationDetails,
      projects: profile.projects,
      jobDescription,
      save: true,
    });
    setLatestAnalysis(analysis);

    if (databaseMode === 'postgresql') {
      if (assessment) {
        setSkillAssessments((prev) => [assessment, ...prev].slice(0, 15));
      }
      if (roleTitle === profile.targetRole) {
        setReadinessSummary(
          buildLocalReadinessSummary({
            profile,
            skillMatchPercent: analysis.matchScore,
            matchedSkillsCount: analysis.matchedSkills.length,
            missingSkills: analysis.missingSkills,
            roadmap: activeRoadmap,
          }),
        );
      }
      return analysis;
    }

    const savedRecord = await saveSkillAssessment(profile.uid, analysis);
    setSkillAssessments((prev) => [savedRecord, ...prev].slice(0, 10));

    if (roleTitle === profile.targetRole) {
      const summary = await syncReadinessSummary({
        profile,
        skillMatchPercent: analysis.matchScore,
        matchedSkillsCount: analysis.matchedSkills.length,
        missingSkills: analysis.missingSkills,
        roadmap: activeRoadmap,
      });
      setReadinessSummary(summary);
    }
    return analysis;
  };

  const handleSelectSavedAssessment = (record: SkillAssessmentRecord) => {
    setLatestAnalysis(recordToSkillGapResult(record));
  };

  const handleGenerateRoadmap = async (params: {
    targetRole: string;
    experienceLevel: ExperienceLevel;
    studyHoursPerWeek: number;
  }): Promise<CareerRoadmap> => {
    if (!profile) throw new Error('Profile not loaded.');

    const analysisForRole =
      latestAnalysis && latestAnalysis.targetRole === params.targetRole
        ? latestAnalysis
        : (
            await analyzeSkillsApi({
              targetRole: params.targetRole,
              experienceLevel: params.experienceLevel,
              programmingLanguages: profile.programmingLanguages,
              technicalSkills: profile.technicalSkills,
              softSkills: profile.softSkills,
              educationDetails: profile.educationDetails,
              projects: profile.projects,
              save: false,
            })
          ).analysis;

    const { roadmap, saved: savedByBackend } = await generateRoadmapApi({
      targetRole: params.targetRole,
      experienceLevel: params.experienceLevel,
      studyHoursPerWeek: params.studyHoursPerWeek,
      programmingLanguages: profile.programmingLanguages,
      technicalSkills: profile.technicalSkills,
      softSkills: profile.softSkills,
      missingSkills: analysisForRole.missingSkills,
      weakSkills: analysisForRole.weakSkills,
      college: profile.college,
      branch: profile.branch,
      year: profile.year,
      educationDetails: profile.educationDetails,
      projects: profile.projects,
      save: databaseMode === 'postgresql',
    });

    if (databaseMode === 'postgresql' && savedByBackend) {
      const nextRoadmaps = [roadmap, ...roadmaps];
      setRoadmaps(nextRoadmaps);
      setActiveRoadmap(roadmap);
      setReadinessSummary(
        buildLocalReadinessSummary({
          profile: { ...profile, targetRole: params.targetRole },
          skillMatchPercent: analysisForRole.matchScore,
          matchedSkillsCount: analysisForRole.matchedSkills.length,
          missingSkills: analysisForRole.missingSkills,
          roadmap,
        }),
      );
      return roadmap;
    }

    const saved = await saveGeneratedRoadmap(profile.uid, roadmap);
    const nextRoadmaps = [saved, ...roadmaps];
    setRoadmaps(nextRoadmaps);
    setActiveRoadmap(saved);

    const summary = await syncReadinessSummary({
      profile: { ...profile, targetRole: params.targetRole },
      skillMatchPercent: analysisForRole.matchScore,
      matchedSkillsCount: analysisForRole.matchedSkills.length,
      missingSkills: analysisForRole.missingSkills,
      roadmap: saved,
    });
    setReadinessSummary(summary);

    return saved;
  };

  const handleToggleTask = async (taskId: string) => {
    if (!activeRoadmap || !profile) return;
    const exists = activeRoadmap.completedTaskIds.includes(taskId);
    const nextCompleted = exists
      ? activeRoadmap.completedTaskIds.filter((id) => id !== taskId)
      : [...activeRoadmap.completedTaskIds, taskId];

    const nextProgress = computeRoadmapProgress(activeRoadmap, nextCompleted).percent;

    if (databaseMode === 'postgresql') {
      const { roadmap: updatedRoadmap } = await updateRoadmapProgressApi(
        activeRoadmap.id,
        nextCompleted,
        nextProgress,
      );
      setActiveRoadmap(updatedRoadmap);
      setRoadmaps((prev) =>
        prev.map((r) => (r.id === updatedRoadmap.id ? updatedRoadmap : r)),
      );
      setReadinessSummary(
        buildLocalReadinessSummary({
          profile,
          skillMatchPercent: latestAnalysis?.matchScore ?? readinessSummary?.skillMatchPercent ?? 0,
          matchedSkillsCount:
            latestAnalysis?.matchedSkills.length ?? readinessSummary?.matchedSkillsCount ?? 0,
          missingSkills: latestAnalysis?.missingSkills ?? readinessSummary?.missingSkills ?? [],
          roadmap: updatedRoadmap,
        }),
      );
      return;
    }

    await updateRoadmapProgress(activeRoadmap.id, nextCompleted, nextProgress);

    const updatedRoadmap: CareerRoadmap = {
      ...activeRoadmap,
      completedTaskIds: nextCompleted,
      progressPercent: nextProgress,
    };
    setActiveRoadmap(updatedRoadmap);
    setRoadmaps((prev) =>
      prev.map((r) => (r.id === updatedRoadmap.id ? updatedRoadmap : r)),
    );

    const summary = await syncReadinessSummary({
      profile,
      skillMatchPercent: latestAnalysis?.matchScore ?? readinessSummary?.skillMatchPercent ?? 0,
      matchedSkillsCount:
        latestAnalysis?.matchedSkills.length ?? readinessSummary?.matchedSkillsCount ?? 0,
      missingSkills: latestAnalysis?.missingSkills ?? readinessSummary?.missingSkills ?? [],
      roadmap: updatedRoadmap,
    });
    setReadinessSummary(summary);
  };

  const handleToggleSavedResource = async (resourceId: string) => {
    if (!profile) return;
    if (databaseMode === 'postgresql') {
      const { savedResourceIds, completedResourceIds } = await toggleSavedResourceApi(resourceId);
      setProfile({ ...profile, savedResourceIds, completedResourceIds });
      return;
    }
    const current = profile.savedResourceIds ?? [];
    const exists = current.includes(resourceId);
    const nextSaved = exists
      ? current.filter((id) => id !== resourceId)
      : [...current, resourceId].slice(0, 100);
    await updateUserProfile(profile.uid, { savedResourceIds: nextSaved });
    setProfile({ ...profile, savedResourceIds: nextSaved });
  };

  const handleToggleCompletedResource = async (resourceId: string) => {
    if (!profile) return;
    if (databaseMode === 'postgresql') {
      const { savedResourceIds, completedResourceIds } = await toggleCompletedResourceApi(resourceId);
      setProfile({ ...profile, savedResourceIds, completedResourceIds });
      return;
    }
    const current = profile.completedResourceIds ?? [];
    const exists = current.includes(resourceId);
    const nextCompleted = exists
      ? current.filter((id) => id !== resourceId)
      : [...current, resourceId].slice(0, 100);
    await updateUserProfile(profile.uid, { completedResourceIds: nextCompleted });
    setProfile({ ...profile, completedResourceIds: nextCompleted });
  };

  const handleUpdateRoadmapGoal = async (studyHoursPerWeek: number) => {
    if (!activeRoadmap) return;
    const cleanHours = Math.max(1, Math.min(80, Math.round(Number(studyHoursPerWeek) || 10)));
    if (databaseMode === 'postgresql') {
      const { roadmap: updatedRoadmap } = await updateRoadmapGoalApi(activeRoadmap.id, cleanHours);
      setActiveRoadmap(updatedRoadmap);
      setRoadmaps((prev) =>
        prev.map((r) => (r.id === updatedRoadmap.id ? updatedRoadmap : r)),
      );
      return;
    }
    await updateRoadmapStudyGoal(activeRoadmap.id, cleanHours);
    const updatedRoadmap: CareerRoadmap = {
      ...activeRoadmap,
      studyHoursPerWeek: cleanHours,
    };
    setActiveRoadmap(updatedRoadmap);
    setRoadmaps((prev) =>
      prev.map((r) => (r.id === updatedRoadmap.id ? updatedRoadmap : r)),
    );
  };

  const handleAddDailyTask = async (params: {
    date: string;
    title: string;
    category: DailyTaskCategory;
    estimatedMinutes: number;
    sourceTaskId?: string;
  }) => {
    if (!profile || !activeRoadmap) return;
    if (databaseMode === 'postgresql') {
      const { dailyTask } = await createDailyTaskApi({
        roadmapId: activeRoadmap.id,
        date: params.date,
        title: params.title,
        category: params.category,
        estimatedMinutes: params.estimatedMinutes,
        sourceTaskId: params.sourceTaskId,
      });
      setDailyTasks((prev) => [dailyTask, ...prev]);
      return;
    }
    const created = await createDailyTask(profile.uid, {
      roadmapId: activeRoadmap.id,
      date: params.date,
      title: params.title,
      category: params.category,
      estimatedMinutes: params.estimatedMinutes,
      sourceTaskId: params.sourceTaskId,
    });
    setDailyTasks((prev) => [created, ...prev]);
  };

  const handleToggleDailyTask = async (task: DailyTaskItem) => {
    if (!profile) return;
    const nextCompleted = !task.completed;
    if (databaseMode === 'postgresql') {
      const { dailyTask, updatedRoadmap } = await updateDailyTaskApi(task.id, {
        completed: nextCompleted,
      });
      setDailyTasks((prev) => prev.map((item) => (item.id === task.id ? dailyTask : item)));
      if (updatedRoadmap) {
        setRoadmaps((prev) =>
          prev.map((r) => (r.id === updatedRoadmap.id ? updatedRoadmap : r)),
        );
        if (activeRoadmap?.id === updatedRoadmap.id) {
          setActiveRoadmap(updatedRoadmap);
          setReadinessSummary(
            buildLocalReadinessSummary({
              profile,
              skillMatchPercent:
                latestAnalysis?.matchScore ?? readinessSummary?.skillMatchPercent ?? 0,
              matchedSkillsCount:
                latestAnalysis?.matchedSkills.length ?? readinessSummary?.matchedSkillsCount ?? 0,
              missingSkills:
                latestAnalysis?.missingSkills ?? readinessSummary?.missingSkills ?? [],
              roadmap: updatedRoadmap,
            }),
          );
        }
      }
      return;
    }

    await updateDailyTask(task.id, { completed: nextCompleted });
    setDailyTasks((prev) =>
      prev.map((item) => (item.id === task.id ? { ...item, completed: nextCompleted } : item)),
    );

    if (task.sourceTaskId) {
      const targetRoadmap = roadmaps.find((r) => r.id === task.roadmapId) ?? activeRoadmap;
      if (targetRoadmap) {
        const isAlreadyDone = targetRoadmap.completedTaskIds.includes(task.sourceTaskId);
        if (nextCompleted !== isAlreadyDone) {
          const nextIds = nextCompleted
            ? [...targetRoadmap.completedTaskIds, task.sourceTaskId]
            : targetRoadmap.completedTaskIds.filter((id) => id !== task.sourceTaskId);
          const nextPercent = computeRoadmapProgress(targetRoadmap, nextIds).percent;
          await updateRoadmapProgress(targetRoadmap.id, nextIds, nextPercent);
          const updatedRoadmap: CareerRoadmap = {
            ...targetRoadmap,
            completedTaskIds: nextIds,
            progressPercent: nextPercent,
          };
          setRoadmaps((prev) =>
            prev.map((r) => (r.id === updatedRoadmap.id ? updatedRoadmap : r)),
          );
          if (activeRoadmap?.id === updatedRoadmap.id) {
            setActiveRoadmap(updatedRoadmap);
            const summary = await syncReadinessSummary({
              profile,
              skillMatchPercent: latestAnalysis?.matchScore ?? readinessSummary?.skillMatchPercent ?? 0,
              matchedSkillsCount:
                latestAnalysis?.matchedSkills.length ?? readinessSummary?.matchedSkillsCount ?? 0,
              missingSkills: latestAnalysis?.missingSkills ?? readinessSummary?.missingSkills ?? [],
              roadmap: updatedRoadmap,
            });
            setReadinessSummary(summary);
          }
        }
      }
    }
  };

  const handleDeleteDailyTask = async (taskId: string) => {
    if (databaseMode === 'postgresql') {
      await deleteDailyTaskApi(taskId);
      setDailyTasks((prev) => prev.filter((item) => item.id !== taskId));
      return;
    }
    await deleteDailyTask(taskId);
    setDailyTasks((prev) => prev.filter((item) => item.id !== taskId));
  };

  const handleSignOut = () => {
    setApiAuthToken(null);
    setProfile(null);
    setRoadmaps([]);
    setActiveRoadmap(null);
    setDailyTasks([]);
    setSkillAssessments([]);
    setLatestAnalysis(null);
    setReadinessSummary(null);
    setPgIsPlatformAdmin(false);
    setPgCoordinatorAuthorized(false);
    setIsCoordinatorGrant(false);
    setPageView('landing');
    if (databaseMode !== 'postgresql') {
      void signOut(auth);
    }
  };

  const isSessionAuthenticated =
    databaseMode === 'postgresql'
      ? Boolean(profile && getApiAuthToken())
      : Boolean(firebaseUser && firebaseUser.emailVerified && profile);

  if (pageView === 'landing') {
    return (
      <LandingHomePage
        isAuthenticated={isSessionAuthenticated}
        onNavigateLogin={() => {
          setAuthInitialMode('login');
          setPageView('auth');
        }}
        onNavigateGetStarted={(preferredRole) => {
          if (preferredRole) {
            setPreferredRoleOnSignup(preferredRole);
            setRoadmapRoleOverride(preferredRole);
          }
          if (isSessionAuthenticated) {
            setActiveTab('roadmap');
            setPageView('workspace');
          } else {
            setAuthInitialMode('register');
            setPageView('auth');
          }
        }}
        onNavigateWorkspace={(targetTab) => {
          if (isSessionAuthenticated) {
            setActiveTab(targetTab ?? 'overview');
            setPageView('workspace');
          } else {
            setAuthInitialMode('login');
            setPageView('auth');
          }
        }}
      />
    );
  }

  if (!authReady || (loadingWorkspace && !profile)) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-600">Loading CareerPath AI workspace...</p>
        </div>
      </div>
    );
  }

  if (!isSessionAuthenticated || !profile) {
    return (
      <AuthPortal
        databaseMode={databaseMode}
        firebaseUser={firebaseUser}
        needsVerification={
          databaseMode !== 'postgresql' && Boolean(firebaseUser && !firebaseUser.emailVerified)
        }
        needsOnboarding={
          databaseMode !== 'postgresql' &&
          Boolean(firebaseUser && firebaseUser.emailVerified && !profile)
        }
        initialMode={authInitialMode}
        initialTargetRole={preferredRoleOnSignup}
        onBackToHome={() => setPageView('landing')}
        onPostgresAuthenticated={handlePostgresAuthenticated}
        onCompleteOnboarding={handleCompleteOnboarding}
        onRefreshVerification={handleRefreshVerification}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'roadmap') setRoadmapRoleOverride(null);
        }}
        profile={profile}
        isCoordinatorAuthorized={isCoordinatorAuthorized}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onBackToHome={() => setPageView('landing')}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activeTab={activeTab}
          targetRole={profile.targetRole}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenRoadmapGenerator={() => setActiveTab('roadmap')}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewDashboard
              profile={profile}
              roadmap={activeRoadmap}
              skillAnalysis={latestAnalysis}
              readinessSummary={readinessSummary}
              onNavigate={setActiveTab}
              onToggleTask={handleToggleTask}
            />
          )}

          {activeTab === 'explorer' && (
            <CareerExplorerView
              currentTargetRole={profile.targetRole}
              onSelectTargetRole={(roleTitle) => handleSaveProfile({ targetRole: roleTitle })}
              onOpenRoadmapForRole={(roleTitle) => {
                setRoadmapRoleOverride(roleTitle);
                setActiveTab('roadmap');
              }}
            />
          )}

          {activeTab === 'skill-gap' && (
            <SkillGapAnalyzerView
              profile={profile}
              latestAnalysis={latestAnalysis}
              savedAssessments={skillAssessments}
              onRunAnalysis={handleRunSkillAnalysis}
              onSelectSavedAssessment={handleSelectSavedAssessment}
              onGenerateRoadmapFromGap={(roleTitle) => {
                setRoadmapRoleOverride(roleTitle);
                setActiveTab('roadmap');
              }}
            />
          )}

          {activeTab === 'roadmap' && (
            <RoadmapGeneratorView
              profile={profile}
              roadmaps={roadmaps}
              activeRoadmap={activeRoadmap}
              latestAnalysis={latestAnalysis}
              initialRoleOverride={roadmapRoleOverride}
              onSelectRoadmap={setActiveRoadmap}
              onGenerateRoadmap={handleGenerateRoadmap}
              onToggleTask={handleToggleTask}
              onOpenProgressTracker={() => setActiveTab('progress')}
            />
          )}

          {activeTab === 'resources' && (
            <LearningResourcesView
              profile={profile}
              latestAnalysis={latestAnalysis}
              onToggleSavedResource={handleToggleSavedResource}
              onToggleCompletedResource={handleToggleCompletedResource}
            />
          )}

          {activeTab === 'progress' && (
            <ProgressTrackerView
              roadmaps={roadmaps}
              activeRoadmap={activeRoadmap}
              dailyTasks={dailyTasks}
              latestAnalysis={latestAnalysis}
              onSelectRoadmap={setActiveRoadmap}
              onToggleTask={handleToggleTask}
              onUpdateStudyGoal={handleUpdateRoadmapGoal}
              onAddDailyTask={handleAddDailyTask}
              onToggleDailyTask={handleToggleDailyTask}
              onDeleteDailyTask={handleDeleteDailyTask}
              onOpenGenerator={() => setActiveTab('roadmap')}
            />
          )}

          {activeTab === 'profile' && (
            <StudentProfileView profile={profile} onSaveProfile={handleSaveProfile} />
          )}

          {activeTab === 'coordinator' && (
            <CoordinatorDashboardView
              databaseMode={databaseMode}
              currentUser={profile}
              isCoordinatorAuthorized={isCoordinatorAuthorized}
              isPlatformAdmin={isPlatformAdmin}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MainWorkspace />
    </ErrorBoundary>
  );
}
