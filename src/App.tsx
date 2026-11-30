import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Product,
  CartItem,
  Match,
  NewsArticle,
  Player,
  AcademyLead,
  ClubAlert,
  ClubAlertCategory,
} from './types';
import { Navbar } from './components/Navbar';
import { HeroSection } from './components/HeroSection';
import { HeroFigmaStage } from './components/HeroFigmaStage';
import { SectionAboutUs } from './components/SectionAboutUs';
import { SectionSquads } from './components/SectionSquads';
import { SectionMethod } from './components/SectionMethod';
import { SectionStaff } from './components/SectionStaff';
import { SectionMemberships } from './components/SectionMemberships';
import { SectionFaq } from './components/SectionFaq';
import { SiteFooter } from './components/SiteFooter';
import { VelocityMarquee } from './components/VelocityMarquee';
import { ScrollProgress } from './components/ScrollProgress';
import { SmoothScroll } from './components/SmoothScroll';
import { MatchCenterSection } from './components/MatchCenterSection';
import { PlayersRosterSection } from './components/PlayersRosterSection';
import { StoreSection } from './components/StoreSection';
import { AcademySection } from './components/AcademySection';
import { CalendarSection } from './components/CalendarSection';
import { FanZoneSection } from './components/FanZoneSection';
import { NewsSection } from './components/NewsSection';
import { ContactDirectSection } from './components/ContactDirectSection';
import { AdminLoginModal } from './components/AdminLoginModal';
import { PushNotificationBell, LiveAlertToast } from './components/PushNotificationCenter';
const AdminCMSModal = lazy(() =>
  import('./components/AdminCMSModal').then((m) => ({ default: m.AdminCMSModal }))
);
import { PRODUCTS_DATA, CURRENT_LIVE_MATCH, NEWS_DATA, PLAYERS_DATA } from './data/mockData';
import { useSiteContent, SyncStatus } from './utils/ContentContext';
import { useAuth } from './utils/AuthContext';
import {
  formatAlertTimestamp,
  isClubAlertRecent,
  loadPushPrefs,
  alertMatchesTopics,
  showBrowserClubNotification,
  listenForegroundFcmMessages,
} from './utils/pushNotifications';
import {
  db,
  auth,
  OperationType,
  handleFirestoreError,
  sanitizeId,
  stripUndefined,
} from './firebase';

const VALID_PRODUCT_CATEGORIES = ['camisetas', 'escuela', 'entrenamiento', 'accesorios'] as const;
const VALID_PLAYER_POSITIONS = [
  'Arquero',
  'Defensa',
  'Mediocampista',
  'Delantero',
  'Cuerpo Técnico',
] as const;
const VALID_PLAYER_CATEGORIES = [
  'primer-plantel',
  'escuela-juvenil',
  'staff',
  'sub-19',
  'sub-17',
  'sub-15',
  'sub-13',
  'sub-11',
  'sub-9',
  'sub-7',
] as const;
const VALID_FEET = ['Derecho', 'Izquierdo', 'Ambidiestro'] as const;
const VALID_NEWS_CATEGORIES = [
  'Primer Plantel',
  'Escuela Formativa',
  'Institucional',
  'Club & Institucional',
  'Torneos',
] as const;

export const VALID_LEAD_STATUSES: AcademyLead['status'][] = [
  'Nuevo',
  'Contactado',
  'Prueba Asignada',
  'Inscrito',
];

export function sanitizeProductPayload(p: Product) {
  const id = sanitizeId(p.id, 'prod');
  const category = VALID_PRODUCT_CATEGORIES.includes(p.category) ? p.category : 'camisetas';
  const cleanedSizes = Array.isArray(p.sizes)
    ? p.sizes.map((s) => String(s).trim().slice(0, 20)).filter(Boolean).slice(0, 15)
    : [];
  const sizes = cleanedSizes.length > 0 ? cleanedSizes : ['M'];
  const docData: Record<string, unknown> = {
    id,
    name: String(p.name || '').trim().slice(0, 160) || 'Producto MC',
    category,
    price: Math.max(0, Math.min(100000, Number(p.price) || 0)),
    description: String(p.description || '').slice(0, 1200),
    sizes,
    stock: Math.max(0, Math.min(100000, Number(p.stock) || 0)),
    rating: Math.max(0, Math.min(5, Number(p.rating) || 5)),
    updatedAt: serverTimestamp(),
  };
  if (typeof p.originalPrice === 'number' && Number.isFinite(p.originalPrice) && p.originalPrice >= 0) {
    docData.originalPrice = Math.min(100000, p.originalPrice);
  }
  if (p.badge) docData.badge = String(p.badge).trim().slice(0, 64);
  if (typeof p.customizable === 'boolean') docData.customizable = p.customizable;
  if (p.image && typeof p.image === 'string' && p.image.trim().length > 0 && p.image.length <= 480000) {
    docData.image = p.image;
  }
  return { id, docData };
}

export function sanitizePlayerPayload(pl: Player) {
  const id = sanitizeId(pl.id, 'player');
  const position = VALID_PLAYER_POSITIONS.includes(pl.position) ? pl.position : 'Mediocampista';
  const category = VALID_PLAYER_CATEGORIES.includes(pl.category) ? pl.category : 'primer-plantel';
  const preferredFoot = VALID_FEET.includes(pl.preferredFoot) ? pl.preferredFoot : 'Derecho';
  const parsedNumber = Number(pl.number);
  const parsedSpeed = Number(pl.topSpeedKmH);
  const docData: Record<string, unknown> = {
    id,
    name: String(pl.name || '').trim().slice(0, 120) || 'Jugador MC',
    number: Math.max(0, Math.min(99, Number.isFinite(parsedNumber) ? parsedNumber : 10)),
    position,
    category,
    age: Math.max(4, Math.min(65, Number(pl.age) || 18)),
    height: String(pl.height || '1.75m').slice(0, 32),
    nationality: String(pl.nationality || 'Bolivia').slice(0, 64),
    preferredFoot,
    matchesPlayed: Math.max(0, Math.min(2000, Number(pl.matchesPlayed) || 0)),
    goals: Math.max(0, Math.min(2000, Number(pl.goals) || 0)),
    assists: Math.max(0, Math.min(2000, Number(pl.assists) || 0)),
    topSpeedKmH: Math.max(0, Math.min(50, Number.isFinite(parsedSpeed) ? parsedSpeed : 28)),
    passAccuracy: Math.max(0, Math.min(100, Number(pl.passAccuracy) || 85)),
    stamina: Math.max(0, Math.min(100, Number(pl.stamina) || 85)),
    bio: String(pl.bio || '').slice(0, 1200),
    updatedAt: serverTimestamp(),
  };
  if (pl.nickname && String(pl.nickname).trim()) {
    docData.nickname = String(pl.nickname).trim().slice(0, 80);
  }
  if (pl.image && typeof pl.image === 'string' && pl.image.trim().length > 0 && pl.image.length <= 480000) {
    docData.image = pl.image;
  }
  return { id, docData };
}

export function sanitizeNewsPayload(n: NewsArticle) {
  const id = sanitizeId(n.id, 'news');
  const category = VALID_NEWS_CATEGORIES.includes(n.category) ? n.category : 'Primer Plantel';
  const title = String(n.title || '').trim().slice(0, 220) || 'Noticia Club MC';
  const rawParagraphs = Array.isArray(n.content)
    ? n.content.map((c) => String(c || '').trim().slice(0, 4000)).filter(Boolean).slice(0, 40)
    : [];
  const paragraphs =
    rawParagraphs.length > 0
      ? rawParagraphs
      : [String(n.summary || title).trim().slice(0, 4000) || 'Noticia oficial Club MC'];
  const docData: Record<string, unknown> = {
    id,
    title,
    category,
    date: String(n.date || 'Hoy').slice(0, 64),
    readTime: String(n.readTime || '3 min lectura').slice(0, 48),
    summary: String(n.summary || '').slice(0, 600),
    content: paragraphs,
    author: String(n.author || 'Prensa Club MC').slice(0, 100),
    updatedAt: serverTimestamp(),
  };
  return { id, docData };
}

export function addItemToCart(
  prev: CartItem[],
  product: Product,
  selectedSize: string,
  customName?: string,
  customNumber?: number,
  quantity = 1
): CartItem[] {
  const cleanName = customName?.trim() || undefined;
  const cleanNumber =
    typeof customNumber === 'number' && Number.isFinite(customNumber) ? customNumber : undefined;
  const addQty = Math.max(1, Math.floor(quantity) || 1);

  const existingIdx = prev.findIndex(
    (i) =>
      i.product.id === product.id &&
      i.selectedSize === selectedSize &&
      i.customName === cleanName &&
      i.customNumber === cleanNumber
  );

  if (existingIdx >= 0) {
    return prev.map((item, idx) =>
      idx === existingIdx ? { ...item, quantity: item.quantity + addQty } : item
    );
  }

  return [
    ...prev,
    {
      cartItemId: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product,
      selectedSize,
      customName: cleanName,
      customNumber: cleanNumber,
      quantity: addQty,
    },
  ];
}

export function sanitizeLeadPayload(newLead: AcademyLead, fallbackBranch = 'Sede Alto Obrajes') {
  const safeId = sanitizeId(newLead.id || `lead-${Date.now()}`, 'lead');
  const rawStudent = String(newLead.studentName || '').trim().slice(0, 120);
  const rawCategory = String(newLead.ageCategory || '').trim().slice(0, 64);
  const rawParent = String(newLead.parentName || '').trim().slice(0, 120);
  const rawPhone = String(newLead.parentPhone || '').trim().slice(0, 40);
  const rawBranch = String(newLead.branch || fallbackBranch).trim().slice(0, 160);

  return {
    id: safeId,
    docData: {
      id: safeId,
      studentName: rawStudent.length >= 2 ? rawStudent : `${rawStudent || 'Alumno'} MC`.slice(0, 120),
      ageCategory: rawCategory.length >= 2 ? rawCategory : 'Consulta General',
      parentName: rawParent.length >= 2 ? rawParent : `${rawParent || 'Tutor'} MC`.slice(0, 120),
      parentPhone: rawPhone.length >= 6 ? rawPhone : (rawPhone || '000000').padEnd(6, '0'),
      branch: rawBranch.length >= 2 ? rawBranch : 'Sede Oficial MC',
      createdAtLabel: String(newLead.createdAt || 'Hoy').slice(0, 64),
      status: 'Nuevo' as const,
      createdAt: serverTimestamp(),
    },
  };
}

export default function App() {
  const { content } = useSiteContent();
  const { isAdmin, authReady, signOutAdmin } = useAuth();

  // Live Match State (real-time synced with Firestore site_config/live_match)
  const [liveMatch, setLiveMatch] = useState<Match>(CURRENT_LIVE_MATCH);

  // Products State (real-time synced with Firestore products collection)
  const [products, setProducts] = useState<Product[]>(PRODUCTS_DATA);

  // News State (real-time synced with Firestore news collection)
  const [news, setNews] = useState<NewsArticle[]>(NEWS_DATA);

  // Players State (real-time synced with Firestore players collection)
  const [players, setPlayers] = useState<Player[]>(PLAYERS_DATA);

  // Academy Leads State (PII-isolated: synced ONLY when verified Admin is logged in)
  const [leads, setLeads] = useState<AcademyLead[]>([]);

  // Club Push Alerts State (Real-time synced with Firestore alerts collection)
  const [alerts, setAlerts] = useState<ClubAlert[]>([]);
  const [activeToastAlert, setActiveToastAlert] = useState<{
    id: string;
    title: string;
    body: string;
    urgent?: boolean;
    linkSection?: string;
  } | null>(null);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const alertsBootstrappedRef = useRef(false);

  // Cloud write synchronization feedback for CMS
  const [cloudSyncState, setCloudSyncState] = useState<SyncStatus>('idle');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  // Refs to prevent Firestore snapshot race conditions during rapid CMS edits
  const remoteProductIdsRef = useRef<Set<string>>(new Set());
  const remotePlayerIdsRef = useRef<Set<string>>(new Set());
  const remoteNewsIdsRef = useRef<Set<string>>(new Set());
  const productsTimerRef = useRef<number | null>(null);
  const playersTimerRef = useRef<number | null>(null);
  const newsTimerRef = useRef<number | null>(null);

  // Cart state (personal per-visitor shopping cart in localStorage — ZERO predetermined items)
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      localStorage.removeItem('mc_cart');
    } catch {
      // Ignore cleanup error
    }
    try {
      const saved = localStorage.getItem('mc_cart_v2');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item: CartItem) =>
              item &&
              item.cartItemId !== 'init-1' &&
              item.product &&
              typeof item.product.price === 'number' &&
              Number(item.quantity) > 0
          );
        }
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [currentView, setCurrentView] = useState<'home' | 'admin'>('home');

  // Persist visitor shopping cart locally
  useEffect(() => {
    try {
      localStorage.setItem('mc_cart_v2', JSON.stringify(cart));
    } catch {
      // Ignore storage error
    }
  }, [cart]);

  // Clear pending batch timers on unmount
  useEffect(() => {
    return () => {
      if (productsTimerRef.current !== null) window.clearTimeout(productsTimerRef.current);
      if (playersTimerRef.current !== null) window.clearTimeout(playersTimerRef.current);
      if (newsTimerRef.current !== null) window.clearTimeout(newsTimerRef.current);
    };
  }, []);

  // 1. Real-time Firestore listener: Live Match Center
  useEffect(() => {
    const ref = doc(db, 'site_config', 'live_match');
    return onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data?.payload && typeof data.payload === 'object') {
            setLiveMatch(data.payload as Match);
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, 'site_config/live_match', false);
      }
    );
  }, []);

  // 2. Real-time Firestore listener: Store Products
  useEffect(() => {
    const colRef = collection(db, 'products');
    return onSnapshot(
      colRef,
      (snapshot) => {
        remoteProductIdsRef.current = new Set(snapshot.docs.map((d) => d.id));
        if (productsTimerRef.current !== null) return;
        if (!snapshot.empty) {
          const remoteProducts = snapshot.docs.map((d) => ({
            ...(d.data() as Product),
            id: d.id,
          }));
          setProducts(remoteProducts);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'products', false);
      }
    );
  }, []);

  // 3. Real-time Firestore listener: Players Roster
  useEffect(() => {
    const colRef = collection(db, 'players');
    return onSnapshot(
      colRef,
      (snapshot) => {
        remotePlayerIdsRef.current = new Set(snapshot.docs.map((d) => d.id));
        if (playersTimerRef.current !== null) return;
        if (!snapshot.empty) {
          const remotePlayers = snapshot.docs.map((d) => ({
            ...(d.data() as Player),
            id: d.id,
          }));
          setPlayers(remotePlayers);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'players', false);
      }
    );
  }, []);

  // 4. Real-time Firestore listener: Club News
  useEffect(() => {
    const colRef = collection(db, 'news');
    return onSnapshot(
      colRef,
      (snapshot) => {
        remoteNewsIdsRef.current = new Set(snapshot.docs.map((d) => d.id));
        if (newsTimerRef.current !== null) return;
        if (!snapshot.empty) {
          const remoteNews = snapshot.docs.map((d) => ({
            ...(d.data() as NewsArticle),
            id: d.id,
          }));
          setNews(remoteNews);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'news', false);
      }
    );
  }, []);

  // 4b. Real-time Firestore listener: Club Push Alerts
  useEffect(() => {
    const colRef = collection(db, 'club_alerts');
    return onSnapshot(
      colRef,
      (snapshot) => {
        const list: ClubAlert[] = snapshot.docs
          .map((d) => {
            const data = d.data();
            const cat =
              data.category === 'partido' || data.category === 'noticia' || data.category === 'aviso'
                ? (data.category as ClubAlertCategory)
                : 'aviso';
            const tsMs =
              data.createdAt && typeof data.createdAt.toMillis === 'function'
                ? data.createdAt.toMillis()
                : 0;
            return {
              id: d.id,
              title: String(data.title || 'Aviso Club MC'),
              body: String(data.body || ''),
              category: cat,
              urgent: Boolean(data.urgent),
              linkSection: typeof data.linkSection === 'string' ? data.linkSection : '#match-center',
              createdBy: String(data.createdBy || ''),
              createdAtLabel: String(data.createdAtLabel || 'Reciente'),
              createdAtMs: tsMs,
            };
          })
          .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));

        setAlerts(list);

        if (!alertsBootstrappedRef.current) {
          list.forEach((a) => seenAlertIdsRef.current.add(a.id));
          alertsBootstrappedRef.current = true;
          return;
        }

        const prefs = loadPushPrefs();
        const newest = list.find((a) => !seenAlertIdsRef.current.has(a.id));
        list.forEach((a) => seenAlertIdsRef.current.add(a.id));

        if (newest && isClubAlertRecent(newest)) {
          const shouldNotify = !prefs.enabled || alertMatchesTopics(newest.category, prefs.topics);
          if (shouldNotify) {
            setActiveToastAlert(newest);
            if (prefs.enabled) {
              void showBrowserClubNotification(newest);
            }
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'club_alerts', false);
      }
    );
  }, []);

  // Foreground FCM push listener
  useEffect(() => {
    return listenForegroundFcmMessages((payload) => {
      const title = payload.notification?.title || payload.data?.title || 'Aviso Club MC';
      const body = payload.notification?.body || payload.data?.body || '';
      if (body) {
        setActiveToastAlert({
          id: `fcm-${Date.now()}`,
          title,
          body,
          urgent: payload.data?.urgent === 'true',
          linkSection: payload.data?.linkSection || '#match-center',
        });
      }
    });
  }, []);

  // 5. Real-time Firestore listener: Academy Leads (ADMIN ONLY — PII strictly protected)
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setLeads([]);
      return;
    }
    const colRef = collection(db, 'leads');
    return onSnapshot(
      colRef,
      (snapshot) => {
        const remoteLeads: AcademyLead[] = snapshot.docs.map((d) => {
          const data = d.data();
          const rawStatus = String(data.status || 'Nuevo') as AcademyLead['status'];
          const safeStatus = VALID_LEAD_STATUSES.includes(rawStatus) ? rawStatus : 'Nuevo';
          return {
            id: d.id,
            studentName: String(data.studentName || ''),
            ageCategory: String(data.ageCategory || ''),
            parentName: String(data.parentName || ''),
            parentPhone: String(data.parentPhone || ''),
            branch: String(data.branch || ''),
            createdAt: String(data.createdAtLabel || 'Reciente'),
            status: safeStatus,
          };
        });
        setLeads(remoteLeads);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'leads', false);
      }
    );
  }, [authReady, isAdmin]);

  // Hash navigation synced with real Firebase Admin Auth state
  useEffect(() => {
    if (!authReady) return;
    if (window.location.hash === '#admin') {
      if (isAdmin) {
        setCurrentView('admin');
      } else {
        setCurrentView('home');
        setIsLoginOpen(true);
      }
    }

    const handleHashChange = () => {
      if (window.location.hash === '#admin') {
        if (isAdmin) {
          setCurrentView('admin');
        } else {
          setIsLoginOpen(true);
        }
      } else {
        setCurrentView('home');
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [authReady, isAdmin]);

  // Firestore Write: Update Live Match
  const handleUpdateLiveMatch = useCallback(async (updated: Match) => {
    setLiveMatch(updated);
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    setCloudSyncState('saving');
    setCloudSyncError(null);
    try {
      await setDoc(doc(db, 'site_config', 'live_match'), {
        kind: 'live_match',
        payload: stripUndefined(updated),
        updatedBy: uid,
        updatedAt: serverTimestamp(),
      });
      setCloudSyncState('saved');
    } catch (error) {
      setCloudSyncState('error');
      setCloudSyncError(error instanceof Error ? error.message : 'Error al guardar partido en vivo');
      handleFirestoreError(error, OperationType.WRITE, 'site_config/live_match', false);
    }
  }, []);

  // Firestore Write: Sync Products Catalog (debounced to prevent rapid-typing race conditions)
  const handleUpdateProducts = useCallback((updatedList: Product[]) => {
    setProducts(updatedList);
    if (!auth.currentUser) return;

    if (productsTimerRef.current !== null) {
      window.clearTimeout(productsTimerRef.current);
    }
    setCloudSyncState('saving');
    setCloudSyncError(null);

    productsTimerRef.current = window.setTimeout(async () => {
      productsTimerRef.current = null;
      if (!auth.currentUser) {
        setCloudSyncState('idle');
        return;
      }
      try {
        const nextIds = new Set<string>();
        const batch = writeBatch(db);
        updatedList.forEach((prod) => {
          const { id, docData } = sanitizeProductPayload(prod);
          nextIds.add(id);
          batch.set(doc(db, 'products', id), docData);
        });
        remoteProductIdsRef.current.forEach((oldId) => {
          if (!nextIds.has(oldId)) {
            batch.delete(doc(db, 'products', oldId));
          }
        });
        await batch.commit();
        remoteProductIdsRef.current = nextIds;
        setCloudSyncState('saved');
      } catch (error) {
        setCloudSyncState('error');
        setCloudSyncError(error instanceof Error ? error.message : 'Error al sincronizar productos');
        handleFirestoreError(error, OperationType.WRITE, 'products', false);
      }
    }, 300);
  }, []);

  // Firestore Write: Sync Players Roster (debounced)
  const handleUpdatePlayers = useCallback((updatedList: Player[]) => {
    setPlayers(updatedList);
    if (!auth.currentUser) return;

    if (playersTimerRef.current !== null) {
      window.clearTimeout(playersTimerRef.current);
    }
    setCloudSyncState('saving');
    setCloudSyncError(null);

    playersTimerRef.current = window.setTimeout(async () => {
      playersTimerRef.current = null;
      if (!auth.currentUser) {
        setCloudSyncState('idle');
        return;
      }
      try {
        const nextIds = new Set<string>();
        const batch = writeBatch(db);
        updatedList.forEach((pl) => {
          const { id, docData } = sanitizePlayerPayload(pl);
          nextIds.add(id);
          batch.set(doc(db, 'players', id), docData);
        });
        remotePlayerIdsRef.current.forEach((oldId) => {
          if (!nextIds.has(oldId)) {
            batch.delete(doc(db, 'players', oldId));
          }
        });
        await batch.commit();
        remotePlayerIdsRef.current = nextIds;
        setCloudSyncState('saved');
      } catch (error) {
        setCloudSyncState('error');
        setCloudSyncError(error instanceof Error ? error.message : 'Error al sincronizar jugadores');
        handleFirestoreError(error, OperationType.WRITE, 'players', false);
      }
    }, 300);
  }, []);

  // Firestore Write: Sync News Articles (debounced)
  const handleUpdateNews = useCallback((updatedList: NewsArticle[]) => {
    setNews(updatedList);
    if (!auth.currentUser) return;

    if (newsTimerRef.current !== null) {
      window.clearTimeout(newsTimerRef.current);
    }
    setCloudSyncState('saving');
    setCloudSyncError(null);

    newsTimerRef.current = window.setTimeout(async () => {
      newsTimerRef.current = null;
      if (!auth.currentUser) {
        setCloudSyncState('idle');
        return;
      }
      try {
        const nextIds = new Set<string>();
        const batch = writeBatch(db);
        updatedList.forEach((art) => {
          const { id, docData } = sanitizeNewsPayload(art);
          nextIds.add(id);
          batch.set(doc(db, 'news', id), docData);
        });
        remoteNewsIdsRef.current.forEach((oldId) => {
          if (!nextIds.has(oldId)) {
            batch.delete(doc(db, 'news', oldId));
          }
        });
        await batch.commit();
        remoteNewsIdsRef.current = nextIds;
        setCloudSyncState('saved');
      } catch (error) {
        setCloudSyncState('error');
        setCloudSyncError(error instanceof Error ? error.message : 'Error al sincronizar noticias');
        handleFirestoreError(error, OperationType.WRITE, 'news', false);
      }
    }, 300);
  }, []);

  // Firestore Write: Admin updates Lead Status
  const handleUpdateLeadStatus = useCallback(
    async (leadId: string, status: AcademyLead['status']) => {
      const safeStatus = VALID_LEAD_STATUSES.includes(status) ? status : 'Nuevo';
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status: safeStatus } : l)));
      if (!auth.currentUser) return;
      const safeId = sanitizeId(leadId, 'lead');
      setCloudSyncState('saving');
      setCloudSyncError(null);
      try {
        await updateDoc(doc(db, 'leads', safeId), {
          status: safeStatus,
          updatedAt: serverTimestamp(),
        });
        setCloudSyncState('saved');
      } catch (error) {
        setCloudSyncState('error');
        setCloudSyncError(error instanceof Error ? error.message : 'Error al actualizar prospecto');
        handleFirestoreError(error, OperationType.UPDATE, `leads/${safeId}`, false);
      }
    },
    []
  );

  // Firestore Delete: Admin deletes Lead
  const handleDeleteLead = useCallback(async (leadId: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== leadId));
    if (!auth.currentUser) return;
    const safeId = sanitizeId(leadId, 'lead');
    setCloudSyncState('saving');
    setCloudSyncError(null);
    try {
      await deleteDoc(doc(db, 'leads', safeId));
      setCloudSyncState('saved');
    } catch (error) {
      setCloudSyncState('error');
      setCloudSyncError(error instanceof Error ? error.message : 'Error al eliminar prospecto');
      handleFirestoreError(error, OperationType.DELETE, `leads/${safeId}`, false);
    }
  }, []);

  // Firestore Write: Admin publishes Club Push Alert
  const handlePublishAlert = useCallback(
    async (payload: {
      title: string;
      body: string;
      category: ClubAlertCategory;
      urgent: boolean;
      linkSection: string;
    }): Promise<boolean> => {
      const uid = auth.currentUser?.uid;
      if (!uid) return false;
      const id = sanitizeId(`alert-${Date.now()}`, 'alert');
      const createdAtLabel = formatAlertTimestamp(new Date());
      const docData = {
        id,
        title: payload.title.trim().slice(0, 140),
        body: payload.body.trim().slice(0, 400),
        category: payload.category,
        urgent: Boolean(payload.urgent),
        linkSection: (payload.linkSection || '#match-center').slice(0, 64),
        createdBy: uid,
        createdAtLabel: createdAtLabel.slice(0, 64),
        createdAt: serverTimestamp(),
      };
      setCloudSyncState('saving');
      setCloudSyncError(null);
      try {
        await setDoc(doc(db, 'club_alerts', id), docData);
        setCloudSyncState('saved');
        return true;
      } catch (error) {
        setCloudSyncState('error');
        setCloudSyncError(error instanceof Error ? error.message : 'Error al publicar alerta');
        handleFirestoreError(error, OperationType.CREATE, `club_alerts/${id}`, false);
        return false;
      }
    },
    []
  );

  // Firestore Delete: Admin deletes Club Push Alert
  const handleDeleteAlert = useCallback(async (alertId: string): Promise<void> => {
    setAlerts((prev) => prev.filter((a) => a.id !== alertId));
    if (!auth.currentUser) return;
    const safeId = sanitizeId(alertId, 'alert');
    setCloudSyncState('saving');
    setCloudSyncError(null);
    try {
      await deleteDoc(doc(db, 'club_alerts', safeId));
      setCloudSyncState('saved');
    } catch (error) {
      setCloudSyncState('error');
      setCloudSyncError(error instanceof Error ? error.message : 'Error al eliminar alerta');
      handleFirestoreError(error, OperationType.DELETE, `club_alerts/${safeId}`, false);
    }
  }, []);

  // Firestore Write: Public visitor submits new Academy/Contact Lead
  const handleNewLead = useCallback(
    async (newLead: AcademyLead) => {
      const fallbackBranch =
        content.branches.find((b) => b.active)?.name || content.clubInfo.complexName || 'Sede Alto Obrajes';
      const { id: safeId, docData } = sanitizeLeadPayload(newLead, fallbackBranch);
      try {
        await setDoc(doc(db, 'leads', safeId), docData);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `leads/${safeId}`, false);
      }
    },
    [content.branches, content.clubInfo.complexName]
  );

  // Immutable Cart Handlers
  const handleAddToCart = (
    product: Product,
    selectedSize: string,
    customName?: string,
    customNumber?: number,
    quantity = 1
  ) => {
    setCart((prev) => addItemToCart(prev, product, selectedSize, customName, customNumber, quantity));
  };

  const handleUpdateCartQty = (cartItemId: string, newQty: number) => {
    if (newQty <= 0) {
      handleRemoveFromCart(cartItemId);
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.cartItemId === cartItemId ? { ...item, quantity: newQty } : item))
    );
  };

  const handleRemoveFromCart = (cartItemId: string) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const handleClearCart = () => {
    setCart([]);
  };

  // Admin Navigation Handlers
  const handleOpenAdmin = () => {
    if (isAdmin) {
      window.location.hash = 'admin';
      setCurrentView('admin');
    } else {
      setIsLoginOpen(true);
    }
  };

  const handleLoginSuccess = () => {
    setIsLoginOpen(false);
    window.location.hash = 'admin';
    setCurrentView('admin');
  };

  const handleLogout = async () => {
    await signOutAdmin();
    window.location.hash = '';
    setCurrentView('home');
  };

  const handleBackToSite = () => {
    window.location.hash = '';
    setCurrentView('home');
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  // If in Admin view and verified, render dedicated Admin CMS Page (lazy-loaded)
  if (currentView === 'admin' && isAdmin) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-slate-50 dark:bg-[#070709] text-slate-900 dark:text-white flex items-center justify-center text-xs font-mono">
            Cargando Panel Administrador CMS...
          </div>
        }
      >
        <AdminCMSModal
          isOpen={true}
          onClose={handleBackToSite}
          onLogout={handleLogout}
          liveMatch={liveMatch}
          onUpdateLiveMatch={handleUpdateLiveMatch}
          products={products}
          onUpdateProducts={handleUpdateProducts}
          news={news}
          onUpdateNews={handleUpdateNews}
          players={players}
          onUpdatePlayers={handleUpdatePlayers}
          leads={leads}
          onUpdateLeadStatus={handleUpdateLeadStatus}
          onDeleteLead={handleDeleteLead}
          alerts={alerts}
          onPublishAlert={handlePublishAlert}
          onDeleteAlert={handleDeleteAlert}
          cloudSyncState={cloudSyncState}
          cloudSyncError={cloudSyncError}
        />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F8] dark:bg-[#08080A] text-slate-900 dark:text-white relative selection:bg-[#E6002B] selection:text-white transition-colors duration-300">
      <ScrollProgress />
      <SmoothScroll />

      <Navbar
        cartCount={totalCartCount}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenAdmin={handleOpenAdmin}
        notificationBell={<PushNotificationBell alerts={alerts} />}
      />

      <LiveAlertToast alert={activeToastAlert} onDismiss={() => setActiveToastAlert(null)} />

      <main className="relative z-10">
        <HeroFigmaStage
          onOpenStore={() => {
            const el = document.getElementById('tienda');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
        />

        <SectionAboutUs />
        <SectionSquads />
        <VelocityMarquee words={[...content.domains]} baseVelocity={-0.28} />
        <SectionMethod />
        <SectionStaff />
        <VelocityMarquee words={[...content.claims]} baseVelocity={0.28} />
        <SectionMemberships />
        <SectionFaq />

        <div className="border-t border-slate-200 dark:border-white/10 pt-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-8 text-center">
            <span className="text-xs font-mono uppercase tracking-widest text-[#E6002B] font-bold inline-block mb-2">
              Ecosistema Digital Club MC
            </span>
            <h3 className="text-2xl sm:text-4xl font-extrabold font-display text-slate-900 dark:text-white">
              PARTIDOS EN VIVO, PLANTILLA Y TIENDA 3D
            </h3>
          </div>

          <HeroSection
            onOpenStore={() => {
              const el = document.getElementById('tienda');
              el?.scrollIntoView({ behavior: 'smooth' });
            }}
          />

          <MatchCenterSection match={liveMatch} />
          <PlayersRosterSection players={players} />

          <StoreSection
            products={products}
            cart={cart}
            onAddToCart={handleAddToCart}
            onUpdateCartQty={handleUpdateCartQty}
            onRemoveFromCart={handleRemoveFromCart}
            onClearCart={handleClearCart}
            isCartOpen={isCartOpen}
            setIsCartOpen={setIsCartOpen}
          />

          <AcademySection onNewLead={handleNewLead} />
          <CalendarSection />
          <FanZoneSection />
          <NewsSection news={news} />
          <ContactDirectSection onNewLead={handleNewLead} />
        </div>
      </main>

      <SiteFooter />

      <AdminLoginModal
        isOpen={isLoginOpen}
        onClose={() => setIsLoginOpen(false)}
        onSuccess={handleLoginSuccess}
      />
    </div>
  );
}
