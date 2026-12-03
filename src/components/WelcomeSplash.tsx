import React, { useEffect, useState, useRef } from 'react';
import { ForkKnifeIcon } from './ForkKnifeIcon';

interface WelcomeSplashProps {
  storeName: string;
  logoBase64?: string;
  themeColor?: string;
  onFinish: () => void;
}

export const WelcomeSplash: React.FC<WelcomeSplashProps> = ({
  storeName,
  logoBase64,
  themeColor = '#F59E0B',
  onFinish,
}) => {
  const [fading, setFading] = useState(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    let finished = false;
    const finishSafely = () => {
      if (finished) return;
      finished = true;
      onFinishRef.current();
    };

    const timer = setTimeout(() => {
      setFading(true);
      const finishTimer = setTimeout(() => {
        finishSafely();
      }, 320);
      return () => clearTimeout(finishTimer);
    }, 950);

    // Failsafe timer: unconditionally finish after 1.8s
    const failsafe = setTimeout(() => {
      finishSafely();
    }, 1800);

    return () => {
      clearTimeout(timer);
      clearTimeout(failsafe);
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-white text-slate-950 transition-opacity duration-300 animate-in fade-in ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* Background Store Color Glow Pattern */}
      <div
        className="absolute inset-0 opacity-15"
        style={{
          backgroundImage: `radial-gradient(${themeColor} 1px, transparent 1px)`,
          backgroundSize: '20px 20px',
        }}
      />
      <div
        className="absolute w-80 h-80 sm:w-96 sm:h-96 rounded-full blur-3xl -z-0 pointer-events-none animate-pulse opacity-25"
        style={{ backgroundColor: themeColor }}
      />

      <div className="relative z-10 flex flex-col items-center text-center px-6">
        {/* Animated Fork & Knife Icon Box / Store Logo */}
        <div className="relative mb-6 animate-float-soft">
          <div className="w-24 h-24 rounded-3xl bg-amber-400 text-slate-950 flex items-center justify-center shadow-xl ring-8 ring-amber-200/80 animate-ring-glow overflow-hidden">
            {logoBase64 ? (
              <img
                src={logoBase64}
                alt={storeName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover rounded-3xl"
              />
            ) : (
              <ForkKnifeIcon className="w-12 h-12 text-slate-950 stroke-[2.4]" />
            )}
          </div>
        </div>

        {/* Store Name & Welcome Text */}
        <div className="space-y-2 animate-fade-up">
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-950 font-display">
            {storeName}
          </h1>
          <p className="text-xs text-slate-500 max-w-xs mx-auto">
            Carregando pratos, complementos e atendimento em tempo real...
          </p>
        </div>

        {/* Loading Animated Shimmer Bar */}
        <div className="relative w-48 h-1.5 bg-slate-100 rounded-full mt-6 overflow-hidden">
          <div className="absolute inset-y-0 left-0 w-2/5 bg-amber-400 rounded-full animate-shimmer" />
        </div>

        <button
          type="button"
          onClick={() => {
            setFading(true);
            setTimeout(onFinish, 180);
          }}
          className="mt-5 text-[11px] font-bold text-slate-500 hover:text-slate-900 transition-colors uppercase tracking-wider cursor-pointer"
        >
          Entrar no Cardápio
        </button>

        <div className="mt-8 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
          Desenvolvido por SF TECNOLOGIA
        </div>
      </div>
    </div>
  );
};
