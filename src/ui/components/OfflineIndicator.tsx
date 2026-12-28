import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{ top: 'calc(var(--bh-header-height, 56px) + var(--bh-header-top-gap, 0px) + 12px)' }}
      className="fixed left-1/2 -translate-x-1/2 z-[55] inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-50/95 dark:bg-amber-950/90 px-3 py-1 text-[11px] font-semibold text-amber-900 dark:text-amber-200 shadow-sm backdrop-blur-sm no-print pointer-events-none"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>حالت آفلاین — ذخیره محلی فعال است</span>
    </div>
  );
};
