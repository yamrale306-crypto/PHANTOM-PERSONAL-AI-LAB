import { useEffect } from 'react';
import { X } from 'lucide-react';
import { NAV_GROUPS, NAV_ITEMS } from './navigation';
import { PhantomMark } from './ui';
import type { NavId } from '../state/types';

interface SidebarProps {
  activeNav: NavId;
  onSelect: (id: NavId) => void;
  pendingApprovals: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeNav,
  onSelect,
  pendingApprovals,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleSelect = (id: NavId) => {
    onSelect(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0D0E14] border-r border-[#1F2330]">
      <div className="flex h-14 items-center justify-between border-b border-[#1F2330] px-4 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('home')}
          aria-label="PHANTOM — Go to Home"
          className="flex items-center gap-2.5 text-left rounded cursor-pointer"
        >
          <PhantomMark />
          <span
            className="text-sm font-semibold tracking-[0.14em] text-[#E8EAF2] whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            PHANTOM
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="rounded p-1.5 text-[#7F879E] hover:bg-[#171A24] hover:text-[#E8EAF2] lg:hidden cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {NAV_GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((item) => item.group === group);
          return (
            <div key={group}>
              <p className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-[#7F879E]">
                {group}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  const showApprovalCount = item.id === 'home' && pendingApprovals > 0;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleSelect(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={
                          showApprovalCount
                            ? `${item.label} (${pendingApprovals} pending approvals)`
                            : item.label
                        }
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-[13px] transition-colors duration-150 cursor-pointer ${
                          isActive
                            ? 'bg-[#7C6EF2]/14 text-[#F2F3F8] font-medium'
                            : 'text-[#A4ABBF] hover:bg-[#171A24] hover:text-[#E8EAF2]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-[#A59BFA]' : 'text-[#7F879E]'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate whitespace-nowrap">
                            {item.label}
                          </span>
                        </span>
                        {showApprovalCount && (
                          <span
                            aria-hidden="true"
                            className="text-[11px] font-mono tabular-nums text-[#D99B26] shrink-0"
                          >
                            {pendingApprovals}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-[#1F2330] px-4 py-3 text-[11px] text-[#7F879E] shrink-0">
        <p className="text-[#A4ABBF] font-medium">Think. Plan. Execute. Verify.</p>
        <p className="mt-0.5">Fedora workstation · Browser preview</p>
      </div>
    </div>
  );

  return (
    <>
      <aside aria-label="Workspace sidebar" className="hidden lg:block lg:w-64 lg:shrink-0 h-full">
        {navContent}
      </aside>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-black/70"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside className="relative z-50 w-64 max-w-[82vw] h-full">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
