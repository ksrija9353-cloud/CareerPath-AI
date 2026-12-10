import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Layers,
  RefreshCw,
  Search,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ROLE_TITLES } from '../data/careerCatalog.ts';
import {
  approveCoordinatorApi,
  fetchCoordinatorAnalyticsApi,
  fetchPendingCoordinatorsApi,
  type DatabaseMode,
} from '../services/apiService.ts';
import {
  approveCoordinatorRequest,
  fetchCoordinatorCohortData,
  fetchPendingCoordinatorRequests,
} from '../services/firestoreService.ts';
import type { CoordinatorStudentRecord, UserProfile } from '../types/career.ts';

interface CoordinatorDashboardViewProps {
  databaseMode?: DatabaseMode;
  currentUser: UserProfile;
  isCoordinatorAuthorized: boolean;
  isPlatformAdmin: boolean;
}

type ReadinessFilterOption = 'all' | 'ready' | 'developing' | 'needs-training' | 'critical';

function sanitizeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function downloadStudentsCsv(students: CoordinatorStudentRecord[], filenamePrefix: string): void {
  const headers = [
    'Student Name',
    'Email',
    'College',
    'Branch',
    'Year',
    'Selected Career Role',
    'Experience Level',
    'Career Readiness Score (%)',
    'Readiness Status',
    'Skill Match (%)',
    'Roadmap Completion (%)',
    'Tasks Completed',
    'Total Tasks',
    'Programming Languages',
    'Technical Skills',
    'Soft Skills',
    'Missing Skills',
    'Needs Additional Training',
  ];

  const rows = students.map((s) =>
    [
      s.studentName,
      s.email || 'N/A',
      s.college,
      s.branch,
      s.year,
      s.targetRole,
      s.experienceLevel,
      s.readinessScore,
      s.readinessTier,
      s.skillMatchPercent,
      s.roadmapProgressPercent,
      s.completedTasksCount,
      s.totalTasksCount,
      s.programmingLanguages.join('; '),
      s.technicalSkills.join('; '),
      s.softSkills.join('; '),
      s.missingSkills.join('; '),
      s.needsTraining ? `Yes (${s.trainingReasons.join('; ')})` : 'No',
    ]
      .map(sanitizeCsvCell)
      .join(','),
  );

  const csv = [headers.map(sanitizeCsvCell).join(','), ...rows].join('\r\n');
  const dateStamp = new Date().toISOString().slice(0, 10);
  triggerFileDownload(`${filenamePrefix}_${dateStamp}.csv`, csv, 'text/csv;charset=utf-8;');
}

function downloadIndividualSummaryTxt(student: CoordinatorStudentRecord): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const lines = [
    'CareerPath AI — Individual Student Placement Progress Report',
    `Generated: ${dateStamp}`,
    '============================================================',
    `Student Name:       ${student.studentName}`,
    `Email:              ${student.email || 'Not provided'}`,
    `College:            ${student.college}`,
    `Branch & Year:      ${student.branch} · ${student.year}`,
    `Selected Role:      ${student.targetRole} (${student.experienceLevel})`,
    `Study Pace:         ${student.studyHoursPerWeek} hrs/week`,
    '',
    'Readiness & Progress Metrics',
    '------------------------------------------------------------',
    `Career Readiness Score:     ${student.readinessScore}% (${student.readinessTier})`,
    `Industry Skill Match:       ${student.skillMatchPercent}% (${student.matchedSkillsCount} matched skills)`,
    `Roadmap Completion:         ${student.roadmapProgressPercent}% (${student.completedTasksCount}/${student.totalTasksCount} items)`,
    `Saved Roadmaps:             ${student.roadmapsCount}`,
    `Portfolio Projects Listed:  ${student.projectsCount}`,
    '',
    'Skills Inventory',
    '------------------------------------------------------------',
    `Programming Languages: ${student.programmingLanguages.join(', ') || 'None listed'}`,
    `Technical Skills:      ${student.technicalSkills.join(', ') || 'None listed'}`,
    `Soft Skills:           ${student.softSkills.join(', ') || 'None listed'}`,
    '',
    'Skill Gaps & Training Assessment',
    '------------------------------------------------------------',
    `Missing Role Skills:   ${student.missingSkills.join(', ') || 'None identified'}`,
    `Additional Training:   ${student.needsTraining ? `Recommended — ${student.trainingReasons.join('; ')}` : 'On track'}`,
  ];

  const safeSlug = student.studentName.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  triggerFileDownload(
    `student_report_${safeSlug}_${dateStamp}.txt`,
    lines.join('\n'),
    'text/plain;charset=utf-8;',
  );
}

export function CoordinatorDashboardView({
  databaseMode = 'firestore',
  currentUser,
  isCoordinatorAuthorized,
  isPlatformAdmin,
}: CoordinatorDashboardViewProps) {
  const [students, setStudents] = useState<CoordinatorStudentRecord[]>([]);
  const [pendingRequests, setPendingRequests] = useState<UserProfile[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [readinessFilter, setReadinessFilter] = useState<ReadinessFilterOption>('all');

  // View & Chart controls
  const [directoryMode, setDirectoryMode] = useState<'table' | 'grouped'>('table');
  const [chartTab, setChartTab] = useState<'roles' | 'branches'>('roles');
  const [expandedRoleGroups, setExpandedRoleGroups] = useState<Record<string, boolean>>({});
  const [inspectedStudent, setInspectedStudent] = useState<CoordinatorStudentRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [approvingUid, setApprovingUid] = useState<string | null>(null);

  const loadDashboard = async () => {
    if (!isCoordinatorAuthorized) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const cohort =
        databaseMode === 'postgresql'
          ? (await fetchCoordinatorAnalyticsApi()).students
          : await fetchCoordinatorCohortData();
      setStudents(cohort);

      const defaultExpanded: Record<string, boolean> = {};
      for (const st of cohort) {
        defaultExpanded[st.targetRole] = true;
      }
      setExpandedRoleGroups((prev) =>
        Object.keys(prev).length > 0 ? prev : defaultExpanded,
      );

      if (isPlatformAdmin) {
        const pending =
          databaseMode === 'postgresql'
            ? (await fetchPendingCoordinatorsApi()).pending
            : await fetchPendingCoordinatorRequests();
        setPendingRequests(pending);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load placement analytics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [databaseMode, isCoordinatorAuthorized, isPlatformAdmin]);

  const handleApprove = async (targetUser: UserProfile) => {
    setApprovingUid(targetUser.uid);
    try {
      if (databaseMode === 'postgresql') {
        await approveCoordinatorApi(targetUser.uid);
      } else {
        await approveCoordinatorRequest(currentUser.uid, targetUser);
      }
      setPendingRequests((prev) => prev.filter((u) => u.uid !== targetUser.uid));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not approve coordinator access.');
    } finally {
      setApprovingUid(null);
    }
  };

  const filterOptions = useMemo(() => {
    const branches = Array.from(new Set(students.map((s) => s.branch).filter(Boolean))).sort();
    const years = Array.from(new Set(students.map((s) => s.year).filter(Boolean))).sort();
    const roles = Array.from(
      new Set([...ROLE_TITLES, ...students.map((s) => s.targetRole).filter(Boolean)]),
    );
    return { branches, years, roles };
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return students
      .filter((s) => {
        if (branchFilter !== 'All' && s.branch !== branchFilter) return false;
        if (yearFilter !== 'All' && s.year !== yearFilter) return false;
        if (roleFilter !== 'All' && s.targetRole !== roleFilter) return false;

        if (readinessFilter === 'ready' && s.readinessScore < 75) return false;
        if (
          readinessFilter === 'developing' &&
          (s.readinessScore < 50 || s.readinessScore >= 75)
        ) {
          return false;
        }
        if (readinessFilter === 'needs-training' && !s.needsTraining) return false;
        if (readinessFilter === 'critical' && s.readinessScore >= 50) return false;

        if (q) {
          const skillsBlob = [
            ...s.programmingLanguages,
            ...s.technicalSkills,
            ...s.softSkills,
            ...s.missingSkills,
          ]
            .join(' ')
            .toLowerCase();
          const matchesText =
            s.studentName.toLowerCase().includes(q) ||
            s.email.toLowerCase().includes(q) ||
            s.college.toLowerCase().includes(q) ||
            s.branch.toLowerCase().includes(q) ||
            s.targetRole.toLowerCase().includes(q) ||
            skillsBlob.includes(q);
          if (!matchesText) return false;
        }

        return true;
      })
      .sort((a, b) => b.readinessScore - a.readinessScore);
  }, [students, searchQuery, branchFilter, yearFilter, roleFilter, readinessFilter]);

  const analytics = useMemo(() => {
    const total = students.length;
    if (total === 0) {
      return {
        total: 0,
        avgReadiness: 0,
        avgSkillMatch: 0,
        avgRoadmapProgress: 0,
        readyCount: 0,
        developingCount: 0,
        criticalCount: 0,
        trainingNeededCount: 0,
        trainingStudents: [] as CoordinatorStudentRecord[],
        roleGroups: [] as {
          role: string;
          students: CoordinatorStudentRecord[];
          avgReadiness: number;
          avgRoadmap: number;
          avgSkillMatch: number;
        }[],
        branchBreakdown: [] as {
          branch: string;
          count: number;
          avgReadiness: number;
          avgRoadmap: number;
        }[],
        topMissingSkills: [] as { skill: string; count: number; percent: number }[],
      };
    }

    const avgReadiness = Math.round(
      students.reduce((acc, s) => acc + s.readinessScore, 0) / total,
    );
    const avgSkillMatch = Math.round(
      students.reduce((acc, s) => acc + s.skillMatchPercent, 0) / total,
    );
    const avgRoadmapProgress = Math.round(
      students.reduce((acc, s) => acc + s.roadmapProgressPercent, 0) / total,
    );

    const readyCount = students.filter((s) => s.readinessScore >= 75).length;
    const developingCount = students.filter(
      (s) => s.readinessScore >= 50 && s.readinessScore < 75,
    ).length;
    const criticalCount = students.filter((s) => s.readinessScore < 50).length;
    const trainingStudents = students
      .filter((s) => s.needsTraining)
      .sort((a, b) => a.readinessScore - b.readinessScore);

    const roleMap = new Map<string, CoordinatorStudentRecord[]>();
    const branchMap = new Map<string, CoordinatorStudentRecord[]>();
    const gapMap = new Map<string, number>();

    for (const s of students) {
      const rList = roleMap.get(s.targetRole) ?? [];
      rList.push(s);
      roleMap.set(s.targetRole, rList);

      const bList = branchMap.get(s.branch || 'General') ?? [];
      bList.push(s);
      branchMap.set(s.branch || 'General', bList);

      for (const gap of s.missingSkills) {
        gapMap.set(gap, (gapMap.get(gap) ?? 0) + 1);
      }
    }

    const roleGroups = Array.from(roleMap.entries())
      .map(([role, list]) => ({
        role,
        students: list.sort((a, b) => b.readinessScore - a.readinessScore),
        avgReadiness: Math.round(
          list.reduce((acc, item) => acc + item.readinessScore, 0) / list.length,
        ),
        avgRoadmap: Math.round(
          list.reduce((acc, item) => acc + item.roadmapProgressPercent, 0) / list.length,
        ),
        avgSkillMatch: Math.round(
          list.reduce((acc, item) => acc + item.skillMatchPercent, 0) / list.length,
        ),
      }))
      .sort((a, b) => b.students.length - a.students.length);

    const branchBreakdown = Array.from(branchMap.entries())
      .map(([branch, list]) => ({
        branch,
        count: list.length,
        avgReadiness: Math.round(
          list.reduce((acc, item) => acc + item.readinessScore, 0) / list.length,
        ),
        avgRoadmap: Math.round(
          list.reduce((acc, item) => acc + item.roadmapProgressPercent, 0) / list.length,
        ),
      }))
      .sort((a, b) => b.count - a.count);

    const topMissingSkills = Array.from(gapMap.entries())
      .map(([skill, count]) => ({
        skill,
        count,
        percent: Math.round((count / total) * 100),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    return {
      total,
      avgReadiness,
      avgSkillMatch,
      avgRoadmapProgress,
      readyCount,
      developingCount,
      criticalCount,
      trainingNeededCount: trainingStudents.length,
      trainingStudents,
      roleGroups,
      branchBreakdown,
      topMissingSkills,
    };
  }, [students]);

  const groupedFilteredRoles = useMemo(() => {
    const map = new Map<string, CoordinatorStudentRecord[]>();
    for (const s of filteredStudents) {
      const list = map.get(s.targetRole) ?? [];
      list.push(s);
      map.set(s.targetRole, list);
    }
    return Array.from(map.entries())
      .map(([role, list]) => ({
        role,
        students: list,
        avgReadiness: Math.round(
          list.reduce((acc, item) => acc + item.readinessScore, 0) / list.length,
        ),
        avgRoadmap: Math.round(
          list.reduce((acc, item) => acc + item.roadmapProgressPercent, 0) / list.length,
        ),
      }))
      .sort((a, b) => b.students.length - a.students.length);
  }, [filteredStudents]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    branchFilter !== 'All' ||
    yearFilter !== 'All' ||
    roleFilter !== 'All' ||
    readinessFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setBranchFilter('All');
    setYearFilter('All');
    setRoleFilter('All');
    setReadinessFilter('all');
  };

  if (!isCoordinatorAuthorized) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-2xl">
        <div className="w-10 h-10 rounded-lg bg-violet-50 text-violet-700 border border-violet-200 flex items-center justify-center mb-4">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <h2 className="font-display text-xl font-bold text-slate-900 mb-2">
          {currentUser.requestedRole === 'coordinator'
            ? 'Coordinator Approval Pending'
            : 'Restricted: Placement Coordinator Access Only'}
        </h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          {currentUser.requestedRole === 'coordinator'
            ? 'Your account requested Placement Coordinator privileges. To protect student profile privacy, cohort analytics and progress reports are unlocked once a Placement Cell administrator approves your request.'
            : 'Role-based access control restricts this dashboard strictly to verified Placement Coordinators. Student accounts have full access to Career Explorer, Skill Gap Analyzer, AI Roadmaps, Learning Resources, and the Student Progress Tracker.'}
        </p>
      </div>
    );
  }

  // Donut Chart Calculations for Readiness Tiers
  const readyPct = analytics.total > 0 ? Math.round((analytics.readyCount / analytics.total) * 100) : 0;
  const devPct = analytics.total > 0 ? Math.round((analytics.developingCount / analytics.total) * 100) : 0;
  const critPct = analytics.total > 0 ? Math.max(0, 100 - readyPct - devPct) : 0;
  const donutRadius = 42;
  const donutCirc = 2 * Math.PI * donutRadius;
  const readyDash = (readyPct / 100) * donutCirc;
  const devDash = (devPct / 100) * donutCirc;
  const critDash = (critPct / 100) * donutCirc;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Placement Coordinator Dashboard
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Live cohort insights from registered students, technical &amp; soft skills, AI roadmaps, and readiness scores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={filteredStudents.length === 0}
            onClick={() => downloadStudentsCsv(filteredStudents, 'careerpath_placement_report')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Download Report ({filteredStudents.length})
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Data
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* 4-Column Cohort KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Registered Students</div>
          <div className="font-mono text-3xl font-bold text-slate-900 mt-2 tabular-nums">
            {analytics.total}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {analytics.roleGroups.length} career roles · {analytics.branchBreakdown.length} branches
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Avg Career Readiness</div>
          <div className="font-mono text-3xl font-bold text-blue-700 mt-2 tabular-nums">
            {analytics.avgReadiness}%
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {analytics.readyCount} placement-ready (≥75%)
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Avg Roadmap Completion</div>
          <div className="font-mono text-3xl font-bold text-violet-700 mt-2 tabular-nums">
            {analytics.avgRoadmapProgress}%
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            Avg skill match: {analytics.avgSkillMatch}%
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Need Additional Training</div>
          <div className="font-mono text-3xl font-bold text-amber-700 mt-2 tabular-nums">
            {analytics.trainingNeededCount}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {analytics.total > 0
              ? `${Math.round((analytics.trainingNeededCount / analytics.total) * 100)}% of registered cohort`
              : '0% of cohort'}
          </div>
        </div>
      </div>

      {/* Placement Preparation Charts & Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Role-Wise & Branch-Wise Grouped Analytics Chart */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Placement Preparation Analytics
                </h3>
                <p className="text-xs text-slate-500">
                  Readiness score vs. roadmap progress across career tracks and branches
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartTab('roles')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartTab === 'roles'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Career Role
              </button>
              <button
                type="button"
                onClick={() => setChartTab('branches')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartTab === 'branches'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                By Branch
              </button>
            </div>
          </div>

          <div className="flex items-center gap-5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
              Avg Career Readiness (%)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-violet-500 inline-block" />
              Avg Roadmap Completion (%)
            </span>
          </div>

          {chartTab === 'roles' ? (
            analytics.roleGroups.length > 0 ? (
              <div className="space-y-4">
                {analytics.roleGroups.map((item) => (
                  <div key={item.role} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => setRoleFilter(item.role)}
                        className="font-medium text-slate-800 hover:text-blue-700 text-left"
                      >
                        {item.role}
                      </button>
                      <span className="font-mono text-slate-600 tabular-nums">
                        {item.students.length} student{item.students.length === 1 ? '' : 's'} ·{' '}
                        {item.avgReadiness}% ready · {item.avgRoadmap}% roadmap
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-600 rounded-full transition-all"
                          style={{ width: `${item.avgReadiness}%` }}
                        />
                      </div>
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-violet-500 rounded-full transition-all"
                          style={{ width: `${item.avgRoadmap}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500 py-8 text-center">
                No registered students yet.
              </p>
            )
          ) : analytics.branchBreakdown.length > 0 ? (
            <div className="space-y-4">
              {analytics.branchBreakdown.map((item) => (
                <div key={item.branch} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={() => setBranchFilter(item.branch)}
                      className="font-medium text-slate-800 hover:text-blue-700 text-left"
                    >
                      {item.branch}
                    </button>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {item.count} student{item.count === 1 ? '' : 's'} · {item.avgReadiness}% ready ·{' '}
                      {item.avgRoadmap}% roadmap
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all"
                        style={{ width: `${item.avgReadiness}%` }}
                      />
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-violet-500 rounded-full transition-all"
                        style={{ width: `${item.avgRoadmap}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-8 text-center">
              No branch data available yet.
            </p>
          )}
        </div>

        {/* Readiness Tier Distribution Donut + Common Cohort Skill Gaps */}
        <div className="lg:col-span-5 space-y-6">
          {/* Readiness Tier Distribution */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-4">
              Cohort Readiness Distribution
            </h3>
            {analytics.total > 0 ? (
              <div className="flex items-center gap-6">
                <div className="relative w-28 h-28 shrink-0">
                  <svg viewBox="0 0 100 100" className="w-28 h-28 -rotate-90">
                    <circle
                      cx="50"
                      cy="50"
                      r={donutRadius}
                      stroke="#f1f5f9"
                      strokeWidth="12"
                      fill="none"
                    />
                    {readyPct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        stroke="#16a34a"
                        strokeWidth="12"
                        fill="none"
                        strokeDasharray={`${readyDash} ${donutCirc}`}
                        strokeDashoffset={0}
                      />
                    )}
                    {devPct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        stroke="#2563eb"
                        strokeWidth="12"
                        fill="none"
                        strokeDasharray={`${devDash} ${donutCirc}`}
                        strokeDashoffset={-readyDash}
                      />
                    )}
                    {critPct > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        stroke="#d97706"
                        strokeWidth="12"
                        fill="none"
                        strokeDasharray={`${critDash} ${donutCirc}`}
                        strokeDashoffset={-(readyDash + devDash)}
                      />
                    )}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                      {analytics.total}
                    </span>
                    <span className="text-[11px] text-slate-500">students</span>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                      Ready (≥75%)
                    </span>
                    <span className="font-mono text-slate-900 tabular-nums font-semibold">
                      {analytics.readyCount} ({readyPct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                      <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                      Developing (50–74%)
                    </span>
                    <span className="font-mono text-slate-900 tabular-nums font-semibold">
                      {analytics.developingCount} ({devPct}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-600" />
                      Needs Training (&lt;50%)
                    </span>
                    <span className="font-mono text-slate-900 tabular-nums font-semibold">
                      {analytics.criticalCount} ({critPct}%)
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500 py-4 text-center">No student data yet.</p>
            )}
          </div>

          {/* Most Common Cohort Skill Gaps */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="font-display text-base font-semibold text-slate-900 mb-3">
              Common Cohort Skill Gaps
            </h3>
            {analytics.topMissingSkills.length > 0 ? (
              <div className="space-y-3">
                {analytics.topMissingSkills.map((item) => (
                  <div key={item.skill}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-slate-800">{item.skill}</span>
                      <span className="font-mono text-rose-700 tabular-nums">
                        {item.count}/{analytics.total} ({item.percent}%)
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-rose-500 rounded-full"
                        style={{ width: `${item.percent}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500 py-4 text-center">
                No cohort skill gaps logged yet.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Students Needing Additional Training */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Students Needing Additional Training ({analytics.trainingStudents.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically flagged when readiness score is below 60%, skill match is below 50%, roadmap progress is below 25%, or 4+ required skills are missing.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {analytics.trainingStudents.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setReadinessFilter('needs-training')}
                  className="px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 whitespace-nowrap"
                >
                  Filter Directory
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadStudentsCsv(analytics.trainingStudents, 'careerpath_training_cohort')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Training List
                </button>
              </>
            )}
          </div>
        </div>

        {analytics.trainingStudents.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {analytics.trainingStudents.slice(0, 6).map((st) => (
              <div
                key={st.userId}
                className="p-4 rounded-lg border border-amber-200/80 bg-amber-50/30 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {st.studentName}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {st.branch} · {st.year} · {st.targetRole}
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-amber-800 tabular-nums shrink-0">
                      {st.readinessScore}%
                    </span>
                  </div>
                  <div className="text-xs text-amber-900 mt-2">
                    {st.trainingReasons.join(' · ') || 'Needs foundational skill reinforcement'}
                  </div>
                  {st.missingSkills.length > 0 && (
                    <div className="text-xs text-slate-600 mt-1.5">
                      <span className="font-medium text-slate-700">Focus gaps:</span>{' '}
                      {st.missingSkills.slice(0, 4).join(', ')}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-amber-200/60 text-xs">
                  <span className="font-mono text-slate-500 tabular-nums">
                    Roadmap: {st.roadmapProgressPercent}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setInspectedStudent(st)}
                    className="font-medium text-blue-700 hover:text-blue-800"
                  >
                    Inspect Skills
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500 py-4 text-center">
            All currently registered students meet baseline placement readiness thresholds.
          </p>
        )}
      </div>

      {/* Pending Coordinator Approvals (Admin Only) */}
      {isPlatformAdmin && pendingRequests.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-violet-700" />
            <h3 className="font-display text-base font-semibold text-slate-900">
              Pending Placement Coordinator Access Requests
            </h3>
          </div>
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {pendingRequests.map((reqUser) => (
              <div
                key={reqUser.uid}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="text-sm font-semibold text-slate-900">{reqUser.name}</div>
                  <div className="text-xs text-slate-500">
                    {reqUser.email} · {reqUser.college} · {reqUser.branch}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={approvingUid === reqUser.uid}
                  onClick={() => handleApprove(reqUser)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  {approvingUid === reqUser.uid ? 'Approving...' : 'Approve Coordinator'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Selected Student Skills & Progress Inspector Drawer/Panel */}
      {inspectedStudent && (
        <div className="bg-white border border-blue-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-blue-700">
                Individual Student Profile &amp; Skills Report
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                {inspectedStudent.studentName}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {inspectedStudent.email || 'Email hidden'} · {inspectedStudent.college} ·{' '}
                {inspectedStudent.branch} ({inspectedStudent.year}) · Target:{' '}
                <strong className="text-slate-900">{inspectedStudent.targetRole}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  downloadStudentsCsv(
                    [inspectedStudent],
                    `student_${inspectedStudent.studentName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => downloadIndividualSummaryTxt(inspectedStudent)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                <FileText className="w-3.5 h-3.5" />
                Download Summary
              </button>
              <button
                type="button"
                onClick={() => setInspectedStudent(null)}
                aria-label="Close student report panel"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Career Readiness</div>
              <div className="font-mono text-xl font-bold text-blue-700 tabular-nums mt-0.5">
                {inspectedStudent.readinessScore}%{' '}
                <span className="font-sans text-xs font-medium text-slate-600">
                  ({inspectedStudent.readinessTier})
                </span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Roadmap Completion</div>
              <div className="font-mono text-xl font-bold text-violet-700 tabular-nums mt-0.5">
                {inspectedStudent.roadmapProgressPercent}%{' '}
                <span className="font-sans text-xs font-medium text-slate-600">
                  ({inspectedStudent.completedTasksCount}/{inspectedStudent.totalTasksCount} tasks)
                </span>
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Industry Skill Match</div>
              <div className="font-mono text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {inspectedStudent.skillMatchPercent}%{' '}
                <span className="font-sans text-xs font-medium text-slate-600">
                  ({inspectedStudent.projectsCount} projects)
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-lg border border-slate-200">
              <div className="font-semibold text-slate-900 mb-2">
                Technical Skills &amp; Languages (
                {inspectedStudent.programmingLanguages.length +
                  inspectedStudent.technicalSkills.length}
                )
              </div>
              <p className="text-slate-700 leading-relaxed">
                {[...inspectedStudent.programmingLanguages, ...inspectedStudent.technicalSkills]
                  .join(' · ') || 'No technical skills listed yet'}
              </p>
            </div>

            <div className="p-4 rounded-lg border border-slate-200">
              <div className="font-semibold text-slate-900 mb-2">
                Soft Skills ({inspectedStudent.softSkills.length})
              </div>
              <p className="text-slate-700 leading-relaxed">
                {inspectedStudent.softSkills.join(' · ') || 'No soft skills listed yet'}
              </p>
            </div>

            <div className="p-4 rounded-lg border border-slate-200">
              <div className="font-semibold text-rose-700 mb-2">
                Missing Skills ({inspectedStudent.missingSkills.length})
              </div>
              <p className="text-slate-700 leading-relaxed">
                {inspectedStudent.missingSkills.join(' · ') || 'No critical skill gaps detected'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar + View Switcher + Directory / Grouped Role List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Registered Students Directory ({filteredStudents.length})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Filter by branch, academic year, target career role, or readiness score, or group by career role.
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDirectoryMode('table')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    directoryMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Table View
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryMode('grouped')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    directoryMode === 'grouped'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Briefcase className="w-3.5 h-3.5" />
                  Grouped by Role
                </button>
              </div>
            </div>
          </div>

          {/* 5-Control Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, college, or skill..."
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>

            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              aria-label="Filter students by branch"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="All">All Branches</option>
              {filterOptions.branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              aria-label="Filter students by academic year"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="All">All Years</option>
              {filterOptions.years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter students by career role"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="All">All Career Roles</option>
              {filterOptions.roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <select
              value={readinessFilter}
              onChange={(e) => setReadinessFilter(e.target.value as ReadinessFilterOption)}
              aria-label="Filter students by readiness score"
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              <option value="all">All Readiness Scores</option>
              <option value="ready">Placement Ready (≥75%)</option>
              <option value="developing">Developing (50%–74%)</option>
              <option value="needs-training">Needs Training</option>
              <option value="critical">Below 50%</option>
            </select>
          </div>

          {hasActiveFilters && (
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                Showing <strong className="text-slate-900">{filteredStudents.length}</strong> of{' '}
                {students.length} registered students
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="font-medium text-blue-600 hover:text-blue-700"
              >
                Reset All Filters
              </button>
            </div>
          )}
        </div>

        {directoryMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Branch &amp; Year</th>
                  <th className="py-3 px-4">Career Role</th>
                  <th className="py-3 px-4">Technical &amp; Soft Skills</th>
                  <th className="py-3 px-4 text-right">Roadmap %</th>
                  <th className="py-3 px-4 text-right">Readiness</th>
                  <th className="py-3 px-4 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredStudents.map((student) => {
                  const techList = [
                    ...student.programmingLanguages,
                    ...student.technicalSkills,
                  ];
                  return (
                    <tr key={student.userId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{student.studentName}</div>
                        <div className="text-xs text-slate-500">{student.college}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        <div>{student.branch}</div>
                        <div className="text-slate-400">{student.year}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {student.targetRole}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">
                        <div className="truncate">
                          <span className="font-medium text-slate-700">Tech:</span>{' '}
                          {techList.slice(0, 4).join(', ') || 'None'}
                        </div>
                        <div className="truncate text-slate-500 mt-0.5">
                          <span className="font-medium text-slate-600">Soft:</span>{' '}
                          {student.softSkills.slice(0, 3).join(', ') || 'None'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-800 tabular-nums">
                          {student.roadmapProgressPercent}%
                        </div>
                        <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden ml-auto mt-1">
                          <div
                            className="h-full bg-violet-600 rounded-full"
                            style={{ width: `${student.roadmapProgressPercent}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            student.readinessScore >= 75
                              ? 'text-emerald-700'
                              : student.readinessScore >= 50
                                ? 'text-blue-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {student.readinessScore}%
                        </div>
                        <div className="text-[11px] text-slate-500">{student.readinessTier}</div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectedStudent(student)}
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadIndividualSummaryTxt(student)}
                            aria-label={`Download progress report for ${student.studentName}`}
                            className="p-1.5 text-slate-500 hover:text-blue-700 border border-slate-200 rounded-md"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredStudents.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      No registered students match your active filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            {groupedFilteredRoles.map((group) => {
              const isOpen = expandedRoleGroups[group.role] ?? true;
              return (
                <div
                  key={group.role}
                  className="border border-slate-200 rounded-xl overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedRoleGroups((prev) => ({
                        ...prev,
                        [group.role]: !(prev[group.role] ?? true),
                      }))
                    }
                    className="w-full px-5 py-3.5 bg-slate-50 hover:bg-slate-100/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                      )}
                      <span className="font-display text-sm font-semibold text-slate-900">
                        {group.role}
                      </span>
                      <span className="font-mono text-xs text-blue-700 font-semibold tabular-nums">
                        {group.students.length} student{group.students.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="text-xs font-mono text-slate-600 tabular-nums pl-6 sm:pl-0">
                      Avg Readiness: {group.avgReadiness}% · Avg Roadmap: {group.avgRoadmap}%
                    </div>
                  </button>

                  {isOpen && (
                    <div className="divide-y divide-slate-100 bg-white">
                      {group.students.map((student) => (
                        <div
                          key={student.userId}
                          className="px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {student.studentName}
                              </span>
                              <span className="text-xs text-slate-500">
                                {student.branch} · {student.year} · {student.college}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600">
                              <span className="font-medium text-slate-700">Technical:</span>{' '}
                              {[...student.programmingLanguages, ...student.technicalSkills]
                                .slice(0, 6)
                                .join(', ') || 'None listed'}{' '}
                              · <span className="font-medium text-slate-700">Soft:</span>{' '}
                              {student.softSkills.slice(0, 4).join(', ') || 'None listed'}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-4 shrink-0">
                            <div className="text-xs font-mono tabular-nums text-slate-700">
                              Roadmap:{' '}
                              <span className="font-semibold text-violet-700">
                                {student.roadmapProgressPercent}%
                              </span>
                            </div>
                            <div className="text-xs font-mono tabular-nums">
                              Readiness:{' '}
                              <span
                                className={`font-semibold ${
                                  student.readinessScore >= 75
                                    ? 'text-emerald-700'
                                    : student.readinessScore >= 50
                                      ? 'text-blue-700'
                                      : 'text-amber-700'
                                }`}
                              >
                                {student.readinessScore}%
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setInspectedStudent(student)}
                              className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() => downloadIndividualSummaryTxt(student)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Report
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {groupedFilteredRoles.length === 0 && (
              <p className="py-8 text-center text-sm text-slate-500">
                No registered students match your active filters.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
