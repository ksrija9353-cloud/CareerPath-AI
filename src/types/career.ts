export type UserRole = 'student' | 'coordinator';

export type ExperienceLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface StudentProject {
  id: string;
  title: string;
  techStack: string;
  description: string;
  link?: string;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  requestedRole: UserRole;
  college: string;
  branch: string;
  year: string;
  educationDetails?: string;
  experienceLevel: ExperienceLevel;
  targetRole: string;
  studyHoursPerWeek: number;
  programmingLanguages: string[];
  technicalSkills: string[];
  softSkills: string[];
  projects: StudentProject[];
  savedResourceIds?: string[];
  completedResourceIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WeightedSkill {
  name: string;
  category: 'Core Technical' | 'Tools & Frameworks' | 'Architecture & Cloud' | 'Soft Skills';
  weight: number;
  synonyms: string[];
}

export type ResourceCategoryType =
  | 'Free Course'
  | 'YouTube Tutorial'
  | 'Documentation'
  | 'Coding Practice'
  | 'AI/ML Resource';

export interface LearningResource {
  id: string;
  title: string;
  provider: string;
  type: ResourceCategoryType;
  topic: string;
  url: string;
  skillsCovered: string[];
  difficulty: ExperienceLevel | 'All Levels';
  estimatedHours: number;
  description: string;
}

export interface PracticalProjectIdea {
  id: string;
  title: string;
  skill?: string;
  difficulty: ExperienceLevel;
  description: string;
  skillsCovered: string[];
  deliverables: string[];
}

export interface CareerRoleDefinition {
  id: string;
  title: string;
  category: string;
  demandLevel: 'High' | 'Very High';
  salaryRange: string;
  description: string;
  dayInLife: string;
  requiredSkills: WeightedSkill[];
  softSkills: string[];
  interviewTopics: string[];
  practicalProjects: PracticalProjectIdea[];
  resources: LearningResource[];
}

export interface SkillBreakdownItem {
  category: string;
  matched: number;
  total: number;
  percentage: number;
}

export type PriorityLevel = 'High' | 'Medium' | 'Low';

export type ProficiencyLevel = 'Proficient' | 'Intermediate' | 'Beginner' | 'Missing';

export interface StudentSkillProficiency {
  skill: string;
  source: 'Programming Language' | 'Technical Skill' | 'Soft Skill' | 'Project / Coursework';
  proficiencyLevel: 'Proficient' | 'Intermediate' | 'Developing';
  proficiencyScore: number;
  evidenceCount: number;
}

export interface SkillComparisonItem {
  skillName: string;
  category: string;
  industryWeight: number;
  requiredLevel: number;
  studentLevel: number;
  proficiencyLabel: ProficiencyLevel;
  status: 'Matched' | 'Needs Improvement' | 'Missing';
  priority: PriorityLevel;
  gapPoints: number;
  evidenceSummary: string;
}

export interface PrioritizedRecommendation {
  id: string;
  skill: string;
  priority: PriorityLevel;
  status: 'Missing' | 'Needs Improvement' | 'Strength';
  action: string;
  reason: string;
}

export interface ScoreComponentBreakdown {
  label: string;
  earned: number;
  maxPoints: number;
  percentage: number;
  detail: string;
}

export interface SkillGapResult {
  targetRole: string;
  matchScore: number;
  careerReadinessScore: number;
  scoreComponents: ScoreComponentBreakdown[];
  scoreFormulaExplanation: string;
  jdSource?: string;
  matchedSkills: string[];
  weakSkills: string[];
  missingSkills: string[];
  extractedKeywords: string[];
  jdKeywords: string[];
  breakdown: SkillBreakdownItem[];
  currentSkills: StudentSkillProficiency[];
  skillComparisons: SkillComparisonItem[];
  prioritizedRecommendations: PrioritizedRecommendation[];
  recommendations: string[];
}

export interface SkillAssessmentRecord {
  id: string;
  userId: string;
  targetRole: string;
  matchScore: number;
  careerReadinessScore?: number;
  scoreComponents?: ScoreComponentBreakdown[];
  scoreFormulaExplanation?: string;
  jdSource?: string;
  matchedSkills: string[];
  missingSkills: string[];
  weakSkills: string[];
  extractedKeywords?: string[];
  jdKeywords?: string[];
  breakdown?: SkillBreakdownItem[];
  currentSkills?: StudentSkillProficiency[];
  skillComparisons?: SkillComparisonItem[];
  prioritizedRecommendations?: PrioritizedRecommendation[];
  recommendations: string[];
  createdAt?: unknown;
}

export interface RoadmapTask {
  id: string;
  title: string;
  type: 'study' | 'practice' | 'project';
  estimatedHours: number;
}

export interface WeeklyPlanItem {
  weekNumber: number;
  title: string;
  milestone: string;
  scheduleSummary?: string;
  topics: string[];
  practicalExercise: string;
  tasks: RoadmapTask[];
}

export interface MonthlyMilestoneItem {
  monthNumber: number;
  title: string;
  focus: string;
  deliverable: string;
}

export interface CapstoneProjectItem {
  id?: string;
  title: string;
  description: string;
  skillsCovered: string[];
  difficulty: ExperienceLevel;
  deliverables?: string[];
}

export interface OrderedTopicItem {
  order: number;
  topic: string;
  phase: string;
  description: string;
}

export interface RoadmapFreeResource {
  title: string;
  provider: string;
  type: string;
  url: string;
  focusArea: string;
}

export interface InterviewPrepItem {
  id: string;
  category: 'DSA' | 'Aptitude' | 'Interview';
  title: string;
  details: string;
}

export interface CareerRoadmap {
  id: string;
  userId: string;
  targetRole: string;
  experienceLevel: ExperienceLevel;
  studyHoursPerWeek: number;
  summary: string;
  totalDurationWeeks: number;
  requiredTechnicalSkills?: string[];
  requiredSoftSkills?: string[];
  orderedTopics?: OrderedTopicItem[];
  weeklyPlan: WeeklyPlanItem[];
  monthlyMilestones: MonthlyMilestoneItem[];
  miniProjects?: CapstoneProjectItem[];
  majorProjects?: CapstoneProjectItem[];
  capstoneProjects: CapstoneProjectItem[];
  freeResources?: RoadmapFreeResource[];
  interviewPrep?: InterviewPrepItem[];
  completedTaskIds: string[];
  progressPercent: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecommendedResource extends LearningResource {
  relevanceScore: number;
  priorityLevel: PriorityLevel;
  matchedGapSkills: string[];
  reason: string;
}

export interface ReadinessSummary {
  userId: string;
  studentName: string;
  college: string;
  branch: string;
  year: string;
  targetRole: string;
  experienceLevel: ExperienceLevel;
  readinessScore: number;
  skillMatchPercent: number;
  roadmapProgressPercent: number;
  completedTasksCount: number;
  totalTasksCount: number;
  matchedSkillsCount: number;
  missingSkills: string[];
  updatedAt?: unknown;
}

export type DailyTaskCategory =
  | 'Topic Study'
  | 'Coding Practice'
  | 'Project Build'
  | 'Interview Prep';

export interface DailyTaskItem {
  id: string;
  userId: string;
  roadmapId: string;
  date: string;
  title: string;
  category: DailyTaskCategory;
  estimatedMinutes: number;
  completed: boolean;
  sourceTaskId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrackableTopicItem {
  id: string;
  order: number;
  title: string;
  phase: string;
  description: string;
}

export interface CoordinatorStudentRecord {
  userId: string;
  studentName: string;
  email: string;
  college: string;
  branch: string;
  year: string;
  targetRole: string;
  experienceLevel: ExperienceLevel;
  studyHoursPerWeek: number;
  programmingLanguages: string[];
  technicalSkills: string[];
  softSkills: string[];
  projectsCount: number;
  readinessScore: number;
  skillMatchPercent: number;
  roadmapProgressPercent: number;
  completedTasksCount: number;
  totalTasksCount: number;
  roadmapsCount: number;
  matchedSkillsCount: number;
  missingSkills: string[];
  needsTraining: boolean;
  trainingReasons: string[];
  readinessTier: 'Placement Ready' | 'Developing' | 'Needs Training';
}


