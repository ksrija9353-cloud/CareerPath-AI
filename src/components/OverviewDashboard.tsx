import { useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Circle, Target } from 'lucide-react';
import type {
  CareerRoadmap,
  ReadinessSummary,
  SkillGapResult,
  UserProfile,
} from '../types/career.ts';
import type { NavTabId } from './Sidebar.tsx';
import { computeRoadmapProgress } from '../utils/roadmapUtils.ts';

interface OverviewDashboardProps {
  profile: UserProfile;
  roadmap: CareerRoadmap | null;
  skillAnalysis: SkillGapResult | null;
  readinessSummary: ReadinessSummary | null;
  onNavigate: (tab: NavTabId) => void;
  onToggleTask: (taskId: string) => Promise<void>;
}

export function OverviewDashboard({
  profile,
  roadmap,
  skillAnalysis,
  readinessSummary,
  onNavigate,
  onToggleTask,
}: OverviewDashboardProps) {
  const [bannerFailed, setBannerFailed] = useState(false);

  const skillMatch = skillAnalysis?.matchScore ?? readinessSummary?.skillMatchPercent ?? 0;
  const roadmapProgress = roadmap?.progressPercent ?? readinessSummary?.roadmapProgressPercent ?? 0;
  const readinessScore =
    readinessSummary?.readinessScore ??
    Math.min(100, Math.round(skillMatch * 0.5 + roadmapProgress * 0.4 + Math.min(10, profile.projects.length * 5)));

  const roadmapStats = computeRoadmapProgress(roadmap, roadmap?.completedTaskIds ?? []);
  const totalTasks = roadmapStats.total;
  const completedTasks = roadmapStats.completed;

  const activeWeek =
    roadmap?.weeklyPlan.find((w) =>
      w.tasks.some((t) => !roadmap.completedTaskIds.includes(t.id)),
    ) ?? roadmap?.weeklyPlan[0];

  return (
    <div className="space-y-6">
      {/* Hero Banner Split */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-2">
              <span>{profile.college || 'College Profile'}</span>
              <span aria-hidden="true">·</span>
              <span>{profile.branch}</span>
              <span aria-hidden="true">·</span>
              <span>{profile.year}</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 [text-wrap:balance]">
              Welcome back, {profile.name.split(' ')[0]}
            </h2>
            <p className="text-sm text-slate-600 mt-2 max-w-xl leading-relaxed">
              Your preparation workspace is aligned for{' '}
              <span className="font-semibold text-blue-700">{profile.targetRole}</span> at the{' '}
              <span className="font-medium text-slate-800">{profile.experienceLevel}</span> level with{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {profile.studyHoursPerWeek} hrs/week
              </span>{' '}
              study capacity.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => onNavigate('roadmap')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
            >
              {roadmap ? 'View AI Roadmap' : 'Generate AI Roadmap'}
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('skill-gap')}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 transition-colors whitespace-nowrap"
            >
              <Target className="w-4 h-4" />
              Run Skill Gap Analyzer
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[180px] bg-slate-100 border-t lg:border-t-0 lg:border-l border-slate-200">
          {!bannerFailed ? (
            <img
              src="/src/assets/images/career_roadmap_banner_1796571178421.jpg"
              alt="Geometric career progression pathways in blue, white, and light purple"
              referrerPolicy="no-referrer"
              onError={() => setBannerFailed(true)}
              className="w-full h-full lg:h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-blue-50 via-white to-violet-100 flex items-center justify-center p-6">
              <div className="text-center">
                <div className="font-mono text-4xl font-bold text-blue-700 tabular-nums">
                  {readinessScore}%
                </div>
                <div className="text-xs text-slate-600 mt-1">Placement Readiness</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Placement Readiness</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {readinessScore}%
            </span>
            <span className="text-xs font-medium text-blue-700">
              {readinessScore >= 75 ? 'Interview Ready' : readinessScore >= 45 ? 'Building Momentum' : 'Foundation Stage'}
            </span>
          </div>
          <div className="mt-3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all"
              style={{ width: `${readinessScore}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Role Skill Match</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {skillMatch}%
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {skillAnalysis ? `${skillAnalysis.matchedSkills.length} matched` : 'Run scan'}
            </span>
          </div>
          <div className="mt-3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-violet-600 rounded-full transition-all"
              style={{ width: `${skillMatch}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Roadmap Completion</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {roadmapProgress}%
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {completedTasks}/{totalTasks} tasks
            </span>
          </div>
          <div className="mt-3 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-500 rounded-full transition-all"
              style={{ width: `${roadmapProgress}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Portfolio &amp; Study Pace</div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {profile.projects.length}
            </span>
            <span className="text-xs text-slate-500 tabular-nums">
              {profile.studyHoursPerWeek} hrs/week
            </span>
          </div>
          <div className="mt-3 text-xs text-slate-500">
            {profile.programmingLanguages.length + profile.technicalSkills.length} listed skills
          </div>
        </div>
      </div>

      {/* Main Split: Skill Breakdown + Active Week Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Skill Category Breakdown */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                Competency Breakdown
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                NLP comparison against {profile.targetRole} requirements
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('skill-gap')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              Full Report
            </button>
          </div>

          {skillAnalysis && skillAnalysis.breakdown.length > 0 ? (
            <div className="space-y-4">
              {skillAnalysis.breakdown.map((item) => (
                <div key={item.category}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-700">{item.category}</span>
                    <span className="font-mono text-slate-600 tabular-nums">
                      {item.matched}/{item.total} ({item.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-600 to-violet-500 rounded-full"
                      style={{ width: `${item.percentage}%` }}
                    />
                  </div>
                </div>
              ))}

              {skillAnalysis.missingSkills.length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-700 mb-2">
                    Priority Missing Skills
                  </div>
                  <div className="text-xs text-slate-600 leading-relaxed">
                    {skillAnalysis.missingSkills.join(' · ')}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600 mb-4">
                Add your skills in Profile or run the Skill Gap Analyzer to inspect your role match.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('skill-gap')}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                Analyze My Skills
              </button>
            </div>
          )}
        </div>

        {/* Active Week Roadmap Tasks */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900">
                {activeWeek ? `Week ${activeWeek.weekNumber}: ${activeWeek.title}` : 'Weekly Learning Tasks'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeWeek ? activeWeek.milestone : 'Generate an AI roadmap to start tracking tasks'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('progress')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
            >
              All Tasks
            </button>
          </div>

          {activeWeek && roadmap ? (
            <div className="space-y-2.5">
              {activeWeek.tasks.map((task) => {
                const done = roadmap.completedTaskIds.includes(task.id);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    className="w-full text-left flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
                  >
                    {done ? (
                      <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div
                        className={`text-sm font-medium ${
                          done ? 'line-through text-slate-400' : 'text-slate-800'
                        }`}
                      >
                        {task.title}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                        <span className="capitalize">{task.type}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{task.estimatedHours} hrs</span>
                      </div>
                    </div>
                  </button>
                );
              })}

              <div className="pt-3 flex items-center justify-between border-t border-slate-100">
                <span className="text-xs text-slate-500">
                  Need tailored tutorials for these topics?
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('resources')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700 hover:text-violet-800"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  View Resources
                </button>
              </div>
            </div>
          ) : (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-600 mb-4">
                No personalized roadmap generated yet. Generate one using Gemini AI in seconds.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('roadmap')}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                Create My Roadmap
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
