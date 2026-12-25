import { Menu, MessageSquarePlus } from 'lucide-react';
import { getNavItem } from './navigation';
import type { NavId } from '../state/types';

interface TopBarProps {
  activeNav: NavId;
  onOpenMobileMenu: () => void;
  onQuickAssistant: () => void;
  cloudAiConfigured: boolean | null;
}

export function TopBar({
  activeNav,
  onOpenMobileMenu,
  onQuickAssistant,
  cloudAiConfigured,
}: TopBarProps) {
  const item = getNavItem(activeNav);

  return (
    <header className="flex h-14 items-center justify-between gap-4 border-b border-[#1F2330] bg-[#0D0E14] px-4 lg:px-8 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-md p-2 text-[#A4ABBF] hover:bg-[#171A24] hover:text-[#E8EAF2] lg:hidden cursor-pointer shrink-0"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-2 text-[13px] min-w-0">
          <span className="text-[#7F879E] whitespace-nowrap shrink-0 hidden sm:inline">
            {item.group}
          </span>
          <span className="text-[#4B5268] hidden sm:inline" aria-hidden="true">
            /
          </span>
          <span className="font-medium text-[#E8EAF2] truncate whitespace-nowrap">
            {item.label}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <span className="hidden md:inline text-xs text-[#7F879E] whitespace-nowrap">
          Cloud AI:{' '}
          <span
            className={
              cloudAiConfigured === true
                ? 'text-[#2EB872]'
                : cloudAiConfigured === false
                  ? 'text-[#D99B26]'
                  : 'text-[#A4ABBF]'
            }
          >
            {cloudAiConfigured === true
              ? 'Server configured'
              : cloudAiConfigured === false
                ? 'Not configured'
                : 'Checking'}
          </span>
        </span>
        {activeNav !== 'assistant' && (
          <button
            type="button"
            onClick={onQuickAssistant}
            className="inline-flex items-center gap-2 rounded-md border border-[#2B3042] bg-[#171A24] px-3 py-1.5 text-xs font-medium text-[#E8EAF2] transition-colors hover:border-[#7C6EF2]/60 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquarePlus className="h-3.5 w-3.5 text-[#9A8FF6]" aria-hidden="true" />
            <span>Ask Phantom</span>
          </button>
        )}
      </div>
    </header>
  );
}
