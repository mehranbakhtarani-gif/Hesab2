import React from 'react';
import { SkeletonBlock } from './MotionPrimitives';

export const WorkspaceLoader: React.FC<{ label?: string }> = ({
  label = 'در حال بارگذاری ماژول...',
}) => (
  <div
    className="w-full rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-lowest/45 dark:bg-dark-surface-container-lowest/45 p-4 sm:p-5 glass-bento flex flex-col gap-3.5 bh-view-enter"
    role="status"
    aria-live="polite"
    aria-label={label}
  >
    <div className="flex items-center justify-between gap-3">
      <div className="space-y-2 flex-1 max-w-xs">
        <SkeletonBlock className="h-5 w-48 rounded-lg" />
        <SkeletonBlock className="h-3 w-32 rounded-md" />
      </div>
      <SkeletonBlock className="h-9 w-28 rounded-full shrink-0" />
    </div>
    <div className="bh-kpi-rail">
      <SkeletonBlock className="h-20 rounded-xl" />
      <SkeletonBlock className="h-20 rounded-xl" />
      <SkeletonBlock className="h-20 rounded-xl" />
      <SkeletonBlock className="h-20 rounded-xl" />
    </div>
    <div className="space-y-2">
      <SkeletonBlock className="h-10 rounded-xl" />
      <SkeletonBlock className="h-12 rounded-xl opacity-90" />
      <SkeletonBlock className="h-12 rounded-xl opacity-75" />
      <SkeletonBlock className="h-12 rounded-xl opacity-60" />
    </div>
    <span className="sr-only">{label}</span>
  </div>
);
