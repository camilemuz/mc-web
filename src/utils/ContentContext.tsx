import React, { createContext, useContext, useState, useEffect } from 'react';
import { doc, onSnapshot, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  db,
  auth,
  OperationType,
  handleFirestoreError,
  stripUndefined,
} from '../firebase';
import {
  ASSETS as DEFAULT_ASSETS,
  HERO as DEFAULT_HERO,
  SQUADS_DATA as DEFAULT_SQUADS,
  METHOD_STEPS as DEFAULT_METHOD_STEPS,
  METHOD_METRICS as DEFAULT_METHOD_METRICS,
  STAFF_DATA as DEFAULT_STAFF,
  MEMBERSHIPS_DATA as DEFAULT_MEMBERSHIPS,
  FAQ_DATA as DEFAULT_FAQ,
  DOMAINS as DEFAULT_DOMAINS,
  CLAIMS as DEFAULT_CLAIMS,
  SquadItem,
} from '../content';
export type { SquadItem };
import { EVENTS_DATA as DEFAULT_EVENTS } from '../data/mockData';
import { ClubAlert, ClubEvent, CategoryFixture, FixtureCategory } from '../types';

export interface HeroData {
  headline: string[];
  lede: string;
  cta: string;
  badge: [string, string, string];
  learners: { value: string; label: string };
  sessions: { value: string; label: string };
  dataPoints: { value: string; label: string };
  avgScore: { value: string; label: string };
  insight: { kicker: string; title: string };
  videoUrl?: string;
  videoPosterUrl?: string;
}

export interface MethodStep {
  step: string;
  title: string;
  body: string;
}

export interface MethodMetric {
  value: number;
  suffix: string;
  label: string;
}

export interface StaffMember {
  name: string;
  role: string;
  line: string;
  badge: string;
}

export interface MembershipPlan {
  id: string;
  name: string;
  monthly: number;
  annual?: number;
  tagline: string;
  features: string[];
  cta: string;
  featured: boolean;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface ClubInfo {
  clubName: string;
  coachName: string;
  season: string;
  slogan: string;
  whatsapp: string;
  phone: string;
  email: string;
  complexName: string;
  zone: string;
  address: string;
  scheduleGroup1: string;
  scheduleGroup2: string;
  schedule: string;
  mapsUrl: string;
  instagram: string;
  facebook: string;
  shieldUrl?: string;
  qrPaymentUrl?: string;
  qrAccountHolder?: string;
  qrBankNote?: string;
}

export const DEFAULT_SHIELD_URL = '/logo-mc-shield.png';

export function getClubShieldUrl(clubInfo?: Partial<ClubInfo>): string {
  const custom = clubInfo?.shieldUrl?.trim();
  return custom && custom.length > 0 ? custom : DEFAULT_SHIELD_URL;
}

export interface AboutPillar {
  id: string;
  title: string;
  description: string;
}

export interface AboutUsData {
  kicker: string;
  title: string;
  subtitle: string;
  missionTitle: string;
  missionBody: string;
  visionTitle: string;
  visionBody: string;
  pillars: AboutPillar[];
}

export const DEFAULT_ABOUT_US: AboutUsData = {
  kicker: 'Identidad Institucional · Club MC',
  title: 'FORMAMOS PERSONAS, PROYECTAMOS TALENTOS',
  subtitle:
    'Más que una escuela de fútbol: una comunidad formativa en Bolivia que acompaña el crecimiento integral de cada niño y joven hacia el fútbol profesional.',
  missionTitle: 'Misión',
  missionBody:
    'Formar integralmente a niños y jóvenes a través del deporte, potenciando sus habilidades deportivas junto con su desarrollo emocional, espiritual y social.',
  visionTitle: 'Visión',
  visionBody:
    'Consolidarnos como un club referente en Bolivia que proyecte a jóvenes talentos hacia la máxima categoría del fútbol profesional, brindándoles las herramientas necesarias para representar al país mientras crecemos y evolucionamos junto a ellos.',
  pillars: [
    {
      id: 'deportivo',
      title: 'Deportivo',
      description:
        'Metodología táctica y técnica avalada por la FBF para maximizar el potencial competitivo desde la base hasta la élite.',
    },
    {
      id: 'emocional',
      title: 'Emocional',
      description:
        'Acompañamiento para fortalecer la confianza, el autocontrol, la disciplina y la resiliencia dentro y fuera de la cancha.',
    },
    {
      id: 'espiritual',
      title: 'Espiritual',
      description:
        'Formación en valores, propósito de vida, humildad en la victoria y gratitud en cada etapa del proceso formativo.',
    },
    {
      id: 'social',
      title: 'Social',
      description:
        'Trabajo en equipo, respeto mutuo y sentido de pertenencia junto a familias comprometidas con el sueño de cada jugador.',
    },
  ],
};

export interface HeroPlayer {
  id: string;
  name: string;
  nickname: string;
  number: number;
  position: string;
  category: string;
  role: string;
  image: string;
}

export const DEFAULT_HERO_PLAYERS: HeroPlayer[] = [
  {
    id: 'p-2',
    name: 'Lucas Benítez',
    nickname: 'El Mago',
    number: 10,
    position: 'Mediocampista',
    category: 'Primer Plantel',
    role: 'Capitán & Creador',
    image: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'p-1',
    name: 'Mateo Valenzuela',
    nickname: 'El Rayo',
    number: 9,
    position: 'Delantero',
    category: 'Primer Plantel',
    role: 'Goleador Implacable',
    image: 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'p-3',
    name: 'Joaquín Navarro',
    nickname: 'El Muro',
    number: 2,
    position: 'Defensa',
    category: 'Primer Plantel',
    role: 'Líder de Zaga',
    image: 'https://images.unsplash.com/photo-1517466787929-bc90951d0974?auto=format&fit=crop&w=800&q=80',
  },
  {
    id: 'p-4',
    name: 'Tomás Herrera',
    nickname: 'San Tomás',
    number: 1,
    position: 'Arquero',
    category: 'Primer Plantel',
    role: 'Cerrojo del Arco',
    image: 'https://images.unsplash.com/photo-1543351611-58f69d7c1781?auto=format&fit=crop&w=800&q=80',
  },
];

export interface ClubBranch {
  id: string;
  name: string;
  zone: string;
  address: string;
  scheduleGroup1: string;
  scheduleGroup2: string;
  daysNote: string;
  statusBadge: string;
  mapsUrl: string;
  mapQuery?: string;
  active: boolean;
  isPrimary?: boolean;
}

export const DEFAULT_BRANCHES: ClubBranch[] = [
  {
    id: 'branch-alto-obrajes',
    name: 'Sede Alto Obrajes',
    zone: 'Alto Obrajes',
    address: 'Alto Obrajes, La Paz, Bolivia',
    scheduleGroup1: 'Sub 7 a Sub 13: 15:00 a 16:30',
    scheduleGroup2: 'Sub 15 a Sub 19: 16:30 a 18:00',
    daysNote: '¡Iniciamos desde el miércoles!',
    statusBadge: 'Nueva · Inicia Miércoles',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Alto+Obrajes+La+Paz+Bolivia',
    mapQuery: 'Alto Obrajes, La Paz, Bolivia',
    active: true,
    isPrimary: true,
  },
  {
    id: 'branch-achumani',
    name: 'Sede Achumani',
    zone: 'Achumani',
    address: 'Achumani, Zona Sur, La Paz, Bolivia',
    scheduleGroup1: 'Sub 7 a Sub 13: 15:00 a 16:30',
    scheduleGroup2: 'Sub 15 a Sub 19: 16:30 a 18:00',
    daysNote: '¡Iniciamos desde el miércoles!',
    statusBadge: 'Nueva · Inicia Miércoles',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Achumani+La+Paz+Bolivia',
    mapQuery: 'Achumani, La Paz, Bolivia',
    active: true,
    isPrimary: false,
  },
  {
    id: 'branch-litoral',
    name: 'Complejo Deportivo Social Litoral',
    zone: 'Bajo Següencoma',
    address: 'Complejo Deportivo Social Litoral, Bajo Següencoma, La Paz, Bolivia',
    scheduleGroup1: 'Sub 7 a Sub 13: 15:00 a 16:30',
    scheduleGroup2: 'Sub 15 a Sub 19: 16:30 a 18:00',
    daysNote: 'Sede histórica · Entrenamientos regulares',
    statusBadge: 'Sede Activa',
    mapsUrl:
      'https://www.google.com/maps/place/Club+Social+y+Deportivo+Litoral/@-16.5398691,-68.100557,18z/data=!4m6!3m5!1s0x915f20d982f7e719:0x9caa6c5f5a817b92!8m2!3d-16.5405556!4d-68.1008333!16s%2Fg%2F1tdygpvq',
    mapQuery: 'Club Social y Deportivo Litoral, Bajo Següencoma, La Paz, Bolivia',
    active: true,
    isPrimary: false,
  },
];

export const FIXTURE_CATEGORIES: FixtureCategory[] = [
  'Primer Plantel',
  'Sub-19',
  'Sub-17',
  'Sub-15',
  'Sub-13',
  'Sub-11',
  'Sub-9',
  'Sub-7',
];

function futureIsoDate(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DEFAULT_FIXTURES: CategoryFixture[] = [
  {
    id: 'fix-1',
    category: 'Primer Plantel',
    opponent: 'Deportivo Central',
    competition: 'Torneo Oficial · Primera A',
    dateISO: futureIsoDate(4),
    time: '15:30',
    venue: 'Complejo Deportivo Social Litoral',
    isHome: true,
    status: 'Programado',
    callupTime: '14:15',
  },
  {
    id: 'fix-2',
    category: 'Sub-19',
    opponent: 'Academia Bolívar Sur',
    competition: 'Liga Juvenil Paceña · Fecha 8',
    dateISO: futureIsoDate(3),
    time: '11:00',
    venue: 'Sede Alto Obrajes',
    isHome: true,
    status: 'Programado',
    callupTime: '10:00',
  },
  {
    id: 'fix-3',
    category: 'Sub-17',
    opponent: 'The Strongest Formativas',
    competition: 'Torneo Asociación La Paz',
    dateISO: futureIsoDate(3),
    time: '09:30',
    venue: 'Complejo Achumani',
    isHome: false,
    status: 'Programado',
    callupTime: '08:30',
  },
  {
    id: 'fix-4',
    category: 'Sub-15',
    opponent: 'Always Ready Cantera',
    competition: 'Torneo Asociación La Paz',
    dateISO: futureIsoDate(5),
    time: '14:30',
    venue: 'Sede Achumani',
    isHome: true,
    status: 'Programado',
    callupTime: '13:45',
  },
  {
    id: 'fix-5',
    category: 'Sub-13',
    opponent: 'ABB Formativo',
    competition: 'Copa Semillero La Paz',
    dateISO: futureIsoDate(5),
    time: '10:30',
    venue: 'Complejo Deportivo Social Litoral',
    isHome: true,
    status: 'Programado',
    callupTime: '09:45',
  },
  {
    id: 'fix-6',
    category: 'Sub-11',
    opponent: 'Escuela Municipal Sur',
    competition: 'Festival Formativo Sub-11',
    dateISO: futureIsoDate(6),
    time: '09:00',
    venue: 'Sede Alto Obrajes',
    isHome: true,
    status: 'Programado',
    callupTime: '08:20',
  },
  {
    id: 'fix-7',
    category: 'Sub-9',
    opponent: 'Club Tenis La Paz',
    competition: 'Liga Infantil Zona Sur',
    dateISO: futureIsoDate(6),
    time: '10:15',
    venue: 'Sede Achumani',
    isHome: true,
    status: 'Programado',
    callupTime: '09:30',
  },
  {
    id: 'fix-8',
    category: 'Sub-7',
    opponent: 'Tigres del Sur',
    competition: 'Encuentro Iniciación Sub-7',
    dateISO: futureIsoDate(6),
    time: '11:15',
    venue: 'Sede Alto Obrajes',
    isHome: true,
    status: 'Programado',
    callupTime: '10:40',
  },
];

export interface SectionVisibility {
  liveMatchCenter: boolean;
  memberCard: boolean;
  mvpPoll: boolean;
  arcadeGames: boolean;
}

export const DEFAULT_SECTION_VISIBILITY: SectionVisibility = {
  liveMatchCenter: false,
  memberCard: false,
  mvpPoll: true,
  arcadeGames: true,
};

export interface SiteContentState {
  hero: HeroData;
  aboutUs: AboutUsData;
  heroPlayers: HeroPlayer[];
  squads: SquadItem[];
  methodSteps: MethodStep[];
  methodMetrics: MethodMetric[];
  staff: StaffMember[];
  memberships: MembershipPlan[];
  faq: FaqItem[];
  domains: string[];
  claims: string[];
  clubInfo: ClubInfo;
  branches: ClubBranch[];
  events: ClubEvent[];
  fixtures: CategoryFixture[];
  clubAlerts: ClubAlert[];
  sectionVisibility: SectionVisibility;
}

export const DEFAULT_CLUB_INFO: ClubInfo = {
  clubName: 'Club MC Emprender & Escuela de Fútbol Martín Careaga',
  coachName: 'Martín Careaga',
  season: 'Temporada 2026/27',
  slogan: 'Cumpliendo Sueños',
  whatsapp: '+591 76543210',
  phone: '+591 2 2456789',
  email: 'contacto@martincareaga.com',
  complexName: 'Sede Alto Obrajes',
  zone: 'Alto Obrajes',
  address: 'Alto Obrajes, La Paz, Bolivia',
  scheduleGroup1: 'Sub 7 a Sub 13: 15:00 a 16:30',
  scheduleGroup2: 'Sub 15 a Sub 19: 16:30 a 18:00',
  schedule: 'Sub 7 a Sub 13: 15:00 a 16:30 | Sub 15 a Sub 19: 16:30 a 18:00',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Alto+Obrajes+La+Paz+Bolivia',
  instagram: 'https://instagram.com/clubcareagamc',
  facebook: 'https://facebook.com/clubcareagamc',
  shieldUrl: DEFAULT_SHIELD_URL,
  qrPaymentUrl: '',
  qrAccountHolder: 'Club MC Emprender · Martín Careaga',
  qrBankNote: 'Pago QR Simple Bolivia (habilitado para todos los bancos y billeteras móviles)',
};

const INITIAL_CONTENT: SiteContentState = {
  hero: {
    headline: [...DEFAULT_HERO.headline],
    lede: DEFAULT_HERO.lede,
    cta: DEFAULT_HERO.cta,
    badge: [...DEFAULT_HERO.badge] as [string, string, string],
    learners: { ...DEFAULT_HERO.learners },
    sessions: { ...DEFAULT_HERO.sessions },
    dataPoints: { ...DEFAULT_HERO.dataPoints },
    avgScore: { ...DEFAULT_HERO.avgScore },
    insight: { ...DEFAULT_HERO.insight },
    videoUrl: DEFAULT_ASSETS.video.film,
    videoPosterUrl: DEFAULT_ASSETS.video.poster,
  },
  aboutUs: {
    ...DEFAULT_ABOUT_US,
    pillars: DEFAULT_ABOUT_US.pillars.map((p) => ({ ...p })),
  },
  heroPlayers: DEFAULT_HERO_PLAYERS.map((p) => ({ ...p })),
  squads: DEFAULT_SQUADS.map((s) => ({ ...s, metrics: s.metrics.map((m) => ({ ...m })) })),
  methodSteps: DEFAULT_METHOD_STEPS.map((s) => ({ ...s })),
  methodMetrics: DEFAULT_METHOD_METRICS.map((m) => ({ ...m })),
  staff: DEFAULT_STAFF.map((st) => ({ ...st })),
  memberships: DEFAULT_MEMBERSHIPS.map((mem) => ({ ...mem, features: [...mem.features] })),
  faq: DEFAULT_FAQ.map((f) => ({ ...f })),
  domains: [...DEFAULT_DOMAINS],
  claims: [...DEFAULT_CLAIMS],
  clubInfo: { ...DEFAULT_CLUB_INFO },
  branches: DEFAULT_BRANCHES.map((b) => ({ ...b })),
  events: DEFAULT_EVENTS.map((e) => ({ ...e })),
  fixtures: DEFAULT_FIXTURES.map((f) => ({ ...f, opponent: f.opponent.trim() })),
  clubAlerts: [],
  sectionVisibility: { ...DEFAULT_SECTION_VISIBILITY },
};

const STORAGE_KEY = 'mc_site_content_dynamic_v6';

export function normalizeBranches(
  list: Partial<ClubBranch>[],
  options?: { preserveWhitespace?: boolean }
): ClubBranch[] {
  const preserve = Boolean(options?.preserveWhitespace);
  const cleaned = list
    .filter((b) => Boolean(b) && (preserve || Boolean(b.name || b.zone)))
    .map((b, idx) => {
      const formatText = (val: unknown, fallback: string, maxLen: number) => {
        const raw = val === undefined || val === null ? fallback : String(val);
        if (preserve) {
          return raw.slice(0, maxLen);
        }
        const trimmed = raw.trim();
        return (trimmed.length > 0 ? trimmed : fallback).slice(0, maxLen);
      };

      const name = formatText(b.name, `Sede ${idx + 1}`, 120);
      const zone = formatText(b.zone, 'La Paz', 80);
      const address = formatText(b.address, `${name || `Sede ${idx + 1}`}, ${zone || 'La Paz'}, La Paz, Bolivia`, 220);
      const fallbackMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${(name || `Sede ${idx + 1}`).trim()}, ${(zone || 'La Paz').trim()}, La Paz, Bolivia`
      )}`;
      return {
        id: String(b.id || `branch-${idx + 1}`).trim() || `branch-${idx + 1}`,
        name,
        zone,
        address,
        scheduleGroup1: formatText(b.scheduleGroup1, 'Sub 7 a Sub 13: 15:00 a 16:30', 120),
        scheduleGroup2: formatText(b.scheduleGroup2, 'Sub 15 a Sub 19: 16:30 a 18:00', 120),
        daysNote:
          b.daysNote === undefined || b.daysNote === null
            ? ''
            : preserve
              ? String(b.daysNote).slice(0, 140)
              : String(b.daysNote).trim().slice(0, 140),
        statusBadge: formatText(
          b.statusBadge,
          b.active !== false ? 'Sede Activa' : 'Pausada',
          48
        ),
        mapsUrl: formatText(b.mapsUrl, fallbackMaps, 500),
        mapQuery: formatText(b.mapQuery, `${(zone || 'La Paz').trim()}, La Paz, Bolivia`, 180),
        active: typeof b.active === 'boolean' ? b.active : true,
        isPrimary: Boolean(b.isPrimary),
      };
    });

  if (cleaned.length === 0) {
    return DEFAULT_BRANCHES.map((b) => ({ ...b }));
  }

  const hasPrimary = cleaned.some((b) => b.isPrimary);
  if (!hasPrimary) {
    const firstActiveIdx = cleaned.findIndex((b) => b.active);
    const primaryIdx = firstActiveIdx >= 0 ? firstActiveIdx : 0;
    cleaned[primaryIdx] = { ...cleaned[primaryIdx], isPrimary: true };
  }
  return cleaned;
}

function mergeWithInitial(parsed: Partial<SiteContentState>): SiteContentState {
  const heroMerged = { ...INITIAL_CONTENT.hero, ...(parsed.hero || {}) };
  if (
    heroMerged.headline &&
    heroMerged.headline.some(
      (w: string) => w.toLowerCase().includes('táctica') || w.toLowerCase().includes('tactica')
    )
  ) {
    heroMerged.headline = [...INITIAL_CONTENT.hero.headline];
  }

  const heroPlayersMerged =
    parsed.heroPlayers && parsed.heroPlayers.length > 0
      ? parsed.heroPlayers
      : INITIAL_CONTENT.heroPlayers;

  const membershipsMerged =
    parsed.memberships && parsed.memberships.length > 0
      ? parsed.memberships
          .filter(
            (m) =>
              m.id !== 'elite' &&
              !String(m.name || '').toLowerCase().includes('primer plantel')
          )
          .map((m) => ({ ...m, features: m.features || [] }))
      : INITIAL_CONTENT.memberships;

  const branchesMerged =
    Array.isArray(parsed.branches) && parsed.branches.length > 0
      ? normalizeBranches(parsed.branches)
      : INITIAL_CONTENT.branches.map((b) => ({ ...b }));

  const fixturesMerged: CategoryFixture[] =
    Array.isArray(parsed.fixtures) && parsed.fixtures.length > 0
      ? parsed.fixtures.map((f, idx): CategoryFixture => ({
          id: String(f.id || `fix-${idx + 1}`),
          category: FIXTURE_CATEGORIES.includes(f.category as FixtureCategory)
            ? (f.category as FixtureCategory)
            : 'Primer Plantel',
          opponent: String(f.opponent || 'Rival por confirmar').trim().slice(0, 120),
          competition: String(f.competition || 'Torneo Oficial').trim().slice(0, 120),
          dateISO: String(f.dateISO || futureIsoDate(3)).slice(0, 20),
          time: String(f.time || '15:00').slice(0, 20),
          venue: String(f.venue || 'Sede Alto Obrajes').slice(0, 160),
          isHome: typeof f.isHome === 'boolean' ? f.isHome : true,
          status:
            f.status === 'En Juego' || f.status === 'Finalizado' ? f.status : 'Programado',
          scoreMC: typeof f.scoreMC === 'number' ? f.scoreMC : undefined,
          scoreOpponent: typeof f.scoreOpponent === 'number' ? f.scoreOpponent : undefined,
          callupTime: f.callupTime ? String(f.callupTime).slice(0, 20) : undefined,
        }))
      : INITIAL_CONTENT.fixtures.map((f) => ({ ...f }));

  const squadsMerged: SquadItem[] =
    Array.isArray(parsed.squads) && parsed.squads.length > 0
      ? parsed.squads.map((s) => {
          const isPrimerPlantel =
            s.id === 'primer-plantel' ||
            String(s.name || '').toLowerCase().includes('primer plantel');
          const existingLabel = typeof s.durationLabel === 'string' ? s.durationLabel.trim() : '';
          if (existingLabel) {
            return {
              ...s,
              durationLabel: existingLabel,
              metrics: Array.isArray(s.metrics) ? s.metrics : [],
            };
          }
          return {
            ...s,
            minutes: isPrimerPlantel ? 150 : 90,
            durationLabel: isPrimerPlantel ? '2 a 3 hs (o 1h 30min)' : '1h 30min',
            metrics: Array.isArray(s.metrics) ? s.metrics : [],
          };
        })
      : INITIAL_CONTENT.squads.map((s) => ({ ...s, metrics: s.metrics.map((m) => ({ ...m })) }));

  return {
    ...INITIAL_CONTENT,
    ...parsed,
    hero: heroMerged,
    aboutUs: {
      ...INITIAL_CONTENT.aboutUs,
      ...(parsed.aboutUs || {}),
      pillars:
        parsed.aboutUs?.pillars && parsed.aboutUs.pillars.length > 0
          ? parsed.aboutUs.pillars
          : INITIAL_CONTENT.aboutUs.pillars,
    },
    heroPlayers: heroPlayersMerged,
    squads: squadsMerged,
    memberships: membershipsMerged,
    branches: branchesMerged,
    fixtures: fixturesMerged,
    clubAlerts: Array.isArray(parsed.clubAlerts) ? parsed.clubAlerts.slice(0, 30) : [],
    sectionVisibility: {
      ...DEFAULT_SECTION_VISIBILITY,
      ...(parsed.sectionVisibility || {}),
    },
    clubInfo: {
      ...INITIAL_CONTENT.clubInfo,
      ...(parsed.clubInfo || {}),
    },
  };
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error';

interface ContentContextType {
  content: SiteContentState;
  isSyncedCloud: boolean;
  contentSyncState: SyncStatus;
  updateHero: (hero: Partial<HeroData>) => void;
  updateAboutUs: (about: Partial<AboutUsData>) => void;
  updateHeroPlayers: (players: HeroPlayer[]) => void;
  updateSquads: (squads: SquadItem[]) => void;
  updateMethodSteps: (steps: MethodStep[]) => void;
  updateMethodMetrics: (metrics: MethodMetric[]) => void;
  updateStaff: (staff: StaffMember[]) => void;
  updateMemberships: (memberships: MembershipPlan[]) => void;
  updateFaq: (faq: FaqItem[]) => void;
  updateDomains: (domains: string[]) => void;
  updateClaims: (claims: string[]) => void;
  updateClubInfo: (info: Partial<ClubInfo>) => void;
  updateBranches: (branches: ClubBranch[]) => void;
  updateEvents: (events: ClubEvent[]) => void;
  updateFixtures: (fixtures: CategoryFixture[]) => void;
  updateClubAlerts: (alerts: ClubAlert[]) => void;
  updateSectionVisibility: (patch: Partial<SectionVisibility>) => void;
  resetAllContent: () => void;
  exportContentJson: () => string;
  importContentJson: (jsonString: string) => boolean;
}

const globalForContent = globalThis as typeof globalThis & {
  __MC_CONTENT_CONTEXT__?: React.Context<ContentContextType | undefined>;
};

const ContentContext =
  globalForContent.__MC_CONTENT_CONTEXT__ ??
  (globalForContent.__MC_CONTENT_CONTEXT__ = createContext<ContentContextType | undefined>(
    undefined
  ));

export const ContentProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isSyncedCloud, setIsSyncedCloud] = useState(false);
  const [contentSyncState, setContentSyncState] = useState<SyncStatus>('idle');
  const saveTimerRef = React.useRef<number | null>(null);
  const lastLocalWriteAtRef = React.useRef<number>(0);

  const [content, setContent] = useState<SiteContentState>(() => {
    try {
      [
        'mc_site_content',
        'mc_site_content_dynamic_v1',
        'mc_site_content_dynamic_v2',
        'mc_site_content_dynamic_v3',
      ].forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch {
          /* ignore */
        }
      });

      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return mergeWithInitial(JSON.parse(saved));
      }
    } catch {
      // fallback to initial
    }
    return INITIAL_CONTENT;
  });

  // Real-time Firestore listener: pushes instant CMS updates to all visitors without clearing cache
  useEffect(() => {
    const contentDocRef = doc(db, 'site_config', 'content');
    const unsubscribe = onSnapshot(
      contentDocRef,
      (snap) => {
        if (
          saveTimerRef.current !== null ||
          snap.metadata.hasPendingWrites ||
          Date.now() - lastLocalWriteAtRef.current < 2000
        ) {
          return;
        }
        if (snap.exists()) {
          const data = snap.data();
          if (data && data.payload && typeof data.payload === 'object') {
            const merged = mergeWithInitial(data.payload as Partial<SiteContentState>);
            setContent(merged);
            setIsSyncedCloud(true);
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
            } catch {
              // ignore quota error
            }
          }
        } else {
          setIsSyncedCloud(true);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'site_config/content', false);
      }
    );

    return () => {
      unsubscribe();
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const persistToCloud = (nextState: SiteContentState) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // ignore local storage quota
    }

    const currentUser = auth.currentUser;
    if (!currentUser) return;

    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }

    setContentSyncState('saving');
    saveTimerRef.current = window.setTimeout(async () => {
      saveTimerRef.current = null;
      const uid = auth.currentUser?.uid;
      if (!uid) {
        setContentSyncState('idle');
        return;
      }
      try {
        lastLocalWriteAtRef.current = Date.now();
        await setDoc(doc(db, 'site_config', 'content'), {
          kind: 'content',
          payload: stripUndefined(nextState),
          updatedBy: uid,
          updatedAt: serverTimestamp(),
        });
        lastLocalWriteAtRef.current = Date.now();
        setContentSyncState('saved');
      } catch (error) {
        setContentSyncState('error');
        handleFirestoreError(error, OperationType.WRITE, 'site_config/content', false);
      }
    }, 350);
  };

  const applyContentUpdate = (updater: (prev: SiteContentState) => SiteContentState) => {
    setContent((prev) => {
      const next = updater(prev);
      persistToCloud(next);
      return next;
    });
  };

  const updateHero = (patch: Partial<HeroData>) => {
    applyContentUpdate((prev) => ({
      ...prev,
      hero: { ...prev.hero, ...patch },
    }));
  };

  const updateAboutUs = (patch: Partial<AboutUsData>) => {
    applyContentUpdate((prev) => ({
      ...prev,
      aboutUs: { ...prev.aboutUs, ...patch },
    }));
  };

  const updateHeroPlayers = (heroPlayers: HeroPlayer[]) => {
    applyContentUpdate((prev) => ({ ...prev, heroPlayers }));
  };

  const updateSquads = (squads: SquadItem[]) => {
    applyContentUpdate((prev) => ({ ...prev, squads }));
  };

  const updateMethodSteps = (methodSteps: MethodStep[]) => {
    applyContentUpdate((prev) => ({ ...prev, methodSteps }));
  };

  const updateMethodMetrics = (methodMetrics: MethodMetric[]) => {
    applyContentUpdate((prev) => ({ ...prev, methodMetrics }));
  };

  const updateStaff = (staff: StaffMember[]) => {
    applyContentUpdate((prev) => ({ ...prev, staff }));
  };

  const updateMemberships = (memberships: MembershipPlan[]) => {
    applyContentUpdate((prev) => ({ ...prev, memberships }));
  };

  const updateFaq = (faq: FaqItem[]) => {
    applyContentUpdate((prev) => ({ ...prev, faq }));
  };

  const updateDomains = (domains: string[]) => {
    applyContentUpdate((prev) => ({ ...prev, domains }));
  };

  const updateClaims = (claims: string[]) => {
    applyContentUpdate((prev) => ({ ...prev, claims }));
  };

  const updateClubInfo = (patch: Partial<ClubInfo>) => {
    applyContentUpdate((prev) => ({
      ...prev,
      clubInfo: { ...prev.clubInfo, ...patch },
    }));
  };

  const updateBranches = (branchesInput: ClubBranch[]) => {
    const normalized = normalizeBranches(branchesInput, { preserveWhitespace: true });
    const primary = normalized.find((b) => b.isPrimary) || normalized[0];
    applyContentUpdate((prev) => ({
      ...prev,
      branches: normalized,
      clubInfo: primary
        ? {
            ...prev.clubInfo,
            complexName: primary.name,
            zone: primary.zone,
            address: primary.address,
            mapsUrl: primary.mapsUrl,
            scheduleGroup1: primary.scheduleGroup1,
            scheduleGroup2: primary.scheduleGroup2,
            schedule: `${primary.scheduleGroup1} | ${primary.scheduleGroup2}`,
          }
        : prev.clubInfo,
    }));
  };

  const updateEvents = (events: ClubEvent[]) => {
    applyContentUpdate((prev) => ({ ...prev, events }));
  };

  const updateFixtures = (fixtures: CategoryFixture[]) => {
    applyContentUpdate((prev) => ({ ...prev, fixtures }));
  };

  const updateClubAlerts = (clubAlerts: ClubAlert[]) => {
    applyContentUpdate((prev) => ({ ...prev, clubAlerts: clubAlerts.slice(0, 30) }));
  };

  const updateSectionVisibility = (patch: Partial<SectionVisibility>) => {
    applyContentUpdate((prev) => ({
      ...prev,
      sectionVisibility: {
        ...DEFAULT_SECTION_VISIBILITY,
        ...(prev.sectionVisibility || {}),
        ...patch,
      },
    }));
  };

  const resetAllContent = () => {
    applyContentUpdate(() => INITIAL_CONTENT);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const exportContentJson = () => {
    return JSON.stringify(content, null, 2);
  };

  const importContentJson = (jsonString: string): boolean => {
    try {
      const parsed = JSON.parse(jsonString);
      applyContentUpdate((prev) =>
        mergeWithInitial({
          ...prev,
          ...parsed,
          hero: { ...prev.hero, ...(parsed.hero || {}) },
          clubInfo: { ...prev.clubInfo, ...(parsed.clubInfo || {}) },
        })
      );
      return true;
    } catch {
      return false;
    }
  };

  return (
    <ContentContext.Provider
      value={{
        content,
        isSyncedCloud,
        contentSyncState,
        updateHero,
        updateAboutUs,
        updateHeroPlayers,
        updateSquads,
        updateMethodSteps,
        updateMethodMetrics,
        updateStaff,
        updateMemberships,
        updateFaq,
        updateDomains,
        updateClaims,
        updateClubInfo,
        updateBranches,
        updateEvents,
        updateFixtures,
        updateClubAlerts,
        updateSectionVisibility,
        resetAllContent,
        exportContentJson,
        importContentJson,
      }}
    >
      {children}
    </ContentContext.Provider>
  );
};

export const useSiteContent = () => {
  const context = useContext(ContentContext);
  if (!context) {
    throw new Error('useSiteContent must be used within a ContentProvider');
  }
  return context;
};
