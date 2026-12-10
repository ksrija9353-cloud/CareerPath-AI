import type {
  CareerRoadmap,
  TrackableTopicItem,
} from '../types/career.ts';

export function getRoadmapTopics(roadmap: CareerRoadmap | null): TrackableTopicItem[] {
  if (!roadmap) return [];
  if (roadmap.orderedTopics && roadmap.orderedTopics.length > 0) {
    return roadmap.orderedTopics.map((item, idx) => ({
      id: `topic-${item.order || idx + 1}`,
      order: item.order || idx + 1,
      title: item.topic,
      phase: item.phase || 'Core Learning',
      description: item.description || '',
    }));
  }

  const derived: TrackableTopicItem[] = [];
  let orderCounter = 1;
  for (const week of roadmap.weeklyPlan) {
    for (let i = 0; i < week.topics.length; i += 1) {
      derived.push({
        id: `w${week.weekNumber}-topic-${i + 1}`,
        order: orderCounter,
        title: week.topics[i],
        phase: `Week ${week.weekNumber}: ${week.title}`,
        description: week.milestone || '',
      });
      orderCounter += 1;
    }
  }
  return derived;
}

export function getMilestoneId(monthNumber: number): string {
  return `month-${monthNumber}`;
}

export function getAllCheckableIds(roadmap: CareerRoadmap | null): string[] {
  if (!roadmap) return [];
  const ids: string[] = [];

  for (const topic of getRoadmapTopics(roadmap)) {
    ids.push(topic.id);
  }

  for (const week of roadmap.weeklyPlan) {
    for (const task of week.tasks) {
      ids.push(task.id);
    }
    if (week.practicalExercise) {
      ids.push(`w${week.weekNumber}-ex`);
    }
  }

  for (const m of roadmap.monthlyMilestones ?? []) {
    ids.push(getMilestoneId(m.monthNumber));
  }

  for (const mini of roadmap.miniProjects ?? []) {
    if (mini.id) ids.push(mini.id);
  }

  const majorList =
    roadmap.majorProjects && roadmap.majorProjects.length > 0
      ? roadmap.majorProjects
      : roadmap.capstoneProjects ?? [];
  for (const major of majorList) {
    if (major.id) ids.push(major.id);
  }

  for (const prep of roadmap.interviewPrep ?? []) {
    if (prep.id) ids.push(prep.id);
  }

  return Array.from(new Set(ids));
}

export function computeRoadmapProgress(
  roadmap: CareerRoadmap | null,
  completedIds: string[],
): { total: number; completed: number; percent: number } {
  const allIds = getAllCheckableIds(roadmap);
  if (allIds.length === 0) {
    return { total: 0, completed: 0, percent: 0 };
  }
  const completedSet = new Set(completedIds);
  const completed = allIds.filter((id) => completedSet.has(id)).length;
  const percent = Math.round((completed / allIds.length) * 100);
  return { total: allIds.length, completed, percent };
}

export interface CategoryProgressStat {
  key: 'topics' | 'weekly' | 'projects' | 'interview';
  label: string;
  total: number;
  completed: number;
  pending: number;
  percent: number;
}

export interface WeekProgressMetric {
  weekNumber: number;
  title: string;
  milestone: string;
  totalItems: number;
  completedItems: number;
  percent: number;
  plannedHours: number;
  completedHours: number;
}

export interface DetailedRoadmapBreakdown {
  overall: { total: number; completed: number; pending: number; percent: number };
  topics: { total: number; completed: number; pending: number; percent: number; items: TrackableTopicItem[] };
  weeklyItems: { total: number; completed: number; pending: number; percent: number };
  projects: { total: number; completed: number; pending: number; percent: number };
  milestones: { total: number; completed: number; pending: number; percent: number };
  interviewPrep: { total: number; completed: number; pending: number; percent: number };
  hours: { totalHours: number; completedHours: number; remainingHours: number };
  categories: CategoryProgressStat[];
  weeklyMetrics: WeekProgressMetric[];
}

export function computeDetailedRoadmapBreakdown(
  roadmap: CareerRoadmap | null,
): DetailedRoadmapBreakdown {
  const empty: DetailedRoadmapBreakdown = {
    overall: { total: 0, completed: 0, pending: 0, percent: 0 },
    topics: { total: 0, completed: 0, pending: 0, percent: 0, items: [] },
    weeklyItems: { total: 0, completed: 0, pending: 0, percent: 0 },
    projects: { total: 0, completed: 0, pending: 0, percent: 0 },
    milestones: { total: 0, completed: 0, pending: 0, percent: 0 },
    interviewPrep: { total: 0, completed: 0, pending: 0, percent: 0 },
    hours: { totalHours: 0, completedHours: 0, remainingHours: 0 },
    categories: [],
    weeklyMetrics: [],
  };
  if (!roadmap) return empty;

  const doneSet = new Set(roadmap.completedTaskIds);
  const topicsList = getRoadmapTopics(roadmap);
  const topicsDone = topicsList.filter((t) => doneSet.has(t.id)).length;
  const topicsTotal = topicsList.length;

  let weeklyTotal = 0;
  let weeklyDone = 0;
  let totalHours = 0;
  let completedHours = 0;

  const weeklyMetrics: WeekProgressMetric[] = roadmap.weeklyPlan.map((week) => {
    const exId = `w${week.weekNumber}-ex`;
    const hasEx = Boolean(week.practicalExercise);
    const weekItemsTotal = week.tasks.length + (hasEx ? 1 : 0);
    let weekItemsDone = 0;
    let weekPlannedHrs = 0;
    let weekDoneHrs = 0;

    for (const task of week.tasks) {
      weekPlannedHrs += task.estimatedHours;
      if (doneSet.has(task.id)) {
        weekItemsDone += 1;
        weekDoneHrs += task.estimatedHours;
      }
    }
    if (hasEx && doneSet.has(exId)) {
      weekItemsDone += 1;
    }

    weeklyTotal += weekItemsTotal;
    weeklyDone += weekItemsDone;
    totalHours += weekPlannedHrs;
    completedHours += weekDoneHrs;

    return {
      weekNumber: week.weekNumber,
      title: week.title,
      milestone: week.milestone,
      totalItems: weekItemsTotal,
      completedItems: weekItemsDone,
      percent: weekItemsTotal > 0 ? Math.round((weekItemsDone / weekItemsTotal) * 100) : 0,
      plannedHours: Number(weekPlannedHrs.toFixed(1)),
      completedHours: Number(weekDoneHrs.toFixed(1)),
    };
  });

  const miniIds = (roadmap.miniProjects ?? []).map((p) => p.id).filter((id): id is string => Boolean(id));
  const majorList =
    roadmap.majorProjects && roadmap.majorProjects.length > 0
      ? roadmap.majorProjects
      : roadmap.capstoneProjects ?? [];
  const majorIds = majorList.map((p) => p.id).filter((id): id is string => Boolean(id));
  const projectIds = Array.from(new Set([...miniIds, ...majorIds]));
  const projectsDone = projectIds.filter((id) => doneSet.has(id)).length;

  const milestoneIds = (roadmap.monthlyMilestones ?? []).map((m) => getMilestoneId(m.monthNumber));
  const milestonesDone = milestoneIds.filter((id) => doneSet.has(id)).length;

  const prepIds = (roadmap.interviewPrep ?? []).map((p) => p.id).filter(Boolean);
  const prepDone = prepIds.filter((id) => doneSet.has(id)).length;

  const overallProgress = computeRoadmapProgress(roadmap, roadmap.completedTaskIds);
  const projectsAndMilestonesTotal = projectIds.length + milestoneIds.length;
  const projectsAndMilestonesDone = projectsDone + milestonesDone;

  const toPct = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);

  const categories: CategoryProgressStat[] = [
    {
      key: 'topics',
      label: 'Learning Topics',
      total: topicsTotal,
      completed: topicsDone,
      pending: Math.max(0, topicsTotal - topicsDone),
      percent: toPct(topicsDone, topicsTotal),
    },
    {
      key: 'weekly',
      label: 'Weekly Tasks & Exercises',
      total: weeklyTotal,
      completed: weeklyDone,
      pending: Math.max(0, weeklyTotal - weeklyDone),
      percent: toPct(weeklyDone, weeklyTotal),
    },
    {
      key: 'projects',
      label: 'Projects & Milestones',
      total: projectsAndMilestonesTotal,
      completed: projectsAndMilestonesDone,
      pending: Math.max(0, projectsAndMilestonesTotal - projectsAndMilestonesDone),
      percent: toPct(projectsAndMilestonesDone, projectsAndMilestonesTotal),
    },
    {
      key: 'interview',
      label: 'DSA, Aptitude & Interview',
      total: prepIds.length,
      completed: prepDone,
      pending: Math.max(0, prepIds.length - prepDone),
      percent: toPct(prepDone, prepIds.length),
    },
  ];

  return {
    overall: {
      total: overallProgress.total,
      completed: overallProgress.completed,
      pending: Math.max(0, overallProgress.total - overallProgress.completed),
      percent: overallProgress.percent,
    },
    topics: {
      total: topicsTotal,
      completed: topicsDone,
      pending: Math.max(0, topicsTotal - topicsDone),
      percent: toPct(topicsDone, topicsTotal),
      items: topicsList,
    },
    weeklyItems: {
      total: weeklyTotal,
      completed: weeklyDone,
      pending: Math.max(0, weeklyTotal - weeklyDone),
      percent: toPct(weeklyDone, weeklyTotal),
    },
    projects: {
      total: projectIds.length,
      completed: projectsDone,
      pending: Math.max(0, projectIds.length - projectsDone),
      percent: toPct(projectsDone, projectIds.length),
    },
    milestones: {
      total: milestoneIds.length,
      completed: milestonesDone,
      pending: Math.max(0, milestoneIds.length - milestonesDone),
      percent: toPct(milestonesDone, milestoneIds.length),
    },
    interviewPrep: {
      total: prepIds.length,
      completed: prepDone,
      pending: Math.max(0, prepIds.length - prepDone),
      percent: toPct(prepDone, prepIds.length),
    },
    hours: {
      totalHours: Number(totalHours.toFixed(1)),
      completedHours: Number(completedHours.toFixed(1)),
      remainingHours: Number(Math.max(0, totalHours - completedHours).toFixed(1)),
    },
    categories,
    weeklyMetrics,
  };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLastNDaysKeys(days: number): { date: string; label: string; shortDay: string }[] {
  const result: { date: string; label: string; shortDay: string }[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const dateKey = getLocalDateKey(d);
    const shortDay = d.toLocaleDateString('en-US', { weekday: 'short' });
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    result.push({ date: dateKey, label, shortDay });
  }
  return result;
}
