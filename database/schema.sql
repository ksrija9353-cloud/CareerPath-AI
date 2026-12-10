-- CareerPath AI — Complete PostgreSQL Relational Database Schema
-- Compatible with PostgreSQL 14+ (local, Cloud SQL, Neon, Supabase, RDS, Render)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Registered Users (Students & Placement Coordinators)
CREATE TABLE IF NOT EXISTS users (
  uid VARCHAR(128) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT,
  role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'coordinator')),
  requested_role VARCHAR(20) NOT NULL DEFAULT 'student' CHECK (requested_role IN ('student', 'coordinator')),
  college VARCHAR(160) NOT NULL DEFAULT '',
  branch VARCHAR(100) NOT NULL DEFAULT 'Computer Science & Engineering',
  academic_year VARCHAR(40) NOT NULL DEFAULT '3rd Year',
  education_details VARCHAR(600) NOT NULL DEFAULT '',
  experience_level VARCHAR(20) NOT NULL DEFAULT 'Beginner' CHECK (experience_level IN ('Beginner', 'Intermediate', 'Advanced')),
  target_role VARCHAR(100) NOT NULL DEFAULT 'Software Developer',
  study_hours_per_week INTEGER NOT NULL DEFAULT 10 CHECK (study_hours_per_week BETWEEN 1 AND 80),
  programming_languages JSONB NOT NULL DEFAULT '[]'::jsonb,
  technical_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  soft_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
CREATE INDEX IF NOT EXISTS idx_users_target_role ON users(target_role);
CREATE INDEX IF NOT EXISTS idx_users_branch_year ON users(branch, academic_year);

-- 2. Student Portfolio Projects
CREATE TABLE IF NOT EXISTS user_projects (
  id VARCHAR(128) PRIMARY KEY,
  user_uid VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  title VARCHAR(140) NOT NULL,
  tech_stack VARCHAR(240) NOT NULL DEFAULT '',
  description VARCHAR(600) NOT NULL DEFAULT '',
  link VARCHAR(300),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_projects_user ON user_projects(user_uid);

-- 3. Career Roles Industry Benchmark Catalog
CREATE TABLE IF NOT EXISTS career_roles (
  id VARCHAR(100) PRIMARY KEY,
  title VARCHAR(100) NOT NULL UNIQUE,
  category VARCHAR(80) NOT NULL,
  demand_level VARCHAR(20) NOT NULL CHECK (demand_level IN ('High', 'Very High')),
  salary_range VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  day_in_life TEXT NOT NULL,
  required_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  soft_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  interview_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  practical_projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Learning Resources Catalog
CREATE TABLE IF NOT EXISTS learning_resources (
  id VARCHAR(128) PRIMARY KEY,
  role_id VARCHAR(100) REFERENCES career_roles(id) ON DELETE SET NULL,
  title VARCHAR(180) NOT NULL,
  provider VARCHAR(120) NOT NULL,
  resource_type VARCHAR(40) NOT NULL CHECK (
    resource_type IN ('Free Course', 'YouTube Tutorial', 'Documentation', 'Coding Practice', 'AI/ML Resource')
  ),
  topic VARCHAR(120) NOT NULL,
  url TEXT NOT NULL,
  skills_covered JSONB NOT NULL DEFAULT '[]'::jsonb,
  difficulty VARCHAR(20) NOT NULL CHECK (difficulty IN ('Beginner', 'Intermediate', 'Advanced', 'All Levels')),
  estimated_hours NUMERIC(5, 1) NOT NULL DEFAULT 1.0,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_learning_resources_role ON learning_resources(role_id);
CREATE INDEX IF NOT EXISTS idx_learning_resources_type ON learning_resources(resource_type);

-- 5. Student Saved & Completed Learning Resources
CREATE TABLE IF NOT EXISTS user_resource_states (
  user_uid VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  resource_id VARCHAR(128) NOT NULL,
  is_saved BOOLEAN NOT NULL DEFAULT FALSE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_uid, resource_id)
);

CREATE INDEX IF NOT EXISTS idx_user_resource_states_user ON user_resource_states(user_uid);

-- 6. AI-Generated Career Roadmaps & Task/Topic Completion Progress
CREATE TABLE IF NOT EXISTS roadmaps (
  id VARCHAR(128) PRIMARY KEY,
  user_uid VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  target_role VARCHAR(100) NOT NULL,
  experience_level VARCHAR(20) NOT NULL CHECK (experience_level IN ('Beginner', 'Intermediate', 'Advanced')),
  study_hours_per_week INTEGER NOT NULL DEFAULT 10 CHECK (study_hours_per_week BETWEEN 1 AND 80),
  summary TEXT NOT NULL DEFAULT '',
  total_duration_weeks INTEGER NOT NULL DEFAULT 6 CHECK (total_duration_weeks BETWEEN 1 AND 52),
  required_technical_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  required_soft_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  ordered_topics JSONB NOT NULL DEFAULT '[]'::jsonb,
  weekly_plan JSONB NOT NULL DEFAULT '[]'::jsonb,
  monthly_milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  mini_projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  major_projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  capstone_projects JSONB NOT NULL DEFAULT '[]'::jsonb,
  free_resources JSONB NOT NULL DEFAULT '[]'::jsonb,
  interview_prep JSONB NOT NULL DEFAULT '[]'::jsonb,
  completed_task_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_roadmaps_user ON roadmaps(user_uid, created_at DESC);

-- 7. Daily Study Tasks Linked to Roadmaps
CREATE TABLE IF NOT EXISTS daily_tasks (
  id VARCHAR(128) PRIMARY KEY,
  user_uid VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  roadmap_id VARCHAR(128) NOT NULL REFERENCES roadmaps(id) ON DELETE CASCADE,
  task_date CHAR(10) NOT NULL CHECK (task_date ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  title VARCHAR(180) NOT NULL,
  category VARCHAR(40) NOT NULL CHECK (
    category IN ('Topic Study', 'Coding Practice', 'Project Build', 'Interview Prep')
  ),
  estimated_minutes INTEGER NOT NULL DEFAULT 30 CHECK (estimated_minutes BETWEEN 5 AND 480),
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  source_task_id VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_daily_tasks_user_date ON daily_tasks(user_uid, task_date DESC);

-- 8. NLP Skill Gap Assessments
CREATE TABLE IF NOT EXISTS skill_assessments (
  id VARCHAR(128) PRIMARY KEY,
  user_uid VARCHAR(128) NOT NULL REFERENCES users(uid) ON DELETE CASCADE,
  target_role VARCHAR(100) NOT NULL,
  match_score INTEGER NOT NULL CHECK (match_score BETWEEN 0 AND 100),
  career_readiness_score INTEGER NOT NULL CHECK (career_readiness_score BETWEEN 0 AND 100),
  score_components JSONB NOT NULL DEFAULT '[]'::jsonb,
  score_formula_explanation TEXT NOT NULL DEFAULT '',
  jd_source VARCHAR(200) NOT NULL DEFAULT '',
  matched_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  weak_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  extracted_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
  jd_keywords JSONB NOT NULL DEFAULT '[]'::jsonb,
  breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  current_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  skill_comparisons JSONB NOT NULL DEFAULT '[]'::jsonb,
  prioritized_recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_skill_assessments_user ON skill_assessments(user_uid, created_at DESC);

-- 9. Trusted Placement Coordinator Access Grants
CREATE TABLE IF NOT EXISTS coordinator_grants (
  uid VARCHAR(128) PRIMARY KEY REFERENCES users(uid) ON DELETE CASCADE,
  email VARCHAR(160) NOT NULL,
  name VARCHAR(120) NOT NULL,
  approved_by VARCHAR(128) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
