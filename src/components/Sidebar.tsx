import {
  BarChart3,
  BookOpen,
  Briefcase,
  CheckSquare,
  Compass,
  Home,
  LayoutDashboard,
  LogOut,
  Map,
  Target,
  UserCircle,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types/career.ts';

export type NavTabId =
  | 'overview'
  | 'explorer'
  | 'skill-gap'
  | 'roadmap'
  | 'resources'
  | 'progress'
  | 'profile'
  | 'coordinator';

interface SidebarProps {
  activeTab: NavTabId;
  onSelectTab: (tab: NavTabId) => void;
  profile: UserProfile;
  isCoordinatorAuthorized: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onBackToHome: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  profile,
  isCoordinatorAuthorized,
  mobileOpen,
  onCloseMobile,
  onBackToHome,
  onSignOut,
}: SidebarProps) {
  const studentItems: { id: NavTabId; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'explorer', label: 'Career Explorer', icon: Briefcase },
    { id: 'skill-gap', label: 'Skill Gap Analyzer', icon: Target },
    { id: 'roadmap', label: 'AI Roadmap', icon: Map },
    { id: 'resources', label: 'Learning Resources', icon: BookOpen },
    { id: 'progress', label: 'Progress Tracker', icon: CheckSquare },
    { id: 'profile', label: 'Student Profile', icon: UserCircle },
  ];

  const handleSelect = (id: NavTabId) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
            <Compass className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            CareerPath AI
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div>
          <p className="px-3 mb-2 text-xs font-medium text-slate-400">Student Workspace</p>
          <nav className="space-y-1">
            {studentItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-blue-600' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {(isCoordinatorAuthorized || profile.requestedRole === 'coordinator') && (
          <div>
            <p className="px-3 mb-2 text-xs font-medium text-slate-400">Placement Cell</p>
            <nav className="space-y-1">
              <button
                type="button"
                onClick={() => handleSelect('coordinator')}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  activeTab === 'coordinator'
                    ? 'bg-violet-50 text-violet-700'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <BarChart3
                  className={`w-4 h-4 shrink-0 ${
                    activeTab === 'coordinator' ? 'text-violet-600' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">Coordinator Analytics</span>
              </button>
            </nav>
          </div>
        )}
      </div>

      <div className="p-4 border-t border-slate-200 space-y-3 shrink-0">
        <div className="px-1">
          <div className="text-sm font-medium text-slate-900 truncate">{profile.name}</div>
          <div className="text-xs text-slate-500 truncate">
            {isCoordinatorAuthorized ? 'Placement Coordinator' : profile.branch}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onBackToHome();
            }}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            <Home className="w-3.5 h-3.5" />
            Home
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
