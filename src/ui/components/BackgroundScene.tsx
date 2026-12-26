import React from 'react';

export const BackgroundScene: React.FC = () => {
  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden no-print"
      aria-hidden="true"
    >
      <img
        src="/assets/aistudio/warehouse-day.webp"
        alt="نمای سه‌بعدی ایزومتریک زنجیره تامین، گمرک و انبار مرکزی بیلیون حساب در روز"
        decoding="async"
        className="w-full h-full object-cover object-center warehouse-day-img"
      />
      <img
        src="/assets/aistudio/warehouse-night.webp"
        alt="نمای سه‌بعدی ایزومتریک زنجیره تامین، گمرک و انبار مرکزی بیلیون حساب در شب"
        decoding="async"
        className="w-full h-full object-cover object-center warehouse-night-img"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-light-surface/35 via-transparent to-light-surface/20 dark:from-dark-surface/40 dark:via-transparent dark:to-dark-surface/28 warehouse-bg-scrim" />
      <div className="lg:hidden absolute inset-0 bg-light-surface/10 dark:bg-dark-surface/15 backdrop-blur-[1px]" />
      <div className="hidden lg:block absolute inset-0 bh-desktop-edge-frost" />
      <div className="hidden lg:block absolute inset-0 bh-desktop-vignette" />
    </div>
  );
};
