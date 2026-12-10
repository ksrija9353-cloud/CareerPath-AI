import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  FolderGit2,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import type {
  CareerRoadmap,
  DailyTaskCategory,
  DailyTaskItem,
  SkillGapResult,
} from '../types/career.ts';
import {
  computeDetailedRoadmapBreakdown,
  getLastNDaysKeys,
  getLocalDateKey,
  getMilestoneId,
} from '../utils/roadmapUtils.ts';

interface ProgressTrackerViewProps {
  roadmaps: CareerRoadmap[];
  activeRoadmap: CareerRoadmap | null;
  dailyTasks: DailyTaskItem[];
  latestAnalysis: SkillGapResult | null;
  onSelectRoadmap: (roadmap: CareerRoadmap) => void;
  onToggleTask: (taskId: string) => Promise<void>;
  onUpdateStudyGoal: (studyHoursPerWeek: number) => Promise<void>;
  onAddDailyTask: (params: {
    date: string;
    title: string;
    category: DailyTaskCategory;
    estimatedMinutes: number;
    sourceTaskId?: string;
  }) => Promise<void>;
  onToggleDailyTask: (task: DailyTaskItem) => Promise<void>;
  onDeleteDailyTask: (taskId: string) => Promise<void>;
  onOpenGenerator: () => void;
}

type TrackerSectionTab = 'all' | 'daily' | 'topics' | 'weekly' | 'projects';

export function ProgressTrackerView({
  roadmaps,
  activeRoadmap,
  dailyTasks,
  latestAnalysis,
  onSelectRoadmap,
  onToggleTask,
  onUpdateStudyGoal,
  onAddDailyTask,
  onToggleDailyTask,
  onDeleteDailyTask,
  onOpenGenerator,
}: ProgressTrackerViewProps) {
  const todayKey = useMemo(() => getLocalDateKey(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [taskFilter, setTaskFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [sectionTab, setSectionTab] = useState<TrackerSectionTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [chartMode, setChartMode] = useState<'weekly' | 'daily'>('weekly');

  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Weekly goal editing state
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalHoursInput, setGoalHoursInput] = useState<number>(
    activeRoadmap?.studyHoursPerWeek ?? 10,
  );
  const [savingGoal, setSavingGoal] = useState(false);

  // Daily task creation form state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState<DailyTaskCategory>('Topic Study');
  const [newTaskMinutes, setNewTaskMinutes] = useState<number>(45);
  const [addingDaily, setAddingDaily] = useState(false);

  // Week accordion expansion
  const [expandedWeeks, setExpandedWeeks] = useState<Record<number, boolean>>({ 1: true });
  const [dismissedReminders, setDismissedReminders] = useState<string[]>([]);

  useEffect(() => {
    if (activeRoadmap) {
      setGoalHoursInput(activeRoadmap.studyHoursPerWeek);
      const nextExpanded: Record<number, boolean> = {};
      let foundFirstIncomplete = false;
      for (const week of activeRoadmap.weeklyPlan) {
        const exId = `w${week.weekNumber}-ex`;
        const hasEx = Boolean(week.practicalExercise);
        const incomplete =
          week.tasks.some((t) => !activeRoadmap.completedTaskIds.includes(t.id)) ||
          (hasEx && !activeRoadmap.completedTaskIds.includes(exId));
        if (!foundFirstIncomplete && incomplete) {
          nextExpanded[week.weekNumber] = true;
          foundFirstIncomplete = true;
        } else {
          nextExpanded[week.weekNumber] = false;
        }
      }
      if (!foundFirstIncomplete && activeRoadmap.weeklyPlan.length > 0) {
        nextExpanded[activeRoadmap.weeklyPlan[0].weekNumber] = true;
      }
      setExpandedWeeks(nextExpanded);
    }
  }, [activeRoadmap?.id]);

  const breakdown = useMemo(
    () => computeDetailedRoadmapBreakdown(activeRoadmap),
    [activeRoadmap],
  );

  // Daily tasks filtered for active roadmap
  const roadmapDailyTasks = useMemo(() => {
    if (!activeRoadmap) return [];
    return dailyTasks.filter((t) => t.roadmapId === activeRoadmap.id);
  }, [dailyTasks, activeRoadmap]);

  const selectedDateTasks = useMemo(
    () => roadmapDailyTasks.filter((t) => t.date === selectedDate),
    [roadmapDailyTasks, selectedDate],
  );

  const todayTasks = useMemo(
    () => roadmapDailyTasks.filter((t) => t.date === todayKey),
    [roadmapDailyTasks, todayKey],
  );

  const dailyTargetMinutes = useMemo(() => {
    const hrs = activeRoadmap?.studyHoursPerWeek ?? 10;
    return Math.max(20, Math.round((hrs * 60) / 7));
  }, [activeRoadmap?.studyHoursPerWeek]);

  const selectedDateStats = useMemo(() => {
    const total = selectedDateTasks.length;
    const completed = selectedDateTasks.filter((t) => t.completed).length;
    const minutesLogged = selectedDateTasks
      .filter((t) => t.completed)
      .reduce((acc, t) => acc + t.estimatedMinutes, 0);
    const minutesPlanned = selectedDateTasks.reduce((acc, t) => acc + t.estimatedMinutes, 0);
    return {
      total,
      completed,
      pending: Math.max(0, total - completed),
      minutesLogged,
      minutesPlanned,
      goalPercent: Math.min(100, Math.round((minutesLogged / dailyTargetMinutes) * 100)),
    };
  }, [selectedDateTasks, dailyTargetMinutes]);

  // 7-day daily activity chart data
  const last7DaysActivity = useMemo(() => {
    const days = getLastNDaysKeys(7);
    return days.map((day) => {
      const dayItems = roadmapDailyTasks.filter((t) => t.date === day.date);
      const completedMins = dayItems
        .filter((t) => t.completed)
        .reduce((sum, t) => sum + t.estimatedMinutes, 0);
      const completedCount = dayItems.filter((t) => t.completed).length;
      return {
        ...day,
        totalTasks: dayItems.length,
        completedCount,
        completedMinutes: completedMins,
      };
    });
  }, [roadmapDailyTasks]);

  const maxDailyChartMinutes = useMemo(() => {
    const maxActual = Math.max(...last7DaysActivity.map((d) => d.completedMinutes), 0);
    return Math.max(dailyTargetMinutes, maxActual, 60);
  }, [last7DaysActivity, dailyTargetMinutes]);

  // Personalized reminders derived from actual pending roadmap items & daily pace
  const reminders = useMemo(() => {
    if (!activeRoadmap) return [];
    const doneSet = new Set(activeRoadmap.completedTaskIds);
    const list: {
      id: string;
      urgency: 'High' | 'Medium' | 'Normal';
      title: string;
      detail: string;
      actionLabel: string;
      sourceTaskId?: string;
      category?: DailyTaskCategory;
      estimatedMinutes?: number;
      targetTab?: TrackerSectionTab;
    }[] = [];

    const todayDoneMins = todayTasks
      .filter((t) => t.completed)
      .reduce((sum, t) => sum + t.estimatedMinutes, 0);
    const todayPendingCount = todayTasks.filter((t) => !t.completed).length;

    if (todayPendingCount > 0) {
      const nextDaily = todayTasks.find((t) => !t.completed);
      list.push({
        id: 'rem-today-pending',
        urgency: 'High',
        title: `${todayPendingCount} pending daily ${todayPendingCount === 1 ? 'task' : 'tasks'} scheduled for today`,
        detail: nextDaily
          ? `Next up: "${nextDaily.title}" (${nextDaily.estimatedMinutes} min) to move toward your ${dailyTargetMinutes} min/day target.`
          : `Complete today's planned tasks to stay on track for ${activeRoadmap.studyHoursPerWeek} hrs/week.`,
        actionLabel: 'Focus Daily Tasks',
        targetTab: 'daily',
      });
    } else if (todayDoneMins < dailyTargetMinutes) {
      const nextPendingTopic = breakdown.topics.items.find((t) => !doneSet.has(t.id));
      list.push({
        id: 'rem-today-empty',
        urgency: 'Medium',
        title: `Log today's ${dailyTargetMinutes}-minute study session`,
        detail: nextPendingTopic
          ? `Schedule "${nextPendingTopic.title}" for today so you stay on pace for your ${activeRoadmap.studyHoursPerWeek} hrs/week goal.`
          : `Add a quick practice or project task for today to keep your daily momentum.`,
        actionLabel: nextPendingTopic ? 'Schedule Topic Today' : 'Add Daily Task',
        sourceTaskId: nextPendingTopic?.id,
        category: 'Topic Study',
        estimatedMinutes: Math.min(90, dailyTargetMinutes),
        targetTab: 'daily',
      });
    }

    // Active week reminder
    const firstPendingWeek = activeRoadmap.weeklyPlan.find((w) => {
      const exId = `w${w.weekNumber}-ex`;
      return (
        w.tasks.some((t) => !doneSet.has(t.id)) ||
        (Boolean(w.practicalExercise) && !doneSet.has(exId))
      );
    });
    if (firstPendingWeek) {
      const pendingWeekTasks = firstPendingWeek.tasks.filter((t) => !doneSet.has(t.id));
      const exId = `w${firstPendingWeek.weekNumber}-ex`;
      const exPending = Boolean(firstPendingWeek.practicalExercise) && !doneSet.has(exId);
      const nextTask = pendingWeekTasks[0];
      list.push({
        id: `rem-week-${firstPendingWeek.weekNumber}`,
        urgency: 'High',
        title: `Week ${firstPendingWeek.weekNumber} milestone: ${firstPendingWeek.milestone}`,
        detail: `${pendingWeekTasks.length + (exPending ? 1 : 0)} pending items remaining in Week ${firstPendingWeek.weekNumber}.`,
        actionLabel: nextTask ? 'Add Next Task to Today' : 'View Weekly Goals',
        sourceTaskId: nextTask?.id,
        category: nextTask?.type === 'project' ? 'Project Build' : nextTask?.type === 'practice' ? 'Coding Practice' : 'Topic Study',
        estimatedMinutes: nextTask ? Math.min(120, Math.round(nextTask.estimatedHours * 60)) : 45,
        targetTab: 'weekly',
      });
    }

    // Priority missing skill / topic reminder
    const missingSkills = latestAnalysis?.missingSkills ?? [];
    const pendingTopicMatch = breakdown.topics.items.find((t) => {
      if (doneSet.has(t.id)) return false;
      return missingSkills.some((ms) => t.title.toLowerCase().includes(ms.toLowerCase()));
    }) ?? breakdown.topics.items.find((t) => !doneSet.has(t.id));

    if (pendingTopicMatch) {
      list.push({
        id: `rem-topic-${pendingTopicMatch.id}`,
        urgency: 'Medium',
        title: `Pending topic: ${pendingTopicMatch.title}`,
        detail: `${pendingTopicMatch.phase}${missingSkills.length > 0 ? ` · Aligns with ${activeRoadmap.targetRole} skill gaps` : ''}`,
        actionLabel: 'Schedule Topic Today',
        sourceTaskId: pendingTopicMatch.id,
        category: 'Topic Study',
        estimatedMinutes: 60,
        targetTab: 'topics',
      });
    }

    // Pending project or milestone reminder
    const allProjects = [
      ...(activeRoadmap.miniProjects ?? []).map((p, i) => ({
        ...p,
        id: p.id || `mini-${i + 1}`,
        kind: 'Mini-Project',
      })),
      ...((activeRoadmap.majorProjects && activeRoadmap.majorProjects.length > 0
        ? activeRoadmap.majorProjects
        : activeRoadmap.capstoneProjects) ?? []
      ).map((p, i) => ({
        ...p,
        id: p.id || `major-${i + 1}`,
        kind: 'Major Project',
      })),
    ];
    const nextProject = allProjects.find((p) => !doneSet.has(p.id));
    if (nextProject) {
      list.push({
        id: `rem-proj-${nextProject.id}`,
        urgency: 'Normal',
        title: `Pending ${nextProject.kind}: ${nextProject.title}`,
        detail: `Skills covered: ${nextProject.skillsCovered.slice(0, 3).join(', ') || activeRoadmap.targetRole}`,
        actionLabel: 'Open Projects',
        targetTab: 'projects',
      });
    }

    return list.filter((r) => !dismissedReminders.includes(r.id)).slice(0, 4);
  }, [activeRoadmap, breakdown, todayTasks, dailyTargetMinutes, latestAnalysis, dismissedReminders]);

  const handleToggleRoadmapItem = async (itemId: string) => {
    setUpdatingId(itemId);
    setErrorMsg(null);
    try {
      await onToggleTask(itemId);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save progress update.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSaveWeeklyGoal = async () => {
    setSavingGoal(true);
    setErrorMsg(null);
    try {
      await onUpdateStudyGoal(goalHoursInput);
      setEditingGoal(false);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update weekly goal.');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleCreateDaily = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim() || !activeRoadmap) return;
    setAddingDaily(true);
    setErrorMsg(null);
    try {
      await onAddDailyTask({
        date: selectedDate,
        title: newTaskTitle.trim(),
        category: newTaskCategory,
        estimatedMinutes: newTaskMinutes,
      });
      setNewTaskTitle('');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save daily task.');
    } finally {
      setAddingDaily(false);
    }
  };

  const handleScheduleFromRoadmap = async (params: {
    title: string;
    category: DailyTaskCategory;
    estimatedMinutes: number;
    sourceTaskId: string;
  }) => {
    if (!activeRoadmap) return;
    const alreadyScheduledToday = selectedDateTasks.some(
      (t) => t.sourceTaskId === params.sourceTaskId,
    );
    if (alreadyScheduledToday) {
      setSectionTab('daily');
      return;
    }
    setUpdatingId(`schedule-${params.sourceTaskId}`);
    setErrorMsg(null);
    try {
      await onAddDailyTask({
        date: selectedDate,
        title: params.title,
        category: params.category,
        estimatedMinutes: params.estimatedMinutes,
        sourceTaskId: params.sourceTaskId,
      });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to schedule task for today.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handlePullNextRoadmapTasks = async () => {
    if (!activeRoadmap) return;
    const doneSet = new Set(activeRoadmap.completedTaskIds);
    const existingSourceIds = new Set(
      selectedDateTasks.map((t) => t.sourceTaskId).filter((id): id is string => Boolean(id)),
    );

    const candidates: {
      title: string;
      category: DailyTaskCategory;
      estimatedMinutes: number;
      sourceTaskId: string;
    }[] = [];

    for (const week of activeRoadmap.weeklyPlan) {
      for (const task of week.tasks) {
        if (!doneSet.has(task.id) && !existingSourceIds.has(task.id)) {
          candidates.push({
            title: `W${week.weekNumber}: ${task.title}`,
            category:
              task.type === 'project'
                ? 'Project Build'
                : task.type === 'practice'
                  ? 'Coding Practice'
                  : 'Topic Study',
            estimatedMinutes: Math.max(20, Math.min(180, Math.round(task.estimatedHours * 60))),
            sourceTaskId: task.id,
          });
        }
        if (candidates.length >= 3) break;
      }
      if (candidates.length >= 3) break;
    }

    if (candidates.length < 3) {
      for (const topic of breakdown.topics.items) {
        if (!doneSet.has(topic.id) && !existingSourceIds.has(topic.id)) {
          candidates.push({
            title: `Topic: ${topic.title}`,
            category: 'Topic Study',
            estimatedMinutes: 45,
            sourceTaskId: topic.id,
          });
        }
        if (candidates.length >= 3) break;
      }
    }

    if (candidates.length === 0) return;

    setAddingDaily(true);
    setErrorMsg(null);
    try {
      for (const item of candidates) {
        await onAddDailyTask({
          date: selectedDate,
          title: item.title,
          category: item.category,
          estimatedMinutes: item.estimatedMinutes,
          sourceTaskId: item.sourceTaskId,
        });
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to pull roadmap tasks.');
    } finally {
      setAddingDaily(false);
    }
  };

  if (!activeRoadmap) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
        <h2 className="font-display text-xl font-bold text-slate-900 mb-2">
          No Learning Roadmap Active
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto mb-6">
          Generate an AI career roadmap first to track learning topics, weekly goals, daily tasks, completed projects, milestones, and progress charts.
        </p>
        <button
          type="button"
          onClick={onOpenGenerator}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
        >
          <Sparkles className="w-4 h-4" />
          Generate Roadmap
        </button>
      </div>
    );
  }

  const miniProjects = (activeRoadmap.miniProjects ?? []).map((p, idx) => ({
    ...p,
    id: p.id || `mini-${idx + 1}`,
    kind: 'Mini-Project' as const,
  }));
  const majorSource =
    activeRoadmap.majorProjects && activeRoadmap.majorProjects.length > 0
      ? activeRoadmap.majorProjects
      : activeRoadmap.capstoneProjects ?? [];
  const majorProjects = majorSource.map((p, idx) => ({
    ...p,
    id: p.id || `major-${idx + 1}`,
    kind: 'Major Project' as const,
  }));
  const allProjects = [...miniProjects, ...majorProjects];
  const monthlyMilestones = activeRoadmap.monthlyMilestones ?? [];
  const interviewPrep = activeRoadmap.interviewPrep ?? [];

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filterByStatusAndQuery = (id: string, text: string): boolean => {
    const done = activeRoadmap.completedTaskIds.includes(id);
    if (taskFilter === 'pending' && done) return false;
    if (taskFilter === 'completed' && !done) return false;
    if (normalizedQuery && !text.toLowerCase().includes(normalizedQuery)) return false;
    return true;
  };

  const filteredTopics = breakdown.topics.items.filter((t) =>
    filterByStatusAndQuery(t.id, `${t.title} ${t.phase} ${t.description}`),
  );

  const ringRadius = 32;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (breakdown.overall.percent / 100) * ringCircumference;

  return (
    <div className="space-y-6">
      {/* Header & Roadmap Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-blue-700 flex flex-wrap items-center gap-2 mb-1">
              <span>{activeRoadmap.targetRole}</span>
              <span aria-hidden="true">·</span>
              <span>{activeRoadmap.experienceLevel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {activeRoadmap.totalDurationWeeks} Weeks
              </span>
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Student Progress Tracker
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Connected to your saved AI roadmap. Changes update percentages and persist across sessions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {roadmaps.length > 0 && (
              <select
                value={activeRoadmap.id}
                onChange={(e) => {
                  const found = roadmaps.find((r) => r.id === e.target.value);
                  if (found) onSelectRoadmap(found);
                }}
                aria-label="Select saved roadmap"
                className="px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white text-slate-800"
              >
                {roadmaps.map((r, idx) => (
                  <option key={r.id} value={r.id}>
                    #{roadmaps.length - idx} · {r.targetRole} ({r.progressPercent}%)
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'pending', 'completed'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTaskFilter(f)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    taskFilter === f
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Section Tabs + Quick Search */}
        <div className="pt-3 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all' as const, label: 'All Sections' },
              { id: 'daily' as const, label: `Daily Tracker (${selectedDateStats.completed}/${selectedDateStats.total})` },
              { id: 'topics' as const, label: `Topics (${breakdown.topics.completed}/${breakdown.topics.total})` },
              { id: 'weekly' as const, label: `Weekly Goals (${activeRoadmap.weeklyPlan.length})` },
              { id: 'projects' as const, label: `Projects & Milestones (${breakdown.projects.completed + breakdown.milestones.completed}/${breakdown.projects.total + breakdown.milestones.total})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSectionTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  sectionTab === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topics, tasks, projects..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Overall Roadmap Completion with SVG Ring */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-center gap-4">
          <div className="relative w-20 h-20 shrink-0">
            <svg viewBox="0 0 80 80" className="w-20 h-20 -rotate-90">
              <circle
                cx="40"
                cy="40"
                r={ringRadius}
                stroke="#e2e8f0"
                strokeWidth="7"
                fill="none"
              />
              <circle
                cx="40"
                cy="40"
                r={ringRadius}
                stroke="#2563eb"
                strokeWidth="7"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center font-mono text-base font-bold text-slate-900 tabular-nums">
              {breakdown.overall.percent}%
            </div>
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500">Roadmap Completion</div>
            <div className="font-mono text-lg font-bold text-slate-900 tabular-nums mt-0.5">
              {breakdown.overall.completed}/{breakdown.overall.total}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              {breakdown.overall.pending} items pending
            </div>
          </div>
        </div>

        {/* Total / Completed / Pending Topics */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Total Learning Topics</div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {breakdown.topics.total}
              </span>
              <span className="font-mono text-xs text-blue-700 font-semibold tabular-nums">
                {breakdown.topics.completed} done · {breakdown.topics.pending} pending
              </span>
            </div>
          </div>
          <div className="mt-3">
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-600 to-violet-500 rounded-full transition-all"
                style={{ width: `${breakdown.topics.percent}%` }}
              />
            </div>
            <div className="text-xs text-slate-500 mt-1.5 font-mono tabular-nums">
              {breakdown.topics.percent}% topics completed
            </div>
          </div>
        </div>

        {/* Weekly Learning Goal */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Weekly Learning Goal</span>
              {!editingGoal && (
                <button
                  type="button"
                  onClick={() => {
                    setGoalHoursInput(activeRoadmap.studyHoursPerWeek);
                    setEditingGoal(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  <Pencil className="w-3 h-3" />
                  Edit
                </button>
              )}
            </div>

            {editingGoal ? (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={80}
                  value={goalHoursInput}
                  onChange={(e) => setGoalHoursInput(Math.max(1, Math.min(80, Number(e.target.value) || 1)))}
                  aria-label="Weekly study hours target"
                  className="w-20 px-2.5 py-1 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
                />
                <span className="text-xs text-slate-600">hrs/wk</span>
                <button
                  type="button"
                  disabled={savingGoal}
                  onClick={handleSaveWeeklyGoal}
                  className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-60"
                >
                  {savingGoal ? '...' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingGoal(false)}
                  className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div className="mt-1.5 flex items-baseline justify-between">
                <span className="font-mono text-2xl font-bold text-violet-700 tabular-nums">
                  {activeRoadmap.studyHoursPerWeek}h/wk
                </span>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  ~{dailyTargetMinutes}m/day target
                </span>
              </div>
            )}
          </div>

          <div className="mt-3 text-xs text-slate-600 font-mono tabular-nums">
            {breakdown.hours.completedHours}h completed / {breakdown.hours.totalHours}h planned
          </div>
        </div>

        {/* Projects & Milestones */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <div className="text-xs font-medium text-slate-500">Projects &amp; Milestones</div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                {breakdown.projects.completed + breakdown.milestones.completed}/
                {breakdown.projects.total + breakdown.milestones.total}
              </span>
              <span className="font-mono text-xs text-violet-700 font-semibold tabular-nums">
                {breakdown.projects.completed}/{breakdown.projects.total} projects
              </span>
            </div>
          </div>
          <div className="mt-3 text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              {breakdown.milestones.completed}/{breakdown.milestones.total}
            </span>{' '}
            monthly milestones ·{' '}
            <span className="font-mono tabular-nums">
              {breakdown.interviewPrep.completed}/{breakdown.interviewPrep.total}
            </span>{' '}
            prep items
          </div>
        </div>
      </div>

      {/* Personalized Reminders for Pending Tasks */}
      {reminders.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-blue-600 shrink-0" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Personalized Study Reminders
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              Tailored to your pending {activeRoadmap.targetRole} items &amp; {activeRoadmap.studyHoursPerWeek}h/wk pace
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reminders.map((rem) => (
              <div
                key={rem.id}
                className={`p-4 rounded-lg border flex flex-col justify-between gap-3 ${
                  rem.urgency === 'High'
                    ? 'bg-blue-50/50 border-blue-200'
                    : rem.urgency === 'Medium'
                      ? 'bg-violet-50/40 border-violet-200'
                      : 'bg-slate-50/70 border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs mb-1">
                    <span
                      className={`font-semibold ${
                        rem.urgency === 'High'
                          ? 'text-blue-700'
                          : rem.urgency === 'Medium'
                            ? 'text-violet-700'
                            : 'text-slate-600'
                      }`}
                    >
                      {rem.urgency} Priority Reminder
                    </span>
                    <button
                      type="button"
                      onClick={() => setDismissedReminders((prev) => [...prev, rem.id])}
                      className="text-slate-400 hover:text-slate-700 text-xs"
                    >
                      Dismiss
                    </button>
                  </div>
                  <div className="text-sm font-semibold text-slate-900">{rem.title}</div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{rem.detail}</p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70">
                  {rem.sourceTaskId ? (
                    <button
                      type="button"
                      disabled={updatingId === `schedule-${rem.sourceTaskId}`}
                      onClick={() =>
                        handleScheduleFromRoadmap({
                          title: rem.title.replace(/^Pending topic:\s*/i, ''),
                          category: rem.category ?? 'Topic Study',
                          estimatedMinutes: rem.estimatedMinutes ?? 45,
                          sourceTaskId: rem.sourceTaskId!,
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-60"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {rem.actionLabel}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSectionTab(rem.targetTab ?? 'all')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-md hover:bg-blue-50"
                    >
                      {rem.actionLabel}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Visual Progress Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Chart: Weekly Progress OR 7-Day Daily Study Log */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {chartMode === 'weekly'
                    ? 'Week-by-Week Roadmap Progress'
                    : '7-Day Daily Study Activity'}
                </h3>
                <p className="text-xs text-slate-500">
                  {chartMode === 'weekly'
                    ? 'Completion rate across each week of your AI roadmap'
                    : `Completed daily minutes vs ${dailyTargetMinutes} min/day target`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartMode('weekly')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMode === 'weekly'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Weekly Progress
              </button>
              <button
                type="button"
                onClick={() => setChartMode('daily')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  chartMode === 'daily'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                7-Day Activity
              </button>
            </div>
          </div>

          {chartMode === 'weekly' ? (
            <div className="space-y-3">
              <div className="h-44 flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200 pb-2">
                {breakdown.weeklyMetrics.map((wm) => (
                  <button
                    key={wm.weekNumber}
                    type="button"
                    onClick={() => {
                      setSectionTab('weekly');
                      setExpandedWeeks((prev) => ({ ...prev, [wm.weekNumber]: true }));
                    }}
                    title={`Week ${wm.weekNumber}: ${wm.percent}% (${wm.completedItems}/${wm.totalItems} items)`}
                    className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group"
                  >
                    <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                      {wm.percent}%
                    </span>
                    <div className="w-full max-w-[42px] h-28 bg-slate-100 rounded-t-md flex items-end overflow-hidden border border-slate-200/60 group-hover:border-blue-300 transition-colors">
                      <div
                        className={`w-full rounded-t-md transition-all duration-300 ${
                          wm.percent === 100
                            ? 'bg-blue-600'
                            : wm.percent > 0
                              ? 'bg-gradient-to-t from-blue-600 to-violet-500'
                              : 'bg-slate-200'
                        }`}
                        style={{ height: `${Math.max(wm.percent > 0 ? 8 : 2, wm.percent)}%` }}
                      />
                    </div>
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 sm:gap-3 text-center">
                {breakdown.weeklyMetrics.map((wm) => (
                  <div key={wm.weekNumber} className="flex-1 min-w-0">
                    <div className="font-mono text-xs font-medium text-slate-800">
                      W{wm.weekNumber}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums truncate">
                      {wm.completedHours}/{wm.plannedHours}h
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative h-44 flex items-end gap-2 sm:gap-3 pt-4 border-b border-slate-200 pb-2">
                {last7DaysActivity.map((day) => {
                  const pct = Math.round((day.completedMinutes / maxDailyChartMinutes) * 100);
                  const hitGoal = day.completedMinutes >= dailyTargetMinutes;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => {
                        setSelectedDate(day.date);
                        setSectionTab('daily');
                      }}
                      title={`${day.label}: ${day.completedMinutes} mins (${day.completedCount} completed tasks)`}
                      className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group"
                    >
                      <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums">
                        {day.completedMinutes}m
                      </span>
                      <div className="w-full max-w-[42px] h-28 bg-slate-100 rounded-t-md flex items-end overflow-hidden border border-slate-200/60 group-hover:border-violet-300 transition-colors">
                        <div
                          className={`w-full rounded-t-md transition-all duration-300 ${
                            hitGoal
                              ? 'bg-violet-600'
                              : day.completedMinutes > 0
                                ? 'bg-blue-500'
                                : 'bg-slate-200'
                          }`}
                          style={{ height: `${Math.max(day.completedMinutes > 0 ? 10 : 3, pct)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 sm:gap-3 text-center">
                {last7DaysActivity.map((day) => (
                  <div key={day.date} className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-slate-800">{day.shortDay}</div>
                    <div className="font-mono text-[11px] text-slate-500 tabular-nums truncate">
                      {day.completedCount}/{day.totalTasks}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Chart: Category Completion Breakdown */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              Progress by Roadmap Pillar
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Live completion across topics, weekly plan, projects, and prep
            </p>
          </div>

          <div className="space-y-4">
            {breakdown.categories.map((cat) => (
              <div key={cat.key}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium text-slate-800">{cat.label}</span>
                  <span className="font-mono text-slate-600 tabular-nums">
                    {cat.completed}/{cat.total} ({cat.percent}%)
                  </span>
                </div>
                <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      cat.key === 'topics'
                        ? 'bg-blue-600'
                        : cat.key === 'weekly'
                          ? 'bg-violet-600'
                          : cat.key === 'projects'
                            ? 'bg-gradient-to-r from-blue-600 to-violet-500'
                            : 'bg-blue-500'
                    }`}
                    style={{ width: `${cat.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>Remaining Roadmap Effort</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {breakdown.hours.remainingHours} hrs remaining
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 1: Daily Task Tracking */}
      {(sectionTab === 'all' || sectionTab === 'daily') && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <ListChecks className="w-4 h-4 text-blue-600 shrink-0" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Daily Task Tracking
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Log daily study sessions or pull pending tasks from your AI roadmap. Saved to your account.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                aria-label="Select date for daily tasks"
                className="px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white text-slate-800"
              />
              {selectedDate !== todayKey && (
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayKey)}
                  className="px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100"
                >
                  Today
                </button>
              )}
              <button
                type="button"
                disabled={addingDaily}
                onClick={handlePullNextRoadmapTasks}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Pull Next Roadmap Tasks
              </button>
            </div>
          </div>

          {/* Daily Progress Meter */}
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-slate-700">
                Daily Goal Progress ({selectedDate === todayKey ? 'Today' : selectedDate})
              </div>
              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {selectedDateStats.completed}/{selectedDateStats.total} tasks completed ·{' '}
                {selectedDateStats.minutesLogged} / {dailyTargetMinutes} min daily pace
              </div>
            </div>
            <div className="flex items-center gap-3 sm:w-64">
              <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-violet-500 rounded-full transition-all"
                  style={{ width: `${selectedDateStats.goalPercent}%` }}
                />
              </div>
              <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                {selectedDateStats.goalPercent}%
              </span>
            </div>
          </div>

          {/* Add Daily Task Form */}
          <form
            onSubmit={handleCreateDaily}
            className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
          >
            <input
              type="text"
              required
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add daily study task (e.g., Implement Binary Search trees & solve 3 problems)"
              className="sm:col-span-6 px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
            <select
              value={newTaskCategory}
              onChange={(e) => setNewTaskCategory(e.target.value as DailyTaskCategory)}
              aria-label="Daily task category"
              className="sm:col-span-2 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            >
              <option value="Topic Study">Topic Study</option>
              <option value="Coding Practice">Coding Practice</option>
              <option value="Project Build">Project Build</option>
              <option value="Interview Prep">Interview Prep</option>
            </select>
            <select
              value={newTaskMinutes}
              onChange={(e) => setNewTaskMinutes(Number(e.target.value))}
              aria-label="Estimated duration in minutes"
              className="sm:col-span-2 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white"
            >
              <option value={20}>20 min</option>
              <option value={30}>30 min</option>
              <option value={45}>45 min</option>
              <option value={60}>60 min</option>
              <option value={90}>90 min</option>
              <option value={120}>120 min</option>
            </select>
            <button
              type="submit"
              disabled={addingDaily || !newTaskTitle.trim()}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Task
            </button>
          </form>

          {/* Daily Tasks List */}
          {selectedDateTasks.length > 0 ? (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
              {selectedDateTasks.map((task) => {
                const busy = updatingId === task.id;
                return (
                  <div
                    key={task.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setUpdatingId(task.id);
                        setErrorMsg(null);
                        try {
                          await onToggleDailyTask(task);
                        } catch (err: unknown) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Failed to update daily task.',
                          );
                        } finally {
                          setUpdatingId(null);
                        }
                      }}
                      className="flex items-start gap-3 text-left flex-1 min-w-0 disabled:opacity-60"
                    >
                      {task.completed ? (
                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div
                          className={`text-sm font-medium ${
                            task.completed ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                          <span>{task.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{task.estimatedMinutes} min</span>
                          {task.sourceTaskId && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-blue-700 font-medium">
                                Linked to AI Roadmap
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setUpdatingId(task.id);
                        setErrorMsg(null);
                        try {
                          await onDeleteDailyTask(task.id);
                        } catch (err: unknown) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Failed to remove daily task.',
                          );
                        } finally {
                          setUpdatingId(null);
                        }
                      }}
                      aria-label={`Remove ${task.title}`}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md transition-colors disabled:opacity-60"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-6 text-center border border-dashed border-slate-200 rounded-lg bg-slate-50/40">
              <p className="text-sm text-slate-600">
                No daily tasks logged for {selectedDate === todayKey ? 'today' : selectedDate}. Add one above or click &ldquo;Pull Next Roadmap Tasks&rdquo;.
              </p>
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: Learning Topics Tracker (Completed & Pending Topics) */}
      {(sectionTab === 'all' || sectionTab === 'topics') && breakdown.topics.total > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <BookOpen className="w-4 h-4 text-violet-600 shrink-0" />
              <div>
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Roadmap Learning Topics
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mark topics completed or incomplete to automatically recalculate overall progress.
                </p>
              </div>
            </div>

            <div className="font-mono text-xs text-slate-700 tabular-nums">
              {breakdown.topics.completed} completed · {breakdown.topics.pending} pending (
              {breakdown.topics.total} total)
            </div>
          </div>

          {filteredTopics.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredTopics.map((topic) => {
                const done = activeRoadmap.completedTaskIds.includes(topic.id);
                const busy = updatingId === topic.id;
                const scheduledToday = selectedDateTasks.some(
                  (d) => d.sourceTaskId === topic.id,
                );
                return (
                  <div
                    key={topic.id}
                    className={`p-3.5 rounded-lg border flex items-start justify-between gap-3 transition-colors ${
                      done
                        ? 'border-blue-200 bg-blue-50/40'
                        : 'border-slate-200 bg-slate-50/50'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleRoadmapItem(topic.id)}
                      className="flex items-start gap-3 text-left flex-1 min-w-0 disabled:opacity-60"
                    >
                      {done ? (
                        <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                      ) : (
                        <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-violet-700 font-medium">
                          <span className="font-mono tabular-nums">
                            #{String(topic.order).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{topic.phase}</span>
                        </div>
                        <div
                          className={`text-sm font-semibold mt-0.5 ${
                            done ? 'line-through text-slate-400' : 'text-slate-900'
                          }`}
                        >
                          {topic.title}
                        </div>
                        {topic.description && (
                          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                            {topic.description}
                          </p>
                        )}
                      </div>
                    </button>

                    {!done && (
                      <button
                        type="button"
                        disabled={scheduledToday || updatingId === `schedule-${topic.id}`}
                        onClick={() =>
                          handleScheduleFromRoadmap({
                            title: `Topic: ${topic.title}`,
                            category: 'Topic Study',
                            estimatedMinutes: 60,
                            sourceTaskId: topic.id,
                          })
                        }
                        className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:border-blue-300 shrink-0 disabled:opacity-60 whitespace-nowrap"
                      >
                        {scheduledToday ? 'In Today' : '+ Today'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-4 text-center">
              No learning topics match the current filter.
            </p>
          )}
        </div>
      )}

      {/* SECTION 3: Weekly Learning Goals & Interactive Week Checklists */}
      {(sectionTab === 'all' || sectionTab === 'weekly') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-base font-semibold text-slate-900">
                Weekly Learning Goals &amp; Roadmap Tasks
              </h3>
            </div>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {breakdown.weeklyItems.completed}/{breakdown.weeklyItems.total} weekly items done
            </span>
          </div>

          {activeRoadmap.weeklyPlan.map((week) => {
            const exId = `w${week.weekNumber}-ex`;
            const hasExercise = Boolean(week.practicalExercise);
            const showExercise =
              hasExercise &&
              filterByStatusAndQuery(exId, `${week.practicalExercise} ${week.title}`);
            const visibleTasks = week.tasks.filter((task) =>
              filterByStatusAndQuery(task.id, `${task.title} ${task.type} ${week.title}`),
            );

            const weekMetric = breakdown.weeklyMetrics.find(
              (m) => m.weekNumber === week.weekNumber,
            );
            const weekPct = weekMetric?.percent ?? 0;
            const isOpen = expandedWeeks[week.weekNumber] ?? false;

            if (visibleTasks.length === 0 && !showExercise) return null;

            return (
              <div
                key={week.weekNumber}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedWeeks((prev) => ({
                      ...prev,
                      [week.weekNumber]: !prev[week.weekNumber],
                    }))
                  }
                  className="w-full px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-slate-500 mt-1 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-500 mt-1 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-blue-700 font-medium">
                        <span className="font-mono tabular-nums font-semibold">
                          Week {week.weekNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Goal: {week.milestone}</span>
                      </div>
                      <h4 className="font-display text-base font-semibold text-slate-900 mt-0.5">
                        {week.title}
                      </h4>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 pl-6 sm:pl-0">
                    <span className="font-mono text-xs text-slate-500 tabular-nums">
                      {weekMetric?.completedHours ?? 0}/{weekMetric?.plannedHours ?? 0}h
                    </span>
                    <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full transition-all"
                        style={{ width: `${weekPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                      {weekPct}%
                    </span>
                  </div>
                </button>

                {isOpen && (
                  <div className="px-6 pb-6 pt-2 border-t border-slate-100 space-y-3">
                    {week.scheduleSummary && (
                      <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                        <span className="font-semibold text-slate-900">Weekly Schedule: </span>
                        {week.scheduleSummary}
                      </div>
                    )}

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                      {visibleTasks.map((task) => {
                        const done = activeRoadmap.completedTaskIds.includes(task.id);
                        const busy = updatingId === task.id;
                        const scheduledToday = selectedDateTasks.some(
                          (d) => d.sourceTaskId === task.id,
                        );
                        return (
                          <div
                            key={task.id}
                            className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                          >
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleRoadmapItem(task.id)}
                              className="flex items-center gap-3 text-left flex-1 min-w-0 disabled:opacity-60"
                            >
                              {done ? (
                                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                              ) : (
                                <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div
                                  className={`text-sm font-medium ${
                                    done ? 'line-through text-slate-400' : 'text-slate-900'
                                  }`}
                                >
                                  {task.title}
                                </div>
                                <div className="text-xs text-slate-500 capitalize">
                                  {task.type} ·{' '}
                                  <span className="font-mono tabular-nums">
                                    {task.estimatedHours} hrs
                                  </span>
                                </div>
                              </div>
                            </button>

                            {!done && (
                              <button
                                type="button"
                                disabled={scheduledToday || updatingId === `schedule-${task.id}`}
                                onClick={() =>
                                  handleScheduleFromRoadmap({
                                    title: `W${week.weekNumber}: ${task.title}`,
                                    category:
                                      task.type === 'project'
                                        ? 'Project Build'
                                        : task.type === 'practice'
                                          ? 'Coding Practice'
                                          : 'Topic Study',
                                    estimatedMinutes: Math.max(
                                      20,
                                      Math.min(180, Math.round(task.estimatedHours * 60)),
                                    ),
                                    sourceTaskId: task.id,
                                  })
                                }
                                className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:border-blue-300 shrink-0 disabled:opacity-60 whitespace-nowrap"
                              >
                                {scheduledToday ? 'In Today' : '+ Today'}
                              </button>
                            )}
                          </div>
                        );
                      })}

                      {showExercise && (
                        <button
                          type="button"
                          disabled={updatingId === exId}
                          onClick={() => handleToggleRoadmapItem(exId)}
                          className="w-full text-left px-4 py-3 flex items-center justify-between gap-4 bg-violet-50/40 hover:bg-violet-50/80 transition-colors disabled:opacity-60"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {activeRoadmap.completedTaskIds.includes(exId) ? (
                              <CheckCircle2 className="w-4 h-4 text-violet-600 shrink-0" />
                            ) : (
                              <Circle className="w-4 h-4 text-violet-300 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div
                                className={`text-sm font-medium ${
                                  activeRoadmap.completedTaskIds.includes(exId)
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900'
                                }`}
                              >
                                {week.practicalExercise}
                              </div>
                              <div className="text-xs text-violet-700 font-medium">
                                Practical Coding Exercise
                              </div>
                            </div>
                          </div>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* SECTION 4: Completed Projects, Monthly Milestones & Interview Prep */}
      {(sectionTab === 'all' || sectionTab === 'projects') && (
        <div className="space-y-6">
          {/* Monthly Milestones */}
          {monthlyMilestones.length > 0 &&
            monthlyMilestones.some((m) =>
              filterByStatusAndQuery(
                getMilestoneId(m.monthNumber),
                `${m.title} ${m.focus} ${m.deliverable}`,
              ),
            ) && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Monthly Placement Milestones
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {breakdown.milestones.completed}/{breakdown.milestones.total} achieved
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {monthlyMilestones.map((m) => {
                    const mId = getMilestoneId(m.monthNumber);
                    if (!filterByStatusAndQuery(mId, `${m.title} ${m.focus} ${m.deliverable}`)) {
                      return null;
                    }
                    const done = activeRoadmap.completedTaskIds.includes(mId);
                    return (
                      <button
                        key={mId}
                        type="button"
                        disabled={updatingId === mId}
                        onClick={() => handleToggleRoadmapItem(mId)}
                        className={`text-left p-4 rounded-lg border transition-colors disabled:opacity-60 ${
                          done
                            ? 'border-blue-200 bg-blue-50/40'
                            : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-blue-700">
                            Month {m.monthNumber} Milestone
                          </span>
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-300 shrink-0" />
                          )}
                        </div>
                        <div
                          className={`font-display text-sm font-semibold mt-1.5 ${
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

          {/* Mini & Major Projects */}
          {allProjects.length > 0 &&
            allProjects.some((p) =>
              filterByStatusAndQuery(p.id, `${p.title} ${p.description} ${p.skillsCovered.join(' ')}`),
            ) && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <FolderGit2 className="w-4 h-4 text-violet-600" />
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      Projects Tracker (Mini &amp; Major Portfolio Projects)
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {breakdown.projects.completed}/{breakdown.projects.total} completed
                  </span>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {allProjects.map((proj, idx) => {
                    if (
                      !filterByStatusAndQuery(
                        proj.id,
                        `${proj.title} ${proj.description} ${proj.skillsCovered.join(' ')}`,
                      )
                    ) {
                      return null;
                    }
                    const done = activeRoadmap.completedTaskIds.includes(proj.id);
                    const scheduledToday = selectedDateTasks.some(
                      (d) => d.sourceTaskId === proj.id,
                    );
                    return (
                      <div
                        key={`${proj.id}-${idx}`}
                        className="px-4 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                      >
                        <button
                          type="button"
                          disabled={updatingId === proj.id}
                          onClick={() => handleToggleRoadmapItem(proj.id)}
                          className="flex items-start gap-3 text-left flex-1 min-w-0 disabled:opacity-60"
                        >
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-semibold ${
                                done ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {proj.title}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {proj.kind} · {proj.difficulty} · {proj.skillsCovered.join(', ')}
                            </div>
                            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                              {proj.description}
                            </p>
                          </div>
                        </button>

                        {!done && (
                          <button
                            type="button"
                            disabled={scheduledToday || updatingId === `schedule-${proj.id}`}
                            onClick={() =>
                              handleScheduleFromRoadmap({
                                title: `Project: ${proj.title}`,
                                category: 'Project Build',
                                estimatedMinutes: 90,
                                sourceTaskId: proj.id,
                              })
                            }
                            className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:border-blue-300 shrink-0 disabled:opacity-60 whitespace-nowrap"
                          >
                            {scheduledToday ? 'In Today' : '+ Today'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          {/* DSA, Aptitude & Interview Prep Checklist */}
          {interviewPrep.length > 0 &&
            interviewPrep.some((p) =>
              filterByStatusAndQuery(p.id, `${p.title} ${p.category} ${p.details}`),
            ) && (
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-blue-600" />
                    <h3 className="font-display text-base font-semibold text-slate-900">
                      DSA, Aptitude &amp; Interview Prep Checklist
                    </h3>
                  </div>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {breakdown.interviewPrep.completed}/{breakdown.interviewPrep.total} completed
                  </span>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {interviewPrep.map((item) => {
                    if (!filterByStatusAndQuery(item.id, `${item.title} ${item.category} ${item.details}`)) {
                      return null;
                    }
                    const done = activeRoadmap.completedTaskIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={updatingId === item.id}
                        onClick={() => handleToggleRoadmapItem(item.id)}
                        className="w-full text-left px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors disabled:opacity-60"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {done ? (
                            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                          ) : (
                            <Circle className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-medium ${
                                done ? 'line-through text-slate-400' : 'text-slate-900'
                              }`}
                            >
                              {item.title}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {item.category} · {item.details}
                            </div>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
