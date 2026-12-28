import React from 'react';

export const BackgroundScene: React.FC = () => {
  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden no-print bh-bg-stage"
      aria-hidden="true"
    >
      <img
        src="/assets/aistudio/warehouse-day.webp"
        alt="نمای سه‌بعدی ایزومتریک زنجیره تامین، گمرک و انبار مرکزی بیلیون حساب در روز"
        decoding="async"
        loading="eager"
        className="w-full h-full object-cover object-center warehouse-day-img bh-bg-photo"
      />
      <img
        src="/assets/aistudio/warehouse-night.webp"
        alt="نمای سه‌بعدی ایزومتریک زنجیره تامین، گمرک و انبار مرکزی بیلیون حساب در شب"
        decoding="async"
        loading="lazy"
        className="w-full h-full object-cover object-center warehouse-night-img bh-bg-photo"
      />
      {/* Matte softened scrim on mobile & tablet */}
      <div className="lg:hidden absolute inset-0 bg-gradient-to-b from-light-surface/45 via-light-surface/26 to-light-surface/36 dark:from-dark-surface/52 dark:via-dark-surface/34 dark:to-dark-surface/44 backdrop-blur-[4px] saturate-[0.92] warehouse-bg-scrim" />

      {/* Living Ambient Atmosphere & Luminous Aurora Orbs (Visible across Light, Dark & Aura!) */}
      <div className="bh-atmosphere-layer absolute inset-0 pointer-events-none">
        <span className="bh-aurora-orb bh-aurora-orb-1" />
        <span className="bh-aurora-orb bh-aurora-orb-2" />
      </div>

      {/* Crisp Canvas Micro-Texture Layer (clean / mesh / dots / diagonal) */}
      <div className="bh-texture-layer absolute inset-0 pointer-events-none" />
    </div>
  );
};
