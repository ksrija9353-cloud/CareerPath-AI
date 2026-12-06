import { Menu, Sparkles } from 'lucide-react';
import type { NavTabId } from './Sidebar.tsx';

interface TopBarProps {
  activeTab: NavTabId;
  targetRole: string;
  onOpenMobileMenu: () => void;
  onOpenRoadmapGenerator: () => void;
}

const TAB_TITLES: Record<NavTabId, { section: string; title: string }> = {
  overview: { section: 'Student Workspace', title: 'Readiness Overview' },
  explorer: { section: 'Student Workspace', title: 'Career Explorer' },
  'skill-gap': { section: 'Student Workspace', title: 'Skill Gap Analyzer' },
  roadmap: { section: 'Student Workspace', title: 'AI Roadmap Generator' },
  resources: { section: 'Student Workspace', title: 'Learning Resources' },
  progress: { section: 'Student Workspace', title: 'Progress Tracker' },
  profile: { section: 'Student Workspace', title: 'Student Profile' },
  coordinator: { section: 'Placement Cell', title: 'Placement Coordinator Dashboard' },
};

export function TopBar({
  activeTab,
  targetRole,
  onOpenMobileMenu,
  onOpenRoadmapGenerator,
}: TopBarProps) {
  const meta = TAB_TITLES[activeTab];

  return (
    <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0 truncate">
          <span className="hidden sm:inline text-slate-400 whitespace-nowrap">{meta.section}</span>
          <span className="hidden sm:inline text-slate-300" aria-hidden="true">/</span>
          <h1 className="font-display font-semibold text-slate-900 truncate">{meta.title}</h1>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <span className="hidden md:inline text-xs text-slate-500 whitespace-nowrap">
          Target: <span className="font-medium text-slate-800">{targetRole || 'Not selected'}</span>
        </span>
        <button
          type="button"
          onClick={onOpenRoadmapGenerator}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
        >
          <Sparkles className="w-3.5 h-3.5" />
          Generate Roadmap
        </button>
      </div>
    </header>
  );
}
