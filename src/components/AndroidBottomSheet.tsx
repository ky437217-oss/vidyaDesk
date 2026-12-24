import { ChevronRight, Lock, LogOut } from 'lucide-react';
import type { WorkspaceTab } from '../types/study';
import type { LucideIcon } from 'lucide-react';

export interface NavItemDef {
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  description: string;
  icon: LucideIcon;
}

interface AndroidBottomSheetProps {
  open: boolean;
  onClose: () => void;
  items: NavItemDef[];
  activeTab: WorkspaceTab;
  onSelect: (tab: WorkspaceTab) => void;
  userName: string;
  userEmail: string | null;
  onSignOut: () => void;
  contained?: boolean;
  pinLockEnabled?: boolean;
  onLockNow?: () => void;
}

export function AndroidBottomSheet({
  open,
  onClose,
  items,
  activeTab,
  onSelect,
  userName,
  userEmail,
  onSignOut,
  contained = false,
  pinLockEnabled = false,
  onLockNow,
}: AndroidBottomSheetProps) {
  if (!open) return null;

  return (
    <div
      className={`${contained ? 'absolute' : 'fixed'} inset-0 z-50 flex flex-col justify-end`}
      role="dialog"
      aria-modal="true"
      aria-label="All study tools"
    >
      {/* Scrim */}
      <button
        type="button"
        aria-label="Close menu"
        onClick={onClose}
        className="flex-1 bg-slate-900/45 backdrop-blur-[2px] cursor-pointer"
      />

      {/* Material 3 Modal Bottom Sheet */}
      <div className="android-sheet-enter bg-[#f8fafc] rounded-t-3xl max-h-[82%] flex flex-col border-t border-slate-200 shadow-2xl overflow-hidden">
        <div className="pt-3 pb-2 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-300" />
        </div>

        <div className="px-5 pb-3 flex items-center justify-between border-b border-slate-200/80 shrink-0">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">All Study Tools</h2>
            <p className="text-xs text-slate-500 truncate max-w-[230px]">
              {userName}{userEmail ? ` · ${userEmail}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-full cursor-pointer"
          >
            Done
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2 divide-y divide-slate-200/60">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onClose();
                }}
                className={`w-full min-h-[60px] px-3 py-2.5 flex items-center gap-3.5 text-left rounded-2xl transition-colors cursor-pointer ${
                  active ? 'bg-blue-50' : 'active:bg-slate-200/60 hover:bg-white'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    active ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-700'
                  }`}
                >
                  <Icon className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm font-semibold truncate ${active ? 'text-blue-800' : 'text-slate-900'}`}>
                    {item.label}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{item.description}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            );
          })}
        </div>

        <div className="p-4 pb-safe border-t border-slate-200/80 bg-white shrink-0 flex items-center gap-2.5">
          {pinLockEnabled && onLockNow && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLockNow();
              }}
              className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 text-sm font-semibold text-white active:scale-[0.98] transition-transform cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              Lock App
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className={`${pinLockEnabled && onLockNow ? 'flex-1' : 'w-full'} min-h-[48px] inline-flex items-center justify-center gap-2 rounded-full border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50 active:scale-[0.98] transition-transform cursor-pointer`}
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
