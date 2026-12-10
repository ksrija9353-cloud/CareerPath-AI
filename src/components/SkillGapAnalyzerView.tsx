import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Info,
  Play,
  Sparkles,
} from 'lucide-react';
import { CAREER_ROLES, ROLE_TITLES } from '../data/careerCatalog.ts';
import type {
  PriorityLevel,
  SkillAssessmentRecord,
  SkillGapResult,
  UserProfile,
} from '../types/career.ts';

interface SkillGapAnalyzerViewProps {
  profile: UserProfile;
  latestAnalysis: SkillGapResult | null;
  savedAssessments: SkillAssessmentRecord[];
  onRunAnalysis: (roleTitle: string, jobDescription?: string) => Promise<SkillGapResult>;
  onSelectSavedAssessment: (record: SkillAssessmentRecord) => void;
  onGenerateRoadmapFromGap: (roleTitle: string) => void;
}

export function SkillGapAnalyzerView({
  profile,
  latestAnalysis,
  savedAssessments,
  onRunAnalysis,
  onSelectSavedAssessment,
  onGenerateRoadmapFromGap,
}: SkillGapAnalyzerViewProps) {
  const [selectedRole, setSelectedRole] = useState(
    latestAnalysis?.targetRole ?? profile.targetRole ?? ROLE_TITLES[0],
  );
  const [showCustomJd, setShowCustomJd] = useState(false);
  const [customJd, setCustomJd] = useState('');
  const [chartTab, setChartTab] = useState<'skills' | 'categories'>('skills');
  const [priorityFilter, setPriorityFilter] = useState<'All' | PriorityLevel>('All');
  const [statusFilter, setStatusFilter] = useState<
    'All' | 'Missing' | 'Needs Improvement' | 'Matched'
  >('All');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    if (latestAnalysis?.targetRole) {
      setSelectedRole(latestAnalysis.targetRole);
    }
  }, [latestAnalysis?.targetRole]);

  const roleCatalogEntry = useMemo(
    () => CAREER_ROLES.find((r) => r.title === selectedRole) ?? CAREER_ROLES[0],
    [selectedRole],
  );

  const handleAnalyze = async (roleOverride?: string) => {
    const roleToRun = roleOverride ?? selectedRole;
    setLoading(true);
    setError(null);
    setSavedNotice(null);
    try {
      const result = await onRunAnalysis(roleToRun, showCustomJd ? customJd : undefined);
      setSavedNotice(`Analysis for ${result.targetRole} saved to your account.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to run skill gap analysis.');
    } finally {
      setLoading(false);
    }
  };

  const readinessScore =
    latestAnalysis?.careerReadinessScore ?? latestAnalysis?.matchScore ?? 0;

  const filteredComparisons = useMemo(() => {
    const list = latestAnalysis?.skillComparisons ?? [];
    return list.filter((item) => {
      if (priorityFilter !== 'All' && item.priority !== priorityFilter) return false;
      if (statusFilter !== 'All' && item.status !== statusFilter) return false;
      return true;
    });
  }, [latestAnalysis?.skillComparisons, priorityFilter, statusFilter]);

  const filteredRecommendations = useMemo(() => {
    const list = latestAnalysis?.prioritizedRecommendations ?? [];
    if (priorityFilter === 'All') return list;
    return list.filter((item) => item.priority === priorityFilter);
  }, [latestAnalysis?.prioritizedRecommendations, priorityFilter]);

  const jdOverlapSet = useMemo(() => {
    const jdSet = new Set(latestAnalysis?.jdKeywords ?? []);
    return jdSet;
  }, [latestAnalysis?.jdKeywords]);

  const priorityCounts = useMemo(() => {
    const list = latestAnalysis?.skillComparisons ?? [];
    return {
      High: list.filter((c) => c.status !== 'Matched' && c.priority === 'High').length,
      Medium: list.filter((c) => c.status !== 'Matched' && c.priority === 'Medium').length,
      Low: list.filter((c) => c.status !== 'Matched' && c.priority === 'Low').length,
    };
  }, [latestAnalysis?.skillComparisons]);

  // SVG Ring Gauge calculation
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (readinessScore / 100) * circumference;

  const totalProfileSkills =
    profile.programmingLanguages.length + profile.technicalSkills.length + profile.softSkills.length;

  return (
    <div className="space-y-6">
      {/* Control Header & Role / JD Selection */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              NLP &amp; Keyword Skill Gap Analyzer
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Compares your saved profile skills and projects against industry job descriptions, calculates career readiness, and prioritizes gaps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value)}
              aria-label="Target role for skill analysis"
              className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            >
              {ROLE_TITLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowCustomJd((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5 text-violet-600" />
              {showCustomJd ? 'Hide Job Description' : 'Custom Job Description'}
              {showCustomJd ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleAnalyze()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <Play className="w-4 h-4" />
              {loading ? 'Analyzing...' : 'Analyze Skill Gaps'}
            </button>
          </div>
        </div>

        {/* Profile Context + Saved Assessment History Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="font-medium text-slate-800">Saved Profile:</strong>{' '}
              <span className="font-mono tabular-nums">{totalProfileSkills}</span> skills ·{' '}
              <span className="font-mono tabular-nums">{profile.projects.length}</span> projects ·{' '}
              {profile.experienceLevel}
            </span>
            <span className="text-slate-400">|</span>
            <span>
              <strong className="font-medium text-slate-800">Benchmark JD:</strong>{' '}
              {roleCatalogEntry.title} ({roleCatalogEntry.requiredSkills.length} core skills)
            </span>
          </div>

          {savedAssessments.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <History className="w-3.5 h-3.5 text-slate-400" />
              <select
                aria-label="Load saved skill gap analysis"
                value=""
                onChange={(e) => {
                  const found = savedAssessments.find((a) => a.id === e.target.value);
                  if (found) {
                    setSelectedRole(found.targetRole);
                    onSelectSavedAssessment(found);
                  }
                }}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700"
              >
                <option value="" disabled>
                  Saved Reports ({savedAssessments.length})
                </option>
                {savedAssessments.map((item, idx) => (
                  <option key={item.id} value={item.id}>
                    #{savedAssessments.length - idx} · {item.targetRole} (
                    {item.careerReadinessScore ?? item.matchScore}% readiness)
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {showCustomJd && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Paste Target Job Description (Optional — NLP extracts extra required skills &amp; weights)
            </label>
            <textarea
              rows={4}
              value={customJd}
              onChange={(e) => setCustomJd(e.target.value)}
              placeholder={`Leave empty to use our curated ${selectedRole} industry job description (${roleCatalogEntry.description}), or paste a specific company JD here...`}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>
        )}
      </div>

      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          <span>{savedNotice}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {latestAnalysis ? (
        <div className="space-y-6">
          {/* Row 1: Career Readiness Score & Explanation + Interactive Skill Comparison Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Readiness Score Gauge & Formula Explanation */}
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>{latestAnalysis.targetRole}</span>
                  <span className="font-mono tabular-nums text-blue-700 font-medium">
                    Skill Match: {latestAnalysis.matchScore}%
                  </span>
                </div>

                <div className="mt-4 flex items-center gap-5">
                  <div className="relative w-28 h-28 shrink-0">
                    <svg className="w-28 h-28 -rotate-90" viewBox="0 0 120 120">
                      <circle
                        cx="60"
                        cy="60"
                        r={radius}
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="10"
                      />
                      <circle
                        cx="60"
                        cy="60"
                        r={radius}
                        fill="none"
                        stroke="url(#readinessGrad)"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeDashoffset}
                      />
                      <defs>
                        <linearGradient id="readinessGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#2563EB" />
                          <stop offset="100%" stopColor="#7C3AED" />
                        </linearGradient>
                      </defs>
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                        {readinessScore}%
                      </span>
                      <span className="text-[11px] text-slate-500">Readiness</span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-600">
                    <div className="font-display text-sm font-semibold text-slate-900">
                      Career Readiness Score
                    </div>
                    <p className="leading-relaxed">
                      <span className="font-semibold text-emerald-700">
                        {latestAnalysis.matchedSkills.length} matched
                      </span>{' '}
                      ·{' '}
                      <span className="font-semibold text-amber-700">
                        {latestAnalysis.weakSkills.length} need improvement
                      </span>{' '}
                      ·{' '}
                      <span className="font-semibold text-rose-700">
                        {latestAnalysis.missingSkills.length} missing
                      </span>
                    </p>
                    {latestAnalysis.jdSource && (
                      <div className="text-[11px] text-slate-500">
                        Source: {latestAnalysis.jdSource}
                      </div>
                    )}
                  </div>
                </div>

                {/* Score Calculation Formula & Component Bars */}
                <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex items-start gap-1.5 text-xs text-slate-600">
                    <Info className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      {latestAnalysis.scoreFormulaExplanation}
                    </span>
                  </div>

                  {(latestAnalysis.scoreComponents ?? []).length > 0 && (
                    <div className="space-y-2.5 pt-1">
                      {(latestAnalysis.scoreComponents ?? []).map((comp) => (
                        <div key={comp.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700">{comp.label}</span>
                            <span className="font-mono text-slate-800 tabular-nums font-semibold">
                              {comp.earned} / {comp.maxPoints} pts
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-600 rounded-full"
                              style={{ width: `${comp.percentage}%` }}
                            />
                          </div>
                          <div className="text-[11px] text-slate-500">{comp.detail}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => onGenerateRoadmapFromGap(latestAnalysis.targetRole)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Generate AI Roadmap to Close Gaps
              </button>
            </div>

            {/* Visual Charts: Skill Proficiency vs Industry Requirement + Category Breakdown */}
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-blue-600" />
                    Visual Skill Comparison Charts
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Your proficiency compared directly against industry requirements
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                  <button
                    type="button"
                    onClick={() => setChartTab('skills')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      chartTab === 'skills'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Skill vs Benchmark
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartTab('categories')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      chartTab === 'categories'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Category Progress
                  </button>
                </div>
              </div>

              {chartTab === 'skills' ? (
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600 pb-1">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-blue-600 inline-block" />
                      Your Proficiency %
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-violet-200 border border-violet-400 inline-block" />
                      Industry Target %
                    </span>
                  </div>

                  {(latestAnalysis.skillComparisons ?? []).length > 0 ? (
                    <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                      {(latestAnalysis.skillComparisons ?? []).map((item) => (
                        <div key={item.skillName} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-800 truncate">
                              {item.skillName}
                            </span>
                            <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                              <span
                                className={
                                  item.status === 'Matched'
                                    ? 'text-blue-700 font-semibold'
                                    : item.status === 'Needs Improvement'
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-rose-700 font-semibold'
                                }
                              >
                                {item.studentLevel}%
                              </span>
                              <span className="text-slate-400">/</span>
                              <span className="text-slate-600">{item.requiredLevel}% req</span>
                            </div>
                          </div>

                          <div className="relative h-3 bg-slate-100 rounded-full overflow-hidden">
                            {/* Industry Required Target Ghost Bar */}
                            <div
                              className="absolute inset-y-0 left-0 bg-violet-200/75 border-r-2 border-violet-500 rounded-full"
                              style={{ width: `${item.requiredLevel}%` }}
                            />
                            {/* Student Current Proficiency Bar */}
                            <div
                              className={`relative h-full rounded-full transition-all ${
                                item.status === 'Matched'
                                  ? 'bg-blue-600'
                                  : item.status === 'Needs Improvement'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                              style={{ width: `${Math.max(item.studentLevel, 3)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      Click &ldquo;Analyze Skill Gaps&rdquo; to generate skill-by-skill benchmark charts.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {latestAnalysis.breakdown.map((item) => (
                    <div key={item.category}>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-slate-700">{item.category}</span>
                        <span className="font-mono text-slate-600 tabular-nums">
                          {item.matched} / {item.total} ({item.percentage}%)
                        </span>
                      </div>
                      <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-600 to-violet-500 rounded-full transition-all"
                          style={{ width: `${item.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Priority Gap Summary Strip */}
              <div className="pt-3 border-t border-slate-100 grid grid-cols-3 gap-3 text-center">
                <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-100">
                  <div className="font-mono text-lg font-bold text-rose-700 tabular-nums">
                    {priorityCounts.High}
                  </div>
                  <div className="text-[11px] font-medium text-rose-800">High Priority Gaps</div>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-100">
                  <div className="font-mono text-lg font-bold text-amber-700 tabular-nums">
                    {priorityCounts.Medium}
                  </div>
                  <div className="text-[11px] font-medium text-amber-800">Medium Priority</div>
                </div>
                <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-100">
                  <div className="font-mono text-lg font-bold text-blue-700 tabular-nums">
                    {priorityCounts.Low}
                  </div>
                  <div className="text-[11px] font-medium text-blue-800">Low Priority</div>
                </div>
              </div>
            </div>
          </div>

          {/* Row 2: Current Saved Skills & Proficiency Levels + Required Industry Comparison Table */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Current Student Skills & Proficiency */}
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Your Current Skills &amp; Proficiency
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Evaluated from your saved profile and project evidence
                </p>
              </div>

              {(latestAnalysis.currentSkills ?? []).length > 0 ? (
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {(latestAnalysis.currentSkills ?? []).map((cs) => (
                    <div
                      key={`${cs.source}-${cs.skill}`}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 truncate">
                          {cs.skill}
                        </span>
                        <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums shrink-0">
                          {cs.proficiencyLevel} ({cs.proficiencyScore}%)
                        </span>
                      </div>
                      <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-blue-600 to-violet-500 rounded-full"
                          style={{ width: `${cs.proficiencyScore}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{cs.source}</span>
                        <span className="font-mono tabular-nums">
                          {cs.evidenceCount > 1
                            ? `${cs.evidenceCount - 1} project hit${cs.evidenceCount > 2 ? 's' : ''}`
                            : 'Profile listed'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500 py-6">
                  No skills saved yet. Visit Student Profile to add programming languages, technical skills, and projects.
                </p>
              )}
            </div>

            {/* Industry-Required Skills Matrix with Status & Priority Filters */}
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Industry-Required Skills &amp; Gap Matrix
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Filter by gap status or priority tier (High, Medium, Low)
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(
                        e.target.value as 'All' | 'Missing' | 'Needs Improvement' | 'Matched',
                      )
                    }
                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
                  >
                    <option value="All">All Statuses</option>
                    <option value="Missing">Missing</option>
                    <option value="Needs Improvement">Needs Improvement</option>
                    <option value="Matched">Matched</option>
                  </select>

                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                    {(['All', 'High', 'Medium', 'Low'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPriorityFilter(p)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                          priorityFilter === p
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-3.5">Industry Skill</th>
                      <th className="py-2.5 px-3.5">Status</th>
                      <th className="py-2.5 px-3.5">Priority</th>
                      <th className="py-2.5 px-3.5 text-right">Your Level / Req</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredComparisons.map((item) => (
                      <tr key={item.skillName} className="hover:bg-slate-50/70">
                        <td className="py-3 px-3.5">
                          <div className="font-semibold text-slate-900">{item.skillName}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {item.category} · {item.evidenceSummary}
                          </div>
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          {item.status === 'Matched' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Matched
                            </span>
                          ) : item.status === 'Needs Improvement' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              Needs Improvement
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-rose-700">
                              <AlertCircle className="w-3.5 h-3.5" />
                              Missing
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3.5 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              item.priority === 'High'
                                ? 'text-rose-700'
                                : item.priority === 'Medium'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {item.priority}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-slate-900">{item.studentLevel}%</span>
                          <span className="text-slate-400"> / {item.requiredLevel}%</span>
                        </td>
                      </tr>
                    ))}

                    {filteredComparisons.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                          No skills match the selected filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Row 3: Prioritized Personalized Recommendations + NLP Keyword Matching Evidence */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    Personalized Recommendations by Priority
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ordered by High, Medium, and Low priority to maximize readiness score impact
                  </p>
                </div>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {filteredRecommendations.length} actions
                </span>
              </div>

              <div className="space-y-3">
                {filteredRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{rec.skill}</span>
                      <span
                        className={`font-semibold shrink-0 ${
                          rec.priority === 'High'
                            ? 'text-rose-700'
                            : rec.priority === 'Medium'
                              ? 'text-amber-700'
                              : 'text-blue-700'
                        }`}
                      >
                        {rec.priority} Priority · {rec.status}
                      </span>
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed">{rec.action}</p>
                    <div className="text-xs text-slate-500">{rec.reason}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  NLP Keyword Matching Analysis
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Normalized tokens extracted from your profile and the target job description
                </p>
              </div>

              <div>
                <div className="text-xs font-semibold text-slate-800 mb-2">
                  Student Profile Tokens ({latestAnalysis.extractedKeywords.length})
                </div>
                <div className="text-xs leading-relaxed font-mono flex flex-wrap gap-x-2 gap-y-1">
                  {latestAnalysis.extractedKeywords.length > 0 ? (
                    latestAnalysis.extractedKeywords.map((kw) => (
                      <span
                        key={kw}
                        className={
                          jdOverlapSet.has(kw) ? 'text-blue-700 font-semibold' : 'text-slate-500'
                        }
                      >
                        {kw}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-400">No profile tokens extracted yet</span>
                  )}
                </div>
              </div>

              {(latestAnalysis.jdKeywords ?? []).length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <div className="text-xs font-semibold text-slate-800 mb-2">
                    Job Description Tokens ({latestAnalysis.jdKeywords.length})
                  </div>
                  <div className="text-xs text-slate-600 leading-relaxed font-mono">
                    {latestAnalysis.jdKeywords.join(' · ')}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
            Ready to evaluate your placement fit
          </h3>
          <p className="text-sm text-slate-600 max-w-lg mx-auto mb-6">
            Select a career role and click &ldquo;Analyze Skill Gaps&rdquo; above to run our NLP keyword matcher against your saved profile and project portfolio.
          </p>
          <button
            type="button"
            onClick={() => handleAnalyze()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
          >
            <Play className="w-4 h-4" />
            Analyze Skill Gaps
          </button>
        </div>
      )}
    </div>
  );
}
