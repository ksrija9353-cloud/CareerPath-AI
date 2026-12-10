import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Compass,
  Menu,
  Map,
  Target,
  X,
} from 'lucide-react';
import { CAREER_ROLES } from '../data/careerCatalog.ts';

interface LandingHomePageProps {
  isAuthenticated: boolean;
  onNavigateLogin: () => void;
  onNavigateGetStarted: (preferredRole?: string) => void;
  onNavigateWorkspace: (targetTab?: 'overview' | 'roadmap' | 'explorer') => void;
}

export function LandingHomePage({
  isAuthenticated,
  onNavigateLogin,
  onNavigateGetStarted,
  onNavigateWorkspace,
}: LandingHomePageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState(CAREER_ROLES[0].id);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [aboutImgFailed, setAboutImgFailed] = useState(false);

  const selectedRole =
    CAREER_ROLES.find((r) => r.id === selectedRoleId) ?? CAREER_ROLES[0];

  const handleGenerateClick = (preferredRole?: string) => {
    if (isAuthenticated) {
      onNavigateWorkspace('roadmap');
    } else {
      onNavigateGetStarted(preferredRole);
    }
  };

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div id="home" className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('home');
            }}
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              CareerPath AI
            </span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#home"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('home');
              }}
              className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </a>
            <a
              href="#explore-careers"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('explore-careers');
              }}
              className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Explore Careers
            </a>
            <a
              href="#features"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('features');
              }}
              className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#about-us"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('about-us');
              }}
              className="hover:text-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              About Us
            </a>
          </nav>

          <div className="hidden md:flex items-center gap-4 shrink-0">
            {isAuthenticated ? (
              <>
                <button
                  type="button"
                  onClick={() => onNavigateWorkspace('overview')}
                  className="text-sm font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 px-2 py-1"
                >
                  Login / Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateWorkspace('roadmap')}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Get Started
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onNavigateLogin}
                  className="text-sm font-medium text-slate-700 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 px-2 py-1"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateGetStarted()}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Get Started
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation menu"
            className="md:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <div className="flex flex-col space-y-2 text-sm font-medium text-slate-700">
              <button
                type="button"
                onClick={() => scrollToSection('home')}
                className="text-left py-2 hover:text-blue-700"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('explore-careers')}
                className="text-left py-2 hover:text-blue-700"
              >
                Explore Careers
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('features')}
                className="text-left py-2 hover:text-blue-700"
              >
                Features
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('about-us')}
                className="text-left py-2 hover:text-blue-700"
              >
                About Us
              </button>
            </div>
            <div className="pt-3 border-t border-slate-200 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (isAuthenticated) {
                    onNavigateWorkspace('overview');
                  } else {
                    onNavigateLogin();
                  }
                }}
                className="flex-1 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                {isAuthenticated ? 'Dashboard' : 'Login'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleGenerateClick();
                }}
                className="flex-1 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg"
              >
                Get Started
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="bg-gradient-to-b from-slate-50 via-white to-violet-50/30 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <p className="text-xs font-semibold text-violet-700 tracking-wide mb-3">
                  For College Students &amp; Placement Coordinators
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold tracking-tight text-slate-900 leading-[1.08] [text-wrap:balance]">
                  Your Career. Your Roadmap. Your Future.
                </h1>
                <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  Understand real industry expectations, detect missing technical skills with NLP keyword matching, and generate a personalized weekly learning roadmap tailored to your target placement role and study schedule.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleGenerateClick()}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
                  >
                    Generate My Roadmap
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('explore-careers')}
                    className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                  >
                    Explore 7 Tech Roles
                  </button>
                </div>

                <div className="mt-10 pt-6 border-t border-slate-200 grid grid-cols-3 gap-6">
                  <div>
                    <div className="font-mono text-2xl font-bold text-blue-700 tabular-nums">7</div>
                    <div className="text-xs text-slate-500 mt-0.5">Core tech career tracks</div>
                  </div>
                  <div>
                    <div className="font-mono text-2xl font-bold text-violet-700 tabular-nums">NLP</div>
                    <div className="text-xs text-slate-500 mt-0.5">Weighted skill gap engine</div>
                  </div>
                  <div>
                    <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">100%</div>
                    <div className="text-xs text-slate-500 mt-0.5">Schedule-tailored plans</div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 flex flex-col">
                <div className="flex-1 rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
                  <div className="relative flex-1 min-h-[260px] bg-slate-100">
                    {!bannerImgFailed ? (
                      <img
                        src="/src/assets/images/career_roadmap_banner_1796571178421.jpg"
                        alt="Architectural illustration of ascending career milestones in blue, white, and light purple"
                        referrerPolicy="no-referrer"
                        onError={() => setBannerImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-blue-50 via-white to-violet-100" />
                    )}
                  </div>
                  <div className="p-5 sm:p-6 border-t border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <div className="text-xs text-slate-500">Target Track</div>
                      <div className="text-sm font-semibold text-slate-900 mt-0.5">
                        Full Stack Developer
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Skill Match</div>
                      <div className="font-mono text-sm font-semibold text-blue-700 mt-0.5 tabular-nums">
                        78% Ready
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">Weekly Pace</div>
                      <div className="font-mono text-sm font-semibold text-violet-700 mt-0.5 tabular-nums">
                        12 hrs / week
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Features Section */}
        <section id="features" className="py-16 lg:py-20 bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl mb-12">
              <p className="text-xs font-semibold text-blue-700 mb-2">Platform Capabilities</p>
              <h2 className="font-display text-3xl font-bold text-slate-900 tracking-tight [text-wrap:balance]">
                Four connected modules built to take students from classroom theory to placement offers.
              </h2>
            </div>

            {/* Asymmetric Bento Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* 01. AI Career Roadmaps (Span 7) */}
              <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      01. AI Career Roadmaps
                    </span>
                    <Map className="w-5 h-5 text-blue-600" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900 mb-2">
                    Personalized Weekly &amp; Monthly Learning Plans
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                    Select your target role and enter your current skills, experience level, and weekly study hours. Gemini AI builds a structured week-by-week timeline with concrete topics, practical exercises, monthly checkpoints, and capstone projects.
                  </p>
                </div>

                <div className="mt-6 pt-5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                    <div className="font-mono text-blue-700 font-semibold">Week 1–2</div>
                    <div className="font-medium text-slate-900 mt-1">Core Foundations</div>
                    <div className="text-slate-500 mt-0.5">Syntax, DSA &amp; SQL setup</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                    <div className="font-mono text-violet-700 font-semibold">Week 3–5</div>
                    <div className="font-medium text-slate-900 mt-1">Applied Systems</div>
                    <div className="text-slate-500 mt-0.5">APIs, testing &amp; labs</div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-3.5">
                    <div className="font-mono text-slate-900 font-semibold">Week 6+</div>
                    <div className="font-medium text-slate-900 mt-1">Capstone &amp; Prep</div>
                    <div className="text-slate-500 mt-0.5">Portfolio &amp; mock rounds</div>
                  </div>
                </div>
              </div>

              {/* 02. Skill Gap Analysis (Span 5) */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span className="font-mono text-xs font-semibold text-violet-700">
                      02. Skill Gap Analysis
                    </span>
                    <Target className="w-5 h-5 text-violet-600" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900 mb-2">
                    NLP &amp; Keyword Skill Diagnostics
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Compares your programming languages, tools, coursework, and project descriptions against industry-weighted role requirements to surface strong matches, partial skills, and missing gaps.
                  </p>
                </div>

                <div className="mt-6 space-y-3 pt-5 border-t border-slate-100">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">Core Technical</span>
                      <span className="font-mono text-blue-700 tabular-nums">85%</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full w-[85%]" />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium text-slate-700">Tools &amp; Frameworks</span>
                      <span className="font-mono text-violet-700 tabular-nums">60%</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-violet-600 rounded-full w-[60%]" />
                    </div>
                  </div>
                </div>
              </div>

              {/* 03. Learning Recommendations (Span 5) */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span className="font-mono text-xs font-semibold text-blue-700">
                      03. Learning Recommendations
                    </span>
                    <BookOpen className="w-5 h-5 text-blue-600" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900 mb-2">
                    Curated Courses, Tutorials &amp; Practice
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    A weighted recommendation engine ranks free university courses, YouTube walkthroughs, official documentation, coding practice platforms, and hands-on project briefs that directly close your skill gaps.
                  </p>
                </div>

                <ul className="mt-6 pt-5 border-t border-slate-100 space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Matched directly to missing &amp; weak competencies</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>Includes deliverable-driven portfolio project ideas</span>
                  </li>
                </ul>
              </div>

              {/* 04. Placement Readiness (Span 7) */}
              <div className="lg:col-span-7 bg-violet-50/45 border border-violet-200/80 rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-3 mb-4">
                    <span className="font-mono text-xs font-semibold text-violet-700">
                      04. Placement Readiness
                    </span>
                    <BarChart3 className="w-5 h-5 text-violet-600" />
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900 mb-2">
                    Student Progress Tracking &amp; Placement Cell Analytics
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-xl">
                    Students check off weekly tasks and watch their completion percentage and composite readiness index grow. Placement Coordinators monitor cohort readiness, role preferences, and common skill gaps across departments in real time.
                  </p>
                </div>

                <div className="mt-6 pt-5 border-t border-violet-200/70 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-6 text-xs">
                    <div>
                      <span className="text-slate-500">Student View: </span>
                      <span className="font-semibold text-slate-900">Task &amp; Hour Tracker</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Coordinator View: </span>
                      <span className="font-semibold text-slate-900">Cohort Directory &amp; Gaps</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateClick()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 hover:text-violet-800 whitespace-nowrap"
                  >
                    Start Tracking Readiness
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Explore Careers Section */}
        <section id="explore-careers" className="py-16 lg:py-20 bg-slate-50 border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-blue-700 mb-2">Explore Careers</p>
                <h2 className="font-display text-3xl font-bold text-slate-900 tracking-tight">
                  Seven industry-aligned career tracks
                </h2>
                <p className="text-sm text-slate-600 mt-2">
                  Select any role below to inspect required technical skills, hiring expectations, and recommended projects.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleGenerateClick(selectedRole.title)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap self-start md:self-auto"
              >
                <Briefcase className="w-3.5 h-3.5" />
                Generate {selectedRole.title} Roadmap
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                {CAREER_ROLES.map((role) => {
                  const active = role.id === selectedRole.id;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => setSelectedRoleId(role.id)}
                      className={`text-left px-4 py-3.5 rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                        active
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white text-slate-900 border-slate-200 hover:border-blue-300'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-display font-semibold text-sm truncate">
                          {role.title}
                        </div>
                        <div
                          className={`text-xs mt-0.5 truncate ${
                            active ? 'text-blue-100' : 'text-slate-500'
                          }`}
                        >
                          {role.category} · {role.salaryRange}
                        </div>
                      </div>
                      <ArrowRight
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-white' : 'text-slate-400'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
                <div>
                  <div className="text-xs font-medium text-violet-700 mb-1">
                    {selectedRole.category} · Demand: {selectedRole.demandLevel} · {selectedRole.salaryRange}
                  </div>
                  <h3 className="font-display text-2xl font-bold text-slate-900">
                    {selectedRole.title}
                  </h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    {selectedRole.description}
                  </p>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-900 mb-3">
                    Key Industry Skills Required
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {selectedRole.requiredSkills.map((skill) => (
                      <div
                        key={skill.name}
                        className="px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                      >
                        <span className="text-xs font-medium text-slate-800 truncate">
                          {skill.name}
                        </span>
                        <span className="font-mono text-xs text-blue-700 tabular-nums shrink-0">
                          {skill.weight}/10
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold text-slate-900">Sample Project: </span>
                    {selectedRole.practicalProjects[0]?.title}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateClick(selectedRole.title)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-200 rounded-lg hover:bg-violet-100 whitespace-nowrap shrink-0"
                  >
                    Build Plan for This Role
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* About Us Section */}
        <section id="about-us" className="py-16 lg:py-20 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-slate-200 min-h-[260px] bg-slate-100">
                {!aboutImgFailed ? (
                  <img
                    src="/src/assets/images/auth_hero_campus_1796571178680.jpg"
                    alt="University engineering students preparing for technical campus placements"
                    referrerPolicy="no-referrer"
                    onError={() => setAboutImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-blue-50 to-violet-100" />
                )}
              </div>

              <div className="lg:col-span-7 flex flex-col justify-center">
                <p className="text-xs font-semibold text-violet-700 mb-2">About Us</p>
                <h2 className="font-display text-3xl font-bold text-slate-900 tracking-tight [text-wrap:balance]">
                  Built to close the gap between university coursework and campus hiring.
                </h2>
                <p className="text-sm sm:text-base text-slate-600 mt-4 leading-relaxed">
                  Many college students study core computer science subjects without knowing which exact frameworks, system concepts, or portfolio projects recruiters expect for specific roles. CareerPath AI brings clarity to every semester by pairing structured industry skill benchmarks with generative AI planning.
                </p>
                <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
                  For Placement Coordinators, the platform replaces fragmented spreadsheets with live visibility into student career targets, common technical skill gaps across batches, and measurable roadmap progress before placement drives begin.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleGenerateClick()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
                  >
                    Generate My Roadmap
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {!isAuthenticated && (
                    <button
                      type="button"
                      onClick={onNavigateLogin}
                      className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
                    >
                      Sign In to Existing Account
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-slate-50 border-t border-slate-200 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-display font-semibold text-slate-800">
            <Compass className="w-4 h-4 text-blue-600" />
            <span>CareerPath AI</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => scrollToSection('home')} className="hover:text-slate-900">
              Home
            </button>
            <button type="button" onClick={() => scrollToSection('explore-careers')} className="hover:text-slate-900">
              Explore Careers
            </button>
            <button type="button" onClick={() => scrollToSection('features')} className="hover:text-slate-900">
              Features
            </button>
            <button type="button" onClick={() => scrollToSection('about-us')} className="hover:text-slate-900">
              About Us
            </button>
            <button type="button" onClick={onNavigateLogin} className="hover:text-slate-900">
              Login
            </button>
          </div>
          <div>Career Roadmap &amp; Placement Readiness Platform</div>
        </div>
      </footer>
    </div>
  );
}
