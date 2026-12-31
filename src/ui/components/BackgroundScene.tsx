import React from 'react';

export const BackgroundScene: React.FC = React.memo(() => {
  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden no-print bh-bg-stage"
      aria-hidden="true"
    >
      {/* Cross-fading Aura Luminous 3-Theme Backdrops (Day / Night / Midnight-Aura) */}
      <div className="theme-backdrop theme-backdrop-day" />
      <div className="theme-backdrop theme-backdrop-night" />
      <div className="theme-backdrop theme-backdrop-midnight" />

      {/* Living Ambient Luminous Aurora Orbs (pure radial-gradient — silky 60fps, zero blur lag) */}
      <div className="bh-atmosphere-layer absolute inset-0 pointer-events-none">
        <span className="bh-aurora-orb bh-aurora-orb-1" />
        <span className="bh-aurora-orb bh-aurora-orb-2" />
        <div
          className="ambient-orb ambient-orb-indigo w-[420px] h-[420px] md:w-[580px] md:h-[580px] -top-28 -right-24 md:-top-36 md:-right-28"
          style={{ '--orb-alpha': 0.48 } as React.CSSProperties}
        />
        <div
          className="ambient-orb ambient-orb-cyan w-[390px] h-[390px] md:w-[540px] md:h-[540px] top-36 -left-24 md:top-8 md:left-[-140px]"
          style={{ animationDelay: '-4s', '--orb-alpha': 0.48 } as React.CSSProperties}
        />
        <div
          className="ambient-orb ambient-orb-indigo w-[360px] h-[360px] top-[52%] -left-24 md:hidden"
          style={{ animationDelay: '-7s', '--orb-alpha': 0.38 } as React.CSSProperties}
        />
        <div
          className="ambient-orb ambient-orb-mint w-[380px] h-[380px] md:w-[500px] md:h-[500px] bottom-6 right-1/4 md:bottom-[-130px] md:right-1/3"
          style={{ animationDelay: '-9s', '--orb-alpha': 0.42 } as React.CSSProperties}
        />
      </div>

      {/* Crisp Canvas Micro-Texture Layer (clean / mesh / dots / diagonal) */}
      <div className="bh-texture-layer absolute inset-0 pointer-events-none" />
    </div>
  );
});

BackgroundScene.displayName = 'BackgroundScene';
