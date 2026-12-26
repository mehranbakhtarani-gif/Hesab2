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
      {/* Matte softened scrim ONLY on mobile & tablet; desktop background stays crystal clear */}
      <div className="lg:hidden absolute inset-0 bg-gradient-to-b from-light-surface/40 via-light-surface/22 to-light-surface/32 dark:from-dark-surface/48 dark:via-dark-surface/30 dark:to-dark-surface/40 backdrop-blur-[5px] saturate-[0.9] warehouse-bg-scrim" />
    </div>
  );
};
