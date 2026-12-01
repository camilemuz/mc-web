import React, { useState, useEffect, useMemo } from 'react';
import { CategoryFixture } from '../types';
import { useSiteContent, FIXTURE_CATEGORIES, getClubShieldUrl } from '../utils/ContentContext';
import { playUiClick } from '../utils/soundEffects';
import { Calendar, Clock, MapPin, Trophy, Download, Bell, Shield, Users } from 'lucide-react';

function parseFixtureTimestamp(dateISO: string, time: string): number {
  const cleanDate = (dateISO || '').trim();
  const cleanTime = (time || '15:00').trim();
  const timeMatch = cleanTime.match(/(\d{1,2}):(\d{2})/);
  const hh = timeMatch ? String(Math.min(23, Number(timeMatch[1]))).padStart(2, '0') : '15';
  const mm = timeMatch ? String(Math.min(59, Number(timeMatch[2]))).padStart(2, '0') : '00';
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    const parsed = new Date(`${cleanDate}T${hh}:${mm}:00`).getTime();
    if (!Number.isNaN(parsed)) return parsed;
  }
  const fallback = Date.parse(cleanDate);
  return Number.isNaN(fallback) ? Date.now() + 86400000 * 3 : fallback;
}

function formatHumanDate(dateISO: string): { day: string; month: string; weekday: string; full: string } {
  const clean = (dateISO || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const months = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
    const weekdays = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    return {
      day: String(dt.getDate()).padStart(2, '0'),
      month: months[dt.getMonth()] || 'MES',
      weekday: weekdays[dt.getDay()] || 'Día',
      full: `${weekdays[dt.getDay()]} ${String(dt.getDate()).padStart(2, '0')} ${months[dt.getMonth()]} ${dt.getFullYear()}`,
    };
  }
  const parts = clean.split(/\s+/);
  return {
    day: parts[0] || '15',
    month: (parts[1] || 'MES').slice(0, 3).toUpperCase(),
    weekday: 'Fecha',
    full: clean,
  };
}

export const UpcomingFixturesSection: React.FC = () => {
  const { content } = useSiteContent();
  const fixtures = content.fixtures || [];
  const events = content.events || [];
  const shieldSrc = getClubShieldUrl(content.clubInfo);

  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [viewTab, setViewTab] = useState<'partidos' | 'eventos'>('partidos');
  const [remindedIds, setRemindedIds] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('mc_fixture_reminders_v1');
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {};
  });

  const sortedFixtures = useMemo(() => {
    return [...fixtures].sort(
      (a, b) => parseFixtureTimestamp(a.dateISO, a.time) - parseFixtureTimestamp(b.dateISO, b.time)
    );
  }, [fixtures]);

  const filteredFixtures = useMemo(() => {
    if (selectedCategory === 'Todas') return sortedFixtures;
    return sortedFixtures.filter((f) => f.category === selectedCategory);
  }, [sortedFixtures, selectedCategory]);

  // Real next scheduled match across selected category (or all categories) for live countdown
  const nextScheduledMatch = useMemo(() => {
    const now = Date.now();
    const pool = filteredFixtures.length > 0 ? filteredFixtures : sortedFixtures;
    const future = pool.find(
      (f) => f.status !== 'Finalizado' && parseFixtureTimestamp(f.dateISO, f.time) > now
    );
    return future || pool.find((f) => f.status !== 'Finalizado') || pool[0] || null;
  }, [filteredFixtures, sortedFixtures]);

  const [countdown, setCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    if (!nextScheduledMatch) return;
    const compute = () => {
      const target = parseFixtureTimestamp(nextScheduledMatch.dateISO, nextScheduledMatch.time);
      const diff = Math.max(0, target - Date.now());
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const minutes = Math.floor((diff / (1000 * 60)) % 60);
      const seconds = Math.floor((diff / 1000) % 60);
      setCountdown({ days, hours, minutes, seconds });
    };
    compute();
    const timer = window.setInterval(compute, 1000);
    return () => window.clearInterval(timer);
  }, [nextScheduledMatch]);

  const toggleReminder = (id: string) => {
    playUiClick();
    setRemindedIds((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem('mc_fixture_reminders_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const downloadFixtureIcs = (fix: CategoryFixture) => {
    playUiClick();
    const ts = parseFixtureTimestamp(fix.dateISO, fix.time);
    const start = new Date(ts);
    const end = new Date(ts + 2 * 60 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    const fmt = (d: Date) =>
      `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(
        d.getMinutes()
      )}00`;

    const summary = `Club MC (${fix.category}) vs ${fix.opponent}`;
    const desc = `${fix.competition}${fix.callupTime ? ` · Citación jugadores: ${fix.callupTime}` : ''}`;
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Club MC Emprender//Fixture//ES',
      'BEGIN:VEVENT',
      `UID:${fix.id}@mcemprender.web.app`,
      `DTSTAMP:${fmt(new Date())}Z`,
      `DTSTART:${fmt(start)}`,
      `DTEND:${fmt(end)}`,
      `SUMMARY:${summary}`,
      `DESCRIPTION:${desc}`,
      `LOCATION:${fix.venue}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Partido-MC-${fix.category}-${fix.opponent.replace(/\s+/g, '-')}.ics`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Todas: fixtures.length };
    for (const cat of FIXTURE_CATEGORIES) {
      counts[cat] = fixtures.filter((f) => f.category === cat).length;
    }
    return counts;
  }, [fixtures]);

  return (
    <section id="proximos-partidos" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto scroll-mt-20">
      <div id="calendario" className="scroll-mt-24" />
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between mb-8 pb-6 border-b border-slate-200 dark:border-neutral-800 gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6002B] uppercase tracking-wider mb-2">
            <Trophy className="w-3.5 h-3.5" />
            <span>Fixture Oficial de Todas las Categorías</span>
            <span aria-hidden="true">·</span>
            <span>Sub-7 a Primer Plantel</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold font-display text-slate-900 dark:text-white tracking-tight">
            PRÓXIMOS PARTIDOS & AGENDA
          </h2>
          <p className="text-sm text-slate-600 dark:text-neutral-400 mt-1 max-w-2xl">
            Consulta fecha, hora de citación, cancha y rival de cada categoría formativa y del Primer Plantel en tiempo real.
          </p>
        </div>

        {/* Switcher between Matches and Institutional Events */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/80 dark:bg-neutral-900 border border-slate-300 dark:border-neutral-800 rounded-xl self-start lg:self-auto">
          <button
            type="button"
            onClick={() => {
              playUiClick();
              setViewTab('partidos');
            }}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              viewTab === 'partidos'
                ? 'bg-[#E6002B] text-white shadow-sm'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Próximos Partidos ({fixtures.length})
          </button>
          <button
            type="button"
            onClick={() => {
              playUiClick();
              setViewTab('eventos');
            }}
            className={`px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
              viewTab === 'eventos'
                ? 'bg-[#E6002B] text-white shadow-sm'
                : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Clínicas & Eventos ({events.length})
          </button>
        </div>
      </div>

      {viewTab === 'partidos' ? (
        <>
          {/* Real Live Countdown Banner to Next Match */}
          {nextScheduledMatch && (
            <div className="mb-8 rounded-2xl bg-gradient-to-r from-slate-900 via-[#13080C] to-slate-950 border border-[#E6002B]/40 p-5 sm:p-6 text-white shadow-xl relative overflow-hidden">
              <div className="absolute -right-12 -top-12 w-56 h-56 bg-[#E6002B]/20 rounded-full blur-3xl pointer-events-none" />
              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#E6002B] text-[11px] font-mono font-bold uppercase tracking-wider">
                    <span>Próximo Encuentro · {nextScheduledMatch.category}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <div className="flex items-center gap-2.5">
                      <img
                        src={shieldSrc}
                        alt="Club MC"
                        className="w-9 h-9 object-contain"
                        onError={(e) => {
                          e.currentTarget.src = '/logo-mc-shield.png';
                        }}
                      />
                      <span className="text-xl sm:text-2xl font-black font-display tracking-wide">
                        CLUB MC ({nextScheduledMatch.category.toUpperCase()})
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded bg-white/10 text-xs font-mono font-bold text-[#FF4D6D]">
                      VS
                    </span>
                    <span className="text-xl sm:text-2xl font-black font-display tracking-wide text-neutral-200">
                      {nextScheduledMatch.opponent.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-300 pt-1">
                    <span className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#E6002B]" />
                      {formatHumanDate(nextScheduledMatch.dateISO).full}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-[#E6002B]" />
                      {nextScheduledMatch.time} hs
                      {nextScheduledMatch.callupTime && (
                        <span className="text-emerald-400 font-semibold">
                          (Citación {nextScheduledMatch.callupTime})
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#E6002B]" />
                      {nextScheduledMatch.venue}
                    </span>
                  </div>
                </div>

                {/* Live Real-Time Countdown */}
                <div className="grid grid-cols-4 gap-2 sm:gap-3 shrink-0">
                  {[
                    { value: countdown.days, label: 'Días' },
                    { value: countdown.hours, label: 'Horas' },
                    { value: countdown.minutes, label: 'Min' },
                    { value: countdown.seconds, label: 'Seg' },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="px-3 py-2.5 sm:px-4 sm:py-3 rounded-xl bg-white/8 border border-white/15 text-center min-w-[62px]"
                    >
                      <span className="text-xl sm:text-2xl font-black font-mono tabular-nums text-white block leading-none">
                        {String(unit.value).padStart(2, '0')}
                      </span>
                      <span className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 mt-1 block">
                        {unit.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Category Filter Pills (All Categories: Primer Plantel + Sub-19 down to Sub-7) */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-6 no-scrollbar">
            {['Todas', ...FIXTURE_CATEGORIES].map((cat) => {
              const active = selectedCategory === cat;
              const count = categoryCounts[cat] ?? 0;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    playUiClick();
                    setSelectedCategory(cat);
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all cursor-pointer border ${
                    active
                      ? 'bg-[#E6002B] border-[#E6002B] text-white shadow-md shadow-[#E6002B]/25'
                      : 'bg-white dark:bg-neutral-900 border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 hover:border-[#E6002B]/50'
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 dark:bg-neutral-800 text-slate-500 dark:text-neutral-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Fixture Cards Grid */}
          {filteredFixtures.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-neutral-300">
                No hay partidos programados en este momento para {selectedCategory}.
              </p>
              <p className="text-xs text-slate-500 dark:text-neutral-500 mt-1">
                Selecciona "Todas" las categorías o revisa las alertas del club para nuevas programaciones.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredFixtures.map((fix) => {
                const dateMeta = formatHumanDate(fix.dateISO);
                const isFinished = fix.status === 'Finalizado';
                const isLive = fix.status === 'En Juego';
                return (
                  <div
                    key={fix.id}
                    className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B]/50 rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-xs dark:shadow-none transition-all"
                  >
                    <div>
                      {/* Top Row: Category Badge + Competition + Condition */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-[#E6002B]/12 border border-[#E6002B]/30 text-[#E6002B] dark:text-[#FF4D6D] text-xs font-mono font-black uppercase">
                            {fix.category}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-neutral-400 font-medium truncate">
                            {fix.competition}
                          </span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                            isLive
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 animate-pulse'
                              : isFinished
                              ? 'bg-slate-200 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300'
                              : fix.isHome
                              ? 'bg-slate-100 dark:bg-neutral-900 text-slate-700 dark:text-neutral-300 border border-slate-200 dark:border-neutral-800'
                              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25'
                          }`}
                        >
                          {isLive ? 'En Juego' : isFinished ? 'Finalizado' : fix.isHome ? 'Local' : 'Visitante'}
                        </span>
                      </div>

                      {/* Teams & Date Row */}
                      <div className="flex items-center gap-4">
                        <div className="w-14 h-16 rounded-xl bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 flex flex-col items-center justify-center shrink-0">
                          <span className="text-[10px] font-mono font-bold text-[#E6002B] uppercase">
                            {dateMeta.month}
                          </span>
                          <span className="text-xl font-black font-display text-slate-900 dark:text-white leading-none my-0.5">
                            {dateMeta.day}
                          </span>
                          <span className="text-[10px] text-slate-500 dark:text-neutral-400">
                            {dateMeta.weekday}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-base sm:text-lg font-black font-display text-slate-900 dark:text-white truncate">
                              Club MC ({fix.category})
                            </span>
                            {(isFinished || isLive) && typeof fix.scoreMC === 'number' && (
                              <span className="text-lg font-black font-mono text-[#E6002B]">
                                {fix.scoreMC}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-0.5">
                            <span className="text-sm sm:text-base font-bold font-display text-slate-600 dark:text-neutral-300 truncate">
                              vs {fix.opponent}
                            </span>
                            {(isFinished || isLive) && typeof fix.scoreOpponent === 'number' && (
                              <span className="text-lg font-black font-mono text-slate-500 dark:text-neutral-400">
                                {fix.scoreOpponent}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Footer Info + Actions */}
                    <div className="pt-3 border-t border-slate-100 dark:border-neutral-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-neutral-400">
                        <span className="flex items-center gap-1 font-mono font-semibold text-slate-800 dark:text-neutral-200">
                          <Clock className="w-3.5 h-3.5 text-[#E6002B]" />
                          {fix.time}
                        </span>
                        {fix.callupTime && (
                          <span className="flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                            <Users className="w-3 h-3" />
                            Citación {fix.callupTime}
                          </span>
                        )}
                        <span className="flex items-center gap-1 truncate max-w-[200px]">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{fix.venue}</span>
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 ml-auto">
                        <button
                          type="button"
                          onClick={() => toggleReminder(fix.id)}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                            remindedIds[fix.id]
                              ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                          title="Recordar este partido"
                        >
                          <Bell className="w-3 h-3" />
                          <span>{remindedIds[fix.id] ? 'Activo' : 'Recordar'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadFixtureIcs(fix)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-[#E6002B]/50 text-slate-800 dark:text-neutral-200 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Guardar en el calendario del celular (.ics)"
                        >
                          <Download className="w-3 h-3 text-[#E6002B]" />
                          <span>Agendar</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Institutional Events & Clinics Tab */
        <div className="space-y-4">
          {events.map((ev) => (
            <div
              key={ev.id}
              className="bg-white dark:bg-[#0C0C0E] border border-slate-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold uppercase text-[#E6002B]">
                    {ev.category}
                  </span>
                  {ev.registrationOpen && (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                      Convocatoria Abierta
                    </span>
                  )}
                </div>
                <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                  {ev.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-neutral-400 max-w-2xl">
                  {ev.description}
                </p>
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-neutral-500 pt-1">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#E6002B]" />
                    {ev.date}
                  </span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#E6002B]" />
                    {ev.time}
                  </span>
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#E6002B]" />
                    {ev.location}
                  </span>
                </div>
              </div>
              <a
                href="#contacto"
                onClick={playUiClick}
                className="px-4 py-2 rounded-xl bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-bold uppercase tracking-wider shrink-0 self-start sm:self-center"
              >
                Consultar Cupo
              </a>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
