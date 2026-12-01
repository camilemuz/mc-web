import React, { useState, useEffect } from 'react';
import { useSiteContent } from '../utils/ContentContext';
import { Spotlight } from './Spotlight';
import { Magnetic } from './Magnetic';
import { playUiClick, playGoalCheer } from '../utils/soundEffects';
import { AcademyLead } from '../types';
import { buildAcademyWhatsAppUrl } from './AcademySection';
import { CheckCircle, ArrowRight } from 'lucide-react';

interface SectionMembershipsProps {
  onNewLead?: (lead: AcademyLead) => void;
}

export const SectionMemberships: React.FC<SectionMembershipsProps> = ({ onNewLead }) => {
  const { content } = useSiteContent();
  const MEMBERSHIPS_DATA = content.memberships;
  const clubInfo = content.clubInfo;

  const allBranches = content.branches || [];
  const activeBranches = allBranches.filter((b) => b.active);
  const displayBranches = activeBranches.length > 0 ? activeBranches : allBranches;

  const [studentName, setStudentName] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [selectedAge, setSelectedAge] = useState('Sub-11');
  const [selectedBranch, setSelectedBranch] = useState(() =>
    displayBranches[0] ? `${displayBranches[0].name} (${displayBranches[0].zone})` : clubInfo.complexName
  );
  const [submitted, setSubmitted] = useState(false);
  const [lastWaUrl, setLastWaUrl] = useState('');

  useEffect(() => {
    const branchOptions = displayBranches.map((b) => `${b.name} (${b.zone})`);
    if (branchOptions.length > 0 && !branchOptions.includes(selectedBranch)) {
      setSelectedBranch(branchOptions[0]);
    }
  }, [displayBranches, selectedBranch]);

  const handleEnrollSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    playGoalCheer();
    setSubmitted(true);
    if (onNewLead) {
      onNewLead({
        id: `lead-${Date.now()}`,
        studentName: studentName.trim(),
        ageCategory: selectedAge,
        parentName: parentName.trim(),
        parentPhone: parentPhone.trim(),
        branch: selectedBranch,
        createdAt: new Date().toLocaleDateString('es-BO', { day: '2-digit', month: 'short' }),
        status: 'Nuevo',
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
    setLastWaUrl(waUrl);
    try {
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } catch {
      // Fallback button rendered
    }
  };

  return (
    <section id="escuela" className="relative py-24 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto overflow-hidden scroll-mt-20">
      <div id="memberships" className="scroll-mt-24" />
      {/* Background ambient red glow */}
      <div className="absolute top-1/2 right-1/4 w-96 h-96 bg-[#E6002B]/8 dark:bg-[#e60000]/10 rounded-full blur-[140px] pointer-events-none" />

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 border-b border-slate-200 dark:border-white/10 pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono tracking-widest text-[#E6002B] uppercase font-semibold mb-2">
            <span>04</span>
            <span className="w-6 h-[1px] bg-[#E6002B]" />
            <span>Membresías</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight font-display text-slate-900 dark:text-white">
            ÚNETE AL CLUB
          </h2>
        </div>

        <div className="mt-4 md:mt-0 text-xs font-mono text-slate-600 dark:text-neutral-400 flex items-center gap-2">
          <span className="text-slate-900 dark:text-white font-bold">Mensualidad Única</span>
          <span aria-hidden="true">·</span>
          <span>Inscripción 0 Bs.</span>
        </div>
      </div>

      {/* Active Branches Strip (Alto Obrajes, Achumani & Litoral) */}
      {(content.branches || []).filter((b) => b.active).length > 0 && (
        <div className="mb-10 flex flex-wrap items-center justify-center md:justify-start gap-2.5">
          {(content.branches || [])
            .filter((b) => b.active)
            .map((branch) => (
              <a
                key={branch.id}
                href="#contacto"
                onClick={playUiClick}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-neutral-900/80 border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B]/60 text-xs transition-all shadow-sm"
              >
                <span className="w-2 h-2 rounded-full bg-[#E6002B]" />
                <span className="font-bold text-slate-900 dark:text-white">{branch.zone}</span>
                {branch.daysNote && (
                  <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                    · {branch.daysNote}
                  </span>
                )}
              </a>
            ))}
        </div>
      )}

      {/* Pricing Plans */}
      <div
        className={`grid grid-cols-1 gap-8 items-stretch ${
          MEMBERSHIPS_DATA.length === 2
            ? 'md:grid-cols-2 max-w-4xl mx-auto'
            : 'md:grid-cols-3'
        }`}
      >
        {MEMBERSHIPS_DATA.map((plan) => (
          <Spotlight
            key={plan.id}
            className={`glass rounded-2xl p-6 sm:p-8 backdrop-blur-xl flex flex-col justify-between relative transition-all duration-300 ${
              plan.featured
                ? '!border-[#E6002B] shadow-[0_12px_35px_rgba(230,0,43,0.16)] scale-[1.02]'
                : 'hover:border-slate-300 dark:hover:border-white/20'
            }`}
          >
            {plan.featured && (
              <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-md bg-[#E6002B] text-white text-[10px] font-mono uppercase tracking-widest font-black shadow-md">
                Recomendado
              </div>
            )}

            <div>
              <h3 className="text-2xl font-bold font-display text-slate-900 dark:text-white mb-2">
                {plan.name}
              </h3>
              <p className="text-slate-600 dark:text-neutral-400 text-xs font-sans mb-6">
                {plan.tagline}
              </p>

              {/* Monthly Fee */}
              <div className="mb-6 pb-6 border-b border-slate-200 dark:border-white/10">
                <div className="flex items-baseline gap-1">
                  <span className="text-xs font-mono text-slate-500 dark:text-neutral-400">Bs.</span>
                  <span className="text-4xl sm:text-5xl font-black font-display tabular-nums text-slate-900 dark:text-white">
                    {plan.monthly}
                  </span>
                  <span className="text-xs font-mono text-slate-500 dark:text-neutral-400">/mes</span>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-neutral-500 font-mono mt-1 block">
                  Mensualidad estándar · Inscripción gratuita
                </span>
              </div>

              {/* Features List */}
              <ul className="space-y-3 mb-8">
                {plan.features
                  .filter((feat) => feat.trim().length > 0)
                  .map((feat, idx) => (
                    <li key={idx} className="flex items-center gap-3 text-xs text-slate-700 dark:text-neutral-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#E6002B] shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
              </ul>
            </div>

            <div>
              <Magnetic strength={0.2} className="w-full">
                <a
                  href="#inscripcion-directa"
                  onClick={playUiClick}
                  className={`w-full py-3 px-4 rounded-xl text-xs font-mono uppercase tracking-wider font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    plan.featured
                      ? 'bg-[#E6002B] hover:bg-[#FF1A40] text-white shadow-[0_8px_20px_rgba(230,0,43,0.3)]'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-white/10 dark:hover:bg-white/20 text-white'
                  }`}
                >
                  <span>{plan.cta}</span>
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                  </svg>
                </a>
              </Magnetic>
            </div>
          </Spotlight>
        ))}
      </div>

      {/* Direct Trial / Enrollment Form right below plans */}
      <div
        id="inscripcion-directa"
        className="mt-12 max-w-4xl mx-auto bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-8 shadow-md dark:shadow-2xl scroll-mt-24"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-200 dark:border-neutral-800">
          <div>
            <span className="text-xs font-mono uppercase tracking-wider text-[#E6002B] font-bold block">
              Admisiones Formativas Abiertas · Clase de Prueba sin Costo
            </span>
            <h3 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white">
              RESERVA TU CLASE DE PRUEBA O INSCRIPCIÓN DIRECTA
            </h3>
          </div>
          <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
            Confirmación inmediata por WhatsApp
          </span>
        </div>

        {submitted ? (
          <div className="py-6 text-center space-y-4">
            <div className="w-12 h-12 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center mx-auto text-emerald-600 dark:text-emerald-400">
              <CheckCircle className="w-6 h-6" />
            </div>
            <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
              ¡Solicitud Registrada en el Club!
            </h4>
            <p className="text-xs text-slate-600 dark:text-neutral-300 max-w-md mx-auto leading-relaxed">
              Registramos a <strong className="text-slate-900 dark:text-white">{studentName}</strong> ({selectedAge}) en{' '}
              <strong className="text-slate-900 dark:text-white">{selectedBranch}</strong>.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <a
                href={lastWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={playUiClick}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider rounded-xl flex items-center gap-2"
              >
                <span>Abrir WhatsApp Oficial</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  setStudentName('');
                  setParentName('');
                  setParentPhone('');
                  setSubmitted(false);
                }}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-slate-900 dark:text-white text-xs font-semibold rounded-xl cursor-pointer"
              >
                Registrar otro alumno
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleEnrollSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                Categoría Formativa
              </label>
              <select
                value={selectedAge}
                onChange={(e) => setSelectedAge(e.target.value)}
                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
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
                Nombre del Padre / Madre / Tutor
              </label>
              <input
                type="text"
                required
                placeholder="Ej: Marcelo Gómez"
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                Teléfono / WhatsApp
              </label>
              <input
                type="tel"
                required
                placeholder="Ej: +591 7XXXXXXX"
                value={parentPhone}
                onChange={(e) => setParentPhone(e.target.value)}
                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                Sucursal de Entrenamiento
              </label>
              <select
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-800 rounded-lg px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
              >
                {displayBranches.map((b) => (
                  <option key={b.id} value={`${b.name} (${b.zone})`}>
                    {b.name} — {b.zone}
                    {b.daysNote ? ` (${b.daysNote})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 pt-1">
              <button
                type="submit"
                className="w-full py-3.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg shadow-[#E6002B]/25 cursor-pointer flex items-center justify-center gap-2"
              >
                <span>Reservar Clase de Prueba por WhatsApp</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Primer Plantel registration notice */}
      <div className="mt-8 max-w-4xl mx-auto p-4 rounded-xl bg-slate-100/80 dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 text-center">
        <p className="text-xs text-slate-600 dark:text-neutral-400">
          <strong className="text-slate-900 dark:text-white">Nota institucional:</strong> Las inscripciones están abiertas exclusivamente para las categorías formativas (Sub 7 a Sub 19). <span className="text-[#E6002B] font-semibold">El Primer Plantel no tiene inscripciones abiertas</span>; el ingreso es únicamente por promoción interna de nuestra cantera o convocatoria directa del cuerpo técnico.
        </p>
      </div>
    </section>
  );
};
