import { useState, type FormEvent } from 'react';
import { CheckCircle2, Plus, Save, Trash2 } from 'lucide-react';
import { ROLE_TITLES } from '../data/careerCatalog.ts';
import type { ExperienceLevel, StudentProject, UserProfile } from '../types/career.ts';

interface StudentProfileViewProps {
  profile: UserProfile;
  onSaveProfile: (
    updates: Partial<Omit<UserProfile, 'uid' | 'email' | 'role' | 'createdAt' | 'updatedAt'>>,
  ) => Promise<void>;
}

export function StudentProfileView({ profile, onSaveProfile }: StudentProfileViewProps) {
  const [name, setName] = useState(profile.name);
  const [college, setCollege] = useState(profile.college);
  const [branch, setBranch] = useState(profile.branch);
  const [year, setYear] = useState(profile.year);
  const [educationDetails, setEducationDetails] = useState(profile.educationDetails ?? '');
  const [targetRole, setTargetRole] = useState(profile.targetRole);
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(profile.experienceLevel);
  const [studyHoursPerWeek, setStudyHoursPerWeek] = useState(profile.studyHoursPerWeek);

  const [programmingLanguages, setProgrammingLanguages] = useState<string[]>(
    profile.programmingLanguages,
  );
  const [technicalSkills, setTechnicalSkills] = useState<string[]>(profile.technicalSkills);
  const [softSkills, setSoftSkills] = useState<string[]>(profile.softSkills);
  const [projects, setProjects] = useState<StudentProject[]>(profile.projects);

  const [langInput, setLangInput] = useState('');
  const [techInput, setTechInput] = useState('');
  const [softInput, setSoftInput] = useState('');

  const [projTitle, setProjTitle] = useState('');
  const [projStack, setProjStack] = useState('');
  const [projDesc, setProjDesc] = useState('');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addSkill = (
    value: string,
    list: string[],
    setter: (next: string[]) => void,
    clearInput: () => void,
    max: number,
  ) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (list.some((item) => item.toLowerCase() === trimmed.toLowerCase())) {
      clearInput();
      return;
    }
    if (list.length >= max) return;
    setter([...list, trimmed]);
    clearInput();
  };

  const handleAddProject = () => {
    if (!projTitle.trim() || !projDesc.trim()) return;
    if (projects.length >= 15) return;
    const next: StudentProject = {
      id: `proj_${Date.now()}`,
      title: projTitle.trim().slice(0, 120),
      techStack: projStack.trim().slice(0, 200),
      description: projDesc.trim().slice(0, 500),
    };
    setProjects([...projects, next]);
    setProjTitle('');
    setProjStack('');
    setProjDesc('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setError(null);
    try {
      await onSaveProfile({
        name,
        college,
        branch,
        year,
        educationDetails,
        targetRole,
        experienceLevel,
        studyHoursPerWeek,
        programmingLanguages,
        technicalSkills,
        softSkills,
        projects,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3500);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-6">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Student Academic &amp; Skill Profile
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Keep your programming languages, technical skills, and projects updated for accurate NLP skill matching and AI roadmaps.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
          {error}
        </div>
      )}
      {savedNotice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          Profile saved and placement readiness metrics updated.
        </div>
      )}

      {/* Education & Career Preferences */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="font-display text-base font-semibold text-slate-900">
          01. Education &amp; Career Preferences
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">College / University</label>
            <input
              type="text"
              required
              value={college}
              onChange={(e) => setCollege(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Branch / Major</label>
            <input
              type="text"
              required
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
            <input
              type="text"
              required
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Desired Job Role</label>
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Experience Level</label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Study Hrs / Week</label>
              <input
                type="number"
                min={2}
                max={60}
                value={studyHoursPerWeek}
                onChange={(e) => setStudyHoursPerWeek(Number(e.target.value) || 10)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Education &amp; Coursework Summary (CGPA, relevant electives, certifications)
          </label>
          <textarea
            rows={3}
            maxLength={600}
            value={educationDetails}
            onChange={(e) => setEducationDetails(e.target.value)}
            placeholder="e.g. B.Tech CSE (8.4 CGPA). Completed coursework in Data Structures, DBMS, Operating Systems, and Computer Networks."
            className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
          />
        </div>
      </div>

      {/* Skills Inventory */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <h3 className="font-display text-base font-semibold text-slate-900">
          02. Programming Languages, Technical &amp; Soft Skills
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Programming Languages */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-700">
              Programming Languages
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={langInput}
                onChange={(e) => setLangInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill(langInput, programmingLanguages, setProgrammingLanguages, () => setLangInput(''), 20);
                  }
                }}
                placeholder="e.g. Python, Java, TypeScript"
                className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() =>
                  addSkill(langInput, programmingLanguages, setProgrammingLanguages, () => setLangInput(''), 20)
                }
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {programmingLanguages.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() =>
                    setProgrammingLanguages(programmingLanguages.filter((item) => item !== lang))
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 rounded-md transition-colors"
                  title="Click to remove"
                >
                  <span>{lang}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
              {programmingLanguages.length === 0 && (
                <span className="text-xs text-slate-400">No languages added yet</span>
              )}
            </div>
          </div>

          {/* Technical Skills */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-700">
              Frameworks, Tools &amp; Technical Skills
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={techInput}
                onChange={(e) => setTechInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill(techInput, technicalSkills, setTechnicalSkills, () => setTechInput(''), 30);
                  }
                }}
                placeholder="e.g. React, SQL, Docker, Git"
                className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() =>
                  addSkill(techInput, technicalSkills, setTechnicalSkills, () => setTechInput(''), 30)
                }
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {technicalSkills.map((skill) => (
                <button
                  key={skill}
                  type="button"
                  onClick={() =>
                    setTechnicalSkills(technicalSkills.filter((item) => item !== skill))
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 rounded-md transition-colors"
                  title="Click to remove"
                >
                  <span>{skill}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
              {technicalSkills.length === 0 && (
                <span className="text-xs text-slate-400">No technical skills added yet</span>
              )}
            </div>
          </div>

          {/* Soft Skills */}
          <div className="space-y-3">
            <label className="block text-xs font-medium text-slate-700">
              Soft Skills
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={softInput}
                onChange={(e) => setSoftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill(softInput, softSkills, setSoftSkills, () => setSoftInput(''), 20);
                  }
                }}
                placeholder="e.g. Problem Solving, Teamwork"
                className="flex-1 min-w-0 px-3 py-1.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={() =>
                  addSkill(softInput, softSkills, setSoftSkills, () => setSoftInput(''), 20)
                }
                className="px-3 py-1.5 text-xs font-medium text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 whitespace-nowrap"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {softSkills.map((skill) => (
                <button
                  key={skill}
                  type="button"
                  onClick={() => setSoftSkills(softSkills.filter((item) => item !== skill))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 rounded-md transition-colors"
                  title="Click to remove"
                >
                  <span>{skill}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
              {softSkills.length === 0 && (
                <span className="text-xs text-slate-400">No soft skills added yet</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Projects Portfolio */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              03. Academic &amp; Personal Projects
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Project descriptions are analyzed by our NLP keyword matcher to detect practical skills.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {projects.length}/15 projects
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
          <div className="md:col-span-4">
            <input
              type="text"
              value={projTitle}
              onChange={(e) => setProjTitle(e.target.value)}
              placeholder="Project title"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="md:col-span-4">
            <input
              type="text"
              value={projStack}
              onChange={(e) => setProjStack(e.target.value)}
              placeholder="Tech stack (e.g. React, PostgreSQL)"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div className="md:col-span-4 flex gap-2">
            <input
              type="text"
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder="Short outcome description"
              className="flex-1 min-w-0 px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={handleAddProject}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </div>

        {projects.length > 0 ? (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {projects.map((proj) => (
              <div key={proj.id} className="p-4 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900">{proj.title}</div>
                  {proj.techStack && (
                    <div className="text-xs text-blue-700 font-medium mt-0.5">{proj.techStack}</div>
                  )}
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{proj.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setProjects(projects.filter((p) => p.id !== proj.id))}
                  aria-label={`Delete project ${proj.title}`}
                  className="p-1.5 text-slate-400 hover:text-rose-600 rounded-md shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
            No projects added yet. Add at least 1–2 projects above and click Save Profile.
          </div>
        )}
      </div>
    </form>
  );
}
