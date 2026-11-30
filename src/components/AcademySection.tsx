import React, { useState, useEffect } from 'react';
import { playUiClick, playWhoosh, playGoalCheer } from '../utils/soundEffects';
import { Award, BookOpen, Shield, Target, Users, CheckCircle, ArrowRight } from 'lucide-react';
import { AcademyLead } from '../types';
import { useSiteContent } from '../utils/ContentContext';

export function buildAcademyWhatsAppUrl(params: {
  whatsappRaw: string;
  studentName: string;
  ageCategory: string;
  parentName: string;
  parentPhone: string;
  branch: string;
}): string {
  const whatsappClean = params.whatsappRaw.replace(/[^0-9]/g, '') || '59176543210';
  const text =
    `⚽ *SOLICITUD DE CLASE DE PRUEBA - ESCUELA MARTÍN CAREAGA*\n\n` +
    `👤 *Alumno:* ${params.studentName}\n` +
    `🎂 *Categoría:* ${params.ageCategory}\n` +
    `👨‍👩‍👦 *Tutor:* ${params.parentName}\n` +
    `📱 *Teléfono:* ${params.parentPhone}\n` +
    `🏟️ *Sucursal de Preferencia:* ${params.branch}\n\n` +
    `Hola Club MC Emprender, acabo de registrar la solicitud en la web oficial y deseo confirmar el día y horario del entrenamiento.`;
  return `https://wa.me/${whatsappClean}?text=${encodeURIComponent(text)}`;
}

interface AcademySectionProps {
  onNewLead?: (lead: AcademyLead) => void;
}

export const AcademySection: React.FC<AcademySectionProps> = ({ onNewLead }) => {
  const { content } = useSiteContent();
  const clubInfo = content.clubInfo;

  const allBranches = content.branches || [];
  const activeBranches = allBranches.filter((b) => b.active);
  const displayBranches = activeBranches.length > 0 ? activeBranches : allBranches;
  const activeZonesSummary =
    displayBranches.map((b) => b.zone).join(' · ') || `${clubInfo.complexName} (${clubInfo.zone})`;

  const [selectedCategory, setSelectedCategory] = useState<'semillero' | 'tecnificacion' | 'elite'>('semillero');
  const [registrationSubmitted, setRegistrationSubmitted] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [selectedAge, setSelectedAge] = useState('Sub-11');
  const [selectedBranch, setSelectedBranch] = useState(() =>
    displayBranches[0] ? `${displayBranches[0].name} (${displayBranches[0].zone})` : clubInfo.complexName
  );
  const [lastWhatsappUrl, setLastWhatsappUrl] = useState('');

  useEffect(() => {
    const branchOptions = displayBranches.map((b) => `${b.name} (${b.zone})`);
    if (branchOptions.length > 0 && !branchOptions.includes(selectedBranch)) {
      setSelectedBranch(branchOptions[0]);
    }
  }, [displayBranches, selectedBranch]);

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    playGoalCheer();
    setRegistrationSubmitted(true);
    if (onNewLead) {
      onNewLead({
        id: `lead-${Date.now()}`,
        studentName: studentName.trim(),
        ageCategory: selectedAge,
        parentName: parentName.trim(),
        parentPhone: parentPhone.trim(),
        branch: selectedBranch,
        createdAt: new Date().toLocaleDateString('es-BO', { day: '2-digit', month: 'short' }),
        status: 'Nuevo'
      });
    }
    const waUrl = buildAcademyWhatsAppUrl({
      whatsappRaw: clubInfo.whatsapp,
      studentName: studentName.trim(),
      ageCategory: selectedAge,
      parentName: parentName.trim(),
      parentPhone: parentPhone.trim(),
      branch: selectedBranch,
    });
    setLastWhatsappUrl(waUrl);
    try {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch {
      // Fallback link rendered in UI
    }
  };

  return (
    <section id="escuela" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 pb-6 border-b border-slate-200 dark:border-neutral-800 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6002B] uppercase tracking-wider mb-2">
            <span>Formación de Futbolistas Integrales</span>
            <span aria-hidden="true">·</span>
            <span>Semillero Oficial MC</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            ESCUELA DE FÚTBOL MARTÍN CAREAGA
          </h2>
          <p className="text-sm text-slate-600 dark:text-neutral-400 mt-1 max-w-xl">
            La cantera donde nacen las estrellas. Metodología profesional con valores deportivos, seguimiento académico y proyección directa al Primer Plantel.
          </p>
        </div>

        {/* Quick Quote card */}
        <div className="bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 p-4 rounded-xl max-w-sm shadow-sm dark:shadow-none">
          <p className="text-xs text-slate-700 dark:text-neutral-300 italic">
            "Enseñar fútbol es educar para la vida: el esfuerzo, el compañerismo y la perseverancia nunca se negocian."
          </p>
          <span className="text-[11px] font-bold text-[#E6002B] block mt-1">
            — Martín Careaga, Director General
          </span>
        </div>
      </div>

      {/* 3 Pillars Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
        <div className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 relative overflow-hidden group hover:border-slate-300 dark:hover:border-neutral-700 shadow-sm dark:shadow-none transition-all">
          <div className="w-12 h-12 rounded-xl bg-[#E6002B]/10 border border-[#E6002B]/30 flex items-center justify-center text-[#E6002B] mb-4">
            <Target className="w-6 h-6" />
          </div>
          <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white mb-2">
            Metodología Careaga Pro
          </h3>
          <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
            Ejercicios situacionales con balón, toma de decisiones bajo presión y desarrollo de la técnica individual depurada desde edades tempranas.
          </p>
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-neutral-800/80 text-[11px] text-slate-500 dark:text-neutral-500">
            3 entrenamientos semanales + partido de Competencia
          </div>
        </div>

        <div className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 relative overflow-hidden group hover:border-slate-300 dark:hover:border-neutral-700 shadow-sm dark:shadow-none transition-all">
          <div className="w-12 h-12 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-center text-blue-600 dark:text-blue-400 mb-4">
            <BookOpen className="w-6 h-6" />
          </div>
          <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white mb-2">
            Seguimiento Integral & Valores
          </h3>
          <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
            Acompañamiento pedagógico escolar, nutrición deportiva personalizada y apoyo psicológico para potenciar la autoestima y la resiliencia del deportista.
          </p>
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-neutral-800/80 text-[11px] text-slate-500 dark:text-neutral-500">
            Gabinete psicopedagógico permanente
          </div>
        </div>

        <div className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 relative overflow-hidden group hover:border-slate-300 dark:hover:border-neutral-700 shadow-sm dark:shadow-none transition-all">
          <div className="w-12 h-12 rounded-xl bg-[#E6002B]/10 border border-[#E6002B]/30 flex items-center justify-center text-[#E6002B] dark:text-[#FF2E50] mb-4">
            <Award className="w-6 h-6" />
          </div>
          <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white mb-2">
            Puente al Primer Plantel
          </h3>
          <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
            Visorías continuas con el cuerpo técnico de Martín Careaga. Más de 30 futbolistas surgidos de la escuela ya compiten en ligas de primera división.
          </p>
          <div className="mt-4 pt-4 border-t border-slate-100 dark:border-neutral-800/80 text-[11px] text-slate-500 dark:text-neutral-500">
            Convenios con clubes profesionales
          </div>
        </div>
      </div>

      {/* Categories Details & Direct Enrollment Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Categories Explorer */}
        <div className="lg:col-span-7 bg-white dark:bg-[#0A0A0C] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-sm dark:shadow-none">
          <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white mb-6">
            PROGRAMAS POR EDADES
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-6">
            {[
              { id: 'semillero', title: 'Semillero (Sub-6 a Sub-10)' },
              { id: 'tecnificacion', title: 'Desarrollo (Sub-11 a Sub-14)' },
              { id: 'elite', title: 'Alto Rendimiento (Sub-15 a Sub-20)' }
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => {
                  playUiClick();
                  setSelectedCategory(cat.id as any);
                }}
                className={`p-3 text-xs font-semibold rounded-xl border text-center transition-all cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'border-[#E6002B] bg-[#E6002B]/10 text-[#E6002B] dark:text-white'
                    : 'border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900/60 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {cat.title}
              </button>
            ))}
          </div>

          {selectedCategory === 'semillero' && (
            <div className="space-y-4">
              <h4 className="text-lg font-bold text-slate-900 dark:text-white">Etapa Semillero: Sub 7 a Sub 13</h4>
              <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
                Foco en la psicomotricidad básica, el dominio del balón en espacios reducidos y el amor genuino por el juego. Los niños aprenden a compartir la pelota, respetar las reglas y disfrutar cada entrenamiento.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-neutral-900/70 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-slate-500 dark:text-neutral-500 uppercase text-[10px] block">Horarios Oficiales</span>
                  <span className="font-semibold text-[#E6002B]">{clubInfo.scheduleGroup1}</span>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-neutral-900/70 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-slate-500 dark:text-neutral-500 uppercase text-[10px] block">Sucursales Oficiales</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{activeZonesSummary}</span>
                </div>
              </div>
            </div>
          )}

          {selectedCategory === 'tecnificacion' && (
            <div className="space-y-4">
              <h4 className="text-lg font-bold text-slate-900 dark:text-white">Etapa Desarrollo: Sub 11 a Sub 14</h4>
              <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
                Entrenamiento enfocado en la comprensión posicional, perfiles corporales en la recepción, golpeo con ambas piernas y transiciones rápidas de defensa a ataque.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-neutral-900/70 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-slate-500 dark:text-neutral-500 uppercase text-[10px] block">Horarios Oficiales</span>
                  <span className="font-semibold text-[#E6002B]">{clubInfo.scheduleGroup1}</span>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-neutral-900/70 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-slate-500 dark:text-neutral-500 uppercase text-[10px] block">Sucursales Oficiales</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{activeZonesSummary}</span>
                </div>
              </div>
            </div>
          )}

          {selectedCategory === 'elite' && (
            <div className="space-y-4">
              <h4 className="text-lg font-bold text-slate-900 dark:text-white">Alto Rendimiento: Sub 15 a Sub 19</h4>
              <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
                Régimen similar al Primer Plantel: preparación física con GPS, análisis de video táctico, trabajo específico por puestos y participación en los torneos más competitivos de la región.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-3 bg-slate-50 dark:bg-neutral-900/70 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-slate-500 dark:text-neutral-500 uppercase text-[10px] block">Horarios Oficiales</span>
                  <span className="font-semibold text-[#E6002B]">{clubInfo.scheduleGroup2}</span>
                </div>
                <div className="p-3 bg-slate-50 dark:bg-neutral-900/70 rounded-lg border border-slate-200 dark:border-neutral-800">
                  <span className="text-slate-500 dark:text-neutral-500 uppercase text-[10px] block">Sucursales Oficiales</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{activeZonesSummary}</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Direct Enrollment Form */}
        <div className="lg:col-span-5 bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-md dark:shadow-2xl">
          <div className="border-b border-slate-200 dark:border-neutral-800 pb-4 mb-5">
            <span className="text-xs uppercase tracking-wider text-[#E6002B] font-semibold block mb-1">
              Admisiones Abiertas
            </span>
            <h3 className="text-xl font-bold font-display text-slate-900 dark:text-white">
              INSCRIPCIÓN DIRECTA A LA ESCUELA
            </h3>
            <p className="text-xs text-slate-600 dark:text-neutral-400 mt-1">
              Completa el formulario para reservar una clase de prueba gratuita con los profesores.
            </p>
          </div>

          {registrationSubmitted ? (
            <div className="py-8 text-center space-y-4">
              <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
                <CheckCircle className="w-6 h-6" />
              </div>
              <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                ¡Solicitud Registrada en el Club!
              </h4>
              <p className="text-xs text-slate-600 dark:text-neutral-300 leading-relaxed">
                Hemos registrado a <strong className="text-slate-900 dark:text-white">{studentName}</strong> ({selectedAge}) para <strong className="text-slate-900 dark:text-white">{selectedBranch}</strong> y abrimos WhatsApp automáticamente para confirmar tu clase de prueba.
              </p>

              <div className="pt-2 max-w-sm mx-auto space-y-2">
                <a
                  href={
                    lastWhatsappUrl ||
                    buildAcademyWhatsAppUrl({
                      whatsappRaw: clubInfo.whatsapp,
                      studentName,
                      ageCategory: selectedAge,
                      parentName,
                      parentPhone,
                      branch: selectedBranch,
                    })
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={playUiClick}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>Abrir Chat WhatsApp ({clubInfo.whatsapp})</span>
                </a>
              </div>

              <div>
                <button
                  onClick={() => {
                    playUiClick();
                    setStudentName('');
                    setParentName('');
                    setParentPhone('');
                    setLastWhatsappUrl('');
                    setRegistrationSubmitted(false);
                  }}
                  className="mt-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-slate-900 dark:text-white text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  Inscribir a otro alumno
                </button>
              </div>
            </div> 
          ) : (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                  Nombre y Apellido del Alumno
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Nicolás Gómez"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                    Categoría / Edad
                  </label>
                  <select
                    value={selectedAge}
                    onChange={(e) => setSelectedAge(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                  >
                    <option value="Sub-7">Sub-7 (5 a 7 años)</option>
                    <option value="Sub-9">Sub-9 (8 a 9 años)</option>
                    <option value="Sub-11">Sub-11 (10 a 11 años)</option>
                    <option value="Sub-13">Sub-13 (12 a 13 años)</option>
                    <option value="Sub-15">Sub-15 (14 a 15 años)</option>
                    <option value="Sub-17">Sub-17 (16 a 17 años)</option>
                    <option value="Sub-19">Sub-19 (18 a 19 años)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                    Sucursal de Preferencia
                  </label>
                  <select
                    value={selectedBranch}
                    onChange={(e) => setSelectedBranch(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                  >
                    {displayBranches.map((b) => (
                      <option key={b.id} value={`${b.name} (${b.zone})`}>
                        {b.name} — {b.zone}{b.daysNote ? ` (${b.daysNote})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                  Nombre del Padre / Madre / Tutor
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Marcelo Gómez"
                  value={parentName}
                  onChange={(e) => setParentName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                  Teléfono / WhatsApp de Contacto
                </label>
                <input
                  type="tel"
                  required
                  placeholder="+591 76543210"
                  value={parentPhone}
                  onChange={(e) => setParentPhone(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-3 bg-[#E6002B] hover:bg-[#FF1A40] text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg shadow-[#E6002B]/20 cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Solicitar Clase de Prueba Gratuita</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
