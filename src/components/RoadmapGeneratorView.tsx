import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Code2,
  ExternalLink,
  FolderGit2,
  Layers,
  ListOrdered,
  Sparkles,
  Target,
} from 'lucide-react';
import { ROLE_TITLES } from '../data/careerCatalog.ts';
import type {
  CareerRoadmap,
  ExperienceLevel,
  InterviewPrepItem,
  SkillGapResult,
  UserProfile,
} from '../types/career.ts';
import { computeRoadmapProgress } from '../utils/roadmapUtils.ts';

interface RoadmapGeneratorViewProps {
  profile: UserProfile;
  roadmaps: CareerRoadmap[];
  activeRoadmap: CareerRoadmap | null;
  latestAnalysis: SkillGapResult | null;
  initialRoleOverride?: string | null;
  onSelectRoadmap: (roadmap: CareerRoadmap) => void;
  onGenerateRoadmap: (params: {
    targetRole: string;
    experienceLevel: ExperienceLevel;
    studyHoursPerWeek: number;
  }) => Promise<CareerRoadmap>;
  onToggleTask: (taskId: string) => Promise<void>;
  onOpenProgressTracker: () => void;
}

type SectionKey = 'skills' | 'topics' | 'weekly' | 'projects' | 'interview' | 'resources';

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function RoadmapGeneratorView({
  profile,
  roadmaps,
  activeRoadmap,
  latestAnalysis,
  initialRoleOverride,
  onSelectRoadmap,
  onGenerateRoadmap,
  onToggleTask,
  onOpenProgressTracker,
}: RoadmapGeneratorViewProps) {
  const [targetRole, setTargetRole] = useState(
    initialRoleOverride || activeRoadmap?.targetRole || profile.targetRole || ROLE_TITLES[0],
  );
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    profile.experienceLevel,
  );
  const [studyHoursPerWeek, setStudyHoursPerWeek] = useState<number>(profile.studyHoursPerWeek || 12);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [expandedSections, setExpandedSections] = useState<Record<SectionKey, boolean>>({
    skills: true,
    topics: true,
    weekly: true,
    projects: true,
    interview: true,
    resources: true,
  });

  const [expandedWeeks, setExpandedWeeks] = useState<Record<number, boolean>>({
    1: true,
    2: true,
  });

  useEffect(() => {
    if (initialRoleOverride) {
      setTargetRole(initialRoleOverride);
    }
  }, [initialRoleOverride]);

  useEffect(() => {
    if (activeRoadmap) {
      const defaults: Record<number, boolean> = {};
      activeRoadmap.weeklyPlan.forEach((w, idx) => {
        defaults[w.weekNumber] = idx < 2;
      });
      setExpandedWeeks(defaults);
    }
  }, [activeRoadmap?.id]);

  const progress = useMemo(
    () => computeRoadmapProgress(activeRoadmap, activeRoadmap?.completedTaskIds ?? []),
    [activeRoadmap],
  );

  const prepGroups = useMemo(() => {
    const items = activeRoadmap?.interviewPrep ?? [];
    const grouped: Record<'DSA' | 'Aptitude' | 'Interview', InterviewPrepItem[]> = {
      DSA: [],
      Aptitude: [],
      Interview: [],
    };
    for (const item of items) {
      if (item.category === 'DSA') grouped.DSA.push(item);
      else if (item.category === 'Aptitude') grouped.Aptitude.push(item);
      else grouped.Interview.push(item);
    }
    return grouped;
  }, [activeRoadmap?.interviewPrep]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      await onGenerateRoadmap({
        targetRole,
        experienceLevel,
        studyHoursPerWeek,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate AI career roadmap.');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleItem = async (itemId: string) => {
    setTogglingId(itemId);
    setError(null);
    try {
      await onToggleTask(itemId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update progress.');
    } finally {
      setTogglingId(null);
    }
  };

  const toggleSection = (key: SectionKey) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleWeek = (weekNumber: number) => {
    setExpandedWeeks((prev) => ({ ...prev, [weekNumber]: !prev[weekNumber] }));
  };

  const setAllExpanded = (expanded: boolean) => {
    setExpandedSections({
      skills: expanded,
      topics: expanded,
      weekly: expanded,
      projects: expanded,
      interview: expanded,
      resources: expanded,
    });
    if (activeRoadmap) {
      const nextWeeks: Record<number, boolean> = {};
      activeRoadmap.weeklyPlan.forEach((w) => {
        nextWeeks[w.weekNumber] = expanded;
      });
      setExpandedWeeks(nextWeeks);
    }
  };

  const miniProjects = activeRoadmap?.miniProjects ?? [];
  const majorProjects =
    activeRoadmap?.majorProjects && activeRoadmap.majorProjects.length > 0
      ? activeRoadmap.majorProjects
      : activeRoadmap?.capstoneProjects ?? [];

  const totalListedSkills =
    profile.programmingLanguages.length + profile.technicalSkills.length + profile.softSkills.length;

  return (
    <div className="space-y-6">
      {/* Generator Configuration Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              AI Career Roadmap Generator
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Generates a personalized learning timeline from your saved profile, skills, projects, experience level, and weekly study hours.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {roadmaps.length > 0 && activeRoadmap && (
              <select
                aria-label="Switch saved career roadmap"
                value={activeRoadmap.id}
                onChange={(e) => {
                  const found = roadmaps.find((r) => r.id === e.target.value);
                  if (found) onSelectRoadmap(found);
                }}
                className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              >
                {roadmaps.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    Saved #{roadmaps.length - idx}: {r.targetRole} ({r.progressPercent}%)
                  </option>
                ))}
              </select>
            )}

            {activeRoadmap && (
              <button
                type="button"
                onClick={onOpenProgressTracker}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Progress Tracker ({progress.percent}%)
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Desired Job Role
            </label>
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            >
              {ROLE_TITLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Experience Level
            </label>
            <select
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            >
              <option value="Beginner">Beginner (8 weeks)</option>
              <option value="Intermediate">Intermediate (6 weeks)</option>
              <option value="Advanced">Advanced (4 weeks)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Available Study Hours / Week
            </label>
            <input
              type="number"
              min={2}
              max={60}
              value={studyHoursPerWeek}
              onChange={(e) => setStudyHoursPerWeek(Math.max(2, Math.min(60, Number(e.target.value) || 10)))}
              className="w-full px-3.5 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap disabled:opacity-60 h-[38px]"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? 'Generating with Gemini...' : 'Generate Career Roadmap'}
          </button>
        </div>

        {/* Saved Student Profile Inputs Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
          <span>
            <strong className="font-medium text-slate-800">Profile:</strong> {profile.branch}, {profile.year}
          </span>
          <span className="font-mono tabular-nums">
            <strong className="font-sans font-medium text-slate-800">Saved Skills:</strong> {totalListedSkills}
          </span>
          <span className="font-mono tabular-nums">
            <strong className="font-sans font-medium text-slate-800">Projects:</strong> {profile.projects.length}
          </span>
          {latestAnalysis && latestAnalysis.targetRole === targetRole && (
            <span className="text-violet-700 font-medium">
              Targeting {latestAnalysis.missingSkills.length} missing &amp; {latestAnalysis.weakSkills.length} weak skills from your scan
            </span>
          )}
          {roadmaps.length > 0 && (
            <span className="font-mono tabular-nums text-blue-700">
              {roadmaps.length} saved {roadmaps.length === 1 ? 'roadmap' : 'roadmaps'} in account
            </span>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center justify-center px-3 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-300 rounded-lg hover:bg-rose-100 transition-colors shrink-0 disabled:opacity-60"
          >
            Try Again
          </button>
        </div>
      )}

      {generating && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="font-display text-base font-semibold text-slate-900">
            Building your personalized {targetRole} roadmap...
          </div>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Sequencing required skills, ordered topics, weekly schedules, coding exercises, mini &amp; major projects, free resources, and DSA/aptitude/interview prep for {studyHoursPerWeek} hrs/week.
          </p>
        </div>
      )}

      {!generating && activeRoadmap && (
        <div className="space-y-6">
          {/* Executive Summary + Progress Bar + Expand/Collapse Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-medium text-violet-700 flex flex-wrap items-center gap-2">
                  <span>{activeRoadmap.targetRole}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeRoadmap.experienceLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeRoadmap.totalDurationWeeks} Weeks
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeRoadmap.studyHoursPerWeek} hrs/week
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  Personalized Placement Roadmap Timeline
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setAllExpanded(true)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={() => setAllExpanded(false)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                >
                  Collapse All
                </button>
              </div>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed">{activeRoadmap.summary}</p>

            {/* Roadmap Completion Progress Bar */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">
                  Overall Roadmap Milestone Completion
                </span>
                <span className="font-mono font-semibold text-blue-700 tabular-nums">
                  {progress.completed}/{progress.total} completed ({progress.percent}%)
                </span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-violet-500 rounded-full transition-all"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>

            {/* Monthly Milestones Strip */}
            {activeRoadmap.monthlyMilestones.length > 0 && (
              <div className="pt-2">
                <h4 className="text-xs font-semibold text-slate-900 mb-3 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-blue-600" />
                  Key Learning Milestones
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {activeRoadmap.monthlyMilestones.map((m) => {
                    const mId = `month-${m.monthNumber}`;
                    const done = activeRoadmap.completedTaskIds.includes(mId);
                    return (
                      <button
                        key={m.monthNumber}
                        type="button"
                        disabled={togglingId === mId}
                        onClick={() => handleToggleItem(mId)}
                        className={`text-left p-4 rounded-lg border transition-colors disabled:opacity-60 ${
                          done
                            ? 'border-blue-200 bg-blue-50/40'
                            : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-mono text-xs text-blue-700 font-semibold">
                            Month {m.monthNumber}
                          </div>
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                          )}
                        </div>
                        <div
                          className={`font-display text-sm font-semibold mt-1 ${
                            done ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {m.title}
                        </div>
                        <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{m.focus}</p>
                        <div className="mt-2.5 pt-2.5 border-t border-slate-200 text-xs text-slate-700">
                          <span className="font-medium">Deliverable:</span> {m.deliverable}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Vertical Interactive Timeline */}
          <div className="relative pl-5 sm:pl-7 space-y-6 before:content-[''] before:absolute before:left-2 sm:before:left-3 before:top-3 before:bottom-3 before:w-px before:bg-slate-200">
            {/* Timeline Step 1: Required Technical & Soft Skills */}
            {((activeRoadmap.requiredTechnicalSkills?.length ?? 0) > 0 ||
              (activeRoadmap.requiredSoftSkills?.length ?? 0) > 0) && (
              <div className="relative bg-white border border-slate-200 rounded-xl overflow-hidden">
                <span
                  aria-hidden="true"
                  className="absolute -left-[22px] sm:-left-[24px] top-6 w-3 h-3 rounded-full bg-blue-600 ring-4 ring-slate-50"
                />
                <button
                  type="button"
                  onClick={() => toggleSection('skills')}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Target className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <div className="text-xs font-mono text-blue-700 font-medium">PHASE 01</div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        Required Technical &amp; Soft Skills
                      </h3>
                    </div>
                  </div>
                  {expandedSections.skills ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {expandedSections.skills && (
                  <div className="px-6 pb-6 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <h4 className="text-xs font-semibold text-slate-800 mb-2.5">
                        Technical Competencies
                      </h4>
                      <ul className="space-y-1.5">
                        {(activeRoadmap.requiredTechnicalSkills ?? []).map((skill, idx) => (
                          <li
                            key={idx}
                            className="text-sm text-slate-700 px-3 py-1.5 rounded-lg bg-blue-50/60 border border-blue-100"
                          >
                            {skill}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h4 className="text-xs font-semibold text-slate-800 mb-2.5">
                        Workplace &amp; Interview Soft Skills
                      </h4>
                      <ul className="space-y-1.5">
                        {(activeRoadmap.requiredSoftSkills ?? []).map((skill, idx) => (
                          <li
                            key={idx}
                            className="text-sm text-slate-700 px-3 py-1.5 rounded-lg bg-violet-50/60 border border-violet-100"
                          >
                            {skill}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Timeline Step 2: Topics to Learn in Sequence */}
            {(activeRoadmap.orderedTopics?.length ?? 0) > 0 && (
              <div className="relative bg-white border border-slate-200 rounded-xl overflow-hidden">
                <span
                  aria-hidden="true"
                  className="absolute -left-[22px] sm:-left-[24px] top-6 w-3 h-3 rounded-full bg-violet-600 ring-4 ring-slate-50"
                />
                <button
                  type="button"
                  onClick={() => toggleSection('topics')}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <ListOrdered className="w-4 h-4 text-violet-600 shrink-0" />
                    <div>
                      <div className="text-xs font-mono text-violet-700 font-medium">PHASE 02</div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        Ordered Topic Sequence ({activeRoadmap.orderedTopics?.length ?? 0} Topics)
                      </h3>
                    </div>
                  </div>
                  {expandedSections.topics ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {expandedSections.topics && (
                  <div className="px-6 pb-6 pt-2 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {(activeRoadmap.orderedTopics ?? []).map((item, idx) => {
                      const topicId = `topic-${item.order || idx + 1}`;
                      const done = activeRoadmap.completedTaskIds.includes(topicId);
                      return (
                        <button
                          key={`${item.order}-${item.topic}`}
                          type="button"
                          disabled={togglingId === topicId}
                          onClick={() => handleToggleItem(topicId)}
                          className={`text-left p-3.5 rounded-lg border flex items-start gap-3 transition-colors disabled:opacity-60 ${
                            done
                              ? 'border-blue-200 bg-blue-50/40'
                              : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                          )}
                          <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-2 py-0.5 tabular-nums shrink-0">
                            {String(item.order).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-violet-700">{item.phase}</div>
                            <div
                              className={`text-sm font-semibold mt-0.5 ${
                                done ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {item.topic}
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {item.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Timeline Step 3: Weekly Learning Schedules & Coding Exercises */}
            <div className="relative bg-white border border-slate-200 rounded-xl overflow-hidden">
              <span
                aria-hidden="true"
                className="absolute -left-[22px] sm:-left-[24px] top-6 w-3 h-3 rounded-full bg-blue-600 ring-4 ring-slate-50"
              />
              <button
                type="button"
                onClick={() => toggleSection('weekly')}
                className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <Layers className="w-4 h-4 text-blue-600 shrink-0" />
                  <div>
                    <div className="text-xs font-mono text-blue-700 font-medium">PHASE 03</div>
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Weekly Learning Schedule &amp; Practical Coding Exercises ({activeRoadmap.weeklyPlan.length} Weeks)
                    </h3>
                  </div>
                </div>
                {expandedSections.weekly ? (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {expandedSections.weekly && (
                <div className="px-6 pb-6 pt-3 border-t border-slate-100 space-y-4">
                  {activeRoadmap.weeklyPlan.map((week) => {
                    const exId = `w${week.weekNumber}-ex`;
                    const hasExercise = Boolean(week.practicalExercise);
                    const exDone = hasExercise && activeRoadmap.completedTaskIds.includes(exId);
                    const tasksDone = week.tasks.filter((t) =>
                      activeRoadmap.completedTaskIds.includes(t.id),
                    ).length;
                    const weekTotal = week.tasks.length + (hasExercise ? 1 : 0);
                    const weekDone = tasksDone + (exDone ? 1 : 0);
                    const isWeekOpen = expandedWeeks[week.weekNumber] ?? false;

                    return (
                      <div
                        key={week.weekNumber}
                        className="border border-slate-200 rounded-xl overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => toggleWeek(week.weekNumber)}
                          className="w-full px-5 py-3.5 bg-slate-50/70 hover:bg-slate-100/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left transition-colors"
                        >
                          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                            {isWeekOpen ? (
                              <ChevronDown className="w-4 h-4 text-slate-500 mt-0.5 sm:mt-0 shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-500 mt-0.5 sm:mt-0 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-blue-700 font-medium">
                                <span className="font-mono tabular-nums font-semibold">
                                  Week {week.weekNumber}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="truncate">{week.milestone}</span>
                              </div>
                              <div className="font-display text-sm font-semibold text-slate-900 mt-0.5">
                                {week.title}
                              </div>
                            </div>
                          </div>

                          <div className="font-mono text-xs text-slate-600 tabular-nums shrink-0 pl-6 sm:pl-0">
                            {weekDone}/{weekTotal} done
                          </div>
                        </button>

                        {isWeekOpen && (
                          <div className="p-5 space-y-4 bg-white border-t border-slate-100">
                            {week.scheduleSummary && (
                              <div className="text-xs text-slate-700 bg-blue-50/60 border border-blue-100 rounded-lg px-3.5 py-2.5">
                                <span className="font-semibold text-blue-800">Weekly Schedule: </span>
                                {week.scheduleSummary}
                              </div>
                            )}

                            {week.topics.length > 0 && (
                              <div className="text-xs text-slate-600">
                                <span className="font-semibold text-slate-800">Topics: </span>
                                {week.topics.join(' · ')}
                              </div>
                            )}

                            {hasExercise && (
                              <button
                                type="button"
                                disabled={togglingId === exId}
                                onClick={() => handleToggleItem(exId)}
                                className="w-full text-left p-3.5 rounded-lg bg-violet-50/70 border border-violet-200 hover:bg-violet-50 transition-colors flex items-start gap-3 disabled:opacity-60"
                              >
                                {exDone ? (
                                  <CheckCircle2 className="w-4 h-4 text-violet-700 shrink-0 mt-0.5" />
                                ) : (
                                  <Circle className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                                )}
                                <div className="text-xs leading-relaxed">
                                  <span className="font-semibold text-violet-900">
                                    Practical Coding Exercise:{' '}
                                  </span>
                                  <span
                                    className={
                                      exDone ? 'line-through text-slate-400' : 'text-slate-800'
                                    }
                                  >
                                    {week.practicalExercise}
                                  </span>
                                </div>
                              </button>
                            )}

                            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                              {week.tasks.map((task) => {
                                const done = activeRoadmap.completedTaskIds.includes(task.id);
                                return (
                                  <button
                                    key={task.id}
                                    type="button"
                                    disabled={togglingId === task.id}
                                    onClick={() => handleToggleItem(task.id)}
                                    className="w-full text-left px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm hover:bg-slate-50 transition-colors disabled:opacity-60"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      {done ? (
                                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                                      ) : (
                                        <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                                      )}
                                      <span
                                        className={`text-xs capitalize font-medium shrink-0 ${
                                          task.type === 'project'
                                            ? 'text-violet-700'
                                            : task.type === 'practice'
                                              ? 'text-blue-700'
                                              : 'text-slate-500'
                                        }`}
                                      >
                                        [{task.type}]
                                      </span>
                                      <span
                                        className={`truncate ${
                                          done ? 'line-through text-slate-400' : 'text-slate-800'
                                        }`}
                                      >
                                        {task.title}
                                      </span>
                                    </div>
                                    <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-500 tabular-nums shrink-0">
                                      <Clock className="w-3 h-3" />
                                      {task.estimatedHours}h
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Timeline Step 4: Mini-Projects & Major Projects */}
            {(miniProjects.length > 0 || majorProjects.length > 0) && (
              <div className="relative bg-white border border-slate-200 rounded-xl overflow-hidden">
                <span
                  aria-hidden="true"
                  className="absolute -left-[22px] sm:-left-[24px] top-6 w-3 h-3 rounded-full bg-violet-600 ring-4 ring-slate-50"
                />
                <button
                  type="button"
                  onClick={() => toggleSection('projects')}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <FolderGit2 className="w-4 h-4 text-violet-600 shrink-0" />
                    <div>
                      <div className="text-xs font-mono text-violet-700 font-medium">PHASE 04</div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        Mini-Projects &amp; Major Portfolio Projects
                      </h3>
                    </div>
                  </div>
                  {expandedSections.projects ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {expandedSections.projects && (
                  <div className="px-6 pb-6 pt-3 border-t border-slate-100 space-y-6">
                    {miniProjects.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-slate-800 mb-3">
                          Focused Mini-Projects (Skill Consolidation)
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {miniProjects.map((proj, idx) => {
                            const projId = proj.id || `mini-${idx + 1}`;
                            const done = activeRoadmap.completedTaskIds.includes(projId);
                            return (
                              <div
                                key={projId}
                                className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col justify-between gap-3"
                              >
                                <div className="space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <button
                                      type="button"
                                      disabled={togglingId === projId}
                                      onClick={() => handleToggleItem(projId)}
                                      className="flex items-start gap-2.5 text-left group disabled:opacity-60"
                                    >
                                      {done ? (
                                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                                      ) : (
                                        <Circle className="w-4 h-4 text-slate-400 group-hover:text-blue-600 shrink-0 mt-0.5" />
                                      )}
                                      <span
                                        className={`font-display text-sm font-semibold ${
                                          done ? 'line-through text-slate-400' : 'text-slate-900'
                                        }`}
                                      >
                                        {proj.title}
                                      </span>
                                    </button>
                                    <span className="text-xs font-medium text-blue-700 shrink-0">
                                      {proj.difficulty}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-600 leading-relaxed">
                                    {proj.description}
                                  </p>
                                  {proj.deliverables && proj.deliverables.length > 0 && (
                                    <ul className="text-xs text-slate-700 space-y-1 pt-1">
                                      {proj.deliverables.map((del, dIdx) => (
                                        <li key={dIdx}>· {del}</li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                                <div className="pt-2.5 border-t border-slate-200 text-xs text-slate-500">
                                  {proj.skillsCovered.join(' · ')}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {majorProjects.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold text-slate-800 mb-3">
                          Major Placement Projects (Resume &amp; Interview Showcase)
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {majorProjects.map((proj, idx) => {
                            const projId = proj.id || `major-${idx + 1}`;
                            const checkable = Boolean(proj.id);
                            const done = checkable && activeRoadmap.completedTaskIds.includes(projId);
                            return (
                              <div
                                key={projId}
                                className="p-4 rounded-xl border border-slate-200 bg-white flex flex-col justify-between gap-3"
                              >
                                <div className="space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    {checkable ? (
                                      <button
                                        type="button"
                                        disabled={togglingId === projId}
                                        onClick={() => handleToggleItem(projId)}
                                        className="flex items-start gap-2.5 text-left group disabled:opacity-60"
                                      >
                                        {done ? (
                                          <CheckCircle2 className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
                                        ) : (
                                          <Circle className="w-4 h-4 text-slate-400 group-hover:text-violet-600 shrink-0 mt-0.5" />
                                        )}
                                        <span
                                          className={`font-display text-sm font-semibold ${
                                            done ? 'line-through text-slate-400' : 'text-slate-900'
                                          }`}
                                        >
                                          {proj.title}
                                        </span>
                                      </button>
                                    ) : (
                                      <div className="font-display text-sm font-semibold text-slate-900">
                                        {proj.title}
                                      </div>
                                    )}
                                    <span className="text-xs font-medium text-violet-700 shrink-0">
                                      {proj.difficulty}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-600 leading-relaxed">
                                    {proj.description}
                                  </p>
                                  {proj.deliverables && proj.deliverables.length > 0 && (
                                    <ul className="text-xs text-slate-700 space-y-1 pt-1">
                                      {proj.deliverables.map((del, dIdx) => (
                                        <li key={dIdx}>· {del}</li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                                <div className="pt-2.5 border-t border-slate-200 text-xs text-slate-500">
                                  {proj.skillsCovered.join(' · ')}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Timeline Step 5: DSA, Aptitude & Interview Preparation */}
            {(activeRoadmap.interviewPrep?.length ?? 0) > 0 && (
              <div className="relative bg-white border border-slate-200 rounded-xl overflow-hidden">
                <span
                  aria-hidden="true"
                  className="absolute -left-[22px] sm:-left-[24px] top-6 w-3 h-3 rounded-full bg-blue-600 ring-4 ring-slate-50"
                />
                <button
                  type="button"
                  onClick={() => toggleSection('interview')}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Code2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <div>
                      <div className="text-xs font-mono text-blue-700 font-medium">PHASE 05</div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        DSA, Aptitude &amp; Interview Preparation
                      </h3>
                    </div>
                  </div>
                  {expandedSections.interview ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {expandedSections.interview && (
                  <div className="px-6 pb-6 pt-3 border-t border-slate-100 grid grid-cols-1 lg:grid-cols-3 gap-4">
                    {(['DSA', 'Aptitude', 'Interview'] as const).map((cat) => {
                      const list = prepGroups[cat];
                      if (list.length === 0) return null;
                      return (
                        <div
                          key={cat}
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3"
                        >
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                            <Briefcase className="w-3.5 h-3.5 text-violet-600" />
                            <span>
                              {cat === 'DSA'
                                ? 'DSA & Problem Solving'
                                : cat === 'Aptitude'
                                  ? 'Aptitude & Reasoning'
                                  : 'Technical & HR Interviews'}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {list.map((item) => {
                              const done = activeRoadmap.completedTaskIds.includes(item.id);
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  disabled={togglingId === item.id}
                                  onClick={() => handleToggleItem(item.id)}
                                  className="w-full text-left p-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 transition-colors flex items-start gap-2.5 disabled:opacity-60"
                                >
                                  {done ? (
                                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                                  ) : (
                                    <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                                  )}
                                  <div className="min-w-0">
                                    <div
                                      className={`text-xs font-semibold ${
                                        done ? 'line-through text-slate-400' : 'text-slate-900'
                                      }`}
                                    >
                                      {item.title}
                                    </div>
                                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                                      {item.details}
                                    </p>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Timeline Step 6: Recommended Free Learning Resources */}
            {(activeRoadmap.freeResources?.length ?? 0) > 0 && (
              <div className="relative bg-white border border-slate-200 rounded-xl overflow-hidden">
                <span
                  aria-hidden="true"
                  className="absolute -left-[22px] sm:-left-[24px] top-6 w-3 h-3 rounded-full bg-violet-600 ring-4 ring-slate-50"
                />
                <button
                  type="button"
                  onClick={() => toggleSection('resources')}
                  className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-slate-50/80 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <BookOpen className="w-4 h-4 text-violet-600 shrink-0" />
                    <div>
                      <div className="text-xs font-mono text-violet-700 font-medium">PHASE 06</div>
                      <h3 className="font-display text-base font-semibold text-slate-900">
                        Recommended Free Learning Resources
                      </h3>
                    </div>
                  </div>
                  {expandedSections.resources ? (
                    <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                </button>

                {expandedSections.resources && (
                  <div className="px-6 pb-6 pt-3 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {(activeRoadmap.freeResources ?? [])
                      .filter((r) => isSafeHttpUrl(r.url))
                      .map((resItem, idx) => (
                        <a
                          key={`${resItem.url}-${idx}`}
                          href={resItem.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-blue-50/50 hover:border-blue-200 transition-colors flex flex-col justify-between gap-3 group"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-blue-700">{resItem.type}</span>
                              <span className="text-slate-500">{resItem.provider}</span>
                            </div>
                            <div className="font-display text-sm font-semibold text-slate-900 mt-1.5 group-hover:text-blue-700 flex items-start justify-between gap-2">
                              <span>{resItem.title}</span>
                              <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400 group-hover:text-blue-600" />
                            </div>
                          </div>
                          <div className="text-xs text-slate-600 pt-2 border-t border-slate-200/80">
                            Focus: {resItem.focusArea}
                          </div>
                        </a>
                      ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {!generating && !activeRoadmap && (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="font-display text-lg font-semibold text-slate-900 mb-2">
            No roadmap generated yet
          </h3>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Select your target role, experience level, and weekly study hours above, then click &ldquo;Generate Career Roadmap&rdquo;.
          </p>
        </div>
      )}
    </div>
  );
}
