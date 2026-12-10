import { useEffect, useMemo, useState } from 'react';
import { Check, Search, Sparkles, Target } from 'lucide-react';
import { CAREER_ROLES } from '../data/careerCatalog.ts';
import { fetchCareersApi } from '../services/apiService.ts';
import type { CareerRoleDefinition } from '../types/career.ts';

interface CareerExplorerViewProps {
  currentTargetRole: string;
  onSelectTargetRole: (roleTitle: string) => Promise<void>;
  onOpenRoadmapForRole: (roleTitle: string) => void;
}

export function CareerExplorerView({
  currentTargetRole,
  onSelectTargetRole,
  onOpenRoadmapForRole,
}: CareerExplorerViewProps) {
  const [rolesCatalog, setRolesCatalog] = useState<CareerRoleDefinition[]>(CAREER_ROLES);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeRoleId, setActiveRoleId] = useState<string>(
    CAREER_ROLES.find((r) => r.title === currentTargetRole)?.id ?? CAREER_ROLES[0].id,
  );
  const [updatingRole, setUpdatingRole] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCareersApi()
      .then((res) => {
        if (active && Array.isArray(res.roles) && res.roles.length > 0) {
          setRolesCatalog(res.roles);
        }
      })
      .catch(() => {
        // Keep bundled catalog if backend request transiently fails
      });
    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(rolesCatalog.map((r) => r.category)))],
    [rolesCatalog],
  );

  const filteredRoles = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return rolesCatalog.filter((role) => {
      const matchesCat = selectedCategory === 'All' || role.category === selectedCategory;
      const matchesSearch =
        !q ||
        role.title.toLowerCase().includes(q) ||
        role.description.toLowerCase().includes(q) ||
        role.requiredSkills.some((s) => s.name.toLowerCase().includes(q));
      return matchesCat && matchesSearch;
    });
  }, [rolesCatalog, searchQuery, selectedCategory]);

  const activeRole =
    rolesCatalog.find((r) => r.id === activeRoleId) ?? filteredRoles[0] ?? rolesCatalog[0];

  const handleSetTarget = async (title: string) => {
    setUpdatingRole(true);
    try {
      await onSelectTargetRole(title);
    } finally {
      setUpdatingRole(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Search & Category Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search career roles or required skills..."
            className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Master-Detail Explorer Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Role List */}
        <div className="lg:col-span-4 space-y-2.5">
          {filteredRoles.map((role) => {
            const isSelected = role.id === activeRole.id;
            const isTarget = role.title === currentTargetRole;
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => setActiveRoleId(role.id)}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  isSelected
                    ? 'bg-blue-50/70 border-blue-300'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-display font-semibold text-sm text-slate-900">
                    {role.title}
                  </div>
                  {isTarget && (
                    <span className="text-xs font-medium text-blue-700 shrink-0">
                      Target Role
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                  <span>{role.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>Demand: {role.demandLevel}</span>
                </div>
                <div className="text-xs text-slate-600 mt-2 line-clamp-2">
                  {role.description}
                </div>
              </button>
            );
          })}

          {filteredRoles.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
              No career roles matched &ldquo;{searchQuery}&rdquo;.
            </div>
          )}
        </div>

        {/* Role Details */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-200">
            <div>
              <div className="text-xs font-medium text-violet-700 mb-1 flex items-center gap-2">
                <span>{activeRole.category}</span>
                <span aria-hidden="true">·</span>
                <span>{activeRole.demandLevel} Industry Demand</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{activeRole.salaryRange}</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900">
                {activeRole.title}
              </h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                {activeRole.description}
              </p>
            </div>

            <div className="flex flex-wrap sm:flex-col gap-2 shrink-0">
              <button
                type="button"
                disabled={updatingRole || activeRole.title === currentTargetRole}
                onClick={() => handleSetTarget(activeRole.title)}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  activeRole.title === currentTargetRole
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-blue-600 text-white hover:bg-blue-700'
                }`}
              >
                {activeRole.title === currentTargetRole ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Current Target Role
                  </>
                ) : (
                  <>
                    <Target className="w-3.5 h-3.5" />
                    Set as Target Role
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onOpenRoadmapForRole(activeRole.title)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Build Roadmap
              </button>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-1.5">Day-to-Day Responsibilities</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{activeRole.dayInLife}</p>
          </div>

          {/* Required Technical Skills Table */}
          <div>
            <h3 className="text-xs font-semibold text-slate-900 mb-3">
              Required Technical Skills &amp; Hiring Weight
            </h3>
            <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
              {activeRole.requiredSkills.map((skill) => (
                <div
                  key={skill.name}
                  className="px-4 py-3 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900">{skill.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{skill.category}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden hidden sm:block">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${skill.weight * 10}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs text-slate-600 tabular-nums w-12 text-right">
                      {skill.weight}/10
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Soft Skills & Interview Topics */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Expected Soft Skills</h3>
              <ul className="space-y-1.5 text-sm text-slate-600">
                {activeRole.softSkills.map((s) => (
                  <li key={s} className="flex items-center gap-2">
                    <span className="text-violet-600" aria-hidden="true">•</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-2">Common Interview Focus</h3>
              <ul className="space-y-1.5 text-sm text-slate-600">
                {activeRole.interviewTopics.map((topic) => (
                  <li key={topic} className="flex items-center gap-2">
                    <span className="text-blue-600" aria-hidden="true">•</span>
                    <span>{topic}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Practical Project Benchmarks */}
          <div className="pt-2">
            <h3 className="text-xs font-semibold text-slate-900 mb-3">
              Recommended Portfolio Projects
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {activeRole.practicalProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-col justify-between"
                >
                  <div>
                    <div className="text-xs font-medium text-violet-700 mb-1">
                      {proj.difficulty}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mb-1.5">
                      {proj.title}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{proj.description}</p>
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-200 text-xs text-slate-500">
                    {proj.skillsCovered.join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
