import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  GraduationCap,
  ShieldCheck,
  UserPlus,
  Mail,
  Lock,
  User,
  BookOpen,
  Eye,
  EyeOff,
  ArrowRight,
  AlertCircle,
  KeyRound,
  Info,
} from 'lucide-react';
import { AuthUser, AuthSetupStatus } from '../types';
import { apiFetch } from '../utils/api';

export type AuthPageMode = 'student-login' | 'student-register' | 'admin-login';

interface AuthPagesProps {
  mode: AuthPageMode;
  onChangeMode: (mode: AuthPageMode) => void;
  onAuthSuccess: (token: string, user: AuthUser) => void;
}

export const AuthPages: React.FC<AuthPagesProps> = ({
  mode,
  onChangeMode,
  onAuthSuccess,
}) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [course, setCourse] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [setupStatus, setSetupStatus] = useState<AuthSetupStatus | null>(null);
  const [checkingSetup, setCheckingSetup] = useState(false);

  // Clear form feedback when switching between login/register/admin pages
  useEffect(() => {
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  }, [mode]);

  // Check whether an admin account already exists when viewing Admin Login
  useEffect(() => {
    if (mode !== 'admin-login') return;
    let cancelled = false;
    const checkStatus = async () => {
      setCheckingSetup(true);
      try {
        const res = await apiFetch('/api/auth/setup-status');
        if (!res.ok) return;
        const data: AuthSetupStatus = await res.json();
        if (!cancelled) {
          setSetupStatus(data);
        }
      } catch {
        // Leave setupStatus null; server will still enforce rules on submit
      } finally {
        if (!cancelled) setCheckingSetup(false);
      }
    };
    checkStatus();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const isFirstRunAdminSetup = mode === 'admin-login' && setupStatus?.adminSetupRequired === true;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'student-register') {
      if (name.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    if (isFirstRunAdminSetup) {
      if (password.length < 8) {
        setError('Admin password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      let endpoint = '/api/auth/student-login';
      let payload: Record<string, string> = { email: email.trim(), password };

      if (mode === 'student-register') {
        endpoint = '/api/auth/register';
        payload = {
          name: name.trim(),
          email: email.trim(),
          password,
          course: course.trim(),
        };
      } else if (mode === 'admin-login') {
        if (isFirstRunAdminSetup) {
          endpoint = '/api/auth/admin-setup';
          payload = {
            name: name.trim() || 'Campus Admin',
            email: email.trim(),
            password,
          };
        } else {
          endpoint = '/api/auth/admin-login';
          payload = { email: email.trim(), password };
        }
      }

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      let data: any = {};
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        try {
          data = await res.json();
        } catch {
          // non-JSON fallback
        }
      }

      if (!res.ok || !data.token || !data.user) {
        if (res.status === 404 && !data.error) {
          setError(
            'Authentication API not found (404). Make sure the backend server is deployed and reachable via /api or VITE_API_URL.'
          );
          return;
        }
        setError(data.error || `Authentication failed (${res.status}).`);
        return;
      }

      onAuthSuccess(data.token, data.user);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPageHeader = () => {
    if (mode === 'student-register') {
      return {
        badge: 'Student Registration',
        badgeClass: 'border-[#FBCFE8]/30 bg-[#F472B6]/15 text-pink-200',
        title: 'Create Student Account',
        subtitle: 'Register to access CampusGenie chat, your personalized study planner, and live campus events.',
        icon: UserPlus,
        iconWrap: 'from-[#FF6B6B] to-[#F472B6] shadow-[#F472B6]/25',
        buttonClass: 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] text-[#171114] shadow-[#F472B6]/25',
        buttonLabel: 'Create Student Account',
      };
    }
    if (mode === 'admin-login') {
      return {
        badge: isFirstRunAdminSetup ? 'First-Run Admin Setup' : 'Admin Portal',
        badgeClass: 'border-[#FF6B6B]/40 bg-[#FF6B6B]/15 text-[#FFB4B4]',
        title: isFirstRunAdminSetup ? 'Set Up Campus Admin' : 'Admin Sign In',
        subtitle: isFirstRunAdminSetup
          ? 'No admin account exists yet. Create the single administrator account to manage documents, events, and students.'
          : 'Sign in with administrator credentials to manage college documents, events, students, and database inspection.',
        icon: ShieldCheck,
        iconWrap: 'from-[#FF6B6B] to-[#F472B6] shadow-[#F472B6]/25',
        buttonClass: 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] text-[#171114] shadow-[#F472B6]/25',
        buttonLabel: isFirstRunAdminSetup ? 'Create Admin Account' : 'Sign In as Admin',
      };
    }
    return {
      badge: 'Student Portal',
      badgeClass: 'border-[#FBCFE8]/30 bg-[#F472B6]/15 text-pink-200',
      title: 'Student Sign In',
      subtitle: 'Sign in to continue your private campus assistant chats, weekly study plans, and campus schedule.',
      icon: GraduationCap,
      iconWrap: 'from-[#FF6B6B] to-[#F472B6] shadow-[#F472B6]/25',
      buttonClass: 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] hover:from-[#FF8080] hover:to-[#F9A8D4] text-[#171114] shadow-[#F472B6]/25',
      buttonLabel: 'Sign In as Student',
    };
  };

  const header = renderPageHeader();
  const HeaderIcon = header.icon;

  return (
    <div className="min-h-screen w-screen overflow-y-auto bg-[#171114] text-slate-100 flex flex-col">
      {/* Subtle coral & pink ambient glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-36 left-1/4 -translate-x-1/2 h-[460px] w-[620px] rounded-full bg-[#FF6B6B]/12 blur-[120px]" />
        <div className="absolute bottom-0 right-10 h-[380px] w-[420px] rounded-full bg-[#F472B6]/12 blur-[120px]" />
      </div>

      {/* Top Navigation Bar */}
      <header className="relative z-10 border-b border-[#FBCFE8]/20 bg-[#171114]/85 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-[#FF6B6B] to-[#F472B6] shadow-md shadow-[#F472B6]/25">
              <Sparkles className="h-5 w-5 text-[#171114]" />
            </div>
            <div className="leading-tight">
              <div className="font-bold text-base text-white tracking-tight flex items-center gap-1.5">
                CampusGenie
                <span className="text-[10px] font-semibold bg-[#F472B6]/15 text-pink-200 px-1.5 py-0.5 rounded border border-[#FBCFE8]/25">
                  AI
                </span>
              </div>
              <div className="text-[11px] text-slate-300">Your University Companion</div>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 rounded-xl bg-[#21181C]/90 backdrop-blur-md p-1 border border-[#FBCFE8]/20">
            <button
              type="button"
              onClick={() => onChangeMode('student-login')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                mode === 'student-login'
                  ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Student Login
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('student-register')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                mode === 'student-register'
                  ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('admin-login')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                mode === 'admin-login'
                  ? 'bg-gradient-to-r from-[#FF6B6B] to-[#F472B6] text-[#171114] shadow-md shadow-[#F472B6]/20'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Admin Login
            </button>
          </nav>
        </div>
      </header>

      {/* Main Centered Auth Card */}
      <main className="relative z-10 flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-5">
          <div className="rounded-2xl border border-[#FBCFE8]/25 bg-[#21181C]/90 backdrop-blur-2xl p-7 shadow-2xl shadow-black/40 space-y-6">
            {/* Heading */}
            <div className="text-center space-y-3">
              <div className="flex justify-center">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr ${header.iconWrap} shadow-lg`}
                >
                  <HeaderIcon className="h-6 w-6 text-[#171114]" />
                </div>
              </div>
              <div className="flex justify-center">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${header.badgeClass}`}
                >
                  {header.badge}
                </span>
              </div>
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight">{header.title}</h1>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">{header.subtitle}</p>
              </div>
            </div>

            {/* First-run Admin Setup notice */}
            {mode === 'admin-login' && isFirstRunAdminSetup && (
              <div className="rounded-xl border border-[#FF6B6B]/40 bg-[#FF6B6B]/12 p-3 text-xs text-[#FFB4B4] flex items-start gap-2.5">
                <KeyRound className="h-4 w-4 text-[#FF6B6B] shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  For permanent configuration across restarts, set{' '}
                  <code className="font-mono text-pink-200 bg-[#171114]/80 px-1 rounded">ADMIN_EMAIL</code>,{' '}
                  <code className="font-mono text-pink-200 bg-[#171114]/80 px-1 rounded">ADMIN_PASSWORD</code>, and{' '}
                  <code className="font-mono text-pink-200 bg-[#171114]/80 px-1 rounded">JWT_SECRET</code> in{' '}
                  <strong className="text-white">Settings &gt; Secrets</strong>.
                </div>
              </div>
            )}

            {/* Admin Login Info Note when configured */}
            {mode === 'admin-login' && setupStatus?.adminConfigured && !checkingSetup && (
              <div className="rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/70 p-3 text-xs text-slate-200 flex items-start gap-2.5">
                <Info className="h-4 w-4 text-pink-300 shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  Administrator access is restricted to the single configured admin account.
                </span>
              </div>
            )}

            {/* Error Banner */}
            {error && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
              >
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {(mode === 'student-register' || isFirstRunAdminSetup) && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300" htmlFor="auth-name">
                    {isFirstRunAdminSetup ? 'Admin Name' : 'Full Name'}
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                      id="auth-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={isFirstRunAdminSetup ? 'Campus Admin' : 'Enter your full name'}
                      required={mode === 'student-register'}
                      autoComplete="name"
                      className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300" htmlFor="auth-email">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={mode === 'admin-login' ? 'admin@campus.edu' : 'you@campus.edu'}
                    required
                    autoComplete="email"
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none transition-colors"
                  />
                </div>
              </div>

              {mode === 'student-register' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300" htmlFor="auth-course">
                    Course / Program <span className="text-slate-500 font-normal">(optional)</span>
                  </label>
                  <div className="relative">
                    <BookOpen className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                      id="auth-course"
                      type="text"
                      value={course}
                      onChange={(e) => setCourse(e.target.value)}
                      placeholder="e.g. B.Tech CSE Semester 4"
                      className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 pl-9 pr-3.5 py-2.5 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none transition-colors"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300" htmlFor="auth-password">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      isFirstRunAdminSetup
                        ? 'At least 8 characters'
                        : mode === 'student-register'
                        ? 'At least 6 characters'
                        : 'Enter your password'
                    }
                    required
                    autoComplete={
                      mode === 'student-register' || isFirstRunAdminSetup
                        ? 'new-password'
                        : 'current-password'
                    }
                    className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 pl-9 pr-10 py-2.5 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2 p-0.5 text-slate-500 hover:text-slate-300 transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {(mode === 'student-register' || isFirstRunAdminSetup) && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-300" htmlFor="auth-confirm-password">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                      id="auth-confirm-password"
                      type={showConfirmPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      required
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-[#FBCFE8]/25 bg-[#171114]/80 pl-9 pr-10 py-2.5 text-xs text-white placeholder-slate-400 focus:border-[#F472B6] focus:outline-none transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-2.5 top-2 p-0.5 text-slate-500 hover:text-slate-300 transition-colors"
                      aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    >
                      {showConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || (mode === 'admin-login' && checkingSetup)}
                className={`w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold shadow-lg transition-all active:scale-[0.99] disabled:opacity-60 ${header.buttonClass}`}
              >
                <span>
                  {submitting
                    ? mode === 'student-register'
                      ? 'Creating account...'
                      : isFirstRunAdminSetup
                      ? 'Setting up admin...'
                      : 'Signing in...'
                    : header.buttonLabel}
                </span>
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            {/* Footer Page Switch Links */}
            <div className="pt-4 border-t border-[#FBCFE8]/20 space-y-2 text-center text-xs text-slate-300">
              {mode === 'student-login' && (
                <>
                  <div>
                    New student?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('student-register')}
                      className="font-semibold text-[#FF8585] hover:text-[#FFB4B4] transition-colors"
                    >
                      Register a student account
                    </button>
                  </div>
                  <div>
                    Managing the campus?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('admin-login')}
                      className="font-semibold text-pink-300 hover:text-pink-200 transition-colors"
                    >
                      Go to Admin Login
                    </button>
                  </div>
                </>
              )}

              {mode === 'student-register' && (
                <>
                  <div>
                    Already have a student account?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('student-login')}
                      className="font-semibold text-pink-300 hover:text-pink-200 transition-colors"
                    >
                      Sign in here
                    </button>
                  </div>
                  <div>
                    Registration creates student accounts only.{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('admin-login')}
                      className="font-semibold text-[#FF8585] hover:text-[#FFB4B4] transition-colors"
                    >
                      Admin Login
                    </button>
                  </div>
                </>
              )}

              {mode === 'admin-login' && (
                <>
                  <div>
                    Are you a student?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('student-login')}
                      className="font-semibold text-pink-300 hover:text-pink-200 transition-colors"
                    >
                      Student Login
                    </button>
                  </div>
                  <div>
                    Need a student account?{' '}
                    <button
                      type="button"
                      onClick={() => onChangeMode('student-register')}
                      className="font-semibold text-[#FF8585] hover:text-[#FFB4B4] transition-colors"
                    >
                      Student Register
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
