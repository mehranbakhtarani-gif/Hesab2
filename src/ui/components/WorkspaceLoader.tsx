import React from 'react';

export const WorkspaceLoader: React.FC<{ label?: string }> = ({
  label = 'در حال بارگذاری ماژول...',
}) => (
  <div
    className="w-full rounded-2xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-lowest/34 dark:bg-dark-surface-container-lowest/34 p-5 glass-bento animate-pulse flex flex-col gap-3"
    role="status"
    aria-live="polite"
    aria-label={label}
  >
    <div className="flex items-center justify-between gap-3">
      <div className="h-5 w-48 rounded-lg bg-light-surface-container/50 dark:bg-dark-surface-container/50" />
      <div className="h-8 w-28 rounded-full bg-light-surface-container/50 dark:bg-dark-surface-container/50" />
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
      <div className="h-16 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32" />
      <div className="h-16 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32" />
      <div className="h-16 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32" />
      <div className="h-16 rounded-xl bg-light-surface-container-low/32 dark:bg-dark-surface-container/32" />
    </div>
    <div className="h-48 rounded-xl bg-light-surface-container-low/30 dark:bg-dark-surface-container/30" />
    <span className="sr-only">{label}</span>
  </div>
);
