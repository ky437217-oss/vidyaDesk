import { LayoutGrid } from 'lucide-react';
import type { WorkspaceTab } from '../types/study';
import type { NavItemDef } from './AndroidBottomSheet';

interface AndroidBottomNavProps {
  primaryItems: NavItemDef[];
  activeTab: WorkspaceTab;
  moreActive: boolean;
  onSelect: (tab: WorkspaceTab) => void;
  onOpenMore: () => void;
  contained?: boolean;
}

export function AndroidBottomNav({
  primaryItems,
  activeTab,
  moreActive,
  onSelect,
  onOpenMore,
  contained = false,
}: AndroidBottomNavProps) {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className={`${
        contained ? 'shrink-0 relative' : 'fixed bottom-0 inset-x-0 z-30 lg:hidden'
      } bg-[#f8fafc]/95 backdrop-blur-md border-t border-[#e4e7ec] pb-safe`}
    >
      <div className="grid grid-cols-5 h-16 px-1">
        {primaryItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className="flex flex-col items-center justify-center min-h-[48px] gap-1 cursor-pointer group"
            >
              <span
                className={`px-4 py-1 rounded-full transition-colors ${
                  active
                    ? 'bg-blue-100 text-blue-800'
                    : 'text-slate-600 group-active:bg-slate-200/70'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.25 : 1.75} />
              </span>
              <span
                className={`text-[11px] leading-none tracking-tight whitespace-nowrap ${
                  active ? 'font-semibold text-blue-800' : 'font-medium text-slate-600'
                }`}
              >
                {item.shortLabel}
              </span>
            </button>
          );
        })}

        {/* More tools trigger (Material 3 Bottom Sheet) */}
        <button
          type="button"
          onClick={onOpenMore}
          aria-haspopup="dialog"
          className="flex flex-col items-center justify-center min-h-[48px] gap-1 cursor-pointer group"
        >
          <span
            className={`px-4 py-1 rounded-full transition-colors ${
              moreActive
                ? 'bg-blue-100 text-blue-800'
                : 'text-slate-600 group-active:bg-slate-200/70'
            }`}
          >
            <LayoutGrid className="w-5 h-5" strokeWidth={moreActive ? 2.25 : 1.75} />
          </span>
          <span
            className={`text-[11px] leading-none tracking-tight whitespace-nowrap ${
              moreActive ? 'font-semibold text-blue-800' : 'font-medium text-slate-600'
            }`}
          >
            More
          </span>
        </button>
      </div>
      {contained && (
        <div className="pb-1.5 flex justify-center">
          <div className="w-28 h-1 rounded-full bg-slate-300" />
        </div>
      )}
    </nav>
  );
}
