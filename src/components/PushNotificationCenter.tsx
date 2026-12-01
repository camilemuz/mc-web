import React, { useState, useEffect, useRef } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  AlertTriangle,
  Trophy,
  Newspaper,
  Megaphone,
  X,
  ArrowUpRight,
  Loader2,
} from 'lucide-react';
import { ClubAlert, PushTopic } from '../types';
import { playUiClick } from '../utils/soundEffects';
import { useSiteContent, getClubShieldUrl } from '../utils/ContentContext';
import {
  loadPushPrefs,
  savePushPrefs,
  subscribeToClubPush,
  updateClubPushTopics,
  unsubscribeFromClubPush,
  getBrowserNotificationPermission,
} from '../utils/pushNotifications';

interface PushNotificationBellProps {
  alerts: ClubAlert[];
  onPreferencesChange?: (enabled: boolean, topics: PushTopic[]) => void;
}

const TOPIC_OPTIONS: { id: PushTopic; label: string; desc: string }[] = [
  { id: 'partidos', label: 'Nuevos Partidos', desc: 'Fechas, rivales y resultados' },
  { id: 'noticias', label: 'Noticias Urgentes', desc: 'Comunicados y convocatorias' },
  { id: 'avisos', label: 'Avisos del Club', desc: 'Horarios de sedes y escuela' },
];

export const PushNotificationBell: React.FC<PushNotificationBellProps> = ({
  alerts,
  onPreferencesChange,
}) => {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(() => loadPushPrefs());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [permissionState, setPermissionState] = useState(() => getBrowserNotificationPermission());
  const containerRef = useRef<HTMLDivElement>(null);

  const latestAlertId = alerts[0]?.id;
  const hasUnread = Boolean(latestAlertId && latestAlertId !== prefs.lastSeenAlertId);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const handleToggleOpen = () => {
    playUiClick();
    const nextOpen = !open;
    setOpen(nextOpen);
    setPermissionState(getBrowserNotificationPermission());

    if (nextOpen && latestAlertId && latestAlertId !== prefs.lastSeenAlertId) {
      const updated = { ...prefs, lastSeenAlertId: latestAlertId };
      setPrefs(updated);
      savePushPrefs(updated);
    }
  };

  const handleActivate = async () => {
    playUiClick();
    setBusy(true);
    setFeedback(null);
    const result = await subscribeToClubPush(prefs.topics);
    const reloaded = loadPushPrefs();
    setPrefs(reloaded);
    setPermissionState(result.permission);
    setFeedback(result.message);
    onPreferencesChange?.(reloaded.enabled, reloaded.topics);
    setBusy(false);
  };

  const handleDeactivate = async () => {
    playUiClick();
    setBusy(true);
    setFeedback(null);
    await unsubscribeFromClubPush();
    const reloaded = loadPushPrefs();
    setPrefs(reloaded);
    setFeedback('Notificaciones desactivadas en este dispositivo.');
    onPreferencesChange?.(false, reloaded.topics);
    setBusy(false);
  };

  const handleToggleTopic = async (topic: PushTopic) => {
    playUiClick();
    const exists = prefs.topics.includes(topic);
    const nextTopics: PushTopic[] = exists
      ? prefs.topics.filter((t) => t !== topic)
      : [...prefs.topics, topic];
    if (nextTopics.length === 0) return;

    const updated = { ...prefs, topics: nextTopics };
    setPrefs(updated);
    savePushPrefs(updated);
    onPreferencesChange?.(updated.enabled, nextTopics);
    if (updated.enabled) {
      await updateClubPushTopics(nextTopics);
    }
  };

  const handleJumpToAlert = (alert: ClubAlert) => {
    playUiClick();
    setOpen(false);
    const sectionId = (alert.linkSection || '#match-center').replace(/^#/, '');
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const renderCategoryIcon = (category: ClubAlert['category']) => {
    if (category === 'partido') return <Trophy className="w-3.5 h-3.5 text-[#E6002B] shrink-0" />;
    if (category === 'noticia') return <Newspaper className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    return <Megaphone className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={
          prefs.enabled
            ? 'Alertas Push activadas - ver notificaciones del Club MC'
            : 'Activar notificaciones push del Club MC'
        }
        aria-expanded={open}
        title={prefs.enabled ? 'Alertas Club MC activadas' : 'Alertas Push del Club MC'}
        className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6002B] ${
          prefs.enabled
            ? 'bg-[#E6002B]/10 border-[#E6002B]/50 text-[#E6002B] dark:bg-[#E6002B]/15 dark:border-[#E6002B]/60'
            : 'bg-slate-100 dark:bg-neutral-900/80 border-slate-300 dark:border-neutral-800 hover:border-[#E6002B] text-slate-600 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white'
        }`}
      >
        {prefs.enabled ? (
          <BellRing className="w-4 h-4" aria-hidden="true" />
        ) : (
          <Bell className="w-4 h-4" aria-hidden="true" />
        )}
        {hasUnread && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#E6002B] ring-2 ring-white dark:ring-[#060608]" />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Centro de Notificaciones Push Club MC"
          className="fixed sm:absolute right-3 sm:right-0 top-[68px] sm:top-full sm:mt-2 w-[calc(100vw-1.5rem)] sm:w-[360px] max-w-[380px] rounded-2xl bg-white dark:bg-[#0D0D11] border border-slate-200 dark:border-neutral-800 shadow-2xl overflow-hidden z-50"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#09090C]">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#E6002B]/15 border border-[#E6002B]/30 flex items-center justify-center shrink-0">
                <BellRing className="w-3.5 h-3.5 text-[#E6002B]" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white truncate">
                  Alertas Club MC
                </h3>
                <p className="text-[10px] font-mono text-slate-500 dark:text-neutral-400 truncate">
                  {prefs.enabled
                    ? prefs.mode === 'fcm'
                      ? 'Firebase Push (FCM) activo'
                      : 'Alertas del navegador activas'
                    : 'Partidos y noticias urgentes'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar notificaciones"
              className="w-7 h-7 rounded-lg hover:bg-slate-200 dark:hover:bg-neutral-800 text-slate-500 dark:text-neutral-400 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Subscription Controls */}
          <div className="p-4 space-y-3 border-b border-slate-200 dark:border-neutral-800/80">
            <div className="space-y-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-neutral-400 font-bold block">
                Temas que quieres recibir
              </span>
              <div className="grid grid-cols-1 gap-1.5">
                {TOPIC_OPTIONS.map((topic) => {
                  const checked = prefs.topics.includes(topic.id);
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => handleToggleTopic(topic.id)}
                      className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                        checked
                          ? 'bg-[#E6002B]/8 border-[#E6002B]/40 dark:bg-[#E6002B]/12'
                          : 'bg-slate-50 dark:bg-neutral-900/60 border-slate-200 dark:border-neutral-800 opacity-75'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white block">
                          {topic.label}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-neutral-400 block truncate">
                          {topic.desc}
                        </span>
                      </div>
                      <span
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                          checked
                            ? 'bg-[#E6002B] border-[#E6002B] text-white'
                            : 'border-slate-400 dark:border-neutral-600'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {permissionState === 'denied' && (
              <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Notificaciones bloqueadas en este navegador. Habilítalas en la configuración del sitio para recibir avisos.
                </span>
              </div>
            )}

            {feedback && (
              <p className="text-[11px] leading-snug text-slate-600 dark:text-neutral-300 bg-slate-100 dark:bg-neutral-900 px-3 py-2 rounded-lg border border-slate-200 dark:border-neutral-800">
                {feedback}
              </p>
            )}

            {prefs.enabled ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleDeactivate}
                className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BellOff className="w-3.5 h-3.5" />
                )}
                <span>Desactivar Notificaciones</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleActivate}
                className="w-full py-2.5 px-3 rounded-xl bg-[#E6002B] hover:bg-[#c80025] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-[#E6002B]/25 transition-all cursor-pointer disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <BellRing className="w-3.5 h-3.5" />
                )}
                <span>Activar Notificaciones Push</span>
              </button>
            )}
          </div>

          {/* Recent Alerts List */}
          <div className="p-3 bg-slate-50/70 dark:bg-[#08080B] max-h-64 overflow-y-auto space-y-2">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-neutral-400 font-bold px-1 block">
              Últimos Avisos Oficiales ({alerts.length})
            </span>
            {alerts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-neutral-500 text-center py-4 px-2">
                Aún no hay avisos recientes. Activa las alertas para enterarte al instante de nuevos partidos y noticias urgentes.
              </p>
            ) : (
              alerts.slice(0, 6).map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => handleJumpToAlert(alert)}
                  className="w-full text-left p-2.5 rounded-xl bg-white dark:bg-neutral-900/90 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 transition-colors cursor-pointer group"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {renderCategoryIcon(alert.category)}
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {alert.title}
                      </span>
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#E6002B] shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-neutral-400 mt-1 line-clamp-2 leading-relaxed">
                    {alert.body}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <span className="text-[10px] font-mono text-slate-400 dark:text-neutral-500">
                      {alert.createdAtLabel}
                    </span>
                    {alert.urgent && (
                      <span className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-[#E6002B]/15 text-[#E6002B]">
                        Urgente
                      </span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface LiveAlertToastProps {
  alert: {
    id: string;
    title: string;
    body: string;
    urgent?: boolean;
    linkSection?: string;
  } | null;
  onDismiss: () => void;
}

export const LiveAlertToast: React.FC<LiveAlertToastProps> = ({ alert, onDismiss }) => {
  const { content } = useSiteContent();
  if (!alert) return null;

  const shieldSrc = getClubShieldUrl(content.clubInfo);

  const handleOpen = () => {
    playUiClick();
    const sectionId = (alert.linkSection || '#match-center').replace(/^#/, '');
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    onDismiss();
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 right-4 sm:bottom-24 sm:right-6 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl bg-white dark:bg-[#111116] border border-[#E6002B]/60 shadow-2xl p-4 animate-in fade-in slide-in-from-bottom-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-[#E6002B]/15 border border-[#E6002B]/40 flex items-center justify-center shrink-0">
          <img
            src={shieldSrc}
            alt="Club MC"
            className="w-6 h-6 object-contain"
          />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#E6002B]">
              {alert.urgent ? 'Aviso Urgente · Club MC' : 'Nuevo Aviso · Club MC'}
            </span>
          </div>
          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white mt-0.5 leading-snug">
            {alert.title}
          </h4>
          <p className="text-xs text-slate-600 dark:text-neutral-300 mt-1 leading-relaxed">
            {alert.body}
          </p>
          <div className="flex items-center gap-3 mt-2.5">
            <button
              type="button"
              onClick={handleOpen}
              className="text-xs font-bold text-[#E6002B] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Ver detalles</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="text-xs text-slate-500 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Descartar aviso"
          className="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
