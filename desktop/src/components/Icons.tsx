import React from 'react';
import {
  Box,
  CircuitBoard,
  Cpu,
  Fan,
  HardDrive,
  MemoryStick,
  MonitorPlay,
  Zap,
} from 'lucide-react';
import type { ComponentCategory } from '../types/domain';

export const ForgeWordmark: React.FC = () => (
  <div className="flex items-center gap-2.5 select-none">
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
        rx="4"
        stroke="currentColor"
        strokeWidth="1.4"
        className="text-[var(--border-strong)]"
      />
      <path
        d="M7 17V7H16.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="square"
        className="text-[var(--text-primary)]"
      />
      <path
        d="M7 12H13.5"
        stroke="var(--accent)"
        strokeWidth="1.9"
        strokeLinecap="square"
      />
      <rect x="15.5" y="15.5" width="2.5" height="2.5" fill="var(--accent)" />
    </svg>
    <div className="flex items-baseline gap-2">
      <span className="text-[14px] font-semibold tracking-[0.22em] text-[var(--text-primary)]">
        FORGE
      </span>
      <span className="hidden font-mono text-[10px] tracking-[0.12em] uppercase text-[var(--text-muted)] xl:inline">
        ULTRA 3D
      </span>
    </div>
  </div>
);

export const CategoryIcon: React.FC<{ category: ComponentCategory; className?: string }> = ({
  category,
  className = 'h-3.5 w-3.5',
}) => {
  switch (category) {
    case 'CPU':
      return <Cpu className={className} strokeWidth={1.7} />;
    case 'MOTHERBOARD':
      return <CircuitBoard className={className} strokeWidth={1.7} />;
    case 'GPU':
      return <MonitorPlay className={className} strokeWidth={1.7} />;
    case 'RAM':
      return <MemoryStick className={className} strokeWidth={1.7} />;
    case 'STORAGE':
      return <HardDrive className={className} strokeWidth={1.7} />;
    case 'PSU':
      return <Zap className={className} strokeWidth={1.7} />;
    case 'CASE':
      return <Box className={className} strokeWidth={1.7} />;
    case 'COOLER':
      return <Fan className={className} strokeWidth={1.7} />;
  }
};
