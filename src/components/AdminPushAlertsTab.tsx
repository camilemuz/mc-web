import React, { useState, useEffect } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  BellRing,
  Send,
  Trash2,
  Users,
  Trophy,
  Newspaper,
  Megaphone,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { ClubAlert, ClubAlertCategory } from '../types';
import { db, OperationType, handleFirestoreError } from '../firebase';
import { hasVapidKeyConfigured } from '../utils/pushNotifications';
import { playUiClick } from '../utils/soundEffects';

interface AdminPushAlertsTabProps {
  alerts: ClubAlert[];
  onPublishAlert: (payload: {
    title: string;
    body: string;
    category: ClubAlertCategory;
    urgent: boolean;
    linkSection: string;
  }) => Promise<boolean>;
  onDeleteAlert: (alertId: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

const SECTION_LINKS = [
  { value: '#match-center', label: 'Match Center (Partido en Vivo)' },
  { value: '#noticias', label: 'Noticias & Prensa' },
  { value: '#calendario', label: 'Agenda & Calendario' },
  { value: '#escuela', label: 'Escuela Formativa MC' },
  { value: '#tienda', label: 'Tienda Oficial 3D' },
  { value: '#contacto', label: 'Sedes & Contacto' },
];

const QUICK_TEMPLATES: {
  label: string;
  title: string;
  body: string;
  category: ClubAlertCategory;
  urgent: boolean;
  linkSection: string;
}[] = [
  {
    label: 'Nuevo Partido',
    title: '¡Nuevo Partido Confirmado del Club MC!',
    body: 'Revisa el horario, rival y cancha en el Match Center oficial. ¡Te esperamos alentando al club!',
    category: 'partido',
    urgent: true,
    linkSection: '#match-center',
  },
  {
    label: 'Noticia Urgente',
    title: 'Comunicado Urgente · Club MC Martín Careaga',
    body: 'Publicamos un aviso importante para jugadores, padres de familia y seguidores en nuestra sección de noticias.',
    category: 'noticia',
    urgent: true,
    linkSection: '#noticias',
  },
  {
    label: 'Aviso de Sede',
    title: 'Actualización de Horarios de Entrenamiento',
    body: 'Verifica los horarios y sedes vigentes para esta semana en nuestra Escuela Formativa.',
    category: 'aviso',
    urgent: false,
    linkSection: '#contacto',
  },
];

export const AdminPushAlertsTab: React.FC<AdminPushAlertsTabProps> = ({
  alerts,
  onPublishAlert,
  onDeleteAlert,
  onNotify,
}) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<ClubAlertCategory>('partido');
  const [urgent, setUrgent] = useState(true);
  const [linkSection, setLinkSection] = useState('#match-center');
  const [sending, setSending] = useState(false);

  const [subStats, setSubStats] = useState({ total: 0, fcm: 0, browser: 0 });
  const vapidReady = hasVapidKeyConfigured();

  // Admin-only real-time listener for push subscriber counts (optional until push_subscriptions rules are deployed)
  useEffect(() => {
    const colRef = collection(db, 'push_subscriptions');
    return onSnapshot(
      colRef,
      (snapshot) => {
        let fcmCount = 0;
        let browserCount = 0;
        snapshot.docs.forEach((d) => {
          const data = d.data();
          if (data.mode === 'fcm') fcmCount += 1;
          else browserCount += 1;
        });
        setSubStats({
          total: snapshot.size,
          fcm: fcmCount,
          browser: browserCount,
        });
      },
      (error) => {
        const code = (error as { code?: string })?.code;
        if (code === 'permission-denied') {
          return;
        }
        handleFirestoreError(error, OperationType.LIST, 'push_subscriptions', false);
      }
    );
  }, []);

  const handleApplyTemplate = (tpl: (typeof QUICK_TEMPLATES)[number]) => {
    playUiClick();
    setTitle(tpl.title);
    setBody(tpl.body);
    setCategory(tpl.category);
    setUrgent(tpl.urgent);
    setLinkSection(tpl.linkSection);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      onNotify('Completa el título y el mensaje de la notificación');
      return;
    }

    setSending(true);
    const ok = await onPublishAlert({
      title: cleanTitle,
      body: cleanBody,
      category,
      urgent,
      linkSection,
    });
    setSending(false);

    if (ok) {
      setTitle('');
      setBody('');
      onNotify('¡Alerta enviada en tiempo real a los usuarios suscritos!');
    } else {
      onNotify('No se pudo publicar la alerta. Verifica tus permisos y reglas de Firestore.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="border-b border-slate-200 dark:border-neutral-800 pb-4">
        <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
          <BellRing className="w-5 h-5 text-[#E6002B]" />
          <span>Notificaciones Push & Alertas Urgentes (FCM)</span>
        </h4>
        <p className="text-xs text-slate-600 dark:text-neutral-400 mt-1">
          Envía avisos instantáneos sobre nuevos partidos, cambios de horario o noticias urgentes del Club MC a todos los visitantes que activaron la campana de alertas.
        </p>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between text-slate-500 dark:text-neutral-400 text-xs font-mono">
            <span>Dispositivos Suscritos</span>
            <Users className="w-4 h-4 text-[#E6002B]" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5 font-mono tabular-nums">{subStats.total}</p>
          <p className="text-[11px] text-slate-500 dark:text-neutral-500 mt-0.5 tabular-nums">
            {subStats.fcm} FCM Push · {subStats.browser} Alertas Web
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between text-slate-500 dark:text-neutral-400 text-xs font-mono">
            <span>Avisos Publicados</span>
            <Megaphone className="w-4 h-4 text-amber-500 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1.5 font-mono tabular-nums">{alerts.length}</p>
          <p className="text-[11px] text-slate-500 dark:text-neutral-500 mt-0.5">Visibles en la campana del sitio</p>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 shadow-xs dark:shadow-none">
          <div className="flex items-center justify-between text-slate-500 dark:text-neutral-400 text-xs font-mono">
            <span>Push en Segundo Plano</span>
            <Smartphone className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="flex items-center gap-1.5 mt-2">
            {vapidReady ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">Clave VAPID FCM Activa</span>
              </>
            ) : (
              <>
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Pendiente VITE_FIREBASE_VAPID_KEY</span>
              </>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-neutral-500 mt-1">
            {vapidReady
              ? 'Service Worker FCM registrando tokens.'
              : 'Alertas en vivo activas; añade clave VAPID para segundo plano.'}
          </p>
        </div>
      </div>

      {/* Compose Alert Form */}
      <form
        onSubmit={handleSubmit}
        className="p-5 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 shadow-xs dark:shadow-none space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h5 className="text-xs font-mono uppercase text-[#E6002B] font-bold flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Redactar y Enviar Aviso Push</span>
          </h5>
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => handleApplyTemplate(tpl)}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-neutral-950 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-[11px] text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                + {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
              Categoría del Aviso
            </label>
            <select
              value={category}
              onChange={(e) => {
                const val = e.target.value as ClubAlertCategory;
                setCategory(val);
                if (val === 'partido') setLinkSection('#match-center');
                else if (val === 'noticia') setLinkSection('#noticias');
              }}
              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
            >
              <option value="partido">Nuevo Partido / Resultado</option>
              <option value="noticia">Noticia Urgente / Comunicado</option>
              <option value="aviso">Aviso de Escuela / Sedes</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
              Sección al hacer clic
            </label>
            <select
              value={linkSection}
              onChange={(e) => setLinkSection(e.target.value)}
              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
            >
              {SECTION_LINKS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
            Título de la Notificación * ({title.length}/140)
          </label>
          <input
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej: ¡Hoy juega el Club MC a las 15:00 en Alto Obrajes!"
            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white font-semibold placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
          />
        </div>

        <div>
          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
            Mensaje * ({body.length}/400)
          </label>
          <textarea
            required
            rows={3}
            maxLength={400}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Detalle breve del partido, cambio de cancha o noticia urgente..."
            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B] resize-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-neutral-300 cursor-pointer">
            <input
              type="checkbox"
              checked={urgent}
              onChange={(e) => setUrgent(e.target.checked)}
              className="w-4 h-4 accent-[#E6002B] cursor-pointer"
            />
            <span>Marcar como aviso urgente (destacado en rojo)</span>
          </label>

          <button
            type="submit"
            disabled={sending}
            className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#c80025] disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-lg shadow-[#E6002B]/25 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? 'Enviando...' : 'Publicar y Notificar Ahora'}</span>
          </button>
        </div>
      </form>

      {/* Firebase Cloud Messaging Background Push Note */}
      <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-neutral-900/50 border border-slate-200 dark:border-neutral-800/90 text-xs text-slate-600 dark:text-neutral-400 space-y-1.5">
        <p className="font-bold text-slate-800 dark:text-neutral-200">
          Configuración de Firebase Cloud Messaging (segundo plano)
        </p>
        <p className="leading-relaxed">
          Los avisos publicados arriba notifican al instante a los visitantes activos en el navegador. Para enviar notificaciones cuando la página esté cerrada, copia tu clave pública de{' '}
          <span className="text-slate-900 dark:text-white font-semibold">
            Firebase Console → Configuración del proyecto → Cloud Messaging → Certificados Push web
          </span>{' '}
          en <code className="text-[#E6002B] dark:text-[#ff4d6d] font-mono">VITE_FIREBASE_VAPID_KEY</code> antes de compilar, y podrás lanzar campañas push desde{' '}
          <span className="text-slate-900 dark:text-white font-semibold">Firebase Console → Mensajería</span>.
        </p>
      </div>

      {/* Published Alerts History */}
      <div className="space-y-3">
        <span className="text-xs font-mono uppercase text-slate-600 dark:text-neutral-400 font-bold block">
          Historial de Avisos Enviados ({alerts.length})
        </span>
        {alerts.length === 0 ? (
          <div className="p-6 text-center rounded-2xl bg-white dark:bg-neutral-900/40 border border-dashed border-slate-300 dark:border-neutral-800 text-xs text-slate-500 dark:text-neutral-400">
            Todavía no has publicado ningún aviso push. Usa el formulario de arriba para enviar el primero.
          </div>
        ) : (
          <div className="space-y-2.5">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className="p-4 rounded-xl bg-white dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 shadow-xs dark:shadow-none flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {alert.category === 'partido' ? (
                      <Trophy className="w-3.5 h-3.5 text-[#E6002B] shrink-0" />
                    ) : alert.category === 'noticia' ? (
                      <Newspaper className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                    ) : (
                      <Megaphone className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    )}
                    <span className="text-sm font-bold text-slate-900 dark:text-white">{alert.title}</span>
                    {alert.urgent && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-bold bg-red-50 dark:bg-[#E6002B]/20 text-[#E6002B] dark:text-[#ff4d6d] border border-red-200 dark:border-[#E6002B]/40">
                        Urgente
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">{alert.body}</p>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-500 dark:text-neutral-500">
                    <span>{alert.createdAtLabel}</span>
                    {alert.linkSection && <span>Enlace: {alert.linkSection}</span>}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playUiClick();
                    onDeleteAlert(alert.id);
                  }}
                  title="Eliminar aviso"
                  className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/50 dark:hover:bg-red-900/80 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300 text-xs flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Eliminar</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
