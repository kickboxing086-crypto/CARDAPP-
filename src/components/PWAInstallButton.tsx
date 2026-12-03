import React, { useState } from 'react';
import { Download, Smartphone, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  label?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  label = 'Instalar App',
}) => {
  const { canInstall, isInstalled, isIos, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) return null;

  if (canInstall) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs shadow-xs cursor-pointer transition-all whitespace-nowrap'
            : 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs shadow-sm cursor-pointer transition-all whitespace-nowrap'
        }
      >
        <Download className="w-3.5 h-3.5 stroke-[2.5]" />
        <span>{label}</span>
      </button>
    );
  }

  if (isIos) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIosGuide(true)}
          className={
            compact
              ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold text-xs cursor-pointer transition-all whitespace-nowrap'
              : 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold text-xs cursor-pointer transition-all whitespace-nowrap'
          }
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span>Adicionar à Tela (iPhone)</span>
        </button>

        {showIosGuide && (
          <div
            className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowIosGuide(false)}
          >
            <div
              className="bg-white text-slate-900 rounded-3xl border-2 border-amber-400 p-5 max-w-sm w-full shadow-2xl space-y-3 text-left"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-amber-800">
                  Instalar no iPhone / iPad
                </span>
                <button
                  type="button"
                  onClick={() => setShowIosGuide(false)}
                  className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Para receber notificações push mesmo com a tela do iPhone desligada, adicione o aplicativo à Tela de Início:
              </p>
              <ol className="text-xs text-slate-800 space-y-2 font-semibold bg-amber-50 p-3.5 rounded-2xl border border-amber-200">
                <li className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center text-[11px] font-black shrink-0">
                    1
                  </span>
                  <span>
                    Toque no botão <Share className="w-3.5 h-3.5 inline mx-0.5 text-blue-600" /> <strong>Compartilhar</strong> do Safari.
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center text-[11px] font-black shrink-0">
                    2
                  </span>
                  <span>
                    Role e escolha <strong>"Adicionar à Tela de Início"</strong>.
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center text-[11px] font-black shrink-0">
                    3
                  </span>
                  <span>Abra pelo ícone instalado e ative os alertas!</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-black text-xs cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
