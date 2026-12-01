import React, { useState, useEffect } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  Match,
  Product,
  Player,
  NewsArticle,
  AcademyLead,
  MatchEvent,
  ClubEvent,
  ClubAlert,
  ClubAlertCategory,
  CategoryFixture,
  FixtureCategory,
  StoreOrder,
  StoreOrderStatus,
} from '../types';
import { AdminPushAlertsTab } from './AdminPushAlertsTab';
import { playUiClick, playGoalCheer } from '../utils/soundEffects';
import {
  useSiteContent,
  SquadItem,
  MethodStep,
  MethodMetric,
  StaffMember,
  MembershipPlan,
  FaqItem,
  ClubInfo,
  HeroPlayer,
  ClubBranch,
  SyncStatus,
  DEFAULT_SHIELD_URL,
  FIXTURE_CATEGORIES,
  getClubShieldUrl,
  DEFAULT_SECTION_VISIBILITY,
  SectionVisibility,
} from '../utils/ContentContext';
import { ASSETS as DEFAULT_ASSETS } from '../content';
import { parseHeroVideoSource } from '../utils/videoUrl';
import { computeLiveClock } from '../utils/matchClock';
import { useTheme } from '../utils/ThemeContext';
import { useAuth } from '../utils/AuthContext';
import {
  db,
  ADMIN_EMAIL,
  OperationType,
  handleFirestoreError,
  compressImageFile,
} from '../firebase';
import {
  X,
  Settings,
  Radio,
  ShoppingBag,
  FileText,
  Users,
  GraduationCap,
  Sparkles,
  Trophy,
  Calendar,
  CreditCard,
  HelpCircle,
  Phone,
  Layers,
  MapPin,
  Clock,
  Plus,
  Trash2,
  Save,
  CheckCircle,
  ExternalLink,
  Download,
  Upload,
  RotateCcw,
  Search,
  ChevronRight,
  Shield,
  Activity,
  LogOut,
  Maximize2,
  Camera,
  Image as ImageIcon,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  Compass,
  Sun,
  Moon,
  Menu,
  Bell,
  LayoutDashboard,
  Loader2,
  Video,
  Package,
  QrCode,
  Eye,
  EyeOff,
  Play,
  Pause,
  Square,
  Gamepad2
} from 'lucide-react';

interface AdminCMSModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout?: () => void;
  liveMatch: Match;
  onUpdateLiveMatch: (updated: Match) => void;
  products: Product[];
  onUpdateProducts: (updated: Product[]) => void;
  news: NewsArticle[];
  onUpdateNews: (updated: NewsArticle[]) => void;
  players: Player[];
  onUpdatePlayers: (updated: Player[]) => void;
  leads: AcademyLead[];
  onUpdateLeadStatus: (leadId: string, status: AcademyLead['status']) => void;
  onDeleteLead?: (leadId: string) => void;
  orders?: StoreOrder[];
  onUpdateOrderStatus?: (orderId: string, status: StoreOrderStatus) => void;
  onDeleteOrder?: (orderId: string) => void;
  alerts?: ClubAlert[];
  onPublishAlert?: (payload: {
    title: string;
    body: string;
    category: ClubAlertCategory;
    urgent: boolean;
    linkSection: string;
  }) => Promise<boolean>;
  onDeleteAlert?: (alertId: string) => Promise<void>;
  cloudSyncState?: SyncStatus;
  cloudSyncError?: string | null;
}

type CMSTab =
  | 'overview'
  | 'hero'
  | 'about'
  | 'squads'
  | 'match'
  | 'method'
  | 'staff'
  | 'memberships'
  | 'location'
  | 'calendar'
  | 'store'
  | 'orders'
  | 'players'
  | 'news'
  | 'alerts'
  | 'faq'
  | 'leads'
  | 'team'
  | 'backup';

interface TeamAdminRecord {
  email: string;
  name: string;
  role: 'admin' | 'marketing';
  addedBy?: string;
}

const ADMIN_EMAIL_REGEX = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;

export const AdminCMSModal: React.FC<AdminCMSModalProps> = ({
  isOpen,
  onClose,
  onLogout,
  liveMatch,
  onUpdateLiveMatch,
  products,
  onUpdateProducts,
  news,
  onUpdateNews,
  players,
  onUpdatePlayers,
  leads,
  onUpdateLeadStatus,
  onDeleteLead,
  orders = [],
  onUpdateOrderStatus,
  onDeleteOrder,
  alerts = [],
  onPublishAlert,
  onDeleteAlert,
  cloudSyncState = 'idle',
  cloudSyncError = null,
}) => {
  const {
    content,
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
    updateSectionVisibility,
    resetAllContent,
    exportContentJson,
    importContentJson
  } = useSiteContent();

  const { theme, toggleTheme } = useTheme();
  const { user, isOwner, userRole } = useAuth();
  const [activeTab, setActiveTab] = useState<CMSTab>('overview');
  const [searchTerm, setSearchTerm] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [adminClockNow, setAdminClockNow] = useState<number>(() => Date.now());

  const sectionVisibility: SectionVisibility = {
    ...DEFAULT_SECTION_VISIBILITY,
    ...(content.sectionVisibility || {}),
  };

  useEffect(() => {
    if (!isOpen || activeTab !== 'match' || !liveMatch.clockRunning || liveMatch.status !== 'live') {
      return;
    }
    setAdminClockNow(Date.now());
    const timer = window.setInterval(() => {
      setAdminClockNow(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, activeTab, liveMatch.clockRunning, liveMatch.status, liveMatch.clockStartedAtMs]);

  const adminLiveClock = computeLiveClock(liveMatch, adminClockNow);

  // Team & Marketing Access State (Firestore /admins collection)
  const [teamAdmins, setTeamAdmins] = useState<TeamAdminRecord[]>([]);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'marketing' | 'admin'>('marketing');
  const [teamBusy, setTeamBusy] = useState(false);

  useEffect(() => {
    const colRef = collection(db, 'admins');
    return onSnapshot(
      colRef,
      (snapshot) => {
        const list: TeamAdminRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            email: (data.email as string) || d.id,
            name: (data.name as string) || 'Equipo Marketing',
            role: data.role === 'admin' ? 'admin' : 'marketing',
            addedBy: data.addedBy as string | undefined,
          };
        });
        setTeamAdmins(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'admins', false);
      }
    );
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmDelete(null);
        setIsMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleAddTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !user?.email) {
      triggerSaveNotification('Solo el propietario principal puede agregar correos');
      return;
    }
    const email = newAdminEmail.trim().toLowerCase();
    const name = newAdminName.trim().slice(0, 100);
    if (!ADMIN_EMAIL_REGEX.test(email) || email.length < 5 || email.length > 254) {
      triggerSaveNotification('Ingresa un correo Google válido (ej. nombre@gmail.com)');
      return;
    }
    if (!name) {
      triggerSaveNotification('Ingresa el nombre de la persona de marketing');
      return;
    }
    if (email === ADMIN_EMAIL.toLowerCase()) {
      triggerSaveNotification('Ese correo ya es el propietario principal');
      return;
    }
    setTeamBusy(true);
    try {
      const existingMember = teamAdmins.find((m) => m.email.toLowerCase() === email);
      if (existingMember) {
        await updateDoc(doc(db, 'admins', email), {
          name,
          role: newAdminRole,
        });
        triggerSaveNotification(`Rol actualizado para ${email}`);
      } else {
        await setDoc(doc(db, 'admins', email), {
          email,
          name,
          role: newAdminRole,
          addedBy: user.email.trim().toLowerCase(),
          createdAt: serverTimestamp(),
        });
        triggerSaveNotification(`Acceso autorizado para ${email}`);
      }
      setNewAdminEmail('');
      setNewAdminName('');
      setNewAdminRole('marketing');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `admins/${email}`, false);
      triggerSaveNotification('No se pudo autorizar el correo. Verifica las reglas de Firestore.');
    } finally {
      setTeamBusy(false);
    }
  };

  const handleRemoveTeamMember = async (email: string) => {
    if (!isOwner) return;
    setTeamBusy(true);
    try {
      await deleteDoc(doc(db, 'admins', email));
      triggerSaveNotification(`Acceso revocado para ${email}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `admins/${email}`, false);
      triggerSaveNotification('No se pudo eliminar el acceso.');
    } finally {
      setTeamBusy(false);
    }
  };

  // Ensure window scroll is enabled for this dedicated page
  useEffect(() => {
    document.body.style.overflow = 'auto';
    document.body.style.overscrollBehavior = 'auto';
    return () => {
      document.body.style.overflow = '';
      document.body.style.overscrollBehavior = '';
    };
  }, []);

  // New Event Form State (Match)
  const [newEventMinute, setNewEventMinute] = useState<number>(75);
  const [newEventType, setNewEventType] = useState<MatchEvent['type']>('goal');
  const [newEventTeam, setNewEventTeam] = useState<'home' | 'away'>('home');
  const [newEventPlayer, setNewEventPlayer] = useState('Mateo Valenzuela (9)');
  const [newEventDetail, setNewEventDetail] = useState('Remate potente al primer palo');

  // New News Form State
  const [isAddingNews, setIsAddingNews] = useState(false);
  const [newNewsTitle, setNewNewsTitle] = useState('');
  const [newNewsCategory, setNewNewsCategory] = useState<NewsArticle['category']>('Primer Plantel');
  const [newNewsDate, setNewNewsDate] = useState('12 Octubre, 2026');
  const [newNewsReadTime, setNewNewsReadTime] = useState('3 min lectura');
  const [newNewsAuthor, setNewNewsAuthor] = useState('Prensa Club MC');
  const [newNewsSummary, setNewNewsSummary] = useState('');
  const [newNewsContent, setNewNewsContent] = useState('');

  // New Calendar Event Form State
  const [isAddingEvent, setIsAddingEvent] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventCategory, setNewEventCategory] = useState<ClubEvent['category']>('Primer Plantel');
  const [newEventDate, setNewEventDate] = useState('24 Octubre, 2026');
  const [newEventTime, setNewEventTime] = useState('15:30');
  const [newEventLocation, setNewEventLocation] = useState(
    content.branches?.[0]?.address || 'Alto Obrajes, La Paz, Bolivia'
  );
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventRegOpen, setNewEventRegOpen] = useState(true);

  // Upcoming Fixtures (Próximos Partidos por Categoría) Form State
  const [isAddingFixture, setIsAddingFixture] = useState(false);
  const [fixtureCategoryFilter, setFixtureCategoryFilter] = useState<string>('Todas');
  const [newFixtureCategory, setNewFixtureCategory] = useState<FixtureCategory>('Primer Plantel');
  const [newFixtureOpponent, setNewFixtureOpponent] = useState('');
  const [newFixtureCompetition, setNewFixtureCompetition] = useState('Torneo Asociación La Paz');
  const [newFixtureDateISO, setNewFixtureDateISO] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 4);
    return d.toISOString().slice(0, 10);
  });
  const [newFixtureTime, setNewFixtureTime] = useState('15:00');
  const [newFixtureCallup, setNewFixtureCallup] = useState('14:15');
  const [newFixtureVenue, setNewFixtureVenue] = useState(
    content.branches?.[0]?.name || 'Sede Alto Obrajes'
  );
  const [newFixtureIsHome, setNewFixtureIsHome] = useState(true);

  // Branches (Sucursales) Form State — accessible to BOTH Admin & Marketing
  const [isAddingBranch, setIsAddingBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchZone, setNewBranchZone] = useState('');
  const [newBranchAddress, setNewBranchAddress] = useState('');
  const [newBranchSchedule1, setNewBranchSchedule1] = useState('Sub 7 a Sub 13: 15:00 a 16:30');
  const [newBranchSchedule2, setNewBranchSchedule2] = useState('Sub 15 a Sub 19: 16:30 a 18:00');
  const [newBranchDaysNote, setNewBranchDaysNote] = useState('¡Iniciamos desde el miércoles!');
  const [newBranchStatusBadge, setNewBranchStatusBadge] = useState('Nueva · Activa');
  const [newBranchMapsUrl, setNewBranchMapsUrl] = useState('');
  const [newBranchActive, setNewBranchActive] = useState(true);

  // Hero Players (3D Figures) Form State
  const [isAddingHeroPlayer, setIsAddingHeroPlayer] = useState(false);
  const [newHeroName, setNewHeroName] = useState('');
  const [newHeroNickname, setNewHeroNickname] = useState('');
  const [newHeroNumber, setNewHeroNumber] = useState<number>(10);
  const [newHeroPosition, setNewHeroPosition] = useState('Delantero');
  const [newHeroRole, setNewHeroRole] = useState('Goleador Implacable');
  const [newHeroCategory, setNewHeroCategory] = useState('Primer Plantel');
  const [newHeroImage, setNewHeroImage] = useState('');

  // New Player Form State
  const [isAddingPlayer, setIsAddingPlayer] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerNickname, setNewPlayerNickname] = useState('');
  const [newPlayerNumber, setNewPlayerNumber] = useState<number>(10);
  const [newPlayerPosition, setNewPlayerPosition] = useState<Player['position']>('Delantero');
  const [newPlayerCategory, setNewPlayerCategory] = useState<Player['category']>('primer-plantel');
  const [newPlayerAge, setNewPlayerAge] = useState<number>(19);
  const [newPlayerHeight, setNewPlayerHeight] = useState('1.78m');
  const [newPlayerFoot, setNewPlayerFoot] = useState<Player['preferredFoot']>('Derecho');
  const [newPlayerNationality, setNewPlayerNationality] = useState('Bolivia');
  const [newPlayerBio, setNewPlayerBio] = useState('');
  const [newPlayerImage, setNewPlayerImage] = useState('');
  const [playerCategoryFilter, setPlayerCategoryFilter] = useState<string>('todos');
  const [playerSearch, setPlayerSearch] = useState('');
  const [storeSearch, setStoreSearch] = useState('');
  const [uploadingPhotoId, setUploadingPhotoId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ label: string; onConfirm: () => void } | null>(null);
  const [bulkMonthlyFee, setBulkMonthlyFee] = useState<number>(
    content.memberships?.[0]?.monthly ?? 300
  );

  useEffect(() => {
    const cloudMonthly = content.memberships?.[0]?.monthly;
    if (typeof cloudMonthly === 'number' && !Number.isNaN(cloudMonthly)) {
      setBulkMonthlyFee(cloudMonthly);
    }
  }, [content.memberships?.[0]?.monthly]);

  // Product Form State & Filter
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [newProductName, setNewProductName] = useState('');
  const [newProductCategory, setNewProductCategory] = useState<Product['category']>('camisetas');
  const [newProductPrice, setNewProductPrice] = useState<number>(200);
  const [newProductStock, setNewProductStock] = useState<number>(50);
  const [newProductDescription, setNewProductDescription] = useState('');
  const [newProductImage, setNewProductImage] = useState('');
  const [newProductCustomizable, setNewProductCustomizable] = useState(true);
  const [newProductBadge, setNewProductBadge] = useState('Oficial MC');
  const [newProductSizes, setNewProductSizes] = useState('S, M, L, XL');
  const [storeCategoryFilter, setStoreCategoryFilter] = useState<string>('todos');

  // Hero Players Handlers
  const handleHeroImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, playerId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      let dataUrl = await compressImageFile(file, 720, 0.8);
      if (dataUrl.length > 420000) {
        dataUrl = await compressImageFile(file, 480, 0.7);
      }
      if (playerId) {
        const updated = (content.heroPlayers || []).map((hp) =>
          hp.id === playerId ? { ...hp, image: dataUrl } : hp
        );
        updateHeroPlayers(updated);
        triggerSaveNotification('¡Foto del Hero actualizada en la nube!');
      } else {
        setNewHeroImage(dataUrl);
        triggerSaveNotification('Foto lista para agregar al Hero');
      }
    } catch {
      triggerSaveNotification('Error al procesar la imagen');
    } finally {
      e.target.value = '';
    }
  };

  // Club Shield Upload (preserves transparent PNG via WebP, syncs across Navbar, Hero 3D & Footer)
  const handleClubShieldUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhotoId('club-shield');
    try {
      let dataUrl = await compressImageFile(file, 512, 0.88);
      if (dataUrl.length > 380000) {
        dataUrl = await compressImageFile(file, 384, 0.78);
      }
      updateClubInfo({ shieldUrl: dataUrl });
      triggerSaveNotification('¡Escudo oficial actualizado en toda la web!');
    } catch {
      triggerSaveNotification('Error al procesar la imagen del escudo');
    } finally {
      setUploadingPhotoId(null);
      e.target.value = '';
    }
  };

  // Hero Video Poster Image Upload
  const handleHeroPosterUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhotoId('hero-video-poster');
    try {
      let dataUrl = await compressImageFile(file, 720, 0.8);
      if (dataUrl.length > 380000) {
        dataUrl = await compressImageFile(file, 520, 0.72);
      }
      updateHero({ videoPosterUrl: dataUrl });
      triggerSaveNotification('¡Imagen de portada del video actualizada!');
    } catch {
      triggerSaveNotification('Error al procesar la portada del video');
    } finally {
      setUploadingPhotoId(null);
      e.target.value = '';
    }
  };

  const handleAddHeroPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHeroName.trim()) return;
    playUiClick();
    const newHero: HeroPlayer = {
      id: `hp-${Date.now()}`,
      name: newHeroName.trim(),
      nickname: newHeroNickname.trim() || 'Crack',
      number: newHeroNumber,
      position: newHeroPosition,
      category: newHeroCategory,
      role: newHeroRole || 'Figura Destacada',
      image: newHeroImage || 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=800&q=80'
    };
    updateHeroPlayers([...(content.heroPlayers || []), newHero]);
    setNewHeroName('');
    setNewHeroNickname('');
    setNewHeroRole('');
    setNewHeroImage('');
    setIsAddingHeroPlayer(false);
    triggerSaveNotification('¡Jugador 3D añadido a la portada!');
  };

  const handleDeleteHeroPlayer = (id: string) => {
    playUiClick();
    if ((content.heroPlayers || []).length <= 1) {
      triggerSaveNotification('Debe haber al menos 1 jugador en la portada 3D');
      return;
    }
    const updated = (content.heroPlayers || []).filter((hp) => hp.id !== id);
    updateHeroPlayers(updated);
    triggerSaveNotification('Jugador 3D eliminado del Hero');
  };

  // Player Image Upload Handler (auto-compresses to fit Firestore cleanly)
  const handlePlayerImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, playerId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhotoId(playerId || 'new-player');
    try {
      let dataUrl = await compressImageFile(file, 640, 0.8);
      if (dataUrl.length > 440000) {
        dataUrl = await compressImageFile(file, 460, 0.7);
      }
      if (playerId) {
        const targetPlayer = players.find((p) => p.id === playerId);
        const updated = players.map((p) =>
          p.id === playerId ? { ...p, image: dataUrl } : p
        );
        onUpdatePlayers(updated);
        triggerSaveNotification(`¡Foto de ${targetPlayer?.name || 'jugador'} guardada en la nube!`);
      } else {
        setNewPlayerImage(dataUrl);
        triggerSaveNotification('Foto cargada y lista para guardar');
      }
    } catch {
      triggerSaveNotification('Error al procesar la foto del jugador');
    } finally {
      setUploadingPhotoId(null);
      e.target.value = '';
    }
  };

  const handleRemovePlayerPhoto = (playerId: string) => {
    playUiClick();
    const targetPlayer = players.find((p) => p.id === playerId);
    const updated = players.map((p) =>
      p.id === playerId ? { ...p, image: undefined } : p
    );
    onUpdatePlayers(updated);
    triggerSaveNotification(`Foto de ${targetPlayer?.name || 'jugador'} eliminada`);
  };

  // Product Image Upload Handler
  const handleProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>, productId?: string) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhotoId(productId || 'new-product');
    try {
      const dataUrl = await compressImageFile(file, 640, 0.8);
      if (productId) {
        const targetProd = products.find((p) => p.id === productId);
        const updated = products.map((p) =>
          p.id === productId ? { ...p, image: dataUrl } : p
        );
        onUpdateProducts(updated);
        triggerSaveNotification(`¡Foto de "${targetProd?.name || 'producto'}" guardada en la nube!`);
      } else {
        setNewProductImage(dataUrl);
        triggerSaveNotification('Foto de producto cargada y lista para publicar');
      }
    } catch {
      triggerSaveNotification('Error al procesar la foto del producto');
    } finally {
      setUploadingPhotoId(null);
      e.target.value = '';
    }
  };

  const handleRemoveProductPhoto = (productId: string) => {
    playUiClick();
    const targetProd = products.find((p) => p.id === productId);
    const updated = products.map((p) =>
      p.id === productId ? { ...p, image: undefined } : p
    );
    onUpdateProducts(updated);
    triggerSaveNotification(`Foto de "${targetProd?.name || 'producto'}" eliminada`);
  };

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProductName.trim()) return;
    playUiClick();
    const sizesArr = newProductSizes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const newProd: Product = {
      id: `prod-${Date.now()}`,
      name: newProductName.trim(),
      category: newProductCategory,
      price: Math.max(0, newProductPrice),
      stock: Math.max(0, newProductStock),
      description: newProductDescription.trim() || 'Indumentaria oficial de la Escuela de Fútbol Martín Careaga.',
      sizes: sizesArr.length > 0 ? sizesArr : ['M', 'L'],
      features: ['Producto oficial del Club MC', 'Material de alta calidad deportiva'],
      customizable: newProductCustomizable,
      badge: newProductBadge.trim() || (newProductCategory === 'camisetas' ? 'Personalizable 3D' : 'Oficial MC'),
      rating: 5.0,
      image: newProductImage || undefined,
    };
    onUpdateProducts([...products, newProd]);
    setNewProductName('');
    setNewProductPrice(200);
    setNewProductStock(50);
    setNewProductDescription('');
    setNewProductImage('');
    setNewProductCustomizable(newProductCategory === 'camisetas');
    setIsAddingProduct(false);
    triggerSaveNotification('¡Producto añadido a la Tienda!');
  };

  const handleDeleteProduct = (id: string) => {
    playUiClick();
    if (products.length <= 1) {
      triggerSaveNotification('Debe haber al menos 1 producto en la tienda');
      return;
    }
    const target = products.find((p) => p.id === id);
    setConfirmDelete({
      label: `el producto "${target?.name || 'seleccionado'}"`,
      onConfirm: () => {
        const updated = products.filter((p) => p.id !== id);
        onUpdateProducts(updated);
        triggerSaveNotification('Producto eliminado de la tienda');
      },
    });
  };

  if (!isOpen) return null;

  const triggerSaveNotification = (msg: string) => {
    playGoalCheer();
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2500);
  };

  // Branches (Sucursales) CRUD Handlers — Available to BOTH Admin & Marketing
  const branchesList = content.branches || [];

  const handleAddBranch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newBranchName.trim();
    const cleanZone = newBranchZone.trim();
    if (!cleanName || !cleanZone) {
      triggerSaveNotification('Ingresa el nombre y la zona de la sucursal');
      return;
    }
    playUiClick();
    const fallbackMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${cleanName}, ${cleanZone}, La Paz, Bolivia`
    )}`;
    const newBranch: ClubBranch = {
      id: `branch-${Date.now()}`,
      name: cleanName,
      zone: cleanZone,
      address: newBranchAddress.trim() || `${cleanName}, ${cleanZone}, La Paz, Bolivia`,
      scheduleGroup1: newBranchSchedule1.trim() || 'Sub 7 a Sub 13: 15:00 a 16:30',
      scheduleGroup2: newBranchSchedule2.trim() || 'Sub 15 a Sub 19: 16:30 a 18:00',
      daysNote: newBranchDaysNote.trim(),
      statusBadge: newBranchStatusBadge.trim() || (newBranchActive ? 'Sede Activa' : 'Pausada'),
      mapsUrl: newBranchMapsUrl.trim() || fallbackMaps,
      mapQuery: `${cleanZone}, La Paz, Bolivia`,
      active: newBranchActive,
      isPrimary: branchesList.length === 0,
    };
    updateBranches([...branchesList, newBranch]);
    setNewBranchName('');
    setNewBranchZone('');
    setNewBranchAddress('');
    setNewBranchDaysNote('¡Iniciamos desde el miércoles!');
    setNewBranchStatusBadge('Nueva · Activa');
    setNewBranchMapsUrl('');
    setNewBranchActive(true);
    setIsAddingBranch(false);
    triggerSaveNotification('¡Nueva sucursal creada y publicada en tiempo real!');
  };

  const handleUpdateBranch = (id: string, patch: Partial<ClubBranch>) => {
    const updated = branchesList.map((b) => (b.id === id ? { ...b, ...patch } : b));
    updateBranches(updated);
  };

  const handleSetPrimaryBranch = (id: string) => {
    playUiClick();
    const updated = branchesList.map((b) => ({
      ...b,
      isPrimary: b.id === id,
      active: b.id === id ? true : b.active,
    }));
    updateBranches(updated);
    triggerSaveNotification('Sucursal principal actualizada');
  };

  const handleMoveBranch = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= branchesList.length) return;
    playUiClick();
    const copy = [...branchesList];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    updateBranches(copy);
  };

  const handleDeleteBranch = (id: string) => {
    playUiClick();
    if (branchesList.length <= 1) {
      triggerSaveNotification('Debe existir al menos 1 sucursal activa en la plataforma');
      return;
    }
    const target = branchesList.find((b) => b.id === id);
    setConfirmDelete({
      label: `la sucursal "${target?.name || 'seleccionada'}"`,
      onConfirm: () => {
        const updated = branchesList.filter((b) => b.id !== id);
        updateBranches(updated);
        triggerSaveNotification('Sucursal eliminada correctamente');
      },
    });
  };

  // Calendar Event Handlers
  const handleAddCalendarEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim()) return;
    playUiClick();
    const newEv: ClubEvent = {
      id: `ev-${Date.now()}`,
      title: newEventTitle.trim(),
      category: newEventCategory,
      date: newEventDate,
      time: newEventTime,
      location: newEventLocation,
      description: newEventDesc || 'Evento deportivo oficial del Club MC.',
      registrationOpen: newEventRegOpen
    };
    updateEvents([newEv, ...content.events]);
    setNewEventTitle('');
    setNewEventDesc('');
    setIsAddingEvent(false);
    triggerSaveNotification('¡Evento añadido a la agenda!');
  };

  const handleDeleteCalendarEvent = (id: string) => {
    playUiClick();
    const updated = content.events.filter((e) => e.id !== id);
    updateEvents(updated);
    triggerSaveNotification('Evento eliminado de la agenda');
  };

  // Fixture (Próximos Partidos por Categoría) Handlers
  const handleAddFixture = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFixtureOpponent.trim()) return;
    playUiClick();
    const created: CategoryFixture = {
      id: `fix-${Date.now()}`,
      category: newFixtureCategory,
      opponent: newFixtureOpponent.trim(),
      competition: newFixtureCompetition.trim() || 'Torneo Oficial',
      dateISO: newFixtureDateISO || new Date().toISOString().slice(0, 10),
      time: newFixtureTime.trim() || '15:00',
      callupTime: newFixtureCallup.trim() || undefined,
      venue: newFixtureVenue.trim() || 'Sede Alto Obrajes',
      isHome: newFixtureIsHome,
      status: 'Programado',
    };
    updateFixtures([...(content.fixtures || []), created]);
    setNewFixtureOpponent('');
    setIsAddingFixture(false);
    triggerSaveNotification(`¡Partido de ${newFixtureCategory} publicado en la agenda!`);
  };

  const handleDeleteFixture = (id: string) => {
    playUiClick();
    const target = (content.fixtures || []).find((f) => f.id === id);
    setConfirmDelete({
      label: `el partido de ${target?.category || 'categoría'} vs "${target?.opponent || 'rival'}"`,
      onConfirm: () => {
        const updated = (content.fixtures || []).filter((f) => f.id !== id);
        updateFixtures(updated);
        triggerSaveNotification('Partido eliminado del calendario');
      },
    });
  };

  // QR Simple Payment Upload Handler
  const handleQrPaymentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhotoId('qr-payment');
    try {
      let dataUrl = await compressImageFile(file, 640, 0.88);
      if (dataUrl.length > 380000) {
        dataUrl = await compressImageFile(file, 480, 0.78);
      }
      updateClubInfo({ qrPaymentUrl: dataUrl });
      triggerSaveNotification('¡Código QR Simple oficial guardado y activo en la Tienda!');
    } catch {
      triggerSaveNotification('Error al subir el código QR');
    } finally {
      setUploadingPhotoId(null);
      e.target.value = '';
    }
  };

  // Export Store Orders to CSV
  const handleExportOrdersCsv = () => {
    playUiClick();
    const headers = 'Orden,Cliente,Telefono,Email,Direccion,Metodo,Total_Bs,Estado,Detalle,Fecha\n';
    const rows = orders
      .map(
        (o) =>
          `"${o.orderNumber}","${o.customerName}","${o.customerPhone}","${o.customerEmail}","${o.customerAddress}","${o.paymentMethod}","${o.total}","${o.status}","${o.itemsSummary.replace(/"/g, "'")}","${o.createdAtLabel}"`
      )
      .join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Pedidos_Tienda_MC_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  // Player Handlers
  const handleAddPlayer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlayerName.trim()) return;
    playUiClick();
    const newPl: Player = {
      id: `player-${Date.now()}`,
      name: newPlayerName.trim(),
      nickname: newPlayerNickname.trim() || undefined,
      number: newPlayerNumber,
      position: newPlayerPosition,
      category: newPlayerCategory,
      age: newPlayerAge,
      height: newPlayerHeight,
      nationality: newPlayerNationality,
      preferredFoot: newPlayerFoot,
      matchesPlayed: 0,
      goals: 0,
      assists: 0,
      topSpeedKmH: 29.5,
      passAccuracy: 85,
      stamina: 88,
      bio: newPlayerBio || 'Jugador en formación deportiva integral con el Club MC.',
      image: newPlayerImage || undefined
    };
    onUpdatePlayers([...players, newPl]);
    setNewPlayerName('');
    setNewPlayerNickname('');
    setNewPlayerBio('');
    setNewPlayerImage('');
    setIsAddingPlayer(false);
    triggerSaveNotification('¡Jugador añadido a la plantilla!');
  };

  const handleDeletePlayer = (id: string) => {
    playUiClick();
    const target = players.find((p) => p.id === id);
    setConfirmDelete({
      label: `la ficha de "${target?.name || 'jugador'}"`,
      onConfirm: () => {
        const updated = players.filter((p) => p.id !== id);
        onUpdatePlayers(updated);
        triggerSaveNotification('Jugador eliminado');
      },
    });
  };

  // News Handlers
  const handleAddNews = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNewsTitle.trim()) return;
    playUiClick();
    const newArt: NewsArticle = {
      id: `art-${Date.now()}`,
      title: newNewsTitle.trim(),
      category: newNewsCategory,
      date: newNewsDate,
      readTime: newNewsReadTime,
      author: newNewsAuthor,
      summary: newNewsSummary || newNewsTitle,
      content: newNewsContent.trim() ? newNewsContent.split('\n\n') : [newNewsSummary]
    };
    onUpdateNews([newArt, ...news]);
    setNewNewsTitle('');
    setNewNewsSummary('');
    setNewNewsContent('');
    setIsAddingNews(false);
    triggerSaveNotification('¡Noticia publicada con éxito!');
  };

  const handleDeleteNews = (id: string) => {
    playUiClick();
    const target = news.find((n) => n.id === id);
    setConfirmDelete({
      label: `la noticia "${target?.title || 'seleccionada'}"`,
      onConfirm: () => {
        const updated = news.filter((n) => n.id !== id);
        onUpdateNews(updated);
        triggerSaveNotification('Noticia eliminada');
      },
    });
  };

  const scrollToSection = (id: string) => {
    playUiClick();
    onClose();
    setTimeout(() => {
      const el = document.getElementById(id);
      el?.scrollIntoView({ behavior: 'smooth' });
    }, 150);
  };

  // Section Visibility Toggle (Admin & Marketing)
  const handleToggleSectionVisibility = (key: keyof SectionVisibility, label: string) => {
    playUiClick();
    const nextValue = !sectionVisibility[key];
    updateSectionVisibility({ [key]: nextValue });
    triggerSaveNotification(
      nextValue ? `${label}: VISIBLE en la web pública` : `${label}: OCULTO en la web pública`
    );
  };

  // Match score & automatic clock handlers
  const handleScoreChange = (team: 'home' | 'away', delta: number) => {
    playUiClick();
    const updated = { ...liveMatch };
    if (team === 'home') {
      updated.scoreHome = Math.max(0, (updated.scoreHome || 0) + delta);
    } else {
      updated.scoreAway = Math.max(0, (updated.scoreAway || 0) + delta);
    }
    if (delta > 0 && team === 'home') playGoalCheer();
    onUpdateLiveMatch(updated);
    triggerSaveNotification('Marcador actualizado');
  };

  const handleStartFirstHalf = () => {
    playUiClick();
    const now = Date.now();
    setAdminClockNow(now);
    onUpdateLiveMatch({
      ...liveMatch,
      status: 'live',
      clockPhase: 'first_half',
      clockBaseMinute: 0,
      clockStartedAtMs: now,
      clockRunning: true,
      currentMinute: 1,
    });
    setNewEventMinute(1);
    triggerSaveNotification('1er Tiempo iniciado — reloj corriendo en vivo');
  };

  const handleHalftime = () => {
    playUiClick();
    onUpdateLiveMatch({
      ...liveMatch,
      status: 'live',
      clockPhase: 'halftime',
      clockBaseMinute: 45,
      clockStartedAtMs: null,
      clockRunning: false,
      currentMinute: 45,
    });
    setNewEventMinute(45);
    triggerSaveNotification('Entretiempo marcado (45\' HT)');
  };

  const handleStartSecondHalf = () => {
    playUiClick();
    const now = Date.now();
    setAdminClockNow(now);
    onUpdateLiveMatch({
      ...liveMatch,
      status: 'live',
      clockPhase: 'second_half',
      clockBaseMinute: 45,
      clockStartedAtMs: now,
      clockRunning: true,
      currentMinute: 46,
    });
    setNewEventMinute(46);
    triggerSaveNotification('2do Tiempo iniciado desde el 45\'');
  };

  const handleToggleClockPause = () => {
    playUiClick();
    const now = Date.now();
    if (liveMatch.clockRunning && liveMatch.status === 'live') {
      const snap = computeLiveClock(liveMatch, now);
      onUpdateLiveMatch({
        ...liveMatch,
        currentMinute: snap.minute,
        clockBaseMinute: snap.minute,
        clockStartedAtMs: null,
        clockRunning: false,
      });
      triggerSaveNotification(`Cronómetro pausado en el ${snap.minute}'`);
    } else {
      const resumeMin = Math.max(0, Math.min(120, liveMatch.currentMinute ?? liveMatch.clockBaseMinute ?? 0));
      setAdminClockNow(now);
      onUpdateLiveMatch({
        ...liveMatch,
        status: 'live',
        clockPhase:
          liveMatch.clockPhase === 'second_half' || resumeMin >= 45 ? 'second_half' : 'first_half',
        clockBaseMinute: resumeMin,
        clockStartedAtMs: now,
        clockRunning: true,
        currentMinute: resumeMin,
      });
      triggerSaveNotification(`Cronómetro reanudado desde el ${resumeMin}'`);
    }
  };

  const handleFinishMatch = () => {
    playUiClick();
    const snap = computeLiveClock(liveMatch, Date.now());
    const finalMin = Math.max(90, snap.minute);
    onUpdateLiveMatch({
      ...liveMatch,
      status: 'finished',
      clockPhase: 'finished',
      clockBaseMinute: finalMin,
      clockStartedAtMs: null,
      clockRunning: false,
      currentMinute: finalMin,
    });
    triggerSaveNotification('Partido marcado como FINALIZADO');
  };

  const handleResetNewMatch = () => {
    playUiClick();
    onUpdateLiveMatch({
      ...liveMatch,
      status: 'upcoming',
      scoreHome: 0,
      scoreAway: 0,
      currentMinute: 0,
      clockPhase: 'pre',
      clockBaseMinute: 0,
      clockStartedAtMs: null,
      clockRunning: false,
      timeline: [],
      stats: {
        possessionHome: 50,
        possessionAway: 50,
        shotsHome: 0,
        shotsAway: 0,
        shotsOnTargetHome: 0,
        shotsOnTargetAway: 0,
        passesAccuracyHome: 80,
        passesAccuracyAway: 80,
        foulsHome: 0,
        foulsAway: 0,
        cornersHome: 0,
        cornersAway: 0,
        xGHome: 0,
        xGAway: 0,
      },
    });
    setNewEventMinute(1);
    triggerSaveNotification('Marcador y estadísticas reiniciados a 0 - 0');
  };

  const handleAdjustStat = (field: keyof Match['stats'], delta: number) => {
    playUiClick();
    const currentVal = liveMatch.stats?.[field] ?? 0;
    const nextVal = Math.max(0, currentVal + delta);
    onUpdateLiveMatch({
      ...liveMatch,
      stats: {
        ...liveMatch.stats,
        [field]: nextVal,
      },
    });
  };

  const handlePossessionChange = (homePct: number) => {
    const clamped = Math.max(10, Math.min(90, Math.round(homePct)));
    onUpdateLiveMatch({
      ...liveMatch,
      stats: {
        ...liveMatch.stats,
        possessionHome: clamped,
        possessionAway: 100 - clamped,
      },
    });
  };

  const handleRemoveTimelineEvent = (idx: number) => {
    playUiClick();
    const nextTimeline = (liveMatch.timeline || []).filter((_, i) => i !== idx);
    onUpdateLiveMatch({ ...liveMatch, timeline: nextTimeline });
    triggerSaveNotification('Incidencia eliminada del minuto a minuto');
  };

  const handleAddMatchEvent = (e: React.FormEvent) => {
    e.preventDefault();
    playUiClick();
    const event: MatchEvent = {
      minute: newEventMinute,
      type: newEventType,
      team: newEventTeam,
      player: newEventPlayer.trim() || (newEventTeam === 'home' ? 'Jugador Club MC' : liveMatch.opponentShort || 'Rival'),
      assistOrDetail: newEventDetail.trim()
    };
    const updated = {
      ...liveMatch,
      currentMinute: liveMatch.clockRunning
        ? Math.max(adminLiveClock.minute, newEventMinute)
        : Math.max(liveMatch.currentMinute || 0, newEventMinute),
      timeline: [event, ...(liveMatch.timeline || [])]
    };
    if (newEventType === 'goal') {
      if (newEventTeam === 'home') {
        updated.scoreHome = (updated.scoreHome || 0) + 1;
        playGoalCheer();
      } else {
        updated.scoreAway = (updated.scoreAway || 0) + 1;
      }
    }
    onUpdateLiveMatch(updated);
    triggerSaveNotification('¡Evento añadido en vivo!');
    setNewEventDetail('');
  };

  // Export Leads to CSV
  const handleExportLeadsCsv = () => {
    playUiClick();
    const headers = 'ID,Alumno,Categoria,Tutor,Telefono,Sede,Estado,Fecha\n';
    const rows = leads
      .map(
        (l) =>
          `"${l.id}","${l.studentName}","${l.ageCategory}","${l.parentName}","${l.parentPhone}","${l.branch}","${l.status}","${l.createdAt}"`
      )
      .join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Prospectos_Escuela_MC_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  // Backup handlers
  const handleDownloadBackup = () => {
    playUiClick();
    const json = exportContentJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MC_Web_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    triggerSaveNotification('Copia de seguridad descargada');
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const contentStr = event.target?.result as string;
      if (contentStr) {
        const success = importContentJson(contentStr);
        if (success) triggerSaveNotification('¡Copia de seguridad restaurada con éxito!');
        else triggerSaveNotification('Error: El archivo JSON no tiene un formato válido');
      }
    };
    reader.readAsText(file);
  };

  const newLeadsCount = leads.filter((l) => l.status === 'Nuevo').length;
  const pendingOrdersCount = orders.filter((o) => o.status === 'Pendiente').length;
  const clubShieldSrc = getClubShieldUrl(content.clubInfo);
  const parsedHeroVideo = parseHeroVideoSource(content.hero.videoUrl, DEFAULT_ASSETS.video.film);
  const heroPosterSrc = (content.hero.videoPosterUrl || '').trim() || DEFAULT_ASSETS.video.poster;

  const tabsConfig: { id: CMSTab; label: string; icon: any; category: string; badge?: number }[] = [
    { id: 'overview', label: 'Inicio Rápido', icon: LayoutDashboard, category: 'Inicio' },
    { id: 'hero', label: 'Portada, Escudo & Video', icon: Sparkles, category: 'Diseño & Textos' },
    { id: 'about', label: 'Quiénes Somos', icon: Compass, category: 'Diseño & Textos' },
    { id: 'location', label: `Sucursales (${branchesList.length})`, icon: MapPin, category: 'Diseño & Textos' },
    { id: 'calendar', label: `Próximos Partidos (${(content.fixtures || []).length})`, icon: Calendar, category: 'Deportes' },
    { id: 'match', label: 'Match Center en Vivo', icon: Radio, category: 'Deportes' },
    { id: 'players', label: `Jugadores (${players.length})`, icon: Users, category: 'Deportes' },
    { id: 'squads', label: 'Categorías & Plantel', icon: Trophy, category: 'Deportes' },
    { id: 'method', label: 'Metodología', icon: Layers, category: 'Formación' },
    { id: 'staff', label: 'Cuerpo Técnico', icon: Shield, category: 'Formación' },
    { id: 'leads', label: `Inscritos & Leads (${leads.length})`, icon: GraduationCap, category: 'Comercial', badge: newLeadsCount || undefined },
    { id: 'orders', label: `Pedidos Tienda (${orders.length})`, icon: Package, category: 'Comercial', badge: pendingOrdersCount || undefined },
    { id: 'store', label: `Catálogo & QR (${products.length})`, icon: ShoppingBag, category: 'Comercial' },
    { id: 'memberships', label: 'Membresías & Cuotas', icon: CreditCard, category: 'Comercial' },
    { id: 'news', label: `Noticias (${news.length})`, icon: FileText, category: 'Comercial' },
    { id: 'alerts', label: `Anuncios & Alertas (${alerts.length})`, icon: Bell, category: 'Comercial' },
    { id: 'faq', label: 'Preguntas Frecuentes', icon: HelpCircle, category: 'Ajustes' },
    { id: 'team', label: `Equipo & Marketing (${teamAdmins.length + 1})`, icon: Shield, category: 'Ajustes' },
    { id: 'backup', label: 'Copia de Seguridad', icon: Settings, category: 'Ajustes' },
  ];

  const filteredTabs = tabsConfig.filter(
    (t) =>
      t.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const groupedCategories = Array.from(new Set(filteredTabs.map((t) => t.category)));

  const activeTabMeta = tabsConfig.find((t) => t.id === activeTab) || tabsConfig[0];

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-slate-50 dark:bg-[#070709] text-slate-900 dark:text-white flex flex-col transition-colors duration-200">
      {/* Floating Photo Optimization Toast */}
      {uploadingPhotoId && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-[65] max-w-[92vw] px-4 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-xs text-slate-800 dark:text-neutral-200 font-semibold flex items-center gap-2 shadow-2xl backdrop-blur-md">
          <Loader2 className="w-4 h-4 text-[#E6002B] animate-spin shrink-0" />
          <span>Optimizando foto y guardando en la nube...</span>
        </div>
      )}

      {/* Floating Save Toast (never breaks header on mobile) */}
      {savedNotice && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] max-w-[92vw] px-4 py-2 rounded-xl bg-emerald-600 dark:bg-emerald-950/95 border border-emerald-500 dark:border-emerald-700 text-xs text-white dark:text-emerald-300 font-semibold flex items-center gap-2 shadow-2xl backdrop-blur-md">
          <CheckCircle className="w-4 h-4 text-white dark:text-emerald-400 shrink-0" />
          <span className="truncate">{savedNotice}</span>
        </div>
      )}

      {/* Top Header Bar */}
      <header className="sticky top-0 z-40 px-3 sm:px-6 py-2.5 sm:py-3 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2 sm:gap-4 bg-white/95 dark:bg-[#060608]/95 backdrop-blur-md shrink-0 shadow-lg w-full">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* Mobile Navigation Drawer Toggle */}
          <button
            type="button"
            onClick={() => {
              playUiClick();
              setIsMobileNavOpen(true);
            }}
            className="lg:hidden w-9 h-9 rounded-lg bg-[#E6002B] hover:bg-[#c80025] text-white flex items-center justify-center shrink-0 cursor-pointer transition-all shadow-sm"
            aria-label="Abrir menú de secciones"
            title="Menú de secciones"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              playUiClick();
              onClose();
            }}
            className="hidden sm:flex px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 hover:border-slate-400 dark:hover:border-neutral-500 text-slate-800 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white text-xs font-semibold items-center gap-1.5 cursor-pointer transition-all shadow-sm shrink-0"
            title="Volver a la Página Principal"
          >
            <ArrowLeft className="w-4 h-4 text-[#E6002B]" />
            <span className="hidden md:inline">Volver a la Web</span>
          </button>

          <div className="relative w-8 h-8 sm:w-10 sm:h-10 flex items-center justify-center shrink-0">
            <img
              src={clubShieldSrc}
              alt="Escudo Oficial MC"
              className="w-full h-full object-contain filter drop-shadow-[0_0_10px_rgba(230,0,43,0.5)]"
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-lg font-bold font-display text-slate-900 dark:text-white truncate">
                <span className="sm:hidden">PANEL ADMIN CMS</span>
                <span className="hidden sm:inline">PANEL ADMINISTRADOR & CMS TOTAL</span>
              </h3>
              <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-[#E6002B]/20 border border-[#E6002B]/40 text-[10px] font-bold text-[#E6002B] dark:text-[#FF3355] uppercase hidden sm:inline-flex items-center gap-1 shrink-0">
                <Shield className="w-2.5 h-2.5" />
                <span>{userRole === 'owner' ? 'Propietario' : userRole === 'marketing' ? 'Marketing' : 'Admin'}</span>
              </span>
              {(() => {
                const effectiveSync: SyncStatus =
                  cloudSyncState === 'error' || contentSyncState === 'error'
                    ? 'error'
                    : cloudSyncState === 'saving' || contentSyncState === 'saving'
                    ? 'saving'
                    : 'saved';
                return (
                  <span
                    title={cloudSyncError || undefined}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase hidden xl:inline-flex items-center gap-1 shrink-0 border ${
                      effectiveSync === 'error'
                        ? 'bg-red-50 dark:bg-red-950/80 border-red-200 dark:border-red-700 text-red-700 dark:text-red-300'
                        : effectiveSync === 'saving'
                        ? 'bg-amber-50 dark:bg-amber-950/80 border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                        : 'bg-emerald-50 dark:bg-emerald-950/80 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    <Activity className="w-2.5 h-2.5" />
                    <span>
                      {effectiveSync === 'error'
                        ? 'Error BD'
                        : effectiveSync === 'saving'
                        ? 'Guardando BD...'
                        : 'Sincronizado BD'}
                    </span>
                  </span>
                );
              })()}
            </div>
            <p className="hidden md:block text-xs text-slate-600 dark:text-neutral-400 truncate">
              Edita textos, horarios, categorías, resultados, jugadores, noticias y mapa en tiempo real.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              playUiClick();
              toggleTheme();
              triggerSaveNotification(theme === 'dark' ? 'Panel y Web cambiados a Modo Claro' : 'Panel y Web cambiados a Modo Oscuro');
            }}
            className="w-9 h-9 sm:w-auto sm:px-3 sm:py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 hover:border-slate-400 dark:hover:border-neutral-500 text-slate-800 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
            title={theme === 'dark' ? 'Cambiar Panel y Web a Modo Claro' : 'Cambiar Panel y Web a Modo Oscuro'}
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-700 dark:text-amber-400" />
                <span className="hidden md:inline">Modo Claro</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-700" />
                <span className="hidden md:inline">Modo Oscuro</span>
              </>
            )}
          </button>
          {onLogout && (
            <button
              type="button"
              onClick={() => {
                playUiClick();
                onLogout();
              }}
              className="w-9 h-9 sm:w-auto sm:px-3 sm:py-1.5 bg-white dark:bg-neutral-900 hover:bg-red-100 dark:hover:bg-red-950/60 border border-slate-300 dark:border-neutral-700 hover:border-red-300 dark:hover:border-red-800 text-slate-700 dark:text-neutral-300 hover:text-red-800 dark:hover:text-red-300 rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              title="Cerrar Sesión de Administrador"
            >
              <LogOut className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-red-700 dark:text-red-400" />
              <span className="hidden md:inline">Cerrar Sesión</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playUiClick();
              onClose();
            }}
            className="w-9 h-9 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-slate-600 dark:text-neutral-400 hover:text-slate-950 dark:hover:text-white flex items-center justify-center cursor-pointer transition-colors border border-slate-200 dark:border-neutral-800"
            title="Volver al Sitio Web"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Quick Section Strip (< lg) */}
      <div className="lg:hidden sticky top-[57px] z-30 bg-white/95 dark:bg-[#09090D]/95 backdrop-blur-md border-b border-slate-200 dark:border-neutral-800/80 px-3 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <activeTabMeta.icon className="w-4 h-4 text-[#E6002B] shrink-0" />
            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{activeTabMeta.label}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              playUiClick();
              setIsMobileNavOpen(true);
            }}
            className="px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-900 border border-slate-300 dark:border-neutral-700 text-[11px] font-semibold text-slate-800 dark:text-neutral-200 hover:text-slate-950 dark:hover:text-white shrink-0 cursor-pointer"
          >
            Todas las secciones
          </button>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {tabsConfig.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  playUiClick();
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#E6002B] text-white shadow-sm'
                    : 'bg-white dark:bg-neutral-900/90 text-slate-600 dark:text-neutral-400 border border-slate-200 dark:border-neutral-800 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-slate-900 dark:text-white' : 'text-[#E6002B]'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mobile Slide-Over Navigation Drawer */}
      {isMobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          onClick={() => setIsMobileNavOpen(false)}
        >
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" />
          <aside
            onClick={(e) => e.stopPropagation()}
            className="relative w-[82vw] max-w-[300px] h-full bg-white dark:bg-[#060608] border-r border-slate-200 dark:border-neutral-800 flex flex-col shadow-2xl z-10"
          >
            <div className="p-3.5 border-b border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <img src={clubShieldSrc} alt="Club MC" className="w-7 h-7 object-contain" />
                <span className="text-sm font-bold font-display text-slate-900 dark:text-white">SECCIONES CMS</span>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileNavOpen(false)}
                className="w-8 h-8 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 flex items-center justify-center cursor-pointer"
                aria-label="Cerrar menú"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 border-b border-slate-200 dark:border-neutral-800/60 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar sección..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                />
              </div>
            </div>
            <div className="p-2 overflow-y-auto flex-1 space-y-3">
              {groupedCategories.map((cat) => (
                <div key={cat} className="space-y-1">
                  <div className="px-3 pt-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 dark:text-neutral-500 font-bold">
                    {cat}
                  </div>
                  {filteredTabs
                    .filter((t) => t.category === cat)
                    .map((tab) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            playUiClick();
                            setActiveTab(tab.id);
                            setIsMobileNavOpen(false);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className={`w-full px-3 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                            isActive
                              ? 'bg-[#E6002B] text-white shadow-md shadow-[#E6002B]/25'
                              : 'text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-900/80'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-slate-900 dark:text-white' : 'text-[#E6002B]'}`} />
                            <span className="truncate">{tab.label}</span>
                          </div>
                          {tab.badge ? (
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold tabular-nums shrink-0 ${
                                isActive ? 'bg-white/20 text-white' : 'bg-[#E6002B] text-white'
                              }`}
                            >
                              {tab.badge}
                            </span>
                          ) : isActive ? (
                            <ChevronRight className="w-3.5 h-3.5 text-white/80 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
            <div className="p-3 border-t border-slate-200 dark:border-neutral-800/80 bg-slate-50 dark:bg-neutral-950/60 shrink-0">
              <button
                type="button"
                onClick={() => {
                  playUiClick();
                  setIsMobileNavOpen(false);
                  onClose();
                }}
                className="w-full py-2 px-3 rounded-lg bg-white hover:bg-slate-100 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-xs font-semibold text-slate-800 dark:text-neutral-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#E6002B]" />
                <span>Volver a la Web</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Body: Desktop Sticky Sidebar + Full-Width Mobile Content */}
      <div className="flex-1 flex flex-col lg:flex-row w-full min-w-0">
        
        {/* Left Sidebar Navigation - Desktop Only (Sticky) */}
        <aside className="hidden lg:flex w-64 xl:w-72 bg-white dark:bg-[#060608] border-r border-slate-200 dark:border-neutral-800/80 shrink-0 sticky top-[61px] h-[calc(100vh-61px)] flex-col">
          {/* Search Filter */}
          <div className="p-3 border-b border-slate-200 dark:border-neutral-800/60 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar sección..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-50 dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
              />
            </div>
          </div>

          {/* Grouped Tabs List */}
          <div className="p-2 overflow-y-auto flex-1 space-y-3">
            {groupedCategories.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-slate-500 dark:text-neutral-500">
                No se encontraron secciones para "{searchTerm}".
              </div>
            ) : (
              groupedCategories.map((cat) => (
                <div key={cat} className="space-y-1">
                  <div className="px-3 pt-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 dark:text-neutral-500 font-bold">
                    {cat}
                  </div>
                  {filteredTabs
                    .filter((t) => t.category === cat)
                    .map((tab) => {
                      const Icon = tab.icon;
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            playUiClick();
                            setActiveTab(tab.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-all cursor-pointer ${
                            isActive
                              ? 'bg-[#E6002B] text-white shadow-md shadow-[#E6002B]/25'
                              : 'text-slate-600 dark:text-neutral-400 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-neutral-900/80'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-slate-900 dark:text-white' : 'text-[#E6002B]'}`} />
                            <span className="truncate">{tab.label}</span>
                          </div>
                          {tab.badge ? (
                            <span
                              className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold tabular-nums shrink-0 ${
                                isActive ? 'bg-white/20 text-white' : 'bg-[#E6002B] text-white'
                              }`}
                            >
                              {tab.badge}
                            </span>
                          ) : isActive ? (
                            <ChevronRight className="w-3.5 h-3.5 text-white/80 shrink-0" />
                          ) : null}
                        </button>
                      );
                    })}
                </div>
              ))
            )}
          </div>

          {/* Quick Sucursales Preview Footer in Sidebar */}
          {(() => {
            const activeBranches = branchesList.filter((b) => b.active);
            const shown = activeBranches.length > 0 ? activeBranches : branchesList;
            return (
              <div className="p-3 border-t border-slate-200 dark:border-neutral-800/80 bg-slate-50 dark:bg-neutral-950/60 text-[11px] font-mono shrink-0">
                <div className="flex items-center gap-1.5 text-slate-600 dark:text-neutral-400 mb-1">
                  <MapPin className="w-3.5 h-3.5 text-[#E6002B] shrink-0" />
                  <span className="text-slate-900 dark:text-white font-bold truncate">
                    {activeBranches.length} {activeBranches.length === 1 ? 'Sucursal Activa' : 'Sucursales Activas'}
                  </span>
                </div>
                <span className="text-slate-500 dark:text-neutral-500 text-[10px] block truncate">
                  {shown.map((b) => b.zone).join(' · ') || 'Sin sedes'}
                </span>
              </div>
            );
          })()}
        </aside>

        {/* Right Main Content Pane - Native Window Scroll */}
        <main className="flex-1 min-w-0 w-full p-4 sm:p-6 lg:p-8 bg-slate-50 dark:bg-[#0B0B0E] space-y-6 overflow-x-hidden">

            {/* TAB 0: INICIO RÁPIDO / CENTRO DE CONTROL */}
            {activeTab === 'overview' && (
              <div className="space-y-6 max-w-5xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <LayoutDashboard className="w-5 h-5 text-[#E6002B]" />
                      <span>Centro de Control · Inicio Rápido</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-1">
                      Todos los cambios que hagas aquí se guardan y publican automáticamente en vivo en tu página web.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      playUiClick();
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-slate-200 dark:border-neutral-800 text-xs font-semibold text-slate-800 dark:text-neutral-200 flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <span>Ver Sitio en Vivo</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#E6002B]" />
                  </button>
                </div>

                {/* 4 Clickable KPI Summary Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      playUiClick();
                      setActiveTab('leads');
                    }}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B] transition-all shadow-xs dark:shadow-none cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
                      <span>Inscritos / Leads</span>
                      <GraduationCap className="w-4 h-4 text-[#E6002B]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black font-display tabular-nums text-slate-900 dark:text-white mt-2">
                      {leads.length}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500 dark:text-neutral-400 mt-1">
                      {newLeadsCount > 0 ? (
                        <span className="text-[#E6002B] font-bold">{newLeadsCount} sin contactar</span>
                      ) : (
                        'Todos atendidos'
                      )}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playUiClick();
                      setActiveTab('players');
                    }}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B] transition-all shadow-xs dark:shadow-none cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
                      <span>Plantel & Fichas</span>
                      <Users className="w-4 h-4 text-[#E6002B]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black font-display tabular-nums text-slate-900 dark:text-white mt-2">
                      {players.length}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-1">
                      Editar fotos y dorsales →
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playUiClick();
                      setActiveTab('store');
                    }}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B] transition-all shadow-xs dark:shadow-none cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
                      <span>Tienda Oficial</span>
                      <ShoppingBag className="w-4 h-4 text-[#E6002B]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black font-display tabular-nums text-slate-900 dark:text-white mt-2">
                      {products.length}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-1">
                      Gestionar precios y stock →
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      playUiClick();
                      setActiveTab('location');
                    }}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B] transition-all shadow-xs dark:shadow-none cursor-pointer group"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-neutral-400">
                      <span>Sedes Activas</span>
                      <MapPin className="w-4 h-4 text-[#E6002B]" />
                    </div>
                    <p className="text-2xl sm:text-3xl font-black font-display tabular-nums text-slate-900 dark:text-white mt-2">
                      {branchesList.filter((b) => b.active).length}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-1 truncate">
                      {branchesList.filter((b) => b.active).map((b) => b.zone).join(' · ') || 'Configurar'}
                    </p>
                  </button>
                </div>

                {/* Section Visibility Control (Admin & Marketing) */}
                <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 space-y-3.5 shadow-xs dark:shadow-none">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-800 dark:text-white flex items-center gap-2">
                        <Eye className="w-4 h-4 text-[#E6002B]" />
                        <span>Visibilidad de Módulos en la Web Pública (ON / OFF)</span>
                      </h5>
                      <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                        Activa u oculta secciones al instante sin perder datos. Disponible para Administradores y Marketing.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        {
                          key: 'liveMatchCenter' as const,
                          label: 'Match Center en Vivo',
                          desc: 'Marcador en directo, cronómetro y estadísticas del partido.',
                          icon: Radio,
                        },
                        {
                          key: 'memberCard' as const,
                          label: 'Carnet Digital de Socio',
                          desc: 'Credencial interactiva descargable en Zona Hincha.',
                          icon: CreditCard,
                        },
                        {
                          key: 'mvpPoll' as const,
                          label: 'Encuesta MVP de la Jornada',
                          desc: 'Votación interactiva del mejor jugador del partido.',
                          icon: Trophy,
                        },
                        {
                          key: 'arcadeGames' as const,
                          label: 'Arcade de Juegos & Ranking Global',
                          desc: 'Penales MC, Dominaditas y Salón de la Fama (Top 40).',
                          icon: Gamepad2,
                        },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const isOn = sectionVisibility[item.key];
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => handleToggleSectionVisibility(item.key, item.label)}
                          aria-pressed={isOn}
                          className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isOn
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60 hover:border-emerald-400'
                              : 'bg-slate-50 dark:bg-neutral-950/60 border-slate-200 dark:border-neutral-800 hover:border-slate-300 dark:hover:border-neutral-700'
                          }`}
                        >
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                                isOn
                                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-slate-200/70 dark:bg-neutral-900 border-slate-300 dark:border-neutral-800 text-slate-500 dark:text-neutral-500'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                                {item.label}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5 leading-snug">
                                {item.desc}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col items-end gap-1 shrink-0">
                            <span
                              className={`inline-flex items-center w-11 h-6 rounded-full p-0.5 transition-colors ${
                                isOn ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-neutral-700'
                              }`}
                            >
                              <span
                                className={`w-5 h-5 rounded-full bg-white shadow-sm transform transition-transform ${
                                  isOn ? 'translate-x-5' : 'translate-x-0'
                                }`}
                              />
                            </span>
                            <span
                              className={`text-[10px] font-mono font-bold uppercase ${
                                isOn
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-neutral-500'
                              }`}
                            >
                              {isOn ? 'Visible' : 'Oculto'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick 1-Click Everyday Actions */}
                <div className="space-y-3">
                  <h5 className="text-xs font-mono uppercase tracking-wider font-bold text-slate-500 dark:text-neutral-400">
                    ¿Qué deseas hacer hoy? (Accesos Directos)
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {[
                      {
                        title: 'Programar Próximo Partido',
                        desc: `${(content.fixtures || []).length} partidos cargados (Sub-7 a 1er Plantel)`,
                        icon: Calendar,
                        action: () => {
                          setActiveTab('calendar');
                          setIsAddingFixture(true);
                        },
                      },
                      {
                        title: 'Ver Pedidos de la Tienda',
                        desc: `${orders.length} pedidos (${pendingOrdersCount} pendientes)`,
                        icon: Package,
                        action: () => setActiveTab('orders'),
                      },
                      {
                        title: 'Cambiar Escudo y Video del Hero',
                        desc: 'Sube tu escudo PNG y el video de 03 Film Estadio',
                        icon: Video,
                        action: () => setActiveTab('hero'),
                      },
                      {
                        title: 'Actualizar Partido en Vivo',
                        desc: `${liveMatch.opponent} (${liveMatch.scoreHome ?? 0} - ${liveMatch.scoreAway ?? 0})`,
                        icon: Radio,
                        action: () => setActiveTab('match'),
                      },
                      {
                        title: 'Agregar Jugador o Foto',
                        desc: 'Sube foto desde celular o PC con recorte automático',
                        icon: Users,
                        action: () => {
                          setActiveTab('players');
                          setIsAddingPlayer(true);
                        },
                      },
                      {
                        title: 'Subir Producto a la Tienda',
                        desc: 'Poleras, deportivos, chalinas y precios en Bs.',
                        icon: ShoppingBag,
                        action: () => {
                          setActiveTab('store');
                          setIsAddingProduct(true);
                        },
                      },
                      {
                        title: 'Publicar Noticia o Comunicado',
                        desc: `${news.length} artículos publicados en el sitio`,
                        icon: FileText,
                        action: () => {
                          setActiveTab('news');
                          setIsAddingNews(true);
                        },
                      },
                      {
                        title: 'Enviar Alerta Push a Familias',
                        desc: 'Notifica cambios de cancha, horarios o partidos',
                        icon: Bell,
                        action: () => setActiveTab('alerts'),
                      },
                      {
                        title: 'Cambiar Cuota Mensual',
                        desc: `Cuota actual: ${content.memberships?.[0]?.monthly ?? 300} Bs./mes`,
                        icon: CreditCard,
                        action: () => setActiveTab('memberships'),
                      },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.title}
                          type="button"
                          onClick={() => {
                            playUiClick();
                            item.action();
                          }}
                          className="p-4 rounded-2xl bg-white dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B] text-left flex items-start gap-3 transition-all shadow-xs dark:shadow-none cursor-pointer group"
                        >
                          <div className="w-9 h-9 rounded-xl bg-red-50 dark:bg-[#E6002B]/15 border border-red-100 dark:border-[#E6002B]/30 flex items-center justify-center shrink-0 group-hover:bg-[#E6002B] transition-colors">
                            <Icon className="w-4 h-4 text-[#E6002B] group-hover:text-white transition-colors" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                              {item.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-neutral-400 mt-0.5 line-clamp-2">
                              {item.desc}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quick 3-Step Guide */}
                <div className="p-5 rounded-2xl bg-white dark:bg-neutral-900/50 border border-slate-200 dark:border-neutral-800 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono font-bold text-[#E6002B]">01 · AUTO-GUARDADO</span>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Sin botón de guardar perdido</p>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                      Cada texto, precio o foto se sincroniza solo con Firebase en segundos y todos los visitantes lo ven al instante.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono font-bold text-[#E6002B]">02 · MODO CLARO / OSCURO</span>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Trabaja cómodo de día o noche</p>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                      Usa el botón superior de sol/luna para cambiar tanto este menú administrador como la página pública.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono font-bold text-[#E6002B]">03 · EDICIÓN SEGURA</span>
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Confirmación antes de borrar</p>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                      Siempre te pediremos confirmación antes de eliminar jugadores, productos, noticias, sedes o prospectos.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 1: HERO, ESCUDO & VIDEO */}
            {activeTab === 'hero' && (
              <div className="space-y-6 max-w-4xl">
                {/* 0. ESCUDO OFICIAL & VIDEO DEL HERO (Admin & Marketing) */}
                <div className="space-y-4 pb-6 border-b border-slate-200 dark:border-neutral-800">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                          <Shield className="w-5 h-5 text-[#E6002B]" />
                          <span>Escudo Oficial & Video del Hero (Film Estadio)</span>
                        </h4>
                        <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-[#E6002B]/15 border border-red-200 dark:border-[#E6002B]/35 text-[10px] font-mono font-bold uppercase text-[#E6002B] dark:text-[#ff4d6d]">
                          Admin & Marketing
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-neutral-400">
                        Cambia el escudo del club (barra superior, Escudo 3D y pie de página) y el video que se reproduce en <strong>03 Film Estadio</strong>.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => scrollToSection('home')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800 cursor-pointer"
                    >
                      <span>Ver Portada</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {/* Card A: Club Shield Upload & URL */}
                    <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 shadow-xs dark:shadow-none flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono uppercase font-bold text-[#E6002B] flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5" />
                            <span>Escudo Oficial del Club</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              playUiClick();
                              updateClubInfo({ shieldUrl: DEFAULT_SHIELD_URL });
                              triggerSaveNotification('Escudo restaurado al original');
                            }}
                            className="text-[11px] font-mono text-slate-500 hover:text-[#E6002B] dark:text-neutral-400 dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restaurar</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="w-24 h-24 rounded-2xl bg-slate-100 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 flex items-center justify-center p-2.5 shrink-0">
                            <img
                              src={clubShieldSrc}
                              alt="Vista previa del escudo del club"
                              onError={(e) => {
                                const target = e.currentTarget;
                                if (!target.src.endsWith(DEFAULT_SHIELD_URL)) {
                                  target.src = DEFAULT_SHIELD_URL;
                                }
                              }}
                              className="w-full h-full object-contain"
                            />
                          </div>

                          <div className="flex-1 min-w-0 space-y-2">
                            <label className="w-full px-3.5 py-2.5 rounded-xl bg-[#E6002B] hover:bg-[#c80025] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-sm">
                              <Camera className="w-4 h-4 shrink-0" />
                              <span>Subir Escudo (PNG)</span>
                              <input
                                type="file"
                                accept="image/png,image/webp,image/svg+xml,image/jpeg"
                                onChange={handleClubShieldUpload}
                                className="hidden"
                              />
                            </label>
                            <p className="text-[11px] text-slate-500 dark:text-neutral-400 leading-snug">
                              Recomendado: <strong>PNG sin fondo</strong> (cuadrado 512×512 px). Se actualiza al instante en el Navbar, Escudo 3D y Footer.
                            </p>
                          </div>
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            O pegar enlace directo del escudo (URL)
                          </label>
                          <input
                            type="text"
                            value={
                              content.clubInfo.shieldUrl?.startsWith('data:')
                                ? ''
                                : content.clubInfo.shieldUrl || ''
                            }
                            placeholder={
                              content.clubInfo.shieldUrl?.startsWith('data:')
                                ? 'Escudo subido desde archivo (guardado en la nube)'
                                : '/logo-mc-shield.png o https://...'
                            }
                            onChange={(e) => updateClubInfo({ shieldUrl: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-[#E6002B]"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Card B: Hero Stadium Video (03 Film Estadio) */}
                    <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 shadow-xs dark:shadow-none flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-mono uppercase font-bold text-[#E6002B] flex items-center gap-1.5">
                            <Video className="w-3.5 h-3.5" />
                            <span>Video del Hero (03 Film Estadio)</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              playUiClick();
                              updateHero({
                                videoUrl: DEFAULT_ASSETS.video.film,
                                videoPosterUrl: DEFAULT_ASSETS.video.poster,
                              });
                              triggerSaveNotification('Video del Hero restaurado al original');
                            }}
                            className="text-[11px] font-mono text-slate-500 hover:text-[#E6002B] dark:text-neutral-400 dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restaurar</span>
                          </button>
                        </div>

                        {/* Live Video Preview */}
                        <div className="relative w-full h-36 rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-neutral-800">
                          {parsedHeroVideo.kind === 'direct' ? (
                            <video
                              key={parsedHeroVideo.src}
                              src={parsedHeroVideo.src}
                              poster={heroPosterSrc}
                              muted
                              loop
                              playsInline
                              controls
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <iframe
                              key={parsedHeroVideo.embedUrl}
                              src={parsedHeroVideo.embedUrl}
                              title="Vista previa del video del Hero"
                              allow="autoplay; fullscreen; picture-in-picture"
                              className="w-full h-full border-0"
                            />
                          )}
                          <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono font-bold pointer-events-none">
                            {parsedHeroVideo.label}
                          </span>
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Enlace del Video (MP4, YouTube, Shorts, Vimeo o Google Drive)
                          </label>
                          <input
                            type="text"
                            value={content.hero.videoUrl || ''}
                            placeholder="https://youtube.com/watch?v=... o https://.../video.mp4"
                            onChange={(e) => updateHero({ videoUrl: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-[#E6002B]"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400">
                              Imagen de Portada / Poster (para MP4)
                            </label>
                            <label className="text-[11px] font-semibold text-[#E6002B] hover:underline flex items-center gap-1 cursor-pointer">
                              <ImageIcon className="w-3 h-3" />
                              <span>Subir portada</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={handleHeroPosterUpload}
                                className="hidden"
                              />
                            </label>
                          </div>
                          <input
                            type="text"
                            value={
                              content.hero.videoPosterUrl?.startsWith('data:')
                                ? ''
                                : content.hero.videoPosterUrl || ''
                            }
                            placeholder={
                              content.hero.videoPosterUrl?.startsWith('data:')
                                ? 'Portada subida desde archivo (guardada en la nube)'
                                : 'https://.../portada-estadio.jpg'
                            }
                            onChange={(e) => updateHero({ videoPosterUrl: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-[#E6002B]"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      1. Titular Principal & Palabras Clave
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Edita las 4 palabras de impacto del titular y la narrativa de presentación.
                    </p>
                  </div>
                </div>

                {/* 4 Headline Words */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-white dark:bg-neutral-900/60 p-4 rounded-xl border border-slate-200 dark:border-neutral-800">
                  {content.hero.headline.map((word, idx) => (
                    <div key={idx}>
                      <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                        Palabra {idx + 1}
                      </label>
                      <input
                        type="text"
                        value={word}
                        onChange={(e) => {
                          const updated = [...content.hero.headline];
                          updated[idx] = e.target.value;
                          updateHero({ headline: updated });
                        }}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-sm font-bold text-slate-900 dark:text-white uppercase focus:border-[#E6002B]"
                      />
                    </div>
                  ))}
                </div>

                {/* Lede & CTA */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white dark:bg-neutral-900/60 p-4 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-2">
                    <label className="text-xs font-mono uppercase text-[#E6002B] font-bold block">
                      Texto Narrativo (Lede)
                    </label>
                    <textarea
                      rows={3}
                      value={content.hero.lede}
                      onChange={(e) => updateHero({ lede: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white focus:border-[#E6002B] resize-none"
                    />
                  </div>

                  <div className="bg-white dark:bg-neutral-900/60 p-4 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3">
                    <div>
                      <label className="text-xs font-mono uppercase text-slate-700 dark:text-neutral-300 font-bold block mb-1">
                        Texto del Botón Principal
                      </label>
                      <input
                        type="text"
                        value={content.hero.cta}
                        onChange={(e) => updateHero({ cta: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#E6002B]"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-mono uppercase text-slate-700 dark:text-neutral-300 font-bold block mb-1">
                        Insignia de Club (3 Palabras)
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {content.hero.badge.map((b, bIdx) => (
                          <input
                            key={bIdx}
                            type="text"
                            value={b}
                            onChange={(e) => {
                              const newBadge = [...content.hero.badge] as [string, string, string];
                              newBadge[bIdx] = e.target.value;
                              updateHero({ badge: newBadge });
                            }}
                            className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2 py-1.5 text-xs text-slate-900 dark:text-white text-center"
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Hero Metrics Strip */}
                <div className="bg-white dark:bg-neutral-900/60 p-4 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3">
                  <h5 className="text-xs font-mono uppercase text-[#E6002B] font-bold">
                    Estadísticas Destacadas de Portada
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1">Jugadores Activos</label>
                      <input
                        type="text"
                        value={content.hero.learners.value}
                        onChange={(e) =>
                          updateHero({ learners: { ...content.hero.learners, value: e.target.value } })
                        }
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1">Partidos Jugados</label>
                      <input
                        type="text"
                        value={content.hero.sessions.value}
                        onChange={(e) =>
                          updateHero({ sessions: { ...content.hero.sessions, value: e.target.value } })
                        }
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1">Títulos Regionales</label>
                      <input
                        type="text"
                        value={content.hero.dataPoints.value}
                        onChange={(e) =>
                          updateHero({ dataPoints: { ...content.hero.dataPoints, value: e.target.value } })
                        }
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-[#E6002B] font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1">% Victorias</label>
                      <input
                        type="text"
                        value={content.hero.avgScore.value}
                        onChange={(e) =>
                          updateHero({ avgScore: { ...content.hero.avgScore, value: e.target.value } })
                        }
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-emerald-700 dark:text-emerald-400 font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* HERO PLAYERS (3D FIGURES & CAROUSEL) */}
                <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-neutral-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                        <Sparkles className="w-5 h-5 text-[#E6002B]" />
                        <span>2. Figuras 3D del Hero / Portada ({(content.heroPlayers || []).length})</span>
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-neutral-400">
                        Gestiona los futbolistas del primer plantel con silueta en aumento 3D continuo.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAddingHeroPlayer(!isAddingHeroPlayer)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-md transition-all cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isAddingHeroPlayer ? 'Cancelar' : 'Añadir Figura 3D'}</span>
                    </button>
                  </div>

                  {/* Informational Guidance Alert for Transparent PNGs */}
                  <div className="p-3.5 bg-white dark:bg-neutral-900/80 border border-slate-200 dark:border-neutral-800 rounded-xl text-xs text-slate-700 dark:text-neutral-300 flex items-start gap-3">
                    <span className="text-lg">💡</span>
                    <div className="space-y-1">
                      <span className="font-bold text-slate-900 dark:text-white block">Regla para imágenes PNG sin fondo:</span>
                      <p className="text-slate-600 dark:text-neutral-400 text-[11px] leading-relaxed">
                        Sube imágenes en formato <strong>PNG con fondo transparente (recortadas)</strong>. El sistema 3D de la portada las proyecta directamente sobre la atmósfera del estadio y los halos rojinegros <strong>sin ningún fondo blanco ni recuadros</strong>.
                      </p>
                    </div>
                  </div>

                  {/* Add New Hero Player Form */}
                  {isAddingHeroPlayer && (
                    <form onSubmit={handleAddHeroPlayer} className="p-5 bg-white dark:bg-neutral-900/90 border border-[#E6002B]/40 rounded-2xl space-y-4 animate-in fade-in">
                      <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Plus className="w-4 h-4 text-[#E6002B]" />
                        <span>Nueva Figura para el Hero 3D</span>
                      </h5>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Nombre Completo</label>
                          <input
                            type="text"
                            required
                            placeholder="Ej: Marcelo Martins"
                            value={newHeroName}
                            onChange={(e) => setNewHeroName(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Apodo / Sobrenombre</label>
                          <input
                            type="text"
                            placeholder="Ej: El Matador"
                            value={newHeroNickname}
                            onChange={(e) => setNewHeroNickname(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Dorsal</label>
                          <input
                            type="number"
                            required
                            value={newHeroNumber}
                            onChange={(e) => setNewHeroNumber(Number(e.target.value))}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Posición</label>
                          <input
                            type="text"
                            value={newHeroPosition}
                            onChange={(e) => setNewHeroPosition(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Rol / Especialidad</label>
                          <input
                            type="text"
                            value={newHeroRole}
                            onChange={(e) => setNewHeroRole(e.target.value)}
                            placeholder="Ej: Goleador Histórico"
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Categoría</label>
                          <input
                            type="text"
                            value={newHeroCategory}
                            onChange={(e) => setNewHeroCategory(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      {/* Image Upload / URL Input */}
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-neutral-800">
                        <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block">
                          Imagen PNG Sin Fondo (Recortada)
                        </label>
                        <div className="flex flex-col sm:flex-row items-center gap-3">
                          <input
                            type="text"
                            placeholder="https://... o sube un archivo PNG"
                            value={newHeroImage}
                            onChange={(e) => setNewHeroImage(e.target.value)}
                            className="flex-1 w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                          <label className="px-3.5 py-2 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-100 dark:hover:bg-neutral-700 text-slate-900 dark:text-white rounded-lg text-xs font-mono font-bold flex items-center gap-2 cursor-pointer shrink-0 transition-colors border border-slate-300 dark:border-neutral-700">
                            <Upload className="w-3.5 h-3.5 text-[#E6002B]" />
                            <span>Subir Archivo PNG</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleHeroImageUpload(e)}
                              className="hidden"
                            />
                          </label>
                        </div>
                        {newHeroImage && (
                          <div className="mt-2 flex items-center gap-3 p-2 bg-slate-50 dark:bg-neutral-950 rounded-lg border border-slate-200 dark:border-neutral-800">
                            <div className="w-16 h-16 rounded bg-[radial-gradient(#333_1px,transparent_1px)] [background-size:8px_8px] flex items-center justify-center p-1 overflow-hidden">
                              <img src={newHeroImage} alt="Preview" className="w-full h-full object-contain filter drop-shadow-md" />
                            </div>
                            <span className="text-xs text-emerald-700 dark:text-emerald-400 font-mono">✓ Previsualización del recorte transparente</span>
                          </div>
                        )}
                      </div>

                      <button
                        type="submit"
                        className="px-5 py-2 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Agregar Figura al Hero</span>
                      </button>
                    </form>
                  )}

                  {/* List of Existing Hero Players */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {(content.heroPlayers || []).map((hp) => (
                      <div
                        key={hp.id}
                        className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3 hover:border-slate-400 dark:hover:border-neutral-700 transition-colors"
                      >
                        <div className="flex items-start gap-3">
                          {/* Miniature Cutout Display with transparent grid indicator */}
                          <div className="w-16 h-20 rounded-lg bg-[radial-gradient(#333_1px,transparent_1px)] [background-size:8px_8px] border border-slate-200 dark:border-neutral-800 flex items-center justify-center overflow-hidden shrink-0 relative group">
                            {hp.image ? (
                              <img
                                src={hp.image}
                                alt={hp.name}
                                className="w-full h-full object-contain filter drop-shadow-md transition-transform group-hover:scale-110"
                              />
                            ) : (
                              <Users className="w-6 h-6 text-neutral-600" />
                            )}
                            <label
                              className="absolute inset-0 bg-black/70 opacity-0 group-hover:opacity-100 flex items-center justify-center text-[10px] text-white font-mono cursor-pointer transition-opacity text-center p-1"
                              title="Cambiar foto PNG"
                            >
                              <span>Cambiar PNG</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleHeroImageUpload(e, hp.id)}
                                className="hidden"
                              />
                            </label>
                          </div>

                          {/* Quick Edit Inputs */}
                          <div className="flex-1 space-y-1.5 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                <span className="w-6 h-6 rounded bg-red-50 dark:bg-[#E6002B]/20 text-[#E6002B] text-xs font-black font-mono flex items-center justify-center shrink-0">
                                  #{hp.number}
                                </span>
                                <input
                                  type="text"
                                  value={hp.name}
                                  onChange={(e) => {
                                    const updated = (content.heroPlayers || []).map((p) =>
                                      p.id === hp.id ? { ...p, name: e.target.value } : p
                                    );
                                    updateHeroPlayers(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded px-2 py-0.5 text-xs font-bold text-slate-900 dark:text-white"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteHeroPlayer(hp.id)}
                                className="w-7 h-7 rounded bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                title="Eliminar del Hero"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                placeholder="Apodo"
                                value={hp.nickname}
                                onChange={(e) => {
                                  const updated = (content.heroPlayers || []).map((p) =>
                                    p.id === hp.id ? { ...p, nickname: e.target.value } : p
                                  );
                                  updateHeroPlayers(updated);
                                }}
                                className="bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-0.5 text-[11px] text-slate-700 dark:text-neutral-300 font-mono"
                              />
                              <input
                                type="number"
                                placeholder="Dorsal"
                                value={hp.number}
                                onChange={(e) => {
                                  const updated = (content.heroPlayers || []).map((p) =>
                                    p.id === hp.id ? { ...p, number: Number(e.target.value) } : p
                                  );
                                  updateHeroPlayers(updated);
                                }}
                                className="bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-0.5 text-[11px] text-slate-900 dark:text-white font-mono"
                              />
                            </div>

                            <input
                              type="text"
                              placeholder="Rol (ej: Capitán & Creador)"
                              value={hp.role}
                              onChange={(e) => {
                                const updated = (content.heroPlayers || []).map((p) =>
                                  p.id === hp.id ? { ...p, role: e.target.value } : p
                                );
                                updateHeroPlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-0.5 text-[11px] text-[#E6002B]"
                            />
                          </div>
                        </div>

                        {/* Image URL input with direct change */}
                        <div className="pt-2 border-t border-slate-200 dark:border-neutral-800/80 flex items-center gap-2">
                          <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 uppercase shrink-0">PNG URL:</label>
                          <input
                            type="text"
                            value={hp.image}
                            onChange={(e) => {
                              const updated = (content.heroPlayers || []).map((p) =>
                                p.id === hp.id ? { ...p, image: e.target.value } : p
                              );
                              updateHeroPlayers(updated);
                            }}
                            className="flex-1 bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-0.5 text-[10px] text-slate-600 dark:text-neutral-400 font-mono"
                          />
                          <label className="px-2 py-0.5 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-100 dark:hover:bg-neutral-700 text-slate-900 dark:text-white rounded text-[10px] font-mono cursor-pointer shrink-0 transition-colors">
                            <span>Subir</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleHeroImageUpload(e, hp.id)}
                              className="hidden"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Portada guardada con éxito!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Cambios de Portada</span>
                </button>
              </div>
            )}

            {/* TAB 2: SUCURSALES / SEDES & HORARIOS (ADMIN & MARKETING) */}
            {activeTab === 'location' && (
              <div className="space-y-6 max-w-5xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800 gap-4">
                  <div>
                    <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <MapPin className="w-5 h-5 text-[#E6002B]" />
                      <span>Sucursales, Sedes & Horarios ({branchesList.length})</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                      Tanto Administración como Marketing pueden crear nuevas sucursales, editar horarios, pausar o actualizar sedes en tiempo real (Alto Obrajes, Achumani, Litoral y futuras sedes).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => scrollToSection('contacto')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800 cursor-pointer"
                    >
                      <span>Ver en la página</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playUiClick();
                        setIsAddingBranch(!isAddingBranch);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isAddingBranch ? 'Cancelar' : 'Nueva Sucursal'}</span>
                    </button>
                  </div>
                </div>

                {/* Collapsible Form to Create a New Branch */}
                {isAddingBranch && (
                  <form onSubmit={handleAddBranch} className="p-5 bg-white dark:bg-neutral-900/80 border border-[#E6002B]/40 rounded-2xl space-y-4 animate-in fade-in">
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#E6002B]" />
                      <span>Crear Nueva Sucursal / Sede</span>
                    </h5>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Nombre de la Sucursal *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: Sede Sopocachi / Sede Alto Obrajes"
                          value={newBranchName}
                          onChange={(e) => setNewBranchName(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-bold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Zona / Barrio *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: Alto Obrajes / Achumani / Miraflores"
                          value={newBranchZone}
                          onChange={(e) => setNewBranchZone(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Dirección o Cancha
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: Cancha Polifuncional Alto Obrajes, Sector A, La Paz"
                          value={newBranchAddress}
                          onChange={(e) => setNewBranchAddress(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Etiqueta de Estado (Badge)
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: Nueva · Inicia Miércoles"
                          value={newBranchStatusBadge}
                          onChange={(e) => setNewBranchStatusBadge(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-[#E6002B] font-mono font-bold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Nota de Inicio / Días
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: ¡Iniciamos desde el miércoles!"
                          value={newBranchDaysNote}
                          onChange={(e) => setNewBranchDaysNote(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400 font-semibold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Horario Grupo 1 (Sub 7 a Sub 13)
                        </label>
                        <input
                          type="text"
                          value={newBranchSchedule1}
                          onChange={(e) => setNewBranchSchedule1(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Horario Grupo 2 (Sub 15 a Sub 19)
                        </label>
                        <input
                          type="text"
                          value={newBranchSchedule2}
                          onChange={(e) => setNewBranchSchedule2(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Enlace de Google Maps (opcional — se genera automáticamente si queda vacío)
                        </label>
                        <input
                          type="url"
                          placeholder="https://www.google.com/maps/..."
                          value={newBranchMapsUrl}
                          onChange={(e) => setNewBranchMapsUrl(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-cyan-700 dark:text-cyan-400 font-mono"
                        />
                      </div>

                      <div className="sm:col-span-2 flex items-center gap-2">
                        <input
                          id="new-branch-active"
                          type="checkbox"
                          checked={newBranchActive}
                          onChange={(e) => setNewBranchActive(e.target.checked)}
                          className="w-4 h-4 rounded text-[#E6002B] cursor-pointer"
                        />
                        <label htmlFor="new-branch-active" className="text-xs text-slate-700 dark:text-neutral-300 cursor-pointer">
                          Sucursal activa y visible al público inmediatamente
                        </label>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Publicar Sucursal en Vivo</span>
                    </button>
                  </form>
                )}

                {/* Branches List CRUD Cards */}
                <div className="space-y-4">
                  {branchesList.map((branch, idx) => (
                    <div
                      key={branch.id}
                      className={`p-5 rounded-2xl border space-y-4 transition-colors ${
                        branch.active
                          ? 'bg-white dark:bg-neutral-900/60 border-slate-200 dark:border-neutral-800 hover:border-slate-400 dark:hover:border-neutral-700'
                          : 'bg-slate-50 dark:bg-neutral-950/60 border-slate-200 dark:border-neutral-800/50 opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800/80">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-xs font-mono font-bold text-[#E6002B]">#{idx + 1}</span>
                          <span className="text-sm font-bold text-slate-900 dark:text-white truncate">{branch.name}</span>
                          {branch.isPrimary && (
                            <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-[#E6002B]/20 border border-[#E6002B]/40 text-[10px] font-mono font-bold text-[#E6002B] dark:text-[#FF3355] uppercase">
                              Principal
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${
                              branch.active
                                ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-200 dark:border-emerald-700/60 text-emerald-700 dark:text-emerald-400'
                                : 'bg-white dark:bg-neutral-900 border-slate-300 dark:border-neutral-700 text-slate-600 dark:text-neutral-400'
                            }`}
                          >
                            {branch.active ? 'Activa' : 'Pausada'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveBranch(idx, -1)}
                            className="p-1.5 rounded-lg bg-slate-50 dark:bg-neutral-950 hover:bg-slate-100 dark:hover:bg-neutral-800 disabled:opacity-30 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 cursor-pointer"
                            title="Subir orden"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === branchesList.length - 1}
                            onClick={() => handleMoveBranch(idx, 1)}
                            className="p-1.5 rounded-lg bg-slate-50 dark:bg-neutral-950 hover:bg-slate-100 dark:hover:bg-neutral-800 disabled:opacity-30 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 cursor-pointer"
                            title="Bajar orden"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          {!branch.isPrimary && (
                            <button
                              type="button"
                              onClick={() => handleSetPrimaryBranch(branch.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-neutral-950 hover:bg-[#E6002B]/20 border border-slate-200 dark:border-neutral-800 hover:border-[#E6002B]/40 text-[11px] font-mono text-slate-700 dark:text-neutral-300 hover:text-white cursor-pointer"
                            >
                              Hacer Principal
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateBranch(branch.id, { active: !branch.active })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border cursor-pointer ${
                              branch.active
                                ? 'bg-slate-50 dark:bg-neutral-950 hover:bg-amber-950/50 border-slate-200 dark:border-neutral-800 text-amber-700 dark:text-amber-300'
                                : 'bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {branch.active ? 'Pausar' : 'Activar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBranch(branch.id)}
                            className="p-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                            title="Eliminar sucursal"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Nombre de la Sucursal
                          </label>
                          <input
                            type="text"
                            value={branch.name}
                            onChange={(e) => handleUpdateBranch(branch.id, { name: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-bold focus:border-[#E6002B]"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Zona / Barrio
                          </label>
                          <input
                            type="text"
                            value={branch.zone}
                            onChange={(e) =>
                              handleUpdateBranch(branch.id, {
                                zone: e.target.value,
                                mapQuery: `${e.target.value}, La Paz, Bolivia`,
                              })
                            }
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#E6002B]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Dirección Completa
                          </label>
                          <input
                            type="text"
                            value={branch.address}
                            onChange={(e) => handleUpdateBranch(branch.id, { address: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#E6002B]"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Etiqueta / Badge Visible
                          </label>
                          <input
                            type="text"
                            value={branch.statusBadge}
                            onChange={(e) => handleUpdateBranch(branch.id, { statusBadge: e.target.value })}
                            placeholder="Ej: Nueva · Inicia Miércoles"
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-[#E6002B] dark:text-[#FF3355] font-mono font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Días de Entrenamiento / Nota de Inicio
                          </label>
                          <input
                            type="text"
                            value={branch.daysNote}
                            onChange={(e) => handleUpdateBranch(branch.id, { daysNote: e.target.value })}
                            placeholder="Ej: ¡Iniciamos desde el miércoles!"
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-emerald-700 dark:text-emerald-400 font-semibold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Horario Grupo 1 (Sub 7 a Sub 13)
                          </label>
                          <input
                            type="text"
                            value={branch.scheduleGroup1}
                            onChange={(e) => handleUpdateBranch(branch.id, { scheduleGroup1: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Horario Grupo 2 (Sub 15 a Sub 19)
                          </label>
                          <input
                            type="text"
                            value={branch.scheduleGroup2}
                            onChange={(e) => handleUpdateBranch(branch.id, { scheduleGroup2: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="text-[10px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Enlace Google Maps
                          </label>
                          <input
                            type="url"
                            value={branch.mapsUrl}
                            onChange={(e) => handleUpdateBranch(branch.id, { mapsUrl: e.target.value })}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-cyan-700 dark:text-cyan-400 font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Global Institutional Contact */}
                <div className="bg-white dark:bg-neutral-900/60 p-5 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-4">
                  <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                    <Phone className="w-4 h-4 text-[#E6002B]" />
                    <span>Canales Oficiales Globales (WhatsApp y Correo)</span>
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                        WhatsApp Oficial (recibe consultas e inscripciones)
                      </label>
                      <input
                        type="text"
                        value={content.clubInfo.whatsapp}
                        onChange={(e) => updateClubInfo({ whatsapp: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                        Correo Institucional
                      </label>
                      <input
                        type="email"
                        value={content.clubInfo.email}
                        onChange={(e) => updateClubInfo({ email: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => triggerSaveNotification('¡Sucursales y canales oficiales sincronizados en la nube!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Sucursales & Canales</span>
                </button>
              </div>
            )}

            {/* TAB 3: CATEGORÍAS & PLANTELES */}
            {activeTab === 'squads' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      Planteles y Categorías Formativas ({content.squads.length})
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Desde Sub-7 hasta Primer Plantel. Edita nombres, duración de entrenamiento (ej. 1h 30min o 2 a 3 hs), niveles y descripciones.
                    </p>
                  </div>
                  <button
                    onClick={() => scrollToSection('squads')}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                  >
                    <span>Ver en la página</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-3">
                  {content.squads.map((squad, sIdx) => (
                    <div
                      key={squad.id}
                      className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5 flex-1">
                          <input
                            type="text"
                            value={squad.name}
                            onChange={(e) => {
                              const updated = [...content.squads];
                              updated[sIdx] = { ...updated[sIdx], name: e.target.value };
                              updateSquads(updated);
                            }}
                            className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-sm font-bold text-slate-900 dark:text-white max-w-[180px]"
                          />
                          <input
                            type="text"
                            value={squad.level}
                            onChange={(e) => {
                              const updated = [...content.squads];
                              updated[sIdx] = { ...updated[sIdx], level: e.target.value };
                              updateSquads(updated);
                            }}
                            placeholder="Nivel (ej: Formativo)"
                            className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs text-slate-700 dark:text-neutral-300 max-w-[130px]"
                          />
                          <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-neutral-400">
                            <Clock className="w-3.5 h-3.5 text-[#E6002B] shrink-0" />
                            <input
                              type="text"
                              value={
                                squad.durationLabel ??
                                (squad.id === 'primer-plantel'
                                  ? '2 a 3 hs (o 1h 30min)'
                                  : squad.minutes === 90
                                  ? '1h 30min'
                                  : `${squad.minutes} min`)
                              }
                              onChange={(e) => {
                                const updated = [...content.squads];
                                updated[sIdx] = {
                                  ...updated[sIdx],
                                  durationLabel: e.target.value,
                                };
                                updateSquads(updated);
                              }}
                              placeholder="Ej: 1h 30min"
                              className="w-44 bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                            />
                          </div>
                        </div>

                        <button
                          onClick={() => {
                            playUiClick();
                            const updated = content.squads.filter((_, i) => i !== sIdx);
                            updateSquads(updated);
                            triggerSaveNotification('Categoría eliminada');
                          }}
                          className="p-1.5 text-slate-500 dark:text-neutral-500 hover:text-red-800 dark:hover:text-red-400 transition-colors"
                          title="Eliminar Categoría"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <div>
                        <input
                          type="text"
                          value={squad.blurb}
                          onChange={(e) => {
                            const updated = [...content.squads];
                            updated[sIdx] = { ...updated[sIdx], blurb: e.target.value };
                            updateSquads(updated);
                          }}
                          placeholder="Descripción formativa de la categoría..."
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-2 text-xs text-slate-700 dark:text-neutral-300"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => {
                    playUiClick();
                    const newSquad: SquadItem = {
                      id: `squad-${Date.now()}`,
                      name: 'Nueva Categoría',
                      minutes: 90,
                      durationLabel: '1h 30min',
                      level: 'Formativo',
                      blurb: 'Entrenamientos de 1 hora y media en nuestras sedes oficiales.',
                      metrics: [{ value: 'Mixto', label: 'enfoque' }]
                    };
                    updateSquads([...content.squads, newSquad]);
                    triggerSaveNotification('Nueva categoría añadida');
                  }}
                  className="px-4 py-2 bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-xs font-mono text-slate-900 dark:text-white rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#E6002B]" />
                  <span>Añadir Otra Categoría</span>
                </button>
              </div>
            )}

            {/* TAB 4: MATCH CENTER EN VIVO */}
            {activeTab === 'match' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      Match Center: Marcador, Cronómetro & Estadísticas en Vivo
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Inicia el cronómetro con 1 toque para que los minutos corran solos para todos los hinchas y actualiza goles o estadísticas desde la cancha.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleSectionVisibility('liveMatchCenter', 'Match Center en Vivo')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                        sectionVisibility.liveMatchCenter
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/25'
                          : 'bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25'
                      }`}
                    >
                      {sectionVisibility.liveMatchCenter ? (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          <span>Visible en la Web</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Oculto en la Web (Activar)</span>
                        </>
                      )}
                    </button>
                    {sectionVisibility.liveMatchCenter && (
                      <button
                        type="button"
                        onClick={() => scrollToSection('match-center')}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800 cursor-pointer"
                      >
                        <span>Ver en la página</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {!sectionVisibility.liveMatchCenter && (
                  <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-amber-900 dark:text-amber-200">
                      <strong>Modo borrador:</strong> El Match Center en Vivo está oculto para el público. Puedes preparar rival, marcador o probar el cronómetro aquí y activarlo cuando empiece el partido.
                    </p>
                    <button
                      type="button"
                      onClick={() => handleToggleSectionVisibility('liveMatchCenter', 'Match Center en Vivo')}
                      className="px-3 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold cursor-pointer shrink-0"
                    >
                      Mostrar en la Web Ahora
                    </button>
                  </div>
                )}

                {/* 1-TAP AUTOMATIC MATCH CLOCK PANEL */}
                <div className="p-5 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="text-xs font-mono uppercase tracking-wider font-bold text-[#E6002B] flex items-center gap-1.5">
                        <Clock className="w-4 h-4" />
                        <span>Cronómetro Automático de 1 Toque</span>
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                        No necesitas cambiar el minuto manualmente: inicia el 1er o 2do tiempo y el reloj avanzará solo en tiempo real.
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 bg-slate-50 dark:bg-neutral-950 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-neutral-800">
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          adminLiveClock.isRunning
                            ? 'bg-emerald-500 animate-pulse'
                            : liveMatch.status === 'finished'
                            ? 'bg-slate-400'
                            : 'bg-amber-500'
                        }`}
                      />
                      <span className="font-mono font-black text-xl tabular-nums text-slate-900 dark:text-white">
                        {adminLiveClock.formatted}
                      </span>
                      <span className="text-[10px] font-mono font-bold uppercase text-slate-500 dark:text-neutral-400 border-l border-slate-200 dark:border-neutral-800 pl-2">
                        {adminLiveClock.phaseLabel}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleStartFirstHalf}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Iniciar 1er Tiempo (0&apos;)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleHalftime}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>Entretiempo (45&apos; HT)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStartSecondHalf}
                      className="px-3.5 py-2 rounded-xl bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Iniciar 2do Tiempo (45&apos;)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleToggleClockPause}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-slate-800 dark:text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 dark:border-neutral-700"
                    >
                      {adminLiveClock.isRunning ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pausar</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          <span>Reanudar</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleFinishMatch}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-neutral-950 hover:bg-slate-800 dark:hover:bg-neutral-800 text-white text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-700"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Finalizar (FT)</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetNewMatch}
                      className="px-3.5 py-2 rounded-xl bg-white dark:bg-neutral-900 hover:bg-red-50 dark:hover:bg-red-950/30 text-slate-700 dark:text-neutral-300 hover:text-[#E6002B] text-xs font-mono font-bold flex items-center gap-1.5 transition-colors cursor-pointer border border-slate-200 dark:border-neutral-800 ml-auto"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Nuevo Partido 0-0</span>
                    </button>
                  </div>

                  {/* Scoreboard & Match Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center pt-2">
                    {/* Home Score */}
                    <div className="bg-slate-50 dark:bg-neutral-950 p-4 rounded-xl border border-slate-200 dark:border-neutral-800 text-center">
                      <span className="text-xs text-slate-600 dark:text-neutral-400 block mb-1 font-mono">Goles Club MC (Local)</span>
                      <div className="flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleScoreChange('home', -1)}
                          className="w-9 h-9 rounded-lg bg-white dark:bg-neutral-900 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-800 text-lg font-bold cursor-pointer border border-slate-200 dark:border-neutral-800"
                        >
                          -
                        </button>
                        <span className="text-4xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
                          {liveMatch.scoreHome || 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleScoreChange('home', 1)}
                          className="w-9 h-9 rounded-lg bg-[#E6002B] text-white hover:bg-[#FF1A40] text-lg font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    {/* Manual Minute Adjustment & Status */}
                    <div className="bg-slate-50 dark:bg-neutral-950 p-4 rounded-xl border border-slate-200 dark:border-neutral-800 text-center space-y-2">
                      <span className="text-xs text-slate-600 dark:text-neutral-400 block font-mono">
                        Ajuste Manual de Minuto
                      </span>
                      <div className="flex items-center justify-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={120}
                          value={adminLiveClock.isRunning ? adminLiveClock.minute : (liveMatch.currentMinute ?? 0)}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(120, Number(e.target.value) || 0));
                            const now = Date.now();
                            setAdminClockNow(now);
                            onUpdateLiveMatch({
                              ...liveMatch,
                              currentMinute: val,
                              clockBaseMinute: val,
                              clockStartedAtMs: liveMatch.clockRunning ? now : null,
                            });
                          }}
                          className="w-20 bg-white dark:bg-neutral-900 border border-slate-300 dark:border-neutral-700 text-slate-900 dark:text-white font-mono font-bold text-center text-xl rounded-lg py-1 focus:border-[#E6002B]"
                        />
                        <span className="text-xs text-slate-600 dark:text-neutral-400 font-mono">min</span>
                      </div>

                      <div className="pt-1 flex justify-center gap-1">
                        {(['upcoming', 'live', 'finished'] as const).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => {
                              playUiClick();
                              onUpdateLiveMatch({
                                ...liveMatch,
                                status: st,
                                clockRunning: st === 'live' ? liveMatch.clockRunning : false,
                                clockPhase:
                                  st === 'upcoming'
                                    ? 'pre'
                                    : st === 'finished'
                                    ? 'finished'
                                    : liveMatch.clockPhase || 'first_half',
                              });
                            }}
                            className={`px-2 py-0.5 text-[10px] font-bold rounded uppercase cursor-pointer ${
                              liveMatch.status === st
                                ? 'bg-[#E6002B] text-white'
                                : 'bg-white dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 border border-slate-200 dark:border-neutral-800'
                            }`}
                          >
                            {st === 'live' ? 'En Vivo' : st === 'upcoming' ? 'Próximo' : 'Final'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Away Score */}
                    <div className="bg-slate-50 dark:bg-neutral-950 p-4 rounded-xl border border-slate-200 dark:border-neutral-800 text-center">
                      <span className="text-xs text-slate-600 dark:text-neutral-400 block mb-1 font-mono">
                        Goles {liveMatch.opponentShort || 'Rival'}
                      </span>
                      <div className="flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleScoreChange('away', -1)}
                          className="w-9 h-9 rounded-lg bg-white dark:bg-neutral-900 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-neutral-800 text-lg font-bold cursor-pointer border border-slate-200 dark:border-neutral-800"
                        >
                          -
                        </button>
                        <span className="text-4xl font-black font-mono tabular-nums text-slate-900 dark:text-white">
                          {liveMatch.scoreAway || 0}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleScoreChange('away', 1)}
                          className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-neutral-800 text-slate-900 dark:text-white hover:bg-slate-300 dark:hover:bg-neutral-700 text-lg font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1 font-mono uppercase">Rival (Nombre completo)</label>
                      <input
                        type="text"
                        value={liveMatch.opponent}
                        onChange={(e) => onUpdateLiveMatch({ ...liveMatch, opponent: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1 font-mono uppercase">Sigla (3 letras)</label>
                      <input
                        type="text"
                        maxLength={5}
                        value={liveMatch.opponentShort}
                        onChange={(e) =>
                          onUpdateLiveMatch({ ...liveMatch, opponentShort: e.target.value.toUpperCase() })
                        }
                        placeholder="RIV"
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold uppercase text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1 font-mono uppercase">Competición</label>
                      <input
                        type="text"
                        value={liveMatch.competition}
                        onChange={(e) => onUpdateLiveMatch({ ...liveMatch, competition: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="text-[10px] text-slate-600 dark:text-neutral-400 block mb-1 font-mono uppercase">Estadio / Predio</label>
                      <input
                        type="text"
                        value={liveMatch.venue}
                        onChange={(e) => onUpdateLiveMatch({ ...liveMatch, venue: e.target.value })}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* QUICK 1-TAP LIVE STATS PANEL */}
                <div className="p-5 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-4">
                  <div>
                    <span className="text-xs font-mono uppercase tracking-wider font-bold text-[#E6002B] flex items-center gap-1.5">
                      <Activity className="w-4 h-4" />
                      <span>Estadísticas Rápidas en Cancha (+1 / -1)</span>
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-neutral-400 mt-0.5">
                      Actualiza remates, tiros al arco, córners, faltas y posesión con un solo toque desde el celular.
                    </p>
                  </div>

                  {/* Possession Slider */}
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono font-bold">
                      <span className="text-[#E6002B]">Club MC {liveMatch.stats?.possessionHome ?? 50}%</span>
                      <span className="text-[10px] uppercase text-slate-500 dark:text-neutral-400">Posesión Estimada</span>
                      <span className="text-slate-700 dark:text-neutral-300">
                        {liveMatch.stats?.possessionAway ?? 50}% {liveMatch.opponentShort || 'Rival'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={85}
                      step={1}
                      value={liveMatch.stats?.possessionHome ?? 50}
                      onChange={(e) => handlePossessionChange(Number(e.target.value))}
                      className="w-full accent-[#E6002B] cursor-pointer"
                    />
                  </div>

                  {/* Quick Stat Steppers */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {(
                      [
                        { label: 'Tiros Totales', homeKey: 'shotsHome' as const, awayKey: 'shotsAway' as const },
                        { label: 'Tiros al Arco', homeKey: 'shotsOnTargetHome' as const, awayKey: 'shotsOnTargetAway' as const },
                        { label: 'Tiros de Esquina', homeKey: 'cornersHome' as const, awayKey: 'cornersAway' as const },
                        { label: 'Faltas Cometidas', homeKey: 'foulsHome' as const, awayKey: 'foulsAway' as const },
                      ] as const
                    ).map((stat) => (
                      <div
                        key={stat.label}
                        className="p-3 rounded-xl bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAdjustStat(stat.homeKey, -1)}
                            className="w-7 h-7 rounded-md bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 font-bold text-sm cursor-pointer"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-mono font-black text-sm tabular-nums text-[#E6002B]">
                            {liveMatch.stats?.[stat.homeKey] ?? 0}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustStat(stat.homeKey, 1)}
                            className="w-7 h-7 rounded-md bg-[#E6002B] text-white font-bold text-sm cursor-pointer"
                          >
                            +
                          </button>
                        </div>

                        <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-slate-600 dark:text-neutral-400 text-center">
                          {stat.label}
                        </span>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAdjustStat(stat.awayKey, -1)}
                            className="w-7 h-7 rounded-md bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-700 dark:text-neutral-300 font-bold text-sm cursor-pointer"
                          >
                            -
                          </button>
                          <span className="w-7 text-center font-mono font-black text-sm tabular-nums text-slate-900 dark:text-white">
                            {liveMatch.stats?.[stat.awayKey] ?? 0}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleAdjustStat(stat.awayKey, 1)}
                            className="w-7 h-7 rounded-md bg-slate-200 dark:bg-neutral-800 text-slate-900 dark:text-white font-bold text-sm cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Add Event Form */}
                <form
                  onSubmit={handleAddMatchEvent}
                  className="p-5 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[#E6002B] block">
                      Publicar Incidencia en Tiempo Real
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        playUiClick();
                        setNewEventMinute(Math.max(1, adminLiveClock.minute));
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-neutral-800 hover:bg-slate-200 dark:hover:bg-neutral-700 text-[10px] font-mono font-bold text-slate-700 dark:text-neutral-200 cursor-pointer border border-slate-200 dark:border-neutral-700"
                    >
                      Usar minuto actual ({Math.max(1, adminLiveClock.minute)}&apos;)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="text-[10px] uppercase text-slate-600 dark:text-neutral-400 block mb-1">Minuto</label>
                      <input
                        type="number"
                        min={1}
                        max={120}
                        value={newEventMinute}
                        onChange={(e) => setNewEventMinute(Number(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] uppercase text-slate-600 dark:text-neutral-400 block mb-1">Tipo</label>
                      <select
                        value={newEventType}
                        onChange={(e) => setNewEventType(e.target.value as any)}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="goal">⚽ Gol</option>
                        <option value="card-yellow">🟨 Tarjeta Amarilla</option>
                        <option value="card-red">🟥 Tarjeta Roja</option>
                        <option value="sub">🔄 Cambio / Sustitución</option>
                        <option value="var">🖥️ Revisión VAR</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] uppercase text-slate-600 dark:text-neutral-400 block mb-1">Equipo</label>
                      <select
                        value={newEventTeam}
                        onChange={(e) => setNewEventTeam(e.target.value as any)}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="home">Club MC (Local)</option>
                        <option value="away">{liveMatch.opponentShort || 'Rival'}</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] uppercase text-slate-600 dark:text-neutral-400 block mb-1">Jugador</label>
                      <input
                        type="text"
                        value={newEventPlayer}
                        onChange={(e) => setNewEventPlayer(e.target.value)}
                        placeholder="Nombre y Dorsal"
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] uppercase text-slate-600 dark:text-neutral-400 block mb-1">Detalle o Asistencia</label>
                    <input
                      type="text"
                      value={newEventDetail}
                      onChange={(e) => setNewEventDetail(e.target.value)}
                      placeholder="Ej: Remate de cabeza tras tiro de esquina"
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Publicar Incidencia en Vivo</span>
                  </button>

                  {(liveMatch.timeline || []).length > 0 && (
                    <div className="pt-3 border-t border-slate-200 dark:border-neutral-800 space-y-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-neutral-400 block">
                        Incidencias Publicadas ({liveMatch.timeline.length})
                      </span>
                      <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                        {liveMatch.timeline.map((ev, idx) => (
                          <div
                            key={`${ev.minute}-${ev.player}-${idx}`}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono font-bold text-[#E6002B] shrink-0">{ev.minute}&apos;</span>
                              <span className="font-semibold text-slate-900 dark:text-white truncate">{ev.player}</span>
                              {ev.assistOrDetail && (
                                <span className="text-slate-500 dark:text-neutral-400 truncate hidden sm:inline">
                                  · {ev.assistOrDetail}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveTimelineEvent(idx)}
                              title="Eliminar incidencia"
                              className="p-1 text-slate-400 hover:text-[#E6002B] cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </form>
              </div>
            )}

            {/* TAB: AGENDA & PRÓXIMOS PARTIDOS POR CATEGORÍA */}
            {activeTab === 'calendar' && (
              <div className="space-y-8 max-w-5xl">
                {/* PART 1: FIXTURES DE TODAS LAS CATEGORÍAS (Sub-7 a Primer Plantel) */}
                <div className="space-y-4 pb-8 border-b border-slate-200 dark:border-neutral-800">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                        <Trophy className="w-5 h-5 text-[#E6002B]" />
                        <span>Próximos Partidos por Categoría ({(content.fixtures || []).length})</span>
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                        Programa los encuentros de <strong>Sub-7, Sub-9, Sub-11, Sub-13, Sub-15, Sub-17, Sub-19 y Primer Plantel</strong>. El partido más cercano activa automáticamente la cuenta regresiva en vivo de la web.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => scrollToSection('proximos-partidos')}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800 cursor-pointer"
                      >
                        <span>Ver en la página</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsAddingFixture(!isAddingFixture)}
                        className="px-3.5 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-md cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{isAddingFixture ? 'Cancelar' : 'Nuevo Partido'}</span>
                      </button>
                    </div>
                  </div>

                  {isAddingFixture && (
                    <form
                      onSubmit={handleAddFixture}
                      className="p-5 bg-white dark:bg-neutral-900/80 border border-[#E6002B]/40 rounded-2xl space-y-4"
                    >
                      <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <Plus className="w-4 h-4 text-[#E6002B]" />
                        <span>Programar Partido Oficial</span>
                      </h5>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Categoría
                          </label>
                          <select
                            value={newFixtureCategory}
                            onChange={(e) => setNewFixtureCategory(e.target.value as FixtureCategory)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-bold"
                          >
                            {FIXTURE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Rival
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="Ej: Bolívar Formativas"
                            value={newFixtureOpponent}
                            onChange={(e) => setNewFixtureOpponent(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Torneo / Competencia
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: Torneo Asociación La Paz"
                            value={newFixtureCompetition}
                            onChange={(e) => setNewFixtureCompetition(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Fecha del Partido
                          </label>
                          <input
                            type="date"
                            value={newFixtureDateISO}
                            onChange={(e) => setNewFixtureDateISO(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Hora Inicio
                          </label>
                          <input
                            type="time"
                            value={newFixtureTime}
                            onChange={(e) => setNewFixtureTime(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Hora Citación Jugadores
                          </label>
                          <input
                            type="time"
                            value={newFixtureCallup}
                            onChange={(e) => setNewFixtureCallup(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                            Cancha / Sede del Encuentro
                          </label>
                          <input
                            type="text"
                            placeholder="Ej: Sede Alto Obrajes / Cancha Litoral"
                            value={newFixtureVenue}
                            onChange={(e) => setNewFixtureVenue(e.target.value)}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                        <div className="flex items-end pb-2">
                          <label className="flex items-center gap-2 text-xs text-slate-800 dark:text-neutral-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newFixtureIsHome}
                              onChange={(e) => setNewFixtureIsHome(e.target.checked)}
                              className="rounded text-[#E6002B]"
                            />
                            <span>Club MC juega de Local</span>
                          </label>
                        </div>
                      </div>
                      <button
                        type="submit"
                        className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl shadow-md flex items-center gap-2 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Publicar Partido</span>
                      </button>
                    </form>
                  )}

                  {/* Category Filter Pills in CMS */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                    {['Todas', ...FIXTURE_CATEGORIES].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFixtureCategoryFilter(cat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono whitespace-nowrap cursor-pointer ${
                          fixtureCategoryFilter === cat
                            ? 'bg-[#E6002B] text-white font-bold'
                            : 'bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-slate-600 dark:text-neutral-400'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Fixtures List */}
                  <div className="space-y-3">
                    {(content.fixtures || [])
                      .filter((f) =>
                        fixtureCategoryFilter === 'Todas' ? true : f.category === fixtureCategoryFilter
                      )
                      .map((fix) => (
                        <div
                          key={fix.id}
                          className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-neutral-800/80">
                            <div className="flex items-center gap-2 flex-wrap">
                              <select
                                value={fix.category}
                                onChange={(e) => {
                                  const updated = (content.fixtures || []).map((item) =>
                                    item.id === fix.id
                                      ? { ...item, category: e.target.value as FixtureCategory }
                                      : item
                                  );
                                  updateFixtures(updated);
                                }}
                                className="bg-red-50 dark:bg-[#E6002B]/15 border border-[#E6002B]/40 rounded-lg px-2.5 py-1 text-xs font-bold text-[#E6002B]"
                              >
                                {FIXTURE_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {cat}
                                  </option>
                                ))}
                              </select>
                              <span className="text-xs font-bold text-slate-500">vs</span>
                              <input
                                type="text"
                                value={fix.opponent}
                                onChange={(e) => {
                                  const updated = (content.fixtures || []).map((item) =>
                                    item.id === fix.id ? { ...item, opponent: e.target.value } : item
                                  );
                                  updateFixtures(updated);
                                }}
                                className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1 text-xs font-bold text-slate-900 dark:text-white"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <select
                                value={fix.status}
                                onChange={(e) => {
                                  const updated = (content.fixtures || []).map((item) =>
                                    item.id === fix.id
                                      ? { ...item, status: e.target.value as CategoryFixture['status'] }
                                      : item
                                  );
                                  updateFixtures(updated);
                                }}
                                className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1 text-xs text-slate-800 dark:text-white"
                              >
                                <option value="Programado">Programado</option>
                                <option value="En Juego">En Juego</option>
                                <option value="Finalizado">Finalizado</option>
                              </select>
                              <button
                                type="button"
                                onClick={() => handleDeleteFixture(fix.id)}
                                className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 flex items-center justify-center cursor-pointer"
                                title="Eliminar partido"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                            <div>
                              <label className="text-[9px] font-mono uppercase text-slate-500 block mb-1">
                                Fecha
                              </label>
                              <input
                                type="date"
                                value={fix.dateISO}
                                onChange={(e) => {
                                  const updated = (content.fixtures || []).map((item) =>
                                    item.id === fix.id ? { ...item, dateISO: e.target.value } : item
                                  );
                                  updateFixtures(updated);
                                }}
                                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] font-mono uppercase text-slate-500 block mb-1">
                                Hora Partido
                              </label>
                              <input
                                type="time"
                                value={fix.time}
                                onChange={(e) => {
                                  const updated = (content.fixtures || []).map((item) =>
                                    item.id === fix.id ? { ...item, time: e.target.value } : item
                                  );
                                  updateFixtures(updated);
                                }}
                                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-[9px] font-mono uppercase text-slate-500 block mb-1">
                                Citación
                              </label>
                              <input
                                type="time"
                                value={fix.callupTime || ''}
                                onChange={(e) => {
                                  const updated = (content.fixtures || []).map((item) =>
                                    item.id === fix.id
                                      ? { ...item, callupTime: e.target.value || undefined }
                                      : item
                                  );
                                  updateFixtures(updated);
                                }}
                                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white font-mono"
                              />
                            </div>
                            <div className="col-span-2">
                              <label className="text-[9px] font-mono uppercase text-slate-500 block mb-1">
                                Sede / Cancha
                              </label>
                              <input
                                type="text"
                                value={fix.venue}
                                onChange={(e) => {
                                  const updated = (content.fixtures || []).map((item) =>
                                    item.id === fix.id ? { ...item, venue: e.target.value } : item
                                  );
                                  updateFixtures(updated);
                                }}
                                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white"
                              />
                            </div>
                          </div>

                          {fix.status !== 'Programado' && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-100 dark:border-neutral-800">
                              <div>
                                <label className="text-[9px] font-mono uppercase text-slate-500 block mb-1">
                                  Goles Club MC
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={fix.scoreMC ?? 0}
                                  onChange={(e) => {
                                    const updated = (content.fixtures || []).map((item) =>
                                      item.id === fix.id
                                        ? { ...item, scoreMC: Math.max(0, Number(e.target.value) || 0) }
                                        : item
                                    );
                                    updateFixtures(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs font-mono font-bold text-[#E6002B]"
                                />
                              </div>
                              <div>
                                <label className="text-[9px] font-mono uppercase text-slate-500 block mb-1">
                                  Goles Rival
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  value={fix.scoreOpponent ?? 0}
                                  onChange={(e) => {
                                    const updated = (content.fixtures || []).map((item) =>
                                      item.id === fix.id
                                        ? { ...item, scoreOpponent: Math.max(0, Number(e.target.value) || 0) }
                                        : item
                                    );
                                    updateFixtures(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs font-mono font-bold text-slate-700 dark:text-white"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                  </div>
                </div>

                {/* PART 2: CLÍNICAS, PRUEBAS Y EVENTOS ESPECIALES */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800 gap-4">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <Calendar className="w-5 h-5 text-[#E6002B]" />
                      <span>Clínicas, Pruebas & Eventos Especiales ({content.events.length})</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                      Configura jornadas de captación, clínicas deportivas y actividades institucionales.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => scrollToSection('calendario')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                    >
                      <span>Ver en la página</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setIsAddingEvent(!isAddingEvent)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isAddingEvent ? 'Cancelar' : 'Añadir Evento'}</span>
                    </button>
                  </div>
                </div>

                {/* Form to add new event */}
                {isAddingEvent && (
                  <form onSubmit={handleAddCalendarEvent} className="p-5 bg-white dark:bg-neutral-900/80 border border-[#E6002B]/40 rounded-2xl space-y-4 animate-in fade-in">
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#E6002B]" />
                      <span>Nuevo Evento en la Agenda</span>
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Título del Evento</label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: Clásico Juvenil Sub-17 vs Bolívar"
                          value={newEventTitle}
                          onChange={(e) => setNewEventTitle(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Categoría</label>
                        <select
                          value={newEventCategory}
                          onChange={(e) => setNewEventCategory(e.target.value as any)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="Primer Plantel">Primer Plantel</option>
                          <option value="Escuela">Escuela</option>
                          <option value="Clínica">Clínica</option>
                          <option value="Pruebas">Pruebas</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Fecha</label>
                        <input
                          type="text"
                          placeholder="Ej: 24 Octubre, 2026"
                          value={newEventDate}
                          onChange={(e) => setNewEventDate(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Horario</label>
                        <input
                          type="text"
                          placeholder="Ej: 15:30"
                          value={newEventTime}
                          onChange={(e) => setNewEventTime(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Lugar / Sede</label>
                        <input
                          type="text"
                          value={newEventLocation}
                          onChange={(e) => setNewEventLocation(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Descripción</label>
                        <textarea
                          rows={2}
                          placeholder="Detalles sobre el partido o jornada deportiva..."
                          value={newEventDesc}
                          onChange={(e) => setNewEventDesc(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white resize-none"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          id="newRegOpen"
                          checked={newEventRegOpen}
                          onChange={(e) => setNewEventRegOpen(e.target.checked)}
                          className="rounded border-slate-300 dark:border-neutral-700 bg-slate-50 dark:bg-neutral-950 text-[#E6002B]"
                        />
                        <label htmlFor="newRegOpen" className="text-xs text-slate-700 dark:text-neutral-300">Convocatoria / Registro Abierto</label>
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Guardar Nuevo Evento</span>
                    </button>
                  </form>
                )}

                {/* List of events */}
                <div className="space-y-4">
                  {content.events.map((event, idx) => (
                    <div
                      key={event.id}
                      className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3 hover:border-slate-400 dark:hover:border-neutral-700 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800/80">
                        <div className="flex-1 flex items-center gap-3">
                          <span className="w-7 h-7 rounded-lg bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 text-xs font-mono text-slate-600 dark:text-neutral-400 flex items-center justify-center font-bold">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={event.title}
                            onChange={(e) => {
                              const updated = content.events.map((ev) =>
                                ev.id === event.id ? { ...ev, title: e.target.value } : ev
                              );
                              updateEvents(updated);
                            }}
                            className="flex-1 bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <select
                            value={event.category}
                            onChange={(e) => {
                              const updated = content.events.map((ev) =>
                                ev.id === event.id ? { ...ev, category: e.target.value as any } : ev
                              );
                              updateEvents(updated);
                            }}
                            className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#E6002B]"
                          >
                            <option value="Primer Plantel">Primer Plantel</option>
                            <option value="Escuela">Escuela</option>
                            <option value="Clínica">Clínica</option>
                            <option value="Pruebas">Pruebas</option>
                          </select>
                          <button
                            onClick={() => handleDeleteCalendarEvent(event.id)}
                            className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            title="Eliminar evento"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Fecha</label>
                          <input
                            type="text"
                            value={event.date}
                            onChange={(e) => {
                              const updated = content.events.map((ev) =>
                                ev.id === event.id ? { ...ev, date: e.target.value } : ev
                              );
                              updateEvents(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Horario</label>
                          <input
                            type="text"
                            value={event.time}
                            onChange={(e) => {
                              const updated = content.events.map((ev) =>
                                ev.id === event.id ? { ...ev, time: e.target.value } : ev
                              );
                              updateEvents(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Lugar</label>
                          <input
                            type="text"
                            value={event.location}
                            onChange={(e) => {
                              const updated = content.events.map((ev) =>
                                ev.id === event.id ? { ...ev, location: e.target.value } : ev
                              );
                              updateEvents(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-800 dark:text-neutral-200"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Descripción</label>
                        <textarea
                          rows={2}
                          value={event.description}
                          onChange={(e) => {
                            const updated = content.events.map((ev) =>
                              ev.id === event.id ? { ...ev, description: e.target.value } : ev
                            );
                            updateEvents(updated);
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2 text-xs text-slate-700 dark:text-neutral-300 resize-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Agenda y calendario guardados!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Toda la Agenda</span>
                </button>
              </div>
            )}

            {/* TAB: FICHAS DE JUGADORES */}
            {activeTab === 'players' && (
              <div className="space-y-6 max-w-5xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800 gap-4">
                  <div>
                    <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <Users className="w-5 h-5 text-[#E6002B]" />
                      <span>Fichas de Jugadores & Plantel ({players.length})</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                      Edita dorsales, nombres, posiciones, estadísticas clave y biografías deportivas.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => scrollToSection('plantilla')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                    >
                      <span>Ver en la página</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setIsAddingPlayer(!isAddingPlayer)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isAddingPlayer ? 'Cancelar' : 'Añadir Jugador'}</span>
                    </button>
                  </div>
                </div>

                {/* Form to add new player */}
                {isAddingPlayer && (
                  <form onSubmit={handleAddPlayer} className="p-5 bg-white dark:bg-neutral-900/80 border border-[#E6002B]/40 rounded-2xl space-y-4 animate-in fade-in">
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#E6002B]" />
                      <span>Nuevo Jugador para el Plantel</span>
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Nombre Completo</label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: Marcelo Martins"
                          value={newPlayerName}
                          onChange={(e) => setNewPlayerName(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Apodo / Nombre Deportivo</label>
                        <input
                          type="text"
                          placeholder="Ej: El Matador"
                          value={newPlayerNickname}
                          onChange={(e) => setNewPlayerNickname(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Dorsal (Número)</label>
                        <input
                          type="number"
                          value={newPlayerNumber}
                          onChange={(e) => setNewPlayerNumber(Number(e.target.value))}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Posición</label>
                        <select
                          value={newPlayerPosition}
                          onChange={(e) => setNewPlayerPosition(e.target.value as any)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="Delantero">Delantero</option>
                          <option value="Mediocampista">Mediocampista</option>
                          <option value="Defensa">Defensa</option>
                          <option value="Arquero">Arquero</option>
                          <option value="Cuerpo Técnico">Cuerpo Técnico</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Categoría</label>
                        <select
                          value={newPlayerCategory}
                          onChange={(e) => setNewPlayerCategory(e.target.value as any)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="primer-plantel">Primer Plantel</option>
                          <option value="escuela-juvenil">Escuela Juvenil</option>
                          <option value="staff">Staff / Técnico</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Edad</label>
                        <input
                          type="number"
                          value={newPlayerAge}
                          onChange={(e) => setNewPlayerAge(Number(e.target.value))}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Estatura</label>
                        <input
                          type="text"
                          value={newPlayerHeight}
                          onChange={(e) => setNewPlayerHeight(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Pie Hábil</label>
                        <select
                          value={newPlayerFoot}
                          onChange={(e) => setNewPlayerFoot(e.target.value as any)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="Derecho">Derecho</option>
                          <option value="Izquierdo">Izquierdo</option>
                          <option value="Ambidiestro">Ambidiestro</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Nacionalidad</label>
                        <input
                          type="text"
                          value={newPlayerNationality}
                          onChange={(e) => setNewPlayerNationality(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Biografía / Perfil Deportivo</label>
                        <textarea
                          rows={2}
                          placeholder="Trayectoria o descripción técnica del jugador..."
                          value={newPlayerBio}
                          onChange={(e) => setNewPlayerBio(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white resize-none"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1.5">
                          Foto del Jugador (Galería, Cámara o PNG sin fondo)
                        </label>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <label className="px-4 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors shadow-md">
                            <Camera className="w-4 h-4" />
                            <span>{newPlayerImage ? 'Cambiar Foto' : 'Subir Foto del Jugador'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handlePlayerImageUpload(e)}
                              className="hidden"
                            />
                          </label>
                          <input
                            type="text"
                            placeholder="O pega una URL de imagen (opcional)"
                            value={newPlayerImage}
                            onChange={(e) => setNewPlayerImage(e.target.value)}
                            className="flex-1 w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        {newPlayerImage && (
                          <div className="mt-2.5 flex items-center justify-between gap-3 p-2.5 bg-slate-50 dark:bg-neutral-950 rounded-xl border border-slate-200 dark:border-neutral-800">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-14 h-16 rounded-lg bg-[radial-gradient(#333_1px,transparent_1px)] [background-size:6px_6px] flex items-center justify-center p-1 overflow-hidden shrink-0 border border-slate-200 dark:border-neutral-800">
                                <img src={newPlayerImage} alt="Preview" className="w-full h-full object-contain filter drop-shadow-md" />
                              </div>
                              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold truncate">Foto lista para subir a la nube</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setNewPlayerImage('')}
                              className="px-2.5 py-1 text-[11px] rounded-lg bg-white dark:bg-neutral-900 hover:bg-red-100 dark:hover:bg-red-950/60 border border-slate-300 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 hover:text-red-800 dark:hover:text-red-300 cursor-pointer shrink-0"
                            >
                              Quitar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Agregar Jugador al Plantel</span>
                    </button>
                  </form>
                )}

                {/* Filter Selector + Search */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'todos', label: 'Todos' },
                      { id: 'primer-plantel', label: 'Primer Plantel' },
                      { id: 'escuela-juvenil', label: 'Escuela Juvenil' },
                      { id: 'staff', label: 'Cuerpo Técnico' }
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setPlayerCategoryFilter(f.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                          playerCategoryFilter === f.id
                            ? 'bg-[#E6002B] text-white font-bold'
                            : 'bg-white dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 hover:text-slate-950 dark:hover:text-white border border-slate-200 dark:border-neutral-800'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={playerSearch}
                      onChange={(e) => setPlayerSearch(e.target.value)}
                      placeholder="Buscar jugador o dorsal..."
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                </div>

                {/* List of Players */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {players
                    .filter((p) =>
                      playerCategoryFilter === 'todos' ? true : p.category === playerCategoryFilter
                    )
                    .filter((p) => {
                      const q = playerSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        p.name.toLowerCase().includes(q) ||
                        (p.nickname || '').toLowerCase().includes(q) ||
                        String(p.number).includes(q)
                      );
                    })
                    .map((player) => (
                      <div
                        key={player.id}
                        className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3 hover:border-slate-400 dark:hover:border-neutral-700 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 flex-1 min-w-0">
                            {/* Player Photo with Upload and Delete Actions */}
                            <div className="flex flex-col items-center gap-1.5 shrink-0">
                              <label
                                className="relative w-16 h-20 rounded-xl bg-[radial-gradient(#333_1px,transparent_1px)] [background-size:6px_6px] border border-slate-300 dark:border-neutral-700 hover:border-[#E6002B] flex items-center justify-center overflow-hidden cursor-pointer transition-colors group shadow-inner"
                                title="Toca para subir o cambiar foto"
                              >
                                {player.image ? (
                                  <img src={player.image} alt={player.name} className="w-full h-full object-contain filter drop-shadow-sm" />
                                ) : (
                                  <span className="text-base font-black font-mono text-[#E6002B]">
                                    #{player.number === 0 ? 'DT' : player.number}
                                  </span>
                                )}
                                <span className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-[9px] text-white font-mono gap-0.5">
                                  <Camera className="w-4 h-4 text-[#E6002B]" />
                                  <span>CAMBIAR</span>
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => handlePlayerImageUpload(e, player.id)}
                                  className="hidden"
                                />
                              </label>

                              <div className="flex items-center gap-1">
                                <label className="px-2 py-0.5 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-100 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white rounded text-[10px] font-mono cursor-pointer flex items-center gap-1">
                                  <Camera className="w-2.5 h-2.5 text-[#E6002B]" />
                                  <span>{player.image ? 'Foto' : '+ Foto'}</span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    onChange={(e) => handlePlayerImageUpload(e, player.id)}
                                    className="hidden"
                                  />
                                </label>
                                {player.image && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemovePlayerPhoto(player.id)}
                                    className="p-1 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/80 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white rounded text-[10px] cursor-pointer"
                                    title="Quitar foto y usar dorsal por defecto"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="flex-1 min-w-0">
                              <input
                                type="text"
                                value={player.name}
                                onChange={(e) => {
                                  const updated = players.map((p) =>
                                    p.id === player.id ? { ...p, name: e.target.value } : p
                                  );
                                  onUpdatePlayers(updated);
                                }}
                                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-white mb-1"
                              />
                              <input
                                type="text"
                                placeholder="Apodo"
                                value={player.nickname || ''}
                                onChange={(e) => {
                                  const updated = players.map((p) =>
                                    p.id === player.id ? { ...p, nickname: e.target.value } : p
                                  );
                                  onUpdatePlayers(updated);
                                }}
                                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-0.5 text-[11px] text-slate-600 dark:text-neutral-400 font-mono"
                              />
                            </div>
                          </div>
                          <button
                            onClick={() => handleDeletePlayer(player.id)}
                            className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            title="Eliminar jugador"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div>
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Dorsal</label>
                            <input
                              type="number"
                              value={player.number}
                              onChange={(e) => {
                                const updated = players.map((p) =>
                                  p.id === player.id ? { ...p, number: Number(e.target.value) } : p
                                );
                                onUpdatePlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Posición</label>
                            <select
                              value={player.position}
                              onChange={(e) => {
                                const updated = players.map((p) =>
                                  p.id === player.id ? { ...p, position: e.target.value as any } : p
                                );
                                onUpdatePlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white"
                            >
                              <option value="Delantero">Delantero</option>
                              <option value="Mediocampista">Mediocampista</option>
                              <option value="Defensa">Defensa</option>
                              <option value="Arquero">Arquero</option>
                              <option value="Cuerpo Técnico">Cuerpo Técnico</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Categoría</label>
                            <select
                              value={player.category}
                              onChange={(e) => {
                                const updated = players.map((p) =>
                                  p.id === player.id ? { ...p, category: e.target.value as any } : p
                                );
                                onUpdatePlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white"
                            >
                              <option value="primer-plantel">1er Plantel</option>
                              <option value="escuela-juvenil">Escuela</option>
                              <option value="staff">Staff</option>
                            </select>
                          </div>
                        </div>

                        {/* Player Stats Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-slate-200 dark:border-neutral-800/60 text-center">
                          <div>
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Partidos</label>
                            <input
                              type="number"
                              value={player.matchesPlayed}
                              onChange={(e) => {
                                const updated = players.map((p) =>
                                  p.id === player.id ? { ...p, matchesPlayed: Number(e.target.value) } : p
                                );
                                onUpdatePlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-1.5 py-0.5 text-xs text-slate-900 dark:text-white font-mono text-center"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Goles</label>
                            <input
                              type="number"
                              value={player.goals}
                              onChange={(e) => {
                                const updated = players.map((p) =>
                                  p.id === player.id ? { ...p, goals: Number(e.target.value) } : p
                                );
                                onUpdatePlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-1.5 py-0.5 text-xs text-emerald-700 dark:text-emerald-400 font-mono font-bold text-center"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Asistencias</label>
                            <input
                              type="number"
                              value={player.assists}
                              onChange={(e) => {
                                const updated = players.map((p) =>
                                  p.id === player.id ? { ...p, assists: Number(e.target.value) } : p
                                );
                                onUpdatePlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-1.5 py-0.5 text-xs text-cyan-700 dark:text-cyan-400 font-mono font-bold text-center"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Edad</label>
                            <input
                              type="number"
                              value={player.age}
                              onChange={(e) => {
                                const updated = players.map((p) =>
                                  p.id === player.id ? { ...p, age: Number(e.target.value) } : p
                                );
                                onUpdatePlayers(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-1.5 py-0.5 text-xs text-slate-900 dark:text-white font-mono text-center"
                            />
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={player.bio}
                          onChange={(e) => {
                            const updated = players.map((p) =>
                              p.id === player.id ? { ...p, bio: e.target.value } : p
                            );
                            onUpdatePlayers(updated);
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2 text-xs text-slate-700 dark:text-neutral-300 resize-none"
                        />

                        {/* Prominent Player Photo Upload Bar (always visible on mobile & desktop) */}
                        <div className="pt-2 border-t border-slate-200 dark:border-neutral-800/80 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="flex-1 min-w-[140px] px-3 py-2 bg-red-50 dark:bg-[#E6002B]/15 hover:bg-[#E6002B] border border-[#E6002B]/50 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all">
                              <Camera className="w-3.5 h-3.5" />
                              <span>{player.image ? 'Cambiar Foto del Jugador' : 'Subir Foto del Jugador'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handlePlayerImageUpload(e, player.id)}
                                className="hidden"
                              />
                            </label>
                            {player.image && (
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = players.map((p) =>
                                    p.id === player.id ? { ...p, image: undefined } : p
                                  );
                                  onUpdatePlayers(updated);
                                  triggerSaveNotification(`Foto eliminada de ${player.name}`);
                                }}
                                className="px-3 py-2 bg-white dark:bg-neutral-900 hover:bg-red-100 dark:hover:bg-red-950/60 border border-slate-300 dark:border-neutral-700 hover:border-red-300 dark:hover:border-red-800 text-slate-700 dark:text-neutral-300 hover:text-red-800 dark:hover:text-red-300 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            placeholder="O pega URL directa de la foto..."
                            value={player.image || ''}
                            onChange={(e) => {
                              const updated = players.map((p) =>
                                p.id === player.id ? { ...p, image: e.target.value } : p
                              );
                              onUpdatePlayers(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-600 dark:text-neutral-400 font-mono focus:outline-none focus:border-[#E6002B]"
                          />
                        </div>
                      </div>
                    ))}
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Plantilla de jugadores actualizada!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Plantel de Jugadores</span>
                </button>
              </div>
            )}

            {/* TAB: METODOLOGÍA */}
            {activeTab === 'method' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <Layers className="w-5 h-5 text-[#E6002B]" />
                      <span>Metodología Formativa & Indicadores de Rendimiento</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Edita las 3 fases del modelo (Táctica, Técnica, Físico) y los 4 contadores estadísticos de la web.
                    </p>
                  </div>
                  <button
                    onClick={() => scrollToSection('method')}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                  >
                    <span>Ver en la página</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* 3 Step Cards */}
                <div className="space-y-4">
                  <h5 className="text-xs font-mono uppercase text-[#E6002B] font-bold">
                    Las 3 Fases Metodológicas
                  </h5>
                  <div className="grid grid-cols-1 gap-4">
                    {content.methodSteps.map((step, idx) => (
                      <div
                        key={step.step}
                        className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-8 h-8 rounded-lg bg-red-50 dark:bg-[#E6002B]/20 text-[#E6002B] font-black font-display flex items-center justify-center text-sm border border-[#E6002B]/30">
                            {step.step}
                          </span>
                          <input
                            type="text"
                            value={step.title}
                            onChange={(e) => {
                              const updated = [...content.methodSteps];
                              updated[idx] = { ...updated[idx], title: e.target.value };
                              updateMethodSteps(updated);
                            }}
                            className="flex-1 bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white uppercase"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={step.body}
                          onChange={(e) => {
                            const updated = [...content.methodSteps];
                            updated[idx] = { ...updated[idx], body: e.target.value };
                            updateMethodSteps(updated);
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg p-2.5 text-xs text-slate-700 dark:text-neutral-300 resize-none leading-relaxed"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* 4 Performance Counters */}
                <div className="space-y-4 pt-2">
                  <h5 className="text-xs font-mono uppercase text-[#E6002B] font-bold">
                    Los 4 Contadores & Métricas Numéricas
                  </h5>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    {content.methodMetrics.map((metric, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <div className="flex-1">
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Valor</label>
                            <input
                              type="number"
                              value={metric.value}
                              onChange={(e) => {
                                const updated = [...content.methodMetrics];
                                updated[idx] = { ...updated[idx], value: Number(e.target.value) };
                                updateMethodMetrics(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded px-2 py-1 text-sm font-bold text-slate-900 dark:text-white text-center font-mono"
                            />
                          </div>
                          <div className="w-14">
                            <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Sufijo</label>
                            <input
                              type="text"
                              value={metric.suffix}
                              onChange={(e) => {
                                const updated = [...content.methodMetrics];
                                updated[idx] = { ...updated[idx], suffix: e.target.value };
                                updateMethodMetrics(updated);
                              }}
                              className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded px-2 py-1 text-sm font-bold text-[#E6002B] text-center font-mono"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Etiqueta</label>
                          <input
                            type="text"
                            value={metric.label}
                            onChange={(e) => {
                              const updated = [...content.methodMetrics];
                              updated[idx] = { ...updated[idx], label: e.target.value };
                              updateMethodMetrics(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded px-2 py-1 text-xs text-slate-700 dark:text-neutral-300 font-mono text-center"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Metodología e indicadores actualizados!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Metodología & Indicadores</span>
                </button>
              </div>
            )}

            {/* TAB 5: MEMBRESÍAS & CUOTAS */}
            {activeTab === 'memberships' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      Membresías & Planes Formativos en Bolivianos (Bs.)
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Edita la mensualidad en Bs. y los beneficios incluidos en cada categoría formativa.
                    </p>
                  </div>
                  <button
                    onClick={() => scrollToSection('memberships')}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                  >
                    <span>Ver en la página</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-4 bg-white dark:bg-neutral-900/80 border border-[#E6002B]/30 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                      Mensualidad Única (Categorías Formativas · excepto Primer Plantel)
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-neutral-400">
                      Edita el monto mensual estándar (300 Bs. por defecto) y aplícalo a todas las categorías en un clic.
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      min={0}
                      value={bulkMonthlyFee}
                      onChange={(e) => setBulkMonthlyFee(Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white font-mono text-right tabular-nums"
                    />
                    <span className="text-xs font-mono text-slate-600 dark:text-neutral-400">Bs./mes</span>
                    <button
                      type="button"
                      onClick={() => {
                        playUiClick();
                        const updated = content.memberships.map((m) => ({
                          ...m,
                          monthly: bulkMonthlyFee,
                        }));
                        updateMemberships(updated);
                        triggerSaveNotification(`¡Mensualidad actualizada a ${bulkMonthlyFee} Bs.!`);
                      }}
                      className="px-3.5 py-1.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-lg cursor-pointer transition-colors"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {content.memberships.map((plan, pIdx) => (
                    <div
                      key={plan.id}
                      className="p-5 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <input
                            type="text"
                            value={plan.name}
                            onChange={(e) => {
                              const updated = content.memberships.map((item, i) =>
                                i === pIdx ? { ...item, name: e.target.value } : item
                              );
                              updateMemberships(updated);
                            }}
                            className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1 text-sm font-bold text-slate-900 dark:text-white w-full mr-2"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const updated = content.memberships.map((item, i) =>
                                i === pIdx ? { ...item, featured: !item.featured } : item
                              );
                              updateMemberships(updated);
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold shrink-0 cursor-pointer ${
                              plan.featured ? 'bg-[#E6002B] text-white' : 'bg-slate-100 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400'
                            }`}
                          >
                            {plan.featured ? 'Destacado' : 'Normal'}
                          </button>
                        </div>

                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-neutral-400 block font-mono mb-1">
                            Mensualidad (Bs. / mes)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={plan.monthly}
                            onChange={(e) => {
                              const nextMonthly = Math.max(0, Number(e.target.value) || 0);
                              const updated = content.memberships.map((item, i) =>
                                i === pIdx ? { ...item, monthly: nextMonthly } : item
                              );
                              updateMemberships(updated);
                              if (pIdx === 0) setBulkMonthlyFee(nextMonthly);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-sm text-slate-900 dark:text-white font-bold font-mono tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-neutral-400 block font-mono mb-1">Frase / Tagline</label>
                          <input
                            type="text"
                            value={plan.tagline}
                            onChange={(e) => {
                              const updated = [...content.memberships];
                              updated[pIdx].tagline = e.target.value;
                              updateMemberships(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-700 dark:text-neutral-300"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] text-slate-600 dark:text-neutral-400 block font-mono mb-1">Beneficios (1 por línea)</label>
                          <textarea
                            rows={3}
                            value={plan.features.join('\n')}
                            onChange={(e) => {
                              const updated = content.memberships.map((item, i) =>
                                i === pIdx ? { ...item, features: e.target.value.split('\n') } : item
                              );
                              updateMemberships(updated);
                            }}
                            onBlur={(e) => {
                              const cleaned = e.target.value.split('\n').filter((f) => f.trim().length > 0);
                              const updated = content.memberships.map((item, i) =>
                                i === pIdx ? { ...item, features: cleaned } : item
                              );
                              updateMemberships(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2 text-xs text-slate-700 dark:text-neutral-300 font-mono resize-none"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Planes y precios guardados!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Precios de Membresías</span>
                </button>
              </div>
            )}

            {/* TAB 6: CUERPO TÉCNICO (STAFF) */}
            {activeTab === 'staff' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      Cuerpo Técnico y Entrenadores ({content.staff.length})
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Profesionales al mando de la metodología, preparación física y formación técnica.
                    </p>
                  </div>
                  <button
                    onClick={() => scrollToSection('staff')}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                  >
                    <span>Ver en la página</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {content.staff.map((st, idx) => (
                    <div
                      key={idx}
                      className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          value={st.name}
                          onChange={(e) => {
                            const updated = [...content.staff];
                            updated[idx].name = e.target.value;
                            updateStaff(updated);
                          }}
                          className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white flex-1"
                        />
                        <input
                          type="text"
                          value={st.badge}
                          onChange={(e) => {
                            const updated = [...content.staff];
                            updated[idx].badge = e.target.value;
                            updateStaff(updated);
                          }}
                          className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2 py-1 text-[11px] text-[#E6002B] font-mono font-bold max-w-[120px] text-center"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={st.role}
                          onChange={(e) => {
                            const updated = [...content.staff];
                            updated[idx].role = e.target.value;
                            updateStaff(updated);
                          }}
                          placeholder="Licencia o Especialidad"
                          className="bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-700 dark:text-neutral-300 font-mono"
                        />
                      </div>

                      <textarea
                        rows={2}
                        value={st.line}
                        onChange={(e) => {
                          const updated = [...content.staff];
                          updated[idx].line = e.target.value;
                          updateStaff(updated);
                        }}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2 text-xs text-slate-700 dark:text-neutral-300 resize-none"
                      />
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Cuerpo técnico actualizado!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Cuerpo Técnico</span>
                </button>
              </div>
            )}

            {/* TAB 7: PREGUNTAS FRECUENTES (FAQ) */}
            {activeTab === 'faq' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      Preguntas Frecuentes ({content.faq.length})
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Resuelve las dudas de los padres de familia sobre inscripciones, canchas y torneos.
                    </p>
                  </div>
                  <button
                    onClick={() => scrollToSection('faq')}
                    className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                  >
                    <span>Ver en la página</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-3">
                  {content.faq.map((item, fIdx) => (
                    <div
                      key={fIdx}
                      className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <input
                          type="text"
                          value={item.q}
                          onChange={(e) => {
                            const updated = [...content.faq];
                            updated[fIdx].q = e.target.value;
                            updateFaq(updated);
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
                        />
                        <button
                          onClick={() => {
                            playUiClick();
                            const updated = content.faq.filter((_, i) => i !== fIdx);
                            updateFaq(updated);
                            triggerSaveNotification('Pregunta eliminada');
                          }}
                          className="p-1.5 text-slate-500 dark:text-neutral-500 hover:text-red-800 dark:hover:text-red-400 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <textarea
                        rows={2}
                        value={item.a}
                        onChange={(e) => {
                          const updated = [...content.faq];
                          updated[fIdx].a = e.target.value;
                          updateFaq(updated);
                        }}
                        className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2.5 text-xs text-slate-700 dark:text-neutral-300 resize-none"
                      />
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => {
                    playUiClick();
                    const newFaq: FaqItem = {
                      q: '¿Nueva Pregunta Frecuente?',
                      a: 'Respuesta detallada con información para los alumnos y padres.'
                    };
                    updateFaq([...content.faq, newFaq]);
                    triggerSaveNotification('Pregunta añadida');
                  }}
                  className="px-4 py-2 bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-xs font-mono text-slate-900 dark:text-white rounded-xl flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#E6002B]" />
                  <span>Añadir Otra Pregunta Frecuente</span>
                </button>
              </div>
            )}

            {/* TAB: TIENDA 3D & STOCK */}
            {activeTab === 'store' && (
              <div className="space-y-6 max-w-5xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800 gap-4">
                  <div>
                    <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <ShoppingBag className="w-5 h-5 text-[#E6002B]" />
                      <span>Catálogo de Tienda Oficial & Indumentaria ({products.length})</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                      Sube fotos reales de poleras, chalinas, deportivos y accesorios. Solo las poleras son editables en nombre y número; todo lo demás se vende por foto.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => scrollToSection('tienda')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                    >
                      <span>Ver en la página</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setIsAddingProduct(!isAddingProduct)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isAddingProduct ? 'Cancelar' : 'Añadir Producto'}</span>
                    </button>
                  </div>
                </div>

                {/* Official QR Simple Bolivia Uploader inside Store Tab */}
                <div className="p-4 sm:p-5 bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 dark:border-neutral-700 p-1.5 flex items-center justify-center shrink-0">
                      {content.clubInfo.qrPaymentUrl ? (
                        <img
                          src={content.clubInfo.qrPaymentUrl}
                          alt="QR Simple Club MC"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <QrCode className="w-10 h-10 text-[#E6002B]" />
                      )}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold font-display text-slate-900 dark:text-white">
                          Código QR Simple Oficial (Pagos Bolivia)
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-mono font-bold">
                          {content.clubInfo.qrPaymentUrl ? 'QR Activo' : 'Por configurar'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-neutral-400">
                        Sube la imagen del QR bancario del club para que los clientes paguen directo desde su app móvil al comprar en la tienda.
                      </p>
                      <input
                        type="text"
                        placeholder="Titular de cuenta (ej. Club MC Emprender · Martín Careaga)"
                        value={content.clubInfo.qrAccountHolder || ''}
                        onChange={(e) => updateClubInfo({ qrAccountHolder: e.target.value })}
                        className="w-full max-w-md bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="px-3.5 py-2 rounded-xl bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold flex items-center gap-1.5 cursor-pointer shadow-sm">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{content.clubInfo.qrPaymentUrl ? 'Cambiar QR' : 'Subir Imagen QR'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleQrPaymentUpload}
                        className="hidden"
                      />
                    </label>
                    {content.clubInfo.qrPaymentUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          updateClubInfo({ qrPaymentUrl: '' });
                          triggerSaveNotification('Imagen QR retirada');
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-neutral-800 text-xs font-semibold text-slate-700 dark:text-neutral-300 cursor-pointer"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                </div>

                {/* Form to add new product */}
                {isAddingProduct && (
                  <form onSubmit={handleAddProduct} className="p-5 bg-white dark:bg-neutral-900/80 border border-[#E6002B]/40 rounded-2xl space-y-4 animate-in fade-in">
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#E6002B]" />
                      <span>Nuevo Producto para la Tienda</span>
                    </h5>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Nombre del Producto</label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: Chalina Oficial MC / Deportivo Completo / Polera Titular"
                          value={newProductName}
                          onChange={(e) => setNewProductName(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-bold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Categoría</label>
                        <select
                          value={newProductCategory}
                          onChange={(e) => {
                            const cat = e.target.value as Product['category'];
                            setNewProductCategory(cat);
                            // Only jerseys/poleras are customizable by default
                            setNewProductCustomizable(cat === 'camisetas');
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="camisetas">Poleras / Camisetas Pro</option>
                          <option value="entrenamiento">Deportivos / Entrenamiento</option>
                          <option value="accesorios">Chalinas & Accesorios</option>
                          <option value="escuela">Escuela Martín Careaga</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Precio (Bs. BOB)</label>
                        <input
                          type="number"
                          required
                          min={0}
                          value={newProductPrice}
                          onChange={(e) => setNewProductPrice(Number(e.target.value))}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono font-bold"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Stock (Unidades)</label>
                        <input
                          type="number"
                          min={0}
                          value={newProductStock}
                          onChange={(e) => setNewProductStock(Number(e.target.value))}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Badge / Distintivo</label>
                        <input
                          type="text"
                          placeholder="Ej: Oficial MC / Edición Hinchada"
                          value={newProductBadge}
                          onChange={(e) => setNewProductBadge(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Talles Disponibles (separados por coma)</label>
                        <input
                          type="text"
                          placeholder="Ej: S, M, L, XL, XXL (o Talle Único para chalinas/accesorios)"
                          value={newProductSizes}
                          onChange={(e) => setNewProductSizes(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>

                      <div className="flex items-center pt-5">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newProductCustomizable}
                            onChange={(e) => setNewProductCustomizable(e.target.checked)}
                            className="w-4 h-4 rounded text-[#E6002B] focus:ring-0 cursor-pointer"
                          />
                          <span className="text-xs text-slate-700 dark:text-neutral-300 font-semibold">
                            {newProductCustomizable
                              ? 'Personalizable 3D (Nombre y Número en espalda)'
                              : 'Venta por foto (Sin dorsal personalizable)'}
                          </span>
                        </label>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Descripción del Producto</label>
                        <textarea
                          rows={2}
                          placeholder="Detalles de tela, confección, uso o colores oficiales..."
                          value={newProductDescription}
                          onChange={(e) => setNewProductDescription(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white resize-none"
                        />
                      </div>

                      {/* Photo Upload Section */}
                      <div className="sm:col-span-3">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1.5">
                          Foto del Producto (Poleras, Chalinas, Deportivos, etc.)
                        </label>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                          <label className="px-4 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 cursor-pointer shrink-0 transition-colors shadow-md">
                            <Camera className="w-4 h-4" />
                            <span>{newProductImage ? 'Cambiar Foto' : 'Subir Foto del Producto'}</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleProductImageUpload(e)}
                              className="hidden"
                            />
                          </label>
                          <input
                            type="text"
                            placeholder="O pega una URL de imagen (opcional)"
                            value={newProductImage}
                            onChange={(e) => setNewProductImage(e.target.value)}
                            className="flex-1 w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>

                        {newProductImage && (
                          <div className="mt-2.5 flex items-center justify-between gap-3 p-2.5 bg-slate-50 dark:bg-neutral-950 rounded-xl border border-slate-200 dark:border-neutral-800">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-16 h-16 rounded-lg bg-[radial-gradient(#333_1px,transparent_1px)] [background-size:6px_6px] flex items-center justify-center p-1 overflow-hidden shrink-0 border border-slate-200 dark:border-neutral-800">
                                <img src={newProductImage} alt="Preview" className="w-full h-full object-contain filter drop-shadow-md" />
                              </div>
                              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold truncate">Foto lista para publicar en la tienda</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setNewProductImage('')}
                              className="px-2.5 py-1 text-[11px] rounded-lg bg-white dark:bg-neutral-900 hover:bg-red-100 dark:hover:bg-red-950/60 border border-slate-300 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 hover:text-red-800 dark:hover:text-red-300 cursor-pointer shrink-0"
                            >
                              Quitar
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Agregar Producto a la Tienda</span>
                    </button>
                  </form>
                )}

                {/* Filter Selector + Search */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'todos', label: 'Todos' },
                      { id: 'camisetas', label: 'Poleras / Camisetas' },
                      { id: 'entrenamiento', label: 'Deportivos / Buzos' },
                      { id: 'accesorios', label: 'Chalinas & Accesorios' },
                      { id: 'escuela', label: 'Escuela Martín Careaga' }
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setStoreCategoryFilter(f.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-mono transition-colors cursor-pointer ${
                          storeCategoryFilter === f.id
                            ? 'bg-[#E6002B] text-white font-bold'
                            : 'bg-white dark:bg-neutral-900 text-slate-600 dark:text-neutral-400 hover:text-slate-950 dark:hover:text-white border border-slate-200 dark:border-neutral-800'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-slate-500 dark:text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={storeSearch}
                      onChange={(e) => setStoreSearch(e.target.value)}
                      placeholder="Buscar polera, chalina, deportivo..."
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-neutral-500 focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                </div>

                {/* Catalog Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {products
                    .filter((p) =>
                      storeCategoryFilter === 'todos' ? true : p.category === storeCategoryFilter
                    )
                    .filter((p) => {
                      const q = storeSearch.trim().toLowerCase();
                      if (!q) return true;
                      return p.name.toLowerCase().includes(q) || (p.badge || '').toLowerCase().includes(q);
                    })
                    .map((prod) => (
                      <div
                        key={prod.id}
                        className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3 hover:border-slate-400 dark:hover:border-neutral-700 transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row items-start gap-3">
                          {/* Product Photo with Upload and Delete Actions */}
                          <div className="flex flex-col items-center gap-1.5 shrink-0">
                            <label
                              className="relative w-20 h-24 rounded-xl bg-[radial-gradient(#333_1px,transparent_1px)] [background-size:6px_6px] border border-slate-300 dark:border-neutral-700 hover:border-[#E6002B] flex items-center justify-center p-1 overflow-hidden cursor-pointer transition-colors group shadow-inner"
                              title="Toca para subir o cambiar foto"
                            >
                              {prod.image ? (
                                <img src={prod.image} alt={prod.name} className="w-full h-full object-contain filter drop-shadow-sm" />
                              ) : (
                                <div className="text-center p-1">
                                  <ShoppingBag className="w-6 h-6 text-[#E6002B] mx-auto mb-1" />
                                  <span className="text-[8px] font-mono uppercase text-slate-500 dark:text-neutral-500 block leading-tight">Sin Foto</span>
                                </div>
                              )}
                              <span className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-[9px] text-white font-mono gap-0.5">
                                <Camera className="w-4 h-4 text-[#E6002B]" />
                                <span>CAMBIAR</span>
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                onChange={(e) => handleProductImageUpload(e, prod.id)}
                                className="hidden"
                              />
                            </label>

                            <div className="flex items-center gap-1">
                              <label className="px-2 py-0.5 bg-slate-100 dark:bg-neutral-800 hover:bg-slate-100 dark:hover:bg-neutral-700 text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white rounded text-[10px] font-mono cursor-pointer flex items-center gap-1">
                                <Camera className="w-2.5 h-2.5 text-[#E6002B]" />
                                <span>{prod.image ? 'Foto' : '+ Foto'}</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => handleProductImageUpload(e, prod.id)}
                                  className="hidden"
                                />
                              </label>
                              {prod.image && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveProductPhoto(prod.id)}
                                  className="p-1 bg-red-50 dark:bg-red-950/50 hover:bg-red-100 dark:hover:bg-red-900/80 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white rounded text-[10px] cursor-pointer"
                                  title="Quitar foto"
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <input
                                type="text"
                                value={prod.name}
                                onChange={(e) => {
                                  const updated = products.map((p) =>
                                    p.id === prod.id ? { ...p, name: e.target.value } : p
                                  );
                                  onUpdateProducts(updated);
                                }}
                                className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded px-2.5 py-1 text-xs font-bold text-slate-900 dark:text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(prod.id)}
                                className="w-7 h-7 rounded bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
                                title="Eliminar producto"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Categoría</label>
                                <select
                                  value={prod.category}
                                  onChange={(e) => {
                                    const updated = products.map((p) =>
                                      p.id === prod.id ? { ...p, category: e.target.value as any } : p
                                    );
                                    onUpdateProducts(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white"
                                >
                                  <option value="camisetas">Poleras</option>
                                  <option value="entrenamiento">Deportivos</option>
                                  <option value="accesorios">Chalinas / Acc.</option>
                                  <option value="escuela">Escuela</option>
                                </select>
                              </div>

                              <div>
                                <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Precio (Bs.)</label>
                                <input
                                  type="number"
                                  value={prod.price}
                                  onChange={(e) => {
                                    const updated = products.map((p) =>
                                      p.id === prod.id ? { ...p, price: Number(e.target.value) } : p
                                    );
                                    onUpdateProducts(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded px-2 py-1 text-xs font-bold text-slate-900 dark:text-white font-mono text-right"
                                />
                              </div>

                              <div>
                                <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Stock</label>
                                <input
                                  type="number"
                                  value={prod.stock}
                                  onChange={(e) => {
                                    const updated = products.map((p) =>
                                      p.id === prod.id ? { ...p, stock: Number(e.target.value) } : p
                                    );
                                    onUpdateProducts(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-xs text-slate-900 dark:text-white font-mono text-right"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Badge / Distintivo</label>
                                <input
                                  type="text"
                                  value={prod.badge || ''}
                                  placeholder="Ej: Oficial MC"
                                  onChange={(e) => {
                                    const updated = products.map((p) =>
                                      p.id === prod.id ? { ...p, badge: e.target.value } : p
                                    );
                                    onUpdateProducts(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-0.5 text-[11px] text-slate-700 dark:text-neutral-300"
                                />
                              </div>

                              <div>
                                <label className="text-[9px] font-mono text-slate-500 dark:text-neutral-500 block">Talles</label>
                                <input
                                  type="text"
                                  value={Array.isArray(prod.sizes) ? prod.sizes.join(', ') : ''}
                                  placeholder="S, M, L, XL"
                                  onChange={(e) => {
                                    const sizesArr = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                                    const updated = products.map((p) =>
                                      p.id === prod.id ? { ...p, sizes: sizesArr } : p
                                    );
                                    onUpdateProducts(updated);
                                  }}
                                  className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-0.5 text-[11px] text-slate-700 dark:text-neutral-300 font-mono"
                                />
                              </div>
                            </div>

                            {/* Customizable toggle */}
                            <label className="flex items-center gap-2 cursor-pointer pt-1">
                              <input
                                type="checkbox"
                                checked={Boolean(prod.customizable)}
                                onChange={(e) => {
                                  const updated = products.map((p) =>
                                    p.id === prod.id ? { ...p, customizable: e.target.checked } : p
                                  );
                                  onUpdateProducts(updated);
                                }}
                                className="w-3.5 h-3.5 rounded text-[#E6002B] focus:ring-0 cursor-pointer"
                              />
                              <span className="text-[11px] text-slate-700 dark:text-neutral-300">
                                {prod.customizable
                                  ? 'Personalizable en 3D (Nombre y Número en espalda)'
                                  : 'Venta estándar por foto (Sin dorsal personalizable)'}
                              </span>
                            </label>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={prod.description}
                          onChange={(e) => {
                            const updated = products.map((p) =>
                              p.id === prod.id ? { ...p, description: e.target.value } : p
                            );
                            onUpdateProducts(updated);
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2 text-xs text-slate-700 dark:text-neutral-300 resize-none"
                        />
                      </div>
                    ))}
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Catálogo de productos e inventario actualizado!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Inventario de Tienda</span>
                </button>
              </div>
            )}

            {/* TAB: PEDIDOS DE TIENDA (FIRESTORE /orders) */}
            {activeTab === 'orders' && (
              <div className="space-y-6 max-w-5xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <Package className="w-5 h-5 text-[#E6002B]" />
                      <span>Pedidos Oficiales de la Tienda ({orders.length})</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                      Cada compra realizada en la Tienda 3D queda registrada aquí en tiempo real con tallas, dorsal personalizado y datos de entrega.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab('store')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 cursor-pointer flex items-center gap-1.5"
                    >
                      <QrCode className="w-3.5 h-3.5 text-[#E6002B]" />
                      <span>Configurar QR Simple</span>
                    </button>
                    {orders.length > 0 && (
                      <button
                        type="button"
                        onClick={handleExportOrdersCsv}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-mono font-bold text-white flex items-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Exportar CSV</span>
                      </button>
                    )}
                  </div>
                </div>

                {orders.length === 0 ? (
                  <div className="p-10 rounded-2xl bg-white dark:bg-neutral-900/50 border border-slate-200 dark:border-neutral-800 text-center space-y-2">
                    <Package className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-sm font-bold text-slate-800 dark:text-neutral-200">
                      Todavía no hay pedidos registrados en la tienda
                    </p>
                    <p className="text-xs text-slate-500 dark:text-neutral-400 max-w-md mx-auto">
                      Cuando un cliente finalice su pedido en la Tienda 3D, aparecerá automáticamente en esta lista y se abrirá WhatsApp para su confirmación.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {orders.map((ord) => {
                      const cleanPhone = ord.customerPhone.replace(/[^0-9]/g, '');
                      const methodLabel =
                        ord.paymentMethod === 'qr'
                          ? 'QR Simple'
                          : ord.paymentMethod === 'card'
                          ? 'Tarjeta'
                          : 'Tigo Money';
                      return (
                        <div
                          key={ord.id}
                          className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-neutral-800/80">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded bg-[#E6002B] text-white text-xs font-mono font-bold">
                                {ord.orderNumber}
                              </span>
                              <span className="text-sm font-bold text-slate-900 dark:text-white">
                                {ord.customerName}
                              </span>
                              <span className="text-xs font-mono text-slate-500 dark:text-neutral-400">
                                · {ord.createdAtLabel}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-black font-mono text-emerald-700 dark:text-emerald-400">
                                Bs. {ord.total}
                              </span>
                              {onUpdateOrderStatus && (
                                <select
                                  value={ord.status}
                                  onChange={(e) => {
                                    onUpdateOrderStatus(ord.id, e.target.value as StoreOrderStatus);
                                    triggerSaveNotification(`Pedido ${ord.orderNumber}: ${e.target.value}`);
                                  }}
                                  className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-white"
                                >
                                  <option value="Pendiente">Pendiente</option>
                                  <option value="Pagado">Pagado</option>
                                  <option value="En Preparación">En Preparación</option>
                                  <option value="Entregado">Entregado</option>
                                  <option value="Cancelado">Cancelado</option>
                                </select>
                              )}
                            </div>
                          </div>

                          <div className="text-xs text-slate-700 dark:text-neutral-300 bg-slate-50 dark:bg-neutral-950/70 rounded-xl p-3 border border-slate-200/70 dark:border-neutral-800 font-mono leading-relaxed">
                            {ord.itemsSummary}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-neutral-400">
                            <div className="flex flex-wrap items-center gap-3">
                              <span>
                                <strong>Tel:</strong> {ord.customerPhone}
                              </span>
                              <span>
                                <strong>Pago:</strong> {methodLabel}
                              </span>
                              <span>
                                <strong>Dirección:</strong> {ord.customerAddress}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 ml-auto">
                              {cleanPhone.length >= 6 && (
                                <a
                                  href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                                    `Hola ${ord.customerName}, te escribimos del Club MC Emprender sobre tu pedido oficial *${ord.orderNumber}* (Total Bs. ${ord.total}).`
                                  )}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-mono font-bold"
                                >
                                  Contactar WhatsApp
                                </a>
                              )}
                              {onDeleteOrder && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    playUiClick();
                                    setConfirmDelete({
                                      label: `el pedido "${ord.orderNumber}" de ${ord.customerName}`,
                                      onConfirm: () => {
                                        onDeleteOrder(ord.id);
                                        triggerSaveNotification('Pedido eliminado');
                                      },
                                    });
                                  }}
                                  className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 cursor-pointer"
                                  title="Eliminar pedido"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB: NOTICIAS & BLOG */}
            {activeTab === 'news' && (
              <div className="space-y-6 max-w-5xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-slate-200 dark:border-neutral-800 gap-4">
                  <div>
                    <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                      <FileText className="w-5 h-5 text-[#E6002B]" />
                      <span>Noticias, Comunicados & Prensa Oficial ({news.length})</span>
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                      Publica artículos del Primer Plantel, informes de la escuela y comunicados oficiales.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => scrollToSection('noticias')}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 text-xs font-mono text-slate-700 dark:text-neutral-300 hover:text-slate-950 dark:hover:text-white flex items-center gap-1.5 border border-slate-200 dark:border-neutral-800"
                    >
                      <span>Ver en la página</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setIsAddingNews(!isAddingNews)}
                      className="px-3.5 py-1.5 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-xs font-mono font-bold text-white flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isAddingNews ? 'Cancelar' : 'Nueva Noticia'}</span>
                    </button>
                  </div>
                </div>

                {/* Form to add new article */}
                {isAddingNews && (
                  <form onSubmit={handleAddNews} className="p-5 bg-white dark:bg-neutral-900/80 border border-[#E6002B]/40 rounded-2xl space-y-4 animate-in fade-in">
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#E6002B]" />
                      <span>Publicar Nueva Noticia o Comunicado</span>
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Titular de la Noticia</label>
                        <input
                          type="text"
                          required
                          placeholder="Ej: Victoria histórica en el Complejo Social Litoral"
                          value={newNewsTitle}
                          onChange={(e) => setNewNewsTitle(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Categoría</label>
                        <select
                          value={newNewsCategory}
                          onChange={(e) => setNewNewsCategory(e.target.value as any)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="Primer Plantel">Primer Plantel</option>
                          <option value="Escuela Formativa">Escuela Formativa</option>
                          <option value="Institucional">Institucional</option>
                          <option value="Torneos">Torneos</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Fecha de Publicación</label>
                        <input
                          type="text"
                          value={newNewsDate}
                          onChange={(e) => setNewNewsDate(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Tiempo de Lectura</label>
                        <input
                          type="text"
                          value={newNewsReadTime}
                          onChange={(e) => setNewNewsReadTime(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Autor</label>
                        <input
                          type="text"
                          value={newNewsAuthor}
                          onChange={(e) => setNewNewsAuthor(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Resumen Breve (Bajada)</label>
                        <textarea
                          rows={2}
                          placeholder="Resumen introductorio que aparece en la tarjeta..."
                          value={newNewsSummary}
                          onChange={(e) => setNewNewsSummary(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white resize-none"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">Cuerpo Completo del Artículo (Separar párrafos con doble enter)</label>
                        <textarea
                          rows={4}
                          placeholder="Texto completo de la crónica o comunicado..."
                          value={newNewsContent}
                          onChange={(e) => setNewNewsContent(e.target.value)}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg p-3 text-xs text-slate-900 dark:text-white resize-none leading-relaxed"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-md flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Publicar Artículo</span>
                    </button>
                  </form>
                )}

                {/* List of articles */}
                <div className="space-y-4">
                  {news.map((art) => (
                    <div
                      key={art.id}
                      className="p-4 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3 hover:border-slate-400 dark:hover:border-neutral-700 transition-colors"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800/80">
                        <div className="flex-1">
                          <input
                            type="text"
                            value={art.title}
                            onChange={(e) => {
                              const updated = news.map((n) =>
                                n.id === art.id ? { ...n, title: e.target.value } : n
                              );
                              onUpdateNews(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white mb-1"
                          />
                          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-600 dark:text-neutral-400">
                            <span className="text-[#E6002B] font-bold uppercase">{art.category}</span>
                            <span>·</span>
                            <span>{art.date}</span>
                            <span>·</span>
                            <span>{art.readTime}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={art.category}
                            onChange={(e) => {
                              const updated = news.map((n) =>
                                n.id === art.id ? { ...n, category: e.target.value as any } : n
                              );
                              onUpdateNews(updated);
                            }}
                            className="bg-slate-50 dark:bg-neutral-950 border border-slate-300 dark:border-neutral-700 rounded-lg px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="Primer Plantel">Primer Plantel</option>
                            <option value="Escuela Formativa">Escuela Formativa</option>
                            <option value="Institucional">Institucional</option>
                            <option value="Torneos">Torneos</option>
                          </select>
                          <button
                            onClick={() => handleDeleteNews(art.id)}
                            className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-400 hover:text-slate-950 dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            title="Eliminar noticia"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Fecha</label>
                          <input
                            type="text"
                            value={art.date}
                            onChange={(e) => {
                              const updated = news.map((n) =>
                                n.id === art.id ? { ...n, date: e.target.value } : n
                              );
                              onUpdateNews(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Tiempo de Lectura</label>
                          <input
                            type="text"
                            value={art.readTime}
                            onChange={(e) => {
                              const updated = news.map((n) =>
                                n.id === art.id ? { ...n, readTime: e.target.value } : n
                              );
                              onUpdateNews(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Autor</label>
                          <input
                            type="text"
                            value={art.author}
                            onChange={(e) => {
                              const updated = news.map((n) =>
                                n.id === art.id ? { ...n, author: e.target.value } : n
                              );
                              onUpdateNews(updated);
                            }}
                            className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Resumen</label>
                        <textarea
                          rows={2}
                          value={art.summary}
                          onChange={(e) => {
                            const updated = news.map((n) =>
                              n.id === art.id ? { ...n, summary: e.target.value } : n
                            );
                            onUpdateNews(updated);
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2 text-xs text-slate-700 dark:text-neutral-300 resize-none"
                        />
                      </div>

                      <div>
                        <label className="text-[9px] font-mono uppercase text-slate-500 dark:text-neutral-500 block mb-1">Párrafos de Contenido</label>
                        <textarea
                          rows={3}
                          value={art.content.join('\n\n')}
                          onChange={(e) => {
                            const updated = news.map((n) =>
                              n.id === art.id ? { ...n, content: e.target.value.split('\n\n') } : n
                            );
                            onUpdateNews(updated);
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded p-2 text-xs text-slate-700 dark:text-neutral-300 resize-none leading-relaxed"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => triggerSaveNotification('¡Noticias y comunicados guardados!')}
                  className="px-6 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-mono font-bold rounded-xl transition-all shadow-lg flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Guardar Noticias & Prensa</span>
                </button>
              </div>
            )}

            {/* TAB 9: LEADS & ALUMNOS PROSPECTOS */}
            {activeTab === 'leads' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      Registro de Prospectos de la Escuela ({leads.length})
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Alumnos interesados registrados en el sitio web para pruebas o inscripción.
                    </p>
                  </div>
                  <button
                    onClick={handleExportLeadsCsv}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-mono font-bold text-white flex items-center gap-2 transition-all cursor-pointer shadow-md"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Exportar CSV</span>
                  </button>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900/40">
                  {leads.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-600 dark:text-neutral-400">
                      Todavía no hay prospectos registrados en Firestore. Cuando alguien envíe una inscripción o consulta en la web aparecerá aquí en tiempo real.
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs min-w-[640px]">
                      <thead className="bg-slate-50 dark:bg-neutral-950/80 text-slate-600 dark:text-neutral-400 font-mono text-[10px] uppercase border-b border-slate-200 dark:border-neutral-800">
                        <tr>
                          <th className="p-3">Alumno</th>
                          <th className="p-3">Categoría</th>
                          <th className="p-3">Tutor / Teléfono</th>
                          <th className="p-3">Sucursal / Detalle</th>
                          <th className="p-3">Estado</th>
                          <th className="p-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-neutral-800/60 font-sans">
                        {leads.map((l) => {
                          const cleanPhone = l.parentPhone.replace(/[^0-9]/g, '');
                          return (
                            <tr key={l.id} className="hover:bg-slate-100 dark:hover:bg-neutral-900/60 transition-colors">
                              <td className="p-3 font-semibold text-slate-900 dark:text-white">{l.studentName}</td>
                              <td className="p-3 font-mono text-[#E6002B]">{l.ageCategory}</td>
                              <td className="p-3 text-slate-700 dark:text-neutral-300">
                                <div>{l.parentName}</div>
                                <div className="text-[10px] font-mono text-slate-500 dark:text-neutral-500">{l.parentPhone}</div>
                              </td>
                              <td className="p-3 text-slate-600 dark:text-neutral-400 text-[11px] max-w-[220px] truncate">{l.branch}</td>
                              <td className="p-3">
                                <select
                                  value={l.status}
                                  onChange={(e) => onUpdateLeadStatus(l.id, e.target.value as AcademyLead['status'])}
                                  className="bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded px-2 py-1 text-[11px] text-slate-900 dark:text-white"
                                >
                                  <option value="Nuevo">Nuevo</option>
                                  <option value="Contactado">Contactado</option>
                                  <option value="Prueba Asignada">Prueba Asignada</option>
                                  <option value="Inscrito">Inscrito</option>
                                </select>
                              </td>
                              <td className="p-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {cleanPhone.length >= 6 && (
                                    <a
                                      href={`https://wa.me/${cleanPhone}?text=${encodeURIComponent(
                                        `Hola ${l.parentName}, te saludamos del Club MC Emprender respecto a ${l.studentName} (${l.ageCategory}) en ${l.branch}.`
                                      )}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/70 hover:bg-emerald-100 dark:hover:bg-emerald-900/80 border border-emerald-200 dark:border-emerald-700/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-mono"
                                      title="Escribir por WhatsApp"
                                    >
                                      WhatsApp
                                    </a>
                                  )}
                                  {onDeleteLead && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        playUiClick();
                                        setConfirmDelete({
                                          label: `el prospecto de "${l.studentName}"`,
                                          onConfirm: () => {
                                            onDeleteLead(l.id);
                                            triggerSaveNotification('Prospecto eliminado de Firestore');
                                          },
                                        });
                                      }}
                                      className="p-1.5 rounded bg-red-50 hover:bg-red-100 dark:bg-red-950/40 dark:hover:bg-red-900/60 border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-white cursor-pointer"
                                      title="Eliminar prospecto"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* TAB 10: BACKUP & RESTAURACIÓN JSON */}
            {activeTab === 'backup' && (
              <div className="space-y-6 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-neutral-800">
                  <div>
                    <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                      Copia de Seguridad & Restauración Total
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-neutral-400">
                      Descarga un archivo JSON con todos los datos y textos de la web, o restaura la configuración de fábrica.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {/* Export */}
                  <div className="p-5 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3">
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Download className="w-4 h-4 text-[#E6002B]" />
                      <span>Descargar Copia de Seguridad JSON</span>
                    </h5>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                      Genera un respaldo instantáneo con todos tus textos, horarios en Bajo Següencoma, precios y partidos.
                    </p>
                    <button
                      onClick={handleDownloadBackup}
                      className="px-5 py-2.5 bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-slate-900 dark:text-white text-xs font-mono font-bold rounded-xl flex items-center gap-2 transition-all cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Descargar Archivo JSON</span>
                    </button>
                  </div>

                  {/* Import */}
                  <div className="p-5 bg-white dark:bg-neutral-900/60 rounded-xl border border-slate-200 dark:border-neutral-800 space-y-3">
                    <h5 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <Upload className="w-4 h-4 text-cyan-700 dark:text-cyan-400" />
                      <span>Restaurar desde Archivo JSON</span>
                    </h5>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                      Sube un archivo de copia de seguridad previamente exportado para recuperar todos los datos.
                    </p>
                    <label className="inline-flex px-5 py-2.5 bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-slate-900 dark:text-white text-xs font-mono font-bold rounded-xl items-center gap-2 transition-all cursor-pointer">
                      <Upload className="w-4 h-4" />
                      <span>Subir y Cargar JSON</span>
                      <input type="file" accept=".json" onChange={handleImportBackup} className="hidden" />
                    </label>
                  </div>
                </div>

                {/* Reset to Factory Defaults */}
                <div className="p-5 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 rounded-xl space-y-3">
                  <h5 className="text-sm font-bold text-red-700 dark:text-red-400 flex items-center gap-2">
                    <RotateCcw className="w-4 h-4" />
                    <span>Restablecer Valores Predeterminados</span>
                  </h5>
                  <p className="text-xs text-slate-600 dark:text-neutral-400 leading-relaxed">
                    Si deseas volver a la configuración original de fábrica con los horarios oficiales del Complejo Social Litoral, presiona este botón.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      playUiClick();
                      setConfirmDelete({
                        label: 'todos tus textos personalizados y restablecer los valores de fábrica',
                        onConfirm: () => {
                          resetAllContent();
                          triggerSaveNotification('Valores de fábrica restaurados');
                        },
                      });
                    }}
                    className="px-5 py-2 bg-red-600 hover:bg-red-700 dark:bg-red-950 dark:hover:bg-red-900 border border-red-700 dark:border-red-800 text-white dark:text-red-200 text-xs font-mono font-bold rounded-xl transition-all cursor-pointer"
                  >
                    Restablecer de Fábrica
                  </button>
                </div>
              </div>
            )}

            {/* TAB: QUIÉNES SOMOS (MISIÓN, VISIÓN & PILARES) */}
            {activeTab === 'about' && (
              <div className="space-y-6">
                <div className="border-b border-slate-200 dark:border-neutral-800 pb-4">
                  <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                    <Compass className="w-5 h-5 text-[#E6002B]" />
                    <span>Quiénes Somos · Misión, Visión y Pilares</span>
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-neutral-400 mt-1">
                    Edita la identidad institucional, la Misión, la Visión y los 4 pilares de formación integral visibles en la sección Quiénes Somos.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1.5">
                      Subtítulo Superior (Kicker)
                    </label>
                    <input
                      type="text"
                      value={content.aboutUs.kicker}
                      onChange={(e) => {
                        updateAboutUs({ kicker: e.target.value });
                        triggerSaveNotification('Identidad actualizada');
                      }}
                      className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1.5">
                      Titular Principal
                    </label>
                    <input
                      type="text"
                      value={content.aboutUs.title}
                      onChange={(e) => {
                        updateAboutUs({ title: e.target.value });
                        triggerSaveNotification('Titular actualizado');
                      }}
                      className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1.5">
                    Descripción Introductoria
                  </label>
                  <textarea
                    rows={2}
                    value={content.aboutUs.subtitle}
                    onChange={(e) => {
                      updateAboutUs({ subtitle: e.target.value });
                      triggerSaveNotification('Descripción actualizada');
                    }}
                    className="w-full bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B] resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="p-5 bg-white dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-3">
                    <label className="text-xs font-mono uppercase text-[#E6002B] font-bold block">
                      01 · Misión del Club
                    </label>
                    <textarea
                      rows={4}
                      value={content.aboutUs.missionBody}
                      onChange={(e) => {
                        updateAboutUs({ missionBody: e.target.value });
                        triggerSaveNotification('Misión actualizada');
                      }}
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-xs text-slate-900 dark:text-white leading-relaxed focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>

                  <div className="p-5 bg-white dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-3">
                    <label className="text-xs font-mono uppercase text-[#E6002B] font-bold block">
                      02 · Visión del Club
                    </label>
                    <textarea
                      rows={4}
                      value={content.aboutUs.visionBody}
                      onChange={(e) => {
                        updateAboutUs({ visionBody: e.target.value });
                        triggerSaveNotification('Visión actualizada');
                      }}
                      className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-xs text-slate-900 dark:text-white leading-relaxed focus:outline-none focus:border-[#E6002B]"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <span className="text-xs font-mono uppercase text-slate-600 dark:text-neutral-400 font-bold block">
                    Pilares de Desarrollo Integral
                  </span>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {content.aboutUs.pillars.map((pillar, idx) => (
                      <div key={pillar.id} className="p-4 bg-white dark:bg-neutral-900/50 border border-slate-200 dark:border-neutral-800 rounded-xl space-y-2">
                        <input
                          type="text"
                          value={pillar.title}
                          onChange={(e) => {
                            const updated = content.aboutUs.pillars.map((p, i) =>
                              i === idx ? { ...p, title: e.target.value } : p
                            );
                            updateAboutUs({ pillars: updated });
                            triggerSaveNotification('Pilar actualizado');
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                        />
                        <textarea
                          rows={2}
                          value={pillar.description}
                          onChange={(e) => {
                            const updated = content.aboutUs.pillars.map((p, i) =>
                              i === idx ? { ...p, description: e.target.value } : p
                            );
                            updateAboutUs({ pillars: updated });
                            triggerSaveNotification('Descripción del pilar actualizada');
                          }}
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-lg px-3 py-1.5 text-xs text-slate-700 dark:text-neutral-300 focus:outline-none focus:border-[#E6002B] resize-none"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: EQUIPO & MARKETING (ACCESOS GOOGLE) */}
            {activeTab === 'team' && (
              <div className="space-y-6">
                <div className="border-b border-slate-200 dark:border-neutral-800 pb-4">
                  <h4 className="text-xl font-bold font-display text-slate-900 dark:text-white flex items-center gap-2">
                    <Shield className="w-5 h-5 text-[#E6002B]" />
                    <span>Equipo & Marketing · Accesos Autorizados</span>
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-neutral-400 mt-1">
                    Agrega los correos Google de tu equipo de marketing para que puedan iniciar sesión con su propia cuenta y editar la página en tiempo real.
                  </p>
                </div>

                {/* Propietario Principal */}
                <div className="p-4 bg-white dark:bg-neutral-900/70 border border-slate-200 dark:border-neutral-800 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">{ADMIN_EMAIL}</span>
                      <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded-md bg-red-50 dark:bg-[#E6002B]/20 text-[#ff4d6d] border border-[#E6002B]/40 font-bold">
                        Propietario Principal
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">
                      Control total del club y único autorizado para agregar o revocar cuentas del equipo.
                    </p>
                  </div>
                </div>

                {/* Formulario para agregar cuentas de marketing (solo Propietario) */}
                {isOwner ? (
                  <form
                    onSubmit={handleAddTeamMember}
                    className="p-5 bg-white dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-4"
                  >
                    <h5 className="text-xs font-mono uppercase text-[#E6002B] font-bold">
                      Autorizar nuevo correo de Marketing o Admin
                    </h5>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Nombre
                        </label>
                        <input
                          type="text"
                          value={newAdminName}
                          onChange={(e) => setNewAdminName(e.target.value)}
                          placeholder="Ej. Ana Pérez (Marketing)"
                          maxLength={100}
                          required
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Correo de Google
                        </label>
                        <input
                          type="email"
                          value={newAdminEmail}
                          onChange={(e) => setNewAdminEmail(e.target.value)}
                          placeholder="marketing@gmail.com"
                          maxLength={254}
                          required
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-mono uppercase text-slate-600 dark:text-neutral-400 block mb-1">
                          Rol
                        </label>
                        <select
                          value={newAdminRole}
                          onChange={(e) =>
                            setNewAdminRole(e.target.value === 'admin' ? 'admin' : 'marketing')
                          }
                          className="w-full bg-slate-50 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#E6002B]"
                        >
                          <option value="marketing">Marketing / Editor Web</option>
                          <option value="admin">Administrador</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-4 pt-1">
                      <p className="text-[11px] text-slate-600 dark:text-neutral-400">
                        Esa persona podrá entrar al botón Admin usando su propio correo Google sin compartir contraseñas.
                      </p>
                      <button
                        type="submit"
                        disabled={teamBusy}
                        className="px-5 py-2.5 bg-[#E6002B] hover:bg-[#c80025] disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Autorizar Correo</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="p-4 bg-white dark:bg-neutral-900/50 border border-slate-200 dark:border-neutral-800 rounded-xl text-xs text-slate-600 dark:text-neutral-400">
                    Solo el propietario principal ({ADMIN_EMAIL}) puede agregar o revocar cuentas del equipo.
                  </div>
                )}

                {/* Lista de miembros autorizados */}
                <div className="space-y-3">
                  <span className="text-xs font-mono uppercase text-slate-600 dark:text-neutral-400 font-bold block">
                    Miembros Autorizados ({teamAdmins.length})
                  </span>
                  {teamAdmins.length === 0 ? (
                    <div className="p-6 text-center bg-white dark:bg-neutral-900/40 border border-dashed border-slate-200 dark:border-neutral-800 rounded-2xl text-xs text-slate-600 dark:text-neutral-400">
                      Todavía no hay correos adicionales de marketing. Agrega el primero arriba cuando quieras dar acceso.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {teamAdmins.map((member) => (
                        <div
                          key={member.email}
                          className="p-4 bg-white dark:bg-neutral-900/60 border border-slate-200 dark:border-neutral-800 rounded-xl flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-slate-900 dark:text-white">{member.name}</span>
                              <span className="px-2 py-0.5 text-[10px] font-mono uppercase rounded-md bg-slate-100 dark:bg-neutral-800 text-slate-700 dark:text-neutral-300 border border-slate-300 dark:border-neutral-700">
                                {member.role === 'marketing' ? 'Marketing' : 'Admin'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-neutral-400 mt-0.5">{member.email}</p>
                          </div>
                          {isOwner && (
                            <button
                              type="button"
                              disabled={teamBusy}
                              onClick={() => handleRemoveTeamMember(member.email)}
                              className="px-3 py-1.5 bg-red-50 dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-900/80 border border-red-200 dark:border-red-800/70 text-red-700 dark:text-red-200 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-all"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Quitar acceso</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: ALERTAS PUSH & NOTIFICACIONES FCM */}
            {activeTab === 'alerts' && onPublishAlert && onDeleteAlert && (
              <AdminPushAlertsTab
                alerts={alerts}
                onPublishAlert={onPublishAlert}
                onDeleteAlert={onDeleteAlert}
                onNotify={triggerSaveNotification}
              />
            )}
        </main>
      </div>

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          onClick={() => setConfirmDelete(null)}
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#0E0E12] border border-slate-300 dark:border-neutral-700 rounded-2xl p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95"
          >
            <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white">
              Confirmar Eliminación
            </h4>
            <p className="text-xs text-slate-700 dark:text-neutral-300 leading-relaxed">
              ¿Seguro que deseas eliminar {confirmDelete.label}? Esta acción se sincronizará con Firestore inmediatamente.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2.5 bg-white dark:bg-neutral-900 hover:bg-slate-100 dark:hover:bg-neutral-800 border border-slate-300 dark:border-neutral-700 text-slate-700 dark:text-neutral-300 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = confirmDelete.onConfirm;
                  setConfirmDelete(null);
                  action();
                }}
                className="flex-1 py-2.5 bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-bold rounded-xl cursor-pointer shadow-md"
              >
                Sí, Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
