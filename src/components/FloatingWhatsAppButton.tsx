import React, { useState, useEffect } from 'react';
import { useSiteContent } from '../utils/ContentContext';
import { playUiClick } from '../utils/soundEffects';
import { MessageCircle, X, MapPin, ShoppingBag, Calendar, ArrowUpRight } from 'lucide-react';

export const FloatingWhatsAppButton: React.FC = () => {
  const { content } = useSiteContent();
  const [open, setOpen] = useState(false);

  const whatsappRaw = content.clubInfo.whatsapp || '+591 76543210';
  const whatsappClean = whatsappRaw.replace(/[^0-9]/g, '') || '59176543210';
  const activeBranches = (content.branches || []).filter((b) => b.active);
  const monthlyFee = content.memberships?.[0]?.monthly ?? 300;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const buildWaLink = (msg: string) =>
    `https://wa.me/${whatsappClean}?text=${encodeURIComponent(msg)}`;

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-2.5">
      {open && (
        <div className="w-[300px] sm:w-[330px] rounded-2xl bg-white dark:bg-[#0D0D11] border border-slate-200 dark:border-neutral-800 shadow-2xl overflow-hidden animate-in fade-in slide-in-from-bottom-3">
          {/* Header */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-600 to-emerald-500 text-white flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-black font-display uppercase tracking-wider leading-tight">
                Atención Directa Club MC
              </p>
              <p className="text-[11px] text-emerald-50">
                Elige tu sede o consulta para abrir WhatsApp
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar menú WhatsApp"
              className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick Options */}
          <div className="p-3 space-y-2 max-h-[65vh] overflow-y-auto">
            <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-neutral-400 font-bold px-1">
              Inscripciones por Sucursal ({monthlyFee} Bs./mes)
            </p>
            {activeBranches.map((branch) => (
              <a
                key={branch.id}
                href={buildWaLink(
                  `Hola Club MC Emprender, deseo información e inscripción para las categorías formativas en *${branch.name} (${branch.zone})*.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  playUiClick();
                  setOpen(false);
                }}
                className="p-2.5 rounded-xl bg-slate-50 hover:bg-emerald-50 dark:bg-neutral-900/80 dark:hover:bg-emerald-950/40 border border-slate-200 dark:border-neutral-800 hover:border-emerald-500/50 flex items-center justify-between gap-2 transition-colors group"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-slate-900 dark:text-white block truncate">
                      {branch.name}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-neutral-400 block truncate">
                      {branch.zone} {branch.daysNote ? `· ${branch.daysNote}` : ''}
                    </span>
                  </div>
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-600 shrink-0" />
              </a>
            ))}

            <div className="pt-1 border-t border-slate-200 dark:border-neutral-800 space-y-1.5">
              <a
                href={buildWaLink(
                  'Hola Club MC Emprender, deseo consultar sobre indumentaria oficial y pedidos de la Tienda 3D.'
                )}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  playUiClick();
                  setOpen(false);
                }}
                className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-neutral-900/80 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <ShoppingBag className="w-4 h-4 text-[#E6002B] shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                    Consultar Tienda & Poleras
                  </span>
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
              </a>

              <a
                href="#proximos-partidos"
                onClick={() => {
                  playUiClick();
                  setOpen(false);
                }}
                className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-neutral-900/80 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2 transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-4 h-4 text-[#E6002B] shrink-0" />
                  <span className="text-xs font-semibold text-slate-800 dark:text-neutral-200">
                    Ver Próximos Partidos por Categoría
                  </span>
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Floating Trigger Pill */}
      <button
        type="button"
        onClick={() => {
          playUiClick();
          setOpen((prev) => !prev);
        }}
        aria-label="Contactar por WhatsApp"
        className="h-12 px-4 sm:px-4.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-[0_10px_28px_rgba(5,150,105,0.45)] flex items-center gap-2 transition-all active:scale-95 cursor-pointer border border-emerald-400/40"
      >
        <MessageCircle className="w-5 h-5 fill-white/20" />
        <span className="hidden sm:inline">WhatsApp Club MC</span>
        <span className="sm:hidden">WhatsApp</span>
      </button>
    </div>
  );
};
