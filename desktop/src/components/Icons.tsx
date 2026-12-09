import React from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  CircuitBoard,
  Cpu,
  Fan,
  HardDrive,
  HelpCircle,
  MemoryStick,
  MonitorPlay,
  ShieldCheck,
  XCircle,
  Zap,
} from 'lucide-react';
import type { ComponentCategory, RuleSeverity } from '../types/domain';

export const ForgeWordmark: React.FC = () => (
  <div className="flex items-center gap-2.5 select-none">
    <svg
      width="24"
      height="24"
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
        fill="rgba(245, 165, 36, 0.08)"
        stroke="currentColor"
        strokeWidth="1.4"
        className="text-[var(--border-strong)]"
      />
      <path
        d="M7.25 16.75V7.25H16.5"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="square"
        className="text-[var(--text-primary)]"
      />
      <path
        d="M7.25 12H13.5"
        stroke="var(--accent)"
        strokeWidth="1.95"
        strokeLinecap="square"
      />
      <rect x="15.25" y="15.25" width="2.75" height="2.75" rx="0.5" fill="var(--accent)" />
    </svg>
    <span className="forge-display text-[17px] font-bold tracking-[0.24em] text-[var(--text-primary)]">
      FORGE
    </span>
  </div>
);

export const CategoryIcon: React.FC<{ category: ComponentCategory; className?: string }> = ({
  category,
  className = 'h-3.5 w-3.5',
}) => {
  switch (category) {
    case 'CPU':
      return <Cpu className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'MOTHERBOARD':
      return <CircuitBoard className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'GPU':
      return <MonitorPlay className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'MEMORY':
      return <MemoryStick className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'STORAGE':
      return <HardDrive className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'PSU':
      return <Zap className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'CASE':
      return <Box className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'COOLER':
      return <Fan className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
};

export type StatusIconKind = RuleSeverity | 'NO_CONFLICT' | 'FITS' | 'OVER';

/**
 * Distinct non-color-only icon for compatibility and budget states (NFR05 / #109).
 */
export const StatusIndicatorIcon: React.FC<{
  status: StatusIconKind;
  className?: string;
}> = ({ status, className = 'h-3.5 w-3.5 shrink-0' }) => {
  switch (status) {
    case 'PASS':
    case 'FITS':
      return <CheckCircle2 className={className} strokeWidth={2} aria-hidden="true" />;
    case 'NO_CONFLICT':
      return <ShieldCheck className={className} strokeWidth={2} aria-hidden="true" />;
    case 'WARNING':
      return <AlertTriangle className={className} strokeWidth={2} aria-hidden="true" />;
    case 'CONFLICT':
    case 'OVER':
      return <XCircle className={className} strokeWidth={2} aria-hidden="true" />;
    default:
      return <HelpCircle className={className} strokeWidth={2} aria-hidden="true" />;
  }
};
