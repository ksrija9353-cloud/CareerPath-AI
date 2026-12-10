import { CAREER_ROLES, SHARED_PLATFORM_RESOURCES } from '../data/careerCatalog.ts';
import type {
  CareerRoleDefinition,
  ExperienceLevel,
  LearningResource,
  PrioritizedRecommendation,
  PriorityLevel,
  ProficiencyLevel,
  RecommendedResource,
  ScoreComponentBreakdown,
  SkillBreakdownItem,
  SkillComparisonItem,
  SkillGapResult,
  StudentProject,
  StudentSkillProficiency,
  WeightedSkill,
} from '../types/career.ts';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'using', 'built',
  'build', 'created', 'app', 'application', 'system', 'project', 'based', 'web',
  'data', 'code', 'learning', 'experience', 'knowledge', 'basic', 'good', 'strong',
  'work', 'working', 'team', 'skills', 'ability', 'role', 'years', 'must', 'have',
]);

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9+#./\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeText(input: string): string[] {
  const normalized = normalizeText(input);
  if (!normalized) return [];
  const rawTokens = normalized.split(/[\s,/]+/).filter(Boolean);
  return Array.from(
    new Set(
      rawTokens.filter((token) => token.length >= 2 && !STOP_WORDS.has(token)),
    ),
  );
}

export interface StudentSkillInput {
  targetRole: string;
  experienceLevel: ExperienceLevel;
  programmingLanguages: string[];
  technicalSkills: string[];
  softSkills: string[];
  educationDetails?: string;
  projects: StudentProject[];
  jobDescription?: string;
}

export function findCareerRole(roleTitleOrId: string): CareerRoleDefinition {
  const needle = normalizeText(roleTitleOrId);
  const found = CAREER_ROLES.find(
    (r) =>
      normalizeText(r.title) === needle ||
      normalizeText(r.id) === needle ||
      normalizeText(r.title).includes(needle),
  );
  return found ?? CAREER_ROLES[0];
}

function matchesTermInCorpus(corpus: string, terms: string[]): number {
  let hits = 0;
  for (const term of terms) {
    if (!term) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|\\s)${escaped}(\\s|$)`, 'i');
    if (regex.test(corpus)) {
      hits += 1;
    }
  }
  return hits;
}

function matchesExplicitList(explicitSkills: Set<string>, terms: string[]): boolean {
  for (const explicit of explicitSkills) {
    if (
      terms.some(
        (term) =>
          explicit === term ||
          explicit.includes(term) ||
          (explicit.length >= 3 && term.includes(explicit)),
      )
    ) {
      return true;
    }
  }
  return false;
}

function computePriority(status: 'Matched' | 'Needs Improvement' | 'Missing', weight: number): PriorityLevel {
  if (status === 'Missing') {
    if (weight >= 9) return 'High';
    if (weight >= 7) return 'Medium';
    return 'Low';
  }
  if (status === 'Needs Improvement') {
    if (weight >= 9) return 'High';
    if (weight >= 6) return 'Medium';
    return 'Low';
  }
  return 'Low';
}

/**
 * NLP & Keyword Matching Skill Gap Analyzer:
 * - Normalizes explicit skills (programmingLanguages, technicalSkills, softSkills)
 * - Extracts keywords from project descriptions, tech stacks, education, and job descriptions
 * - Computes proficiency levels, skill-by-skill comparisons, priority tiers, and readiness score breakdown
 */
export function analyzeSkillGap(input: StudentSkillInput): SkillGapResult {
  const role = findCareerRole(input.targetRole);
  const customJd = (input.jobDescription ?? '').trim();
  const normalizedCustomJd = normalizeText(customJd);

  const explicitSkillsNormalized = new Set(
    [
      ...input.programmingLanguages,
      ...input.technicalSkills,
      ...input.softSkills,
    ]
      .map(normalizeText)
      .filter(Boolean),
  );

  const projectCorpus = normalizeText(
    input.projects.map((p) => `${p.title} ${p.techStack} ${p.description}`).join(' '),
  );
  const fullTextCorpus = normalizeText(
    [
      ...input.programmingLanguages,
      ...input.technicalSkills,
      ...input.softSkills,
      input.educationDetails ?? '',
      projectCorpus,
    ].join(' '),
  );

  const defaultJdCorpus = normalizeText(
    [
      role.description,
      role.dayInLife,
      ...role.interviewTopics,
      ...role.requiredSkills.map((s) => `${s.name} ${s.synonyms.join(' ')}`),
      ...role.softSkills,
    ].join(' '),
  );
  const effectiveJdCorpus = normalizedCustomJd || defaultJdCorpus;

  const extractedKeywords = tokenizeText(fullTextCorpus).slice(0, 45);
  const jdKeywords = tokenizeText(effectiveJdCorpus).slice(0, 45);

  // Merge role required skills with any extra cross-role skills detected in a custom JD
  const requiredSkillsPool: WeightedSkill[] = role.requiredSkills.map((skill) => {
    if (!normalizedCustomJd) return skill;
    const terms = [normalizeText(skill.name), ...skill.synonyms.map(normalizeText)];
    const mentionedInJd = matchesTermInCorpus(normalizedCustomJd, terms) > 0;
    return mentionedInJd
      ? { ...skill, weight: Math.min(10, skill.weight + 1) }
      : skill;
  });

  if (normalizedCustomJd) {
    const existingNames = new Set(requiredSkillsPool.map((s) => normalizeText(s.name)));
    let extrasAdded = 0;
    for (const otherRole of CAREER_ROLES) {
      for (const candidateSkill of otherRole.requiredSkills) {
        if (extrasAdded >= 4) break;
        const normName = normalizeText(candidateSkill.name);
        if (existingNames.has(normName)) continue;
        const terms = [normName, ...candidateSkill.synonyms.map(normalizeText)];
        if (matchesTermInCorpus(normalizedCustomJd, terms) > 0) {
          requiredSkillsPool.push({ ...candidateSkill, weight: 8 });
          existingNames.add(normName);
          extrasAdded += 1;
        }
      }
    }
  }

  // Evaluate current student skills and estimated proficiency levels
  const currentSkills: StudentSkillProficiency[] = [];
  const seenCurrentSkills = new Set<string>();

  const registerCurrentSkill = (
    rawSkill: string,
    source: StudentSkillProficiency['source'],
  ) => {
    const clean = rawSkill.trim();
    const norm = normalizeText(clean);
    if (!clean || !norm || seenCurrentSkills.has(norm)) return;
    seenCurrentSkills.add(norm);

    const projectHits = input.projects.filter((p) => {
      const pNorm = normalizeText(`${p.title} ${p.techStack} ${p.description}`);
      return pNorm.includes(norm);
    }).length;

    let proficiencyScore = input.experienceLevel === 'Advanced' ? 84 : input.experienceLevel === 'Intermediate' ? 72 : 60;
    if (projectHits >= 2) proficiencyScore = Math.min(95, proficiencyScore + 14);
    else if (projectHits === 1) proficiencyScore = Math.min(90, proficiencyScore + 9);

    const proficiencyLevel: StudentSkillProficiency['proficiencyLevel'] =
      proficiencyScore >= 80
        ? 'Proficient'
        : proficiencyScore >= 65
          ? 'Intermediate'
          : 'Developing';

    currentSkills.push({
      skill: clean,
      source,
      proficiencyLevel,
      proficiencyScore,
      evidenceCount: 1 + projectHits,
    });
  };

  input.programmingLanguages.forEach((s) => registerCurrentSkill(s, 'Programming Language'));
  input.technicalSkills.forEach((s) => registerCurrentSkill(s, 'Technical Skill'));
  input.softSkills.forEach((s) => registerCurrentSkill(s, 'Soft Skill'));

  const matchedSkills: string[] = [];
  const weakSkills: string[] = [];
  const missingSkills: string[] = [];
  const skillComparisons: SkillComparisonItem[] = [];

  const categoryBuckets: Record<string, { matched: number; total: number }> = {};

  let earnedWeight = 0;
  let totalWeight = 0;

  for (const reqSkill of requiredSkillsPool) {
    totalWeight += reqSkill.weight;
    if (!categoryBuckets[reqSkill.category]) {
      categoryBuckets[reqSkill.category] = { matched: 0, total: 0 };
    }
    categoryBuckets[reqSkill.category].total += 1;

    const candidateTerms = [
      normalizeText(reqSkill.name),
      ...reqSkill.synonyms.map(normalizeText),
    ];

    const explicitMatch = matchesExplicitList(explicitSkillsNormalized, candidateTerms);
    const projectHits = matchesTermInCorpus(projectCorpus, candidateTerms);
    const corpusHits = matchesTermInCorpus(fullTextCorpus, candidateTerms);
    const requiredLevel = Math.min(95, 55 + reqSkill.weight * 4);

    let status: SkillComparisonItem['status'];
    let studentLevel: number;
    let proficiencyLabel: ProficiencyLevel;
    let evidenceSummary: string;

    if (
      explicitMatch &&
      (projectHits > 0 || input.experienceLevel !== 'Beginner' || reqSkill.weight <= 7)
    ) {
      status = 'Matched';
      matchedSkills.push(reqSkill.name);
      earnedWeight += reqSkill.weight;
      categoryBuckets[reqSkill.category].matched += 1;
      studentLevel = Math.min(
        96,
        (input.experienceLevel === 'Advanced' ? 86 : input.experienceLevel === 'Intermediate' ? 78 : 74) +
          Math.min(12, projectHits * 6),
      );
      proficiencyLabel = studentLevel >= 80 ? 'Proficient' : 'Intermediate';
      evidenceSummary =
        projectHits > 0
          ? `Listed in profile & applied in ${projectHits} project${projectHits > 1 ? 's' : ''}`
          : 'Listed in saved profile skills';
    } else if (explicitMatch) {
      status = 'Needs Improvement';
      weakSkills.push(reqSkill.name);
      earnedWeight += reqSkill.weight * 0.55;
      categoryBuckets[reqSkill.category].matched += 0.55;
      studentLevel = 58;
      proficiencyLabel = 'Beginner';
      evidenceSummary = 'Listed at Beginner level — needs applied project practice';
    } else if (corpusHits > 0) {
      status = 'Needs Improvement';
      weakSkills.push(reqSkill.name);
      earnedWeight += reqSkill.weight * 0.55;
      categoryBuckets[reqSkill.category].matched += 0.55;
      studentLevel = Math.min(62, 42 + corpusHits * 8);
      proficiencyLabel = 'Beginner';
      evidenceSummary =
        projectHits > 0
          ? 'Detected in project tech stack/description via NLP (add to core skills & deepen)'
          : 'Detected in coursework/education context via NLP';
    } else {
      status = 'Missing';
      missingSkills.push(reqSkill.name);
      studentLevel = 0;
      proficiencyLabel = 'Missing';
      evidenceSummary = 'No matching keywords found in saved profile or projects';
    }

    const priority = computePriority(status, reqSkill.weight);
    skillComparisons.push({
      skillName: reqSkill.name,
      category: reqSkill.category,
      industryWeight: reqSkill.weight,
      requiredLevel,
      studentLevel,
      proficiencyLabel,
      status,
      priority,
      gapPoints: Math.max(0, requiredLevel - studentLevel),
      evidenceSummary,
    });
  }

  // Soft skills check
  const softCorpus = normalizeText(input.softSkills.join(' '));
  let matchedSoft = 0;
  const missingSoftSkills: string[] = [];
  for (const soft of role.softSkills) {
    const tokens = tokenizeText(soft);
    if (tokens.some((t) => softCorpus.includes(t))) {
      matchedSoft += 1;
    } else {
      missingSoftSkills.push(soft);
    }
  }
  if (role.softSkills.length > 0) {
    categoryBuckets['Soft Skills'] = {
      matched: matchedSoft,
      total: role.softSkills.length,
    };
  }

  // Applied project evidence alignment
  let alignedProjects = 0;
  for (const proj of input.projects) {
    const pText = normalizeText(`${proj.title} ${proj.techStack} ${proj.description}`);
    const hitsRole = requiredSkillsPool.some((req) =>
      matchesTermInCorpus(pText, [normalizeText(req.name), ...req.synonyms.map(normalizeText)]) > 0,
    );
    if (hitsRole) alignedProjects += 1;
  }

  const rawMatchScore = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;
  const matchScore = Math.max(0, Math.min(100, rawMatchScore));

  const techPoints70 = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 70) : 0;
  const softPoints15 =
    role.softSkills.length > 0 ? Math.round((matchedSoft / role.softSkills.length) * 15) : 15;
  const projectPoints15 = Math.min(
    15,
    alignedProjects * 6 + (input.projects.length > alignedProjects ? 3 : 0),
  );
  const careerReadinessScore = Math.max(
    0,
    Math.min(100, techPoints70 + softPoints15 + projectPoints15),
  );

  const scoreComponents: ScoreComponentBreakdown[] = [
    {
      label: 'Weighted Technical Skill Match',
      earned: techPoints70,
      maxPoints: 70,
      percentage: matchScore,
      detail: `${matchedSkills.length} strong matches (100% weight) + ${weakSkills.length} developing (55% weight) across ${requiredSkillsPool.length} industry skills`,
    },
    {
      label: 'Soft Skills & Role Fit',
      earned: softPoints15,
      maxPoints: 15,
      percentage: role.softSkills.length > 0 ? Math.round((matchedSoft / role.softSkills.length) * 100) : 100,
      detail: `${matchedSoft} of ${role.softSkills.length} benchmark role soft skills verified`,
    },
    {
      label: 'Applied Project Evidence',
      earned: projectPoints15,
      maxPoints: 15,
      percentage: Math.round((projectPoints15 / 15) * 100),
      detail: `${alignedProjects} role-aligned project${alignedProjects === 1 ? '' : 's'} out of ${input.projects.length} saved`,
    },
  ];

  const scoreFormulaExplanation =
    'Career Readiness Score = 70% Weighted Technical Skill Match (Matched = 100% skill weight, Needs Improvement = 55%, Missing = 0%) + 15% Soft-Skill Alignment + 15% Applied Project Evidence.';

  const breakdown: SkillBreakdownItem[] = Object.entries(categoryBuckets).map(
    ([category, counts]) => ({
      category,
      matched: Number(counts.matched.toFixed(1)),
      total: counts.total,
      percentage: counts.total > 0 ? Math.round((counts.matched / counts.total) * 100) : 0,
    }),
  );

  // Build prioritized personalized recommendations
  const priorityOrder: Record<PriorityLevel, number> = { High: 0, Medium: 1, Low: 2 };
  const gapItems = skillComparisons
    .filter((c) => c.status !== 'Matched')
    .sort((a, b) => {
      const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
      if (pDiff !== 0) return pDiff;
      return b.industryWeight - a.industryWeight;
    });

  const prioritizedRecommendations: PrioritizedRecommendation[] = gapItems.map((gap, idx) => {
    const matchingResource = role.resources.find((r) =>
      r.skillsCovered.some((s) => normalizeText(s) === normalizeText(gap.skillName)),
    );
    const matchingProject = role.practicalProjects.find((p) =>
      p.skillsCovered.some((s) => normalizeText(s) === normalizeText(gap.skillName)),
    );

    const action =
      gap.status === 'Missing'
        ? `Learn ${gap.skillName} fundamentals${matchingResource ? ` using "${matchingResource.title}"` : ''} and complete a guided exercise.`
        : `Upgrade ${gap.skillName} from ${gap.proficiencyLabel} (${gap.studentLevel}%) to ${gap.requiredLevel}% by building ${matchingProject ? `"${matchingProject.title}"` : 'an applied project'}.`;

    return {
      id: `rec-${idx + 1}`,
      skill: gap.skillName,
      priority: gap.priority,
      status: gap.status === 'Missing' ? 'Missing' : 'Needs Improvement',
      action,
      reason: `Industry weight ${gap.industryWeight}/10 for ${role.title} (${gap.gapPoints}% proficiency gap).`,
    };
  });

  if (missingSoftSkills.length > 0) {
    prioritizedRecommendations.push({
      id: `rec-soft`,
      skill: missingSoftSkills.slice(0, 2).join(' & '),
      priority: 'Low',
      status: 'Needs Improvement',
      action: `Practice ${missingSoftSkills.slice(0, 2).join(' and ')} via mock interviews and structured project demos, then add them to your profile.`,
      reason: `Expected communication/collaboration competency for ${role.title} interviews.`,
    });
  }

  if (prioritizedRecommendations.length === 0) {
    prioritizedRecommendations.push({
      id: 'rec-strength',
      skill: role.title,
      priority: 'Low',
      status: 'Strength',
      action: `All core technical benchmarks met. Focus on timed mock interviews covering ${role.interviewTopics.slice(0, 3).join(', ')}.`,
      reason: 'High alignment across required technical skills and portfolio projects.',
    });
  }

  const recommendations = prioritizedRecommendations.slice(0, 6).map(
    (r) => `[${r.priority} Priority] ${r.action}`,
  );

  // Sort comparisons so High-priority gaps appear cleanly or keep clear visual ordering (Missing/Weak high weight first, then Matched)
  const orderedComparisons = [...skillComparisons].sort((a, b) => {
    const statusOrder = { Missing: 0, 'Needs Improvement': 1, Matched: 2 };
    const sDiff = statusOrder[a.status] - statusOrder[b.status];
    if (sDiff !== 0) return sDiff;
    return b.industryWeight - a.industryWeight;
  });

  return {
    targetRole: role.title,
    matchScore,
    careerReadinessScore,
    scoreComponents,
    scoreFormulaExplanation,
    jdSource: normalizedCustomJd ? 'Custom Job Description + Role Benchmark' : `${role.title} Industry Benchmark`,
    matchedSkills,
    weakSkills,
    missingSkills,
    extractedKeywords,
    jdKeywords,
    breakdown,
    currentSkills,
    skillComparisons: orderedComparisons,
    prioritizedRecommendations,
    recommendations,
  };
}

/**
 * Recommendation Algorithm:
 * Scores and ranks learning resources based on overlap with missingSkills (+38 + weight bonus),
 * weakSkills (+24), role skill relevance (+6), and learning difficulty alignment (+20 exact / +10 adjacent).
 */
export function recommendLearningResources(
  targetRole: string,
  experienceLevel: ExperienceLevel,
  missingSkills: string[],
  weakSkills: string[],
  preferredDifficulty?: ExperienceLevel,
): RecommendedResource[] {
  const role = findCareerRole(targetRole);
  const missingSet = new Set(missingSkills.map(normalizeText));
  const weakSet = new Set(weakSkills.map(normalizeText));
  const roleSkillWeights = new Map<string, number>();
  for (const s of role.requiredSkills) {
    roleSkillWeights.set(normalizeText(s.name), s.weight);
  }

  const targetDiff = preferredDifficulty ?? experienceLevel;
  const diffRank: Record<string, number> = { Beginner: 1, Intermediate: 2, Advanced: 3 };

  // Include role-specific resources plus overlapping shared coding/AI-ML/doc platforms
  const candidateMap = new Map<string, LearningResource>();
  for (const res of role.resources) {
    candidateMap.set(res.id, res);
  }
  for (const shared of SHARED_PLATFORM_RESOURCES) {
    const overlapsRole = shared.skillsCovered.some((skill) =>
      roleSkillWeights.has(normalizeText(skill)),
    );
    if (overlapsRole && !candidateMap.has(shared.id)) {
      candidateMap.set(shared.id, shared);
    }
  }

  const scored: RecommendedResource[] = Array.from(candidateMap.values()).map((resource) => {
    let score = 12;
    const matchedMissing: string[] = [];
    const matchedWeak: string[] = [];

    for (const skill of resource.skillsCovered) {
      const norm = normalizeText(skill);
      const weight = roleSkillWeights.get(norm) ?? 7;
      if (missingSet.has(norm)) {
        score += 38 + (weight >= 9 ? 10 : 4);
        matchedMissing.push(skill);
      } else if (weakSet.has(norm)) {
        score += 24 + (weight >= 9 ? 6 : 2);
        matchedWeak.push(skill);
      } else if (roleSkillWeights.has(norm)) {
        score += 8;
      }
    }

    if (resource.difficulty === targetDiff) {
      score += 20;
    } else if (resource.difficulty === 'All Levels') {
      score += 12;
    } else {
      const distance = Math.abs((diffRank[resource.difficulty] ?? 2) - (diffRank[targetDiff] ?? 1));
      if (distance === 1) score += 10;
    }

    const relevanceScore = Math.min(100, score);
    const matchedGapSkills = Array.from(new Set([...matchedMissing, ...matchedWeak]));

    const priorityLevel: PriorityLevel =
      matchedMissing.length > 0 || relevanceScore >= 72
        ? 'High'
        : matchedWeak.length > 0 || relevanceScore >= 42
          ? 'Medium'
          : 'Low';

    let reason = `Supports ${role.title} competencies (${resource.difficulty} level)`;
    if (matchedMissing.length > 0) {
      reason = `Bridges missing skill${matchedMissing.length > 1 ? 's' : ''}: ${matchedMissing.join(', ')} · Aligned with ${targetDiff} difficulty`;
    } else if (matchedWeak.length > 0) {
      reason = `Strengthens developing skill${matchedWeak.length > 1 ? 's' : ''}: ${matchedWeak.join(', ')} · ${resource.difficulty} track`;
    }

    return {
      ...resource,
      relevanceScore,
      priorityLevel,
      matchedGapSkills,
      reason,
    };
  });

  return scored.sort((a, b) => b.relevanceScore - a.relevanceScore);
}
