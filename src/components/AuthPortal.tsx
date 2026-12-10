import { useState, type FormEvent } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Compass,
  GraduationCap,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { ROLE_TITLES } from '../data/careerCatalog.ts';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import {
  loginPostgresApi,
  registerPostgresApi,
  setApiAuthToken,
  type DatabaseMode,
  type PostgresAuthResponse,
} from '../services/apiService.ts';
import type { ExperienceLevel, UserRole } from '../types/career.ts';

interface AuthPortalProps {
  databaseMode?: DatabaseMode;
  firebaseUser: User | null;
  needsOnboarding: boolean;
  needsVerification: boolean;
  initialMode?: 'login' | 'register';
  initialTargetRole?: string | null;
  onBackToHome?: () => void;
  onPostgresAuthenticated?: (data: PostgresAuthResponse) => Promise<void>;
  onCompleteOnboarding: (payload: {
    name: string;
    college: string;
    branch: string;
    year: string;
    requestedRole: UserRole;
    targetRole: string;
    experienceLevel: ExperienceLevel;
  }) => Promise<void>;
  onRefreshVerification: () => Promise<void>;
}

const BRANCH_OPTIONS = [
  'Computer Science & Engineering',
  'Information Technology',
  'Artificial Intelligence & Data Science',
  'Electronics & Communication',
  'Electrical Engineering',
  'Mechanical Engineering',
  'Other Engineering / Science',
];

const YEAR_OPTIONS = ['1st Year', '2nd Year', '3rd Year', '4th Year (Final)', 'Postgraduate'];

export function AuthPortal({
  databaseMode = 'firestore',
  firebaseUser,
  needsOnboarding,
  needsVerification,
  initialMode = 'login',
  initialTargetRole,
  onBackToHome,
  onPostgresAuthenticated,
  onCompleteOnboarding,
  onRefreshVerification,
}: AuthPortalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [selectedRole, setSelectedRole] = useState<UserRole>('student');
  const [name, setName] = useState(firebaseUser?.displayName ?? '');
  const [email, setEmail] = useState(firebaseUser?.email ?? '');
  const [password, setPassword] = useState('');
  const [college, setCollege] = useState('');
  const [branch, setBranch] = useState(BRANCH_OPTIONS[0]);
  const [year, setYear] = useState(YEAR_OPTIONS[2]);
  const [targetRole, setTargetRole] = useState(initialTargetRole || ROLE_TITLES[0]);
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('Beginner');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const handleGoogleAuth = async () => {
    setError(null);
    setInfoMessage(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setLoading(true);

    try {
      if (databaseMode === 'postgresql') {
        if (mode === 'login') {
          const authData = await loginPostgresApi(email.trim(), password);
          setApiAuthToken(authData.token);
          if (onPostgresAuthenticated) {
            await onPostgresAuthenticated(authData);
          }
        } else {
          if (!name.trim() || !college.trim()) {
            setError('Please enter your full name and college name.');
            setLoading(false);
            return;
          }
          const authData = await registerPostgresApi({
            name: name.trim(),
            email: email.trim(),
            password,
            college: college.trim(),
            branch,
            year,
            requestedRole: selectedRole,
            targetRole,
            experienceLevel,
          });
          setApiAuthToken(authData.token);
          if (onPostgresAuthenticated) {
            await onPostgresAuthenticated(authData);
          }
        }
        return;
      }

      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        if (!name.trim() || !college.trim()) {
          setError('Please enter your full name and college name.');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await updateProfile(cred.user, { displayName: name.trim() });
        await sendEmailVerification(cred.user, {
  url: window.location.origin,
  handleCodeInApp: false,
});
        setInfoMessage(
          'Account created! Please check your inbox and verify your email address, then click Refresh Status below.',
        );
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'Email/Password sign-in is not yet enabled in your Firebase project. You can sign in immediately with Google below, or enable Email/Password under Firebase Console → Authentication → Sign-in method.',
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Invalid email or password. Please check your credentials and try again.');
      } else if (code === 'auth/email-already-in-use') {
        setError('An account with this email already exists. Switch to Sign In instead.');
      } else if (code === 'auth/weak-password') {
        setError('Password must be at least 6 characters long.');
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleOnboardingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !college.trim()) {
      setError('Name and college are required to complete your profile.');
      return;
    }
    setLoading(true);
    try {
      await onCompleteOnboarding({
        name: name.trim(),
        college: college.trim(),
        branch,
        year,
        requestedRole: selectedRole,
        targetRole,
        experienceLevel,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setError(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setInfoMessage('Verification email sent. Check your inbox and click Refresh Status.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send verification email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row items-stretch">
      {/* Left Hero Panel */}
      <div className="lg:w-[48%] relative bg-slate-900 text-white flex flex-col justify-between overflow-hidden min-h-[280px] lg:min-h-screen">
        {!heroImgFailed ? (
          <img
            src="/src/assets/images/auth_hero_campus_1796571178680.jpg"
            alt="Students collaborating in a modern university engineering studio"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-blue-900 via-indigo-900 to-violet-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/55 to-blue-950/50" />

        <div className="relative z-10 p-8 lg:p-12 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center text-white">
              <Compass className="w-5 h-5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              CareerPath AI
            </span>
          </div>
          <span className="text-xs font-medium text-blue-200 tracking-wide">
            Placement Readiness Platform
          </span>
        </div>

        <div className="relative z-10 p-8 lg:p-12 max-w-xl">
          <p className="text-xs font-medium text-violet-200 mb-3 tracking-wide">
            For Students &amp; Placement Cells
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-bold leading-tight text-white mb-4 [text-wrap:balance]">
            Turn industry requirements into your weekly placement roadmap.
          </h1>
          <p className="text-sm lg:text-base text-slate-200 leading-relaxed mb-8">
            Benchmark your skills against seven high-demand tech roles, uncover missing competencies with NLP matching, and follow an AI-structured learning plan to placement readiness.
          </p>

          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/15">
            <div>
              <div className="font-mono text-xl font-semibold text-white tabular-nums">7 Roles</div>
              <div className="text-xs text-slate-300 mt-0.5">Industry benchmarks</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold text-white tabular-nums">NLP Match</div>
              <div className="text-xs text-slate-300 mt-0.5">Skill gap diagnostics</div>
            </div>
            <div>
              <div className="font-mono text-xl font-semibold text-white tabular-nums">AI Plans</div>
              <div className="text-xs text-slate-300 mt-0.5">Weekly &amp; monthly steps</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Auth / Onboarding Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white">
        <div className="w-full max-w-md">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-blue-700 transition-colors mb-6"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Homepage
            </button>
          )}
          {needsVerification && firebaseUser ? (
            <div>
              <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-5 border border-blue-100">
                <Mail className="w-5 h-5" />
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 mb-2">
                Verify your email address
              </h2>
              <p className="text-sm text-slate-600 mb-6 leading-relaxed">
                We sent a verification link to <span className="font-medium text-slate-900">{firebaseUser.email}</span>. Verify your email to activate your account and save roadmaps securely.
              </p>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {error}
                </div>
              )}
              {infoMessage && (
                <div className="mb-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-700">
                  {infoMessage}
                </div>
              )}

              <div className="space-y-3">
                <button
                  type="button"
                  disabled={loading}
                  onClick={onRefreshVerification}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
                >
                  <RefreshCw className="w-4 h-4" />
                  I&apos;ve Verified — Refresh Status
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendVerification}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
                >
                  Resend Verification Email
                </button>
                <button
                  type="button"
                  onClick={() => signOut(auth)}
                  className="w-full text-xs text-slate-500 hover:text-slate-800 py-2"
                >
                  Sign out and use another account
                </button>
              </div>
            </div>
          ) : needsOnboarding && firebaseUser ? (
            <div>
              <div className="mb-6">
                <p className="text-xs font-medium text-violet-700 mb-1">Step 2 of 2 · Profile Setup</p>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  Complete your academic profile
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  Signed in as <span className="font-medium text-slate-900">{firebaseUser.email}</span>
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <form onSubmit={handleOnboardingSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Account Role</label>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setSelectedRole('student')}
                      className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        selectedRole === 'student'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Student
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedRole('coordinator')}
                      className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        selectedRole === 'coordinator'
                          ? 'bg-white text-violet-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Placement Coordinator
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ananya Sharma"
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
                    placeholder="e.g. National Institute of Technology"
                    className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Branch / Department</label>
                    <select
                      value={branch}
                      onChange={(e) => setBranch(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    >
                      {BRANCH_OPTIONS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Academic Year</label>
                    <select
                      value={year}
                      onChange={(e) => setYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    >
                      {YEAR_OPTIONS.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedRole === 'student' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Target Job Role</label>
                      <select
                        value={targetRole}
                        onChange={(e) => setTargetRole(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                      >
                        {ROLE_TITLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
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
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
                >
                  {loading ? 'Saving Profile...' : 'Launch Workspace'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          ) : (
            <div>
              <div className="mb-6">
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  {mode === 'login' ? 'Sign in to CareerPath AI' : 'Create your account'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {mode === 'login'
                    ? 'Access your career roadmap, skill gap report, and progress tracker.'
                    : 'Register as a Student or Placement Coordinator to begin.'}
                </p>
              </div>

              {/* Role & Mode Tabs */}
              <div className="flex items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError(null);
                    }}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError(null);
                    }}
                    className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Register
                  </button>
                </div>
              </div>

              {databaseMode !== 'postgresql' && (
                <>
                  {/* Primary Google Sign-In */}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleGoogleAuth}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors mb-5 disabled:opacity-60"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    Continue with Google
                  </button>

                  <div className="relative flex items-center justify-center mb-5">
                    <div className="border-t border-slate-200 w-full" />
                    <span className="bg-white px-3 text-xs text-slate-400 shrink-0">
                      or with email &amp; password
                    </span>
                    <div className="border-t border-slate-200 w-full" />
                  </div>
                </>
              )}

              {error && (
                <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 leading-relaxed">
                  {error}
                </div>
              )}
              {infoMessage && (
                <div className="mb-4 p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-700 leading-relaxed flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMessage}</span>
                </div>
              )}

              <form onSubmit={handleEmailAuth} className="space-y-3.5">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Register As
                      </label>
                      <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setSelectedRole('student')}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            selectedRole === 'student'
                              ? 'bg-white text-blue-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <GraduationCap className="w-3.5 h-3.5" />
                          Student
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedRole('coordinator')}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            selectedRole === 'coordinator'
                              ? 'bg-white text-violet-700 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Coordinator
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Full name"
                          className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">College</label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          required
                          value={college}
                          onChange={(e) => setCollege(e.target.value)}
                          placeholder="College or university name"
                          className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
                        <select
                          value={branch}
                          onChange={(e) => setBranch(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        >
                          {BRANCH_OPTIONS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Year</label>
                        <select
                          value={year}
                          onChange={(e) => setYear(e.target.value)}
                          className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        >
                          {YEAR_OPTIONS.map((y) => (
                            <option key={y} value={y}>
                              {y}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {databaseMode === 'postgresql' && selectedRole === 'student' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Target Role
                          </label>
                          <select
                            value={targetRole}
                            onChange={(e) => setTargetRole(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                          >
                            {ROLE_TITLES.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            Experience
                          </label>
                          <select
                            value={experienceLevel}
                            onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                            className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                          >
                            <option value="Beginner">Beginner</option>
                            <option value="Intermediate">Intermediate</option>
                            <option value="Advanced">Advanced</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@college.edu"
                      className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 6 characters"
                      className="w-full pl-9 pr-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-60"
                >
                  {loading
                    ? 'Please wait...'
                    : mode === 'login'
                      ? 'Sign In'
                      : 'Create Account'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
