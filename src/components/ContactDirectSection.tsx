import React, { useState, useEffect } from 'react';
import { playUiClick, playGoalCheer } from '../utils/soundEffects';
import { useSiteContent } from '../utils/ContentContext';
import { useTheme } from '../utils/ThemeContext';
import {
  Mail,
  Phone,
  MapPin,
  Send,
  MessageSquare,
  Clock,
  CheckCircle,
  Copy,
  Check,
  ExternalLink,
  Navigation,
  Calendar
} from 'lucide-react';

import { AcademyLead } from '../types';

export function buildContactWhatsAppUrl(params: {
  whatsappRaw: string;
  name: string;
  phone: string;
  email: string;
  branch: string;
  subject: string;
  message: string;
}): string {
  const whatsappClean = params.whatsappRaw.replace(/[^0-9]/g, '') || '59176543210';
  const text =
    `⚽ *NUEVA CONSULTA WEB - CLUB MC EMPRENDER*\n\n` +
    `👤 *Nombre:* ${params.name.trim()}\n` +
    `📱 *Teléfono / WhatsApp:* ${params.phone.trim()}\n` +
    (params.email.trim() ? `✉️ *Correo:* ${params.email.trim()}\n` : '') +
    `🏟️ *Sucursal de interés:* ${params.branch}\n` +
    `📋 *Categoría / Motivo:* ${params.subject}\n` +
    `💬 *Mensaje:* ${params.message.trim() || 'Solicito información sobre horarios e inscripciones.'}\n\n` +
    `Enviado desde el formulario de contacto de Club MC Emprender.`;
  return `https://wa.me/${whatsappClean}?text=${encodeURIComponent(text)}`;
}

interface ContactDirectSectionProps {
  onNewLead?: (lead: AcademyLead) => void;
}

export const ContactDirectSection: React.FC<ContactDirectSectionProps> = ({ onNewLead }) => {
  const { content } = useSiteContent();
  const { theme } = useTheme();
  const clubInfo = content.clubInfo;

  const allBranches = content.branches || [];
  const activeBranches = allBranches.filter((b) => b.active);
  const displayBranches = activeBranches.length > 0 ? activeBranches : allBranches;
  const primaryBranch = displayBranches.find((b) => b.isPrimary) || displayBranches[0];

  const [selectedBranchId, setSelectedBranchId] = useState<string>(primaryBranch?.id || '');

  useEffect(() => {
    if (!displayBranches.some((b) => b.id === selectedBranchId) && primaryBranch) {
      setSelectedBranchId(primaryBranch.id);
    }
  }, [displayBranches, selectedBranchId, primaryBranch]);

  const activeBranch =
    displayBranches.find((b) => b.id === selectedBranchId) ||
    primaryBranch || {
      id: 'default',
      name: clubInfo.complexName,
      zone: clubInfo.zone,
      address: clubInfo.address,
      scheduleGroup1: clubInfo.scheduleGroup1,
      scheduleGroup2: clubInfo.scheduleGroup2,
      daysNote: '',
      statusBadge: 'Sede Activa',
      mapsUrl: clubInfo.mapsUrl,
      mapQuery: `${clubInfo.zone}, La Paz, Bolivia`,
      active: true,
    };

  const [submitted, setSubmitted] = useState(false);
  const [lastWhatsappUrl, setLastWhatsappUrl] = useState('');
  const [copiedMap, setCopiedMap] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    branch: primaryBranch ? `${primaryBranch.name} (${primaryBranch.zone})` : clubInfo.complexName,
    subject: 'Sub 7 a Sub 13 (15:00 a 16:30)',
    message: ''
  });

  useEffect(() => {
    const label = `${activeBranch.name} (${activeBranch.zone})`;
    setFormData((prev) => ({ ...prev, branch: label }));
  }, [activeBranch.name, activeBranch.zone]);

  const handleCopyLocation = async () => {
    playUiClick();
    try {
      await navigator.clipboard.writeText(activeBranch.mapsUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = activeBranch.mapsUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedMap(true);
    setTimeout(() => setCopiedMap(false), 2500);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    playGoalCheer();
    const chosenBranch = formData.branch || `${activeBranch.name} (${activeBranch.zone})`;

    if (onNewLead) {
      onNewLead({
        id: `contact-${Date.now()}`,
        studentName: formData.name.trim(),
        ageCategory: formData.subject,
        parentName: formData.email.trim() ? `${formData.name.trim()} (${formData.email.trim()})` : formData.name.trim(),
        parentPhone: formData.phone.trim(),
        branch: `${chosenBranch}${formData.message.trim() ? ` · "${formData.message.trim().slice(0, 60)}"` : ''}`,
        createdAt: new Date().toLocaleDateString('es-BO', { day: '2-digit', month: 'short' }),
        status: 'Nuevo',
      });
    }

    const waUrl = buildContactWhatsAppUrl({
      whatsappRaw: clubInfo.whatsapp,
      name: formData.name,
      phone: formData.phone,
      email: formData.email,
      branch: chosenBranch,
      subject: formData.subject,
      message: formData.message,
    });
    setLastWhatsappUrl(waUrl);
    setSubmitted(true);

    try {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch {
      // Fallback button in confirmation card handles manual click if popup blocked
    }
  };

  const handleResetForm = () => {
    playUiClick();
    setFormData({
      name: '',
      email: '',
      phone: '',
      branch: `${activeBranch.name} (${activeBranch.zone})`,
      subject: 'Sub 7 a Sub 13 (15:00 a 16:30)',
      message: '',
    });
    setLastWhatsappUrl('');
    setSubmitted(false);
  };

  const splitSchedule = (raw: string, fallbackLabel: string) => {
    const colonIdx = raw.indexOf(':');
    if (colonIdx > 0 && colonIdx < 24) {
      return {
        label: raw.slice(0, colonIdx).trim(),
        time: raw.slice(colonIdx + 1).trim(),
      };
    }
    return { label: fallbackLabel, time: raw };
  };

  const sched1 = splitSchedule(activeBranch.scheduleGroup1, 'Sub 7 a Sub 13');
  const sched2 = splitSchedule(activeBranch.scheduleGroup2, 'Sub 15 a Sub 19');
  const mapEmbedQuery = encodeURIComponent(
    activeBranch.mapQuery || `${activeBranch.name}, ${activeBranch.zone}, La Paz, Bolivia`
  );

  return (
    <section id="contacto" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 pb-6 border-b border-slate-200 dark:border-neutral-800 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6002B] uppercase tracking-wider mb-2">
            <span>Sucursales Oficiales MC</span>
            <span aria-hidden="true">·</span>
            <span>Atención Inmediata por WhatsApp</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            SUCURSALES DE ENTRENAMIENTO & CONTACTO DIRECTO
          </h2>
          <p className="text-sm text-slate-600 dark:text-neutral-400 mt-1 max-w-2xl">
            Elige tu sucursal más cercana en La Paz para ver ubicación en el mapa, días de inicio y horarios, o envíanos tu consulta directa a nuestro WhatsApp oficial.
          </p>
        </div>
      </div>

      {/* Multi-Branch Selector Tabs */}
      {displayBranches.length > 0 && (
        <div className="mb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {displayBranches.map((branch) => {
            const isSelected = branch.id === activeBranch.id;
            return (
              <button
                key={branch.id}
                type="button"
                onClick={() => {
                  playUiClick();
                  setSelectedBranchId(branch.id);
                }}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                  isSelected
                    ? 'border-[#E6002B] bg-red-50/70 dark:bg-[#E6002B]/10 shadow-md shadow-[#E6002B]/10'
                    : 'border-slate-200 dark:border-neutral-800 bg-white dark:bg-[#0C0C0E] hover:border-slate-300 dark:hover:border-neutral-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#E6002B]">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{branch.zone}</span>
                  </span>
                  {branch.statusBadge && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase shrink-0 ${
                        isSelected
                          ? 'bg-[#E6002B] text-white'
                          : 'bg-slate-100 dark:bg-neutral-900 text-slate-700 dark:text-neutral-300 border border-slate-200 dark:border-neutral-800'
                      }`}
                    >
                      {branch.statusBadge}
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-base font-bold font-display text-slate-900 dark:text-white leading-tight">
                    {branch.name}
                  </div>
                  {branch.daysNote && (
                    <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold block mt-1">
                      {branch.daysNote}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Contact Information & Selected Sede Card */}
        <div className="lg:col-span-5 space-y-6">
          {/* Main Sede Card */}
          <div className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 space-y-5 shadow-md dark:shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#E6002B]/10 dark:bg-[#E6002B]/15 border border-[#E6002B]/30 flex items-center justify-center text-[#E6002B] shrink-0">
                  <MapPin className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#E6002B] font-bold block">
                    Sucursal Seleccionada
                  </span>
                  <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white truncate">
                    {activeBranch.name}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-neutral-400 block font-sans">
                    {activeBranch.address}
                  </span>
                </div>
              </div>
            </div>

            {activeBranch.daysNote && (
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300 font-semibold">
                <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>{activeBranch.daysNote}</span>
              </div>
            )}

            {/* Training Schedules Notice */}
            <div className="bg-slate-50 dark:bg-neutral-900/80 rounded-xl p-4 border border-slate-200 dark:border-white/5 space-y-3">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-700 dark:text-neutral-300 font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#E6002B]" />
                <span>Horarios de Entrenamiento en {activeBranch.zone}:</span>
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
                <div className="bg-white dark:bg-neutral-950 p-3 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-[#E6002B] font-bold block text-sm">
                    {sched1.label}
                  </span>
                  <span className="text-slate-900 dark:text-white font-black text-base block mt-0.5">
                    {sched1.time}
                  </span>
                  <span className="text-slate-500 dark:text-neutral-500 text-[10px] block mt-0.5">
                    Iniciación y Formación Base
                  </span>
                </div>

                <div className="bg-white dark:bg-neutral-950 p-3 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-[#E6002B] font-bold block text-sm">
                    {sched2.label}
                  </span>
                  <span className="text-slate-900 dark:text-white font-black text-base block mt-0.5">
                    {sched2.time}
                  </span>
                  <span className="text-slate-500 dark:text-neutral-500 text-[10px] block mt-0.5">
                    Competitivo y Pre-Élite
                  </span>
                </div>
              </div>
            </div>

            {/* Contact Details */}
            <div className="space-y-3 text-xs text-slate-700 dark:text-neutral-300 pt-2 border-t border-slate-200 dark:border-neutral-800/80">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 flex items-center justify-center text-[#E6002B] shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white block">WhatsApp de la Escuela</span>
                  <span className="text-slate-600 dark:text-neutral-400">{clubInfo.whatsapp}</span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 flex items-center justify-center text-[#E6002B] shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-semibold text-slate-900 dark:text-white block">Correo Electrónico Institucional</span>
                  <span className="text-slate-600 dark:text-neutral-400">{clubInfo.email}</span>
                </div>
              </div>
            </div>

            {/* Quick Action Buttons: Copy Location & Open Maps */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={handleCopyLocation}
                className="py-3 px-4 bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-slate-900 dark:text-white font-mono uppercase tracking-wider text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                {copiedMap ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-600 dark:text-emerald-400">¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-[#E6002B]" />
                    <span>Copiar Ubicación</span>
                  </>
                )}
              </button>

              <a
                href={activeBranch.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={playUiClick}
                className="py-3 px-4 bg-[#E6002B] hover:bg-[#FF1A40] text-white font-mono uppercase tracking-wider text-xs font-bold rounded-xl transition-all shadow-md shadow-[#E6002B]/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <Navigation className="w-4 h-4" />
                <span>Abrir en Maps</span>
              </a>
            </div>

            {/* WhatsApp Direct Link */}
            <a
              href={`https://wa.me/${clubInfo.whatsapp.replace(/[^0-9]/g, '') || '59176543210'}?text=${encodeURIComponent(
                `Hola Club MC Emprender, quisiera información sobre los entrenamientos en ${activeBranch.name} (${activeBranch.zone}).`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={playUiClick}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              <span>Chatear por WhatsApp ({activeBranch.zone})</span>
            </a>
          </div>

          {/* Interactive Google Maps Frame */}
          <div className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-3 overflow-hidden shadow-md dark:shadow-xl">
            <div className="relative w-full h-[240px] rounded-xl overflow-hidden border border-slate-200 dark:border-neutral-800">
              <iframe
                key={activeBranch.id}
                title={`Ubicación ${activeBranch.name}`}
                src={`https://maps.google.com/maps?q=${mapEmbedQuery}&t=&z=16&ie=UTF8&iwloc=&output=embed`}
                width="100%"
                height="100%"
                style={{
                  border: 0,
                  filter: theme === 'dark' ? 'invert(90%) hue-rotate(180deg)' : 'none',
                }}
                allowFullScreen={false}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
            <div className="p-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-neutral-400">
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#E6002B]" />
                <span>{activeBranch.zone}, La Paz</span>
              </span>
              <a
                href={activeBranch.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#E6002B] hover:underline flex items-center gap-1"
              >
                <span>Ver en pantalla completa</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        {/* Direct Contact Form -> Automatically sends via WhatsApp + Firestore */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0A0A0C] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-md dark:shadow-xl">
          <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white mb-2">
            ENVÍANOS TU CONSULTA DIRECTA A WHATSAPP
          </h3>
          <p className="text-xs text-slate-600 dark:text-neutral-400 mb-6">
            Al enviar el formulario tu consulta se registra en nuestra secretaría y se abre automáticamente nuestro chat oficial de WhatsApp ({clubInfo.whatsapp}) con tus datos listos para responderte al instante.
          </p>

          {submitted ? (
            <div className="py-10 text-center space-y-4">
              <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
                <CheckCircle className="w-6 h-6" />
              </div>
              <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white">
                ¡Consulta Enviada & Lista en WhatsApp!
              </h4>
              <p className="text-xs text-slate-600 dark:text-neutral-400 max-w-md mx-auto leading-relaxed">
                Registramos tu solicitud para <strong className="text-slate-900 dark:text-white">{formData.branch}</strong> y abrimos WhatsApp automáticamente. Si tu navegador bloqueó la ventana emergente, usa el botón verde de abajo.
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                {lastWhatsappUrl && (
                  <a
                    href={lastWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={playUiClick}
                    className="w-full sm:w-auto px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Abrir Chat de WhatsApp</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="w-full sm:w-auto px-5 py-3 bg-slate-900 hover:bg-slate-800 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-xs font-mono text-white rounded-xl transition-colors cursor-pointer"
                >
                  Enviar otra consulta
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] uppercase font-mono tracking-wider text-slate-600 dark:text-neutral-400 block mb-1.5">
                    Nombre del Alumno o Tutor *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-neutral-900/90 border border-slate-300 dark:border-neutral-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B] transition-colors"
                  />
                </div>

                <div>
                  <label className="text-[10px] uppercase font-mono tracking-wider text-slate-600 dark:text-neutral-400 block mb-1.5">
                    Teléfono / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+591 7XXXXXXX"
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-neutral-900/90 border border-slate-300 dark:border-neutral-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B] transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] uppercase font-mono tracking-wider text-slate-600 dark:text-neutral-400 block mb-1.5">
                    Sucursal / Sede de Preferencia
                  </label>
                  <select
                    value={formData.branch}
                    onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-neutral-900/90 border border-slate-300 dark:border-neutral-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B] transition-colors"
                  >
                    {displayBranches.map((b) => (
                      <option key={b.id} value={`${b.name} (${b.zone})`}>
                        {b.name} — {b.zone}{b.daysNote ? ` (${b.daysNote})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] uppercase font-mono tracking-wider text-slate-600 dark:text-neutral-400 block mb-1.5">
                    Categoría / Motivo
                  </label>
                  <select
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    className="w-full px-4 py-3 bg-slate-50 dark:bg-neutral-900/90 border border-slate-300 dark:border-neutral-800 rounded-xl text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B] transition-colors"
                  >
                    <option value="Sub 7 a Sub 13 (15:00 a 16:30)">Inscripción Sub 7 a Sub 13 (15:00 a 16:30)</option>
                    <option value="Sub 15 a Sub 19 (16:30 a 18:00)">Inscripción Sub 15 a Sub 19 (16:30 a 18:00)</option>
                    <option value="Consulta General">Otra Consulta</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] uppercase font-mono tracking-wider text-slate-600 dark:text-neutral-400 block mb-1.5">
                  Correo Electrónico (opcional)
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  placeholder="tucorreo@ejemplo.com"
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-neutral-900/90 border border-slate-300 dark:border-neutral-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B] transition-colors"
                />
              </div>

              <div>
                <label className="text-[10px] uppercase font-mono tracking-wider text-slate-600 dark:text-neutral-400 block mb-1.5">
                  Mensaje o Consulta
                </label>
                <textarea
                  rows={4}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder="Escribe aquí tu consulta sobre horarios, sucursal o clases de prueba..."
                  className="w-full px-4 py-3 bg-slate-50 dark:bg-neutral-900/90 border border-slate-300 dark:border-neutral-800 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B] transition-colors resize-none"
                />
              </div>

              <button
                type="submit"
                onClick={playUiClick}
                className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-mono uppercase tracking-wider font-bold text-xs rounded-xl transition-all shadow-lg shadow-emerald-900/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Enviar Consulta por WhatsApp</span>
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
