import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export function formatShortTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function Panel({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-[#1F2330] bg-[#12141C] ${className}`}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1F2330] px-5 py-3.5">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-wide text-[#E8EAF2]">{title}</h2>
        {subtitle && (
          <p className="mt-0.5 text-xs text-[#7F879E]">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  demoNotice,
  actions,
}: {
  title: string;
  subtitle: string;
  demoNotice?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#1F2330] pb-5">
      <div className="min-w-0">
        <h1 className="text-[22px] sm:text-2xl font-semibold tracking-tight text-[#E8EAF2]">
          {title}
        </h1>
        <p className="mt-1 text-[13px] leading-relaxed text-[#A4ABBF] max-w-3xl text-pretty">
          {subtitle}
        </p>
        {demoNotice && (
          <p className="mt-2 text-xs text-[#D99B26] flex items-start sm:items-center gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <span>{demoNotice}</span>
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

export function StatusText({
  tone,
  label,
}: {
  tone: 'success' | 'warning' | 'danger' | 'info' | 'muted' | 'accent';
  label: string;
}) {
  const colorMap: Record<typeof tone, string> = {
    success: 'text-[#2EB872]',
    warning: 'text-[#D99B26]',
    danger: 'text-[#D9534F]',
    info: 'text-[#5A8BE0]',
    accent: 'text-[#A297F9]',
    muted: 'text-[#7F879E]',
  };
  return (
    <span className={`text-xs font-medium whitespace-nowrap ${colorMap[tone]}`}>
      {label}
    </span>
  );
}

export function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
  ariaLabel,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-2 rounded-md bg-[#7C6EF2] px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#8F82F7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C6EF2] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
  ariaLabel,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      className={`inline-flex items-center justify-center gap-2 rounded-md border border-[#2B3042] bg-[#171A24] px-3.5 py-2 text-xs font-medium text-[#E8EAF2] transition-colors duration-150 hover:border-[#3A4158] hover:bg-[#1E2230] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C6EF2] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <p className="text-sm font-medium text-[#E8EAF2]">{title}</p>
      <p className="mt-1.5 max-w-md text-xs text-[#7F879E]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ToastBanner({
  text,
  tone,
  onDismiss,
}: {
  text: string;
  tone: 'success' | 'info' | 'warning';
  onDismiss: () => void;
}) {
  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'warning' ? AlertCircle : Info;
  const accent =
    tone === 'success'
      ? 'text-[#2EB872]'
      : tone === 'warning'
        ? 'text-[#D99B26]'
        : 'text-[#5A8BE0]';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-lg border border-[#2B3042] bg-[#171A24] px-4 py-3 text-xs text-[#E8EAF2] shadow-lg"
    >
      <Icon className={`h-4 w-4 shrink-0 ${accent}`} aria-hidden="true" />
      <span>{text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="ml-1 rounded p-0.5 text-[#7F879E] hover:text-[#E8EAF2] cursor-pointer"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function PhantomMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="5"
        fill="#171A24"
        stroke="#7C6EF2"
        strokeWidth="1.5"
      />
      <path
        d="M8.5 16.5V7.5H13C14.6569 7.5 16 8.84315 16 10.5C16 12.1569 14.6569 13.5 13 13.5H8.5"
        stroke="#E8EAF2"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
