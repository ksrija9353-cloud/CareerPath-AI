import { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Circle,
  ExternalLink,
  FolderGit2,
  Layers,
  RefreshCw,
} from 'lucide-react';
import { getAllCatalogResources, ROLE_TITLES } from '../data/careerCatalog.ts';
import { recommendResourcesApi } from '../services/apiService.ts';
import type {
  ExperienceLevel,
  PracticalProjectIdea,
  RecommendedResource,
  ResourceCategoryType,
  SkillGapResult,
  UserProfile,
} from '../types/career.ts';

interface LearningResourcesViewProps {
  profile: UserProfile;
  latestAnalysis: SkillGapResult | null;
  onToggleSavedResource: (resourceId: string) => Promise<void>;
  onToggleCompletedResource: (resourceId: string) => Promise<void>;
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const RESOURCE_TYPES: Array<'All' | ResourceCategoryType> = [
  'All',
  'YouTube Tutorial',
  'Free Course',
  'Documentation',
  'Coding Practice',
  'AI/ML Resource',
];

const DIFFICULTY_FILTERS: Array<'All' | ExperienceLevel> = [
  'All',
  'Beginner',
  'Intermediate',
  'Advanced',
];

export function LearningResourcesView({
  profile,
  latestAnalysis,
  onToggleSavedResource,
  onToggleCompletedResource,
}: LearningResourcesViewProps) {
  const [selectedRole, setSelectedRole] = useState(
    latestAnalysis?.targetRole ?? profile.targetRole ?? ROLE_TITLES[0],
  );
  const [viewMode, setViewMode] = useState<'recommended' | 'saved' | 'completed'>('recommended');
  const [filterType, setFilterType] = useState<'All' | ResourceCategoryType>('All');
  const [filterDifficulty, setFilterDifficulty] = useState<'All' | ExperienceLevel>('All');
  const [selectedTopic, setSelectedTopic] = useState<string>('All');
  const [groupByTopic, setGroupByTopic] = useState<boolean>(true);
  const [selectedProjectSkill, setSelectedProjectSkill] = useState<string>('All');

  const [resources, setResources] = useState<RecommendedResource[]>([]);
  const [projects, setProjects] = useState<PracticalProjectIdea[]>([]);
  const [roleRequiredSkills, setRoleRequiredSkills] = useState<string[]>([]);
  const [roleMissingSkills, setRoleMissingSkills] = useState<string[]>([]);
  const [roleWeakSkills, setRoleWeakSkills] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyResourceId, setBusyResourceId] = useState<string | null>(null);

  const savedSet = useMemo(
    () => new Set(profile.savedResourceIds ?? []),
    [profile.savedResourceIds],
  );
  const completedSet = useMemo(
    () => new Set(profile.completedResourceIds ?? []),
    [profile.completedResourceIds],
  );

  const loadRecommendations = async (
    roleTitle: string,
    diffOverride?: 'All' | ExperienceLevel,
  ) => {
    setLoading(true);
    setError(null);
    try {
      const hasMatchingScan = latestAnalysis && latestAnalysis.targetRole === roleTitle;
      const missing = hasMatchingScan ? latestAnalysis.missingSkills : [];
      const weak = hasMatchingScan ? latestAnalysis.weakSkills : [];
      const activeDiff = diffOverride ?? filterDifficulty;

      const data = await recommendResourcesApi({
        targetRole: roleTitle,
        experienceLevel: profile.experienceLevel,
        missingSkills: missing,
        weakSkills: weak,
        programmingLanguages: profile.programmingLanguages,
        technicalSkills: profile.technicalSkills,
        softSkills: profile.softSkills,
        educationDetails: profile.educationDetails,
        projects: profile.projects,
        preferredDifficulty: activeDiff === 'All' ? undefined : activeDiff,
      });

      setResources(data.recommendedResources);
      setProjects(data.practicalProjects);
      setRoleRequiredSkills(data.requiredSkills ?? []);
      setRoleMissingSkills(data.missingSkills ?? missing);
      setRoleWeakSkills(data.weakSkills ?? weak);
      setSelectedTopic('All');
      setSelectedProjectSkill('All');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load recommendations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecommendations(selectedRole);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedRole, filterDifficulty]);

  // Build saved/completed view list from full verified catalog so bookmarks work across roles
  const catalogFallbackList = useMemo<RecommendedResource[]>(() => {
    const recMap = new Map(resources.map((r) => [r.id, r]));
    return getAllCatalogResources().map((item) => {
      const matched = recMap.get(item.id);
      if (matched) return matched;
      return {
        ...item,
        relevanceScore: 70,
        priorityLevel: 'Medium',
        matchedGapSkills: [],
        reason: `Saved from catalog · ${item.topic}`,
      };
    });
  }, [resources]);

  const activeSourceList = useMemo(() => {
    if (viewMode === 'saved') {
      return catalogFallbackList.filter((r) => savedSet.has(r.id));
    }
    if (viewMode === 'completed') {
      return catalogFallbackList.filter((r) => completedSet.has(r.id));
    }
    return resources;
  }, [viewMode, resources, catalogFallbackList, savedSet, completedSet]);

  const availableTopics = useMemo(() => {
    const topics = Array.from(new Set(activeSourceList.map((r) => r.topic))).sort();
    return ['All', ...topics];
  }, [activeSourceList]);

  const filteredResources = useMemo(() => {
    return activeSourceList.filter((r) => {
      if (filterType !== 'All' && r.type !== filterType) return false;
      if (
        filterDifficulty !== 'All' &&
        r.difficulty !== filterDifficulty &&
        r.difficulty !== 'All Levels'
      ) {
        return false;
      }
      if (selectedTopic !== 'All' && r.topic !== selectedTopic) return false;
      return true;
    });
  }, [activeSourceList, filterType, filterDifficulty, selectedTopic]);

  const groupedByTopic = useMemo(() => {
    const groups = new Map<string, RecommendedResource[]>();
    for (const res of filteredResources) {
      const list = groups.get(res.topic) ?? [];
      list.push(res);
      groups.set(res.topic, list);
    }
    return Array.from(groups.entries());
  }, [filteredResources]);

  const filteredProjects = useMemo(() => {
    if (selectedProjectSkill === 'All') return projects;
    return projects.filter(
      (p) =>
        p.skill === selectedProjectSkill ||
        p.skillsCovered.some((s) => s.toLowerCase() === selectedProjectSkill.toLowerCase()),
    );
  }, [projects, selectedProjectSkill]);

  const handleSaveToggle = async (resourceId: string) => {
    setBusyResourceId(resourceId);
    setError(null);
    try {
      await onToggleSavedResource(resourceId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update saved resource.');
    } finally {
      setBusyResourceId(null);
    }
  };

  const handleCompleteToggle = async (resourceId: string) => {
    setBusyResourceId(resourceId);
    setError(null);
    try {
      await onToggleCompletedResource(resourceId);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update completion status.');
    } finally {
      setBusyResourceId(null);
    }
  };

  const renderResourceCard = (res: RecommendedResource) => {
    const safeUrl = isSafeExternalUrl(res.url) ? res.url : '#';
    const isSaved = savedSet.has(res.id);
    const isDone = completedSet.has(res.id);
    const isBusy = busyResourceId === res.id;

    return (
      <div
        key={res.id}
        className={`bg-white border rounded-xl p-5 flex flex-col justify-between transition-colors ${
          isDone ? 'border-emerald-200 bg-emerald-50/20' : 'border-slate-200'
        }`}
      >
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-blue-700">{res.type}</span>
              <span aria-hidden="true">·</span>
              <span>{res.provider}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-700">{res.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{res.estimatedHours}h</span>
            </div>
            <span className="font-mono font-semibold text-violet-700 tabular-nums shrink-0">
              {res.relevanceScore}% fit
            </span>
          </div>

          <h3 className="font-display text-base font-semibold text-slate-900">
            {res.title}
          </h3>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{res.description}</p>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span
              className={`font-semibold ${
                res.priorityLevel === 'High'
                  ? 'text-rose-700'
                  : res.priorityLevel === 'Medium'
                    ? 'text-amber-700'
                    : 'text-slate-600'
              }`}
            >
              {res.priorityLevel} Priority
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="text-violet-700 font-medium">{res.reason}</span>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
          <div className="text-xs text-slate-500 truncate">
            Topics &amp; Skills: {res.skillsCovered.join(' · ')}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleSaveToggle(res.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                  isSaved
                    ? 'bg-violet-50 text-violet-700 border-violet-200'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${isSaved ? 'fill-violet-600' : ''}`} />
                {isSaved ? 'Saved' : 'Save'}
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleCompleteToggle(res.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap disabled:opacity-60 ${
                  isDone
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Circle className="w-3.5 h-3.5 text-slate-400" />
                )}
                {isDone ? 'Completed' : 'Mark Done'}
              </button>
            </div>

            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors whitespace-nowrap shrink-0"
            >
              Open Resource
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Role Selector */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              Learning Resource Recommendations
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Prioritized YouTube tutorials, free courses, official docs, coding practice (HackerRank, LeetCode), Kaggle AI/ML resources, and per-skill projects tailored to your skill gaps.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <select
              value={selectedRole}
              onChange={(e) => {
                setViewMode('recommended');
                setSelectedRole(e.target.value);
              }}
              aria-label="Career role for resource recommendations"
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
              disabled={loading}
              onClick={() => loadRecommendations(selectedRole)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {/* Personalized Skill Gap Alignment Summary */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              <strong className="font-medium text-slate-800">Profile Level:</strong>{' '}
              {profile.experienceLevel}
            </span>
            <span>
              <strong className="font-medium text-slate-800">Missing Gaps Prioritized:</strong>{' '}
              <span className="font-mono tabular-nums text-rose-700 font-semibold">
                {roleMissingSkills.length}
              </span>
              {roleMissingSkills.length > 0 && (
                <span className="text-slate-500"> ({roleMissingSkills.slice(0, 3).join(', ')})</span>
              )}
            </span>
            <span>
              <strong className="font-medium text-slate-800">Developing:</strong>{' '}
              <span className="font-mono tabular-nums text-amber-700 font-semibold">
                {roleWeakSkills.length}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('recommended')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'recommended'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Recommended ({resources.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('saved')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'saved'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Saved ({savedSet.size})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('completed')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                viewMode === 'completed'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Completed ({completedSet.size})
            </button>
          </div>
        </div>
      </div>

      {/* Filters Toolbar: Type, Difficulty, Topic & Grouping */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {RESOURCE_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => setFilterType(type)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filterType === type
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {type}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {DIFFICULTY_FILTERS.map((diff) => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setFilterDifficulty(diff)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filterDifficulty === diff
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by topic"
              value={selectedTopic}
              onChange={(e) => setSelectedTopic(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
            >
              {availableTopics.map((topic) => (
                <option key={topic} value={topic}>
                  {topic === 'All' ? 'All Topics' : topic}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setGroupByTopic((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                groupByTopic
                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              {groupByTopic ? 'Grouped by Topic' : 'Sorted by Priority'}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* Recommended / Saved / Completed Learning Resources */}
      {loading && viewMode === 'recommended' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-44 bg-white border border-slate-200 rounded-xl p-6 animate-pulse">
              <div className="h-4 bg-slate-200 rounded w-1/3 mb-3" />
              <div className="h-5 bg-slate-200 rounded w-3/4 mb-2" />
              <div className="h-3 bg-slate-100 rounded w-full" />
            </div>
          ))}
        </div>
      ) : filteredResources.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          {viewMode === 'saved'
            ? 'You have not saved any resources matching these filters yet. Click "Save" on any resource to bookmark it.'
            : viewMode === 'completed'
              ? 'No completed resources match these filters yet. Click "Mark Done" on any resource you finish.'
              : `No resources found matching "${filterType}" / "${filterDifficulty}" for ${selectedRole}.`}
        </div>
      ) : groupByTopic ? (
        <div className="space-y-6">
          {groupedByTopic.map(([topicName, items]) => (
            <div key={topicName} className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  {topicName}
                </h3>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {items.length} {items.length === 1 ? 'resource' : 'resources'}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {items.map((res) => renderResourceCard(res))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredResources.map((res) => renderResourceCard(res))}
        </div>
      )}

      {/* Practical Project Ideas Mapped by Skill */}
      {projects.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-violet-600" />
                Practical Project Ideas by Skill ({selectedRole})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Select a skill to filter hands-on portfolio projects that verify competency to recruiters.
              </p>
            </div>

            <select
              aria-label="Filter practical projects by skill"
              value={selectedProjectSkill}
              onChange={(e) => setSelectedProjectSkill(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700 shrink-0"
            >
              <option value="All">All Role Skills ({projects.length} projects)</option>
              {roleRequiredSkills.map((skill) => (
                <option key={skill} value={skill}>
                  {skill}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredProjects.map((proj) => (
              <div
                key={proj.id}
                className="p-5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                    <span className="font-semibold text-violet-700">
                      {proj.difficulty} Level
                    </span>
                    {proj.skill && (
                      <span className="text-blue-700 font-medium">{proj.skill}</span>
                    )}
                  </div>
                  <h4 className="font-display text-sm font-semibold text-slate-900 mb-2">
                    {proj.title}
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed mb-3">
                    {proj.description}
                  </p>
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-slate-800">Key Deliverables:</div>
                    <ul className="text-xs text-slate-600 space-y-1">
                      {proj.deliverables.map((d) => (
                        <li key={d}>· {d}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-200 text-xs text-slate-500">
                  Skills Practiced: {proj.skillsCovered.join(' · ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
