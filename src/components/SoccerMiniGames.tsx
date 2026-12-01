import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import confetti from 'canvas-confetti';
import {
  Trophy,
  RotateCcw,
  Target,
  Flame,
  Award,
  Play,
  Gamepad2,
  Crown,
  Check,
  X,
  Trash2,
} from 'lucide-react';
import {
  playUiClick,
  playGoalCheer,
  playKickSound,
  playSaveSound,
  playArcadeCoinSound,
  playArcadeTickSound,
  playArcadeGameOverSound,
} from '../utils/soundEffects';
import { db, sanitizeId, OperationType, handleFirestoreError } from '../firebase';
import { useAuth } from '../utils/AuthContext';

type MiniGameMode = 'penalties' | 'juggle';
type ArcadeEndStep = 'none' | 'enter_name' | 'continue_prompt';

interface ArcadeRecord {
  id: string;
  name: string;
  score: number;
  streak?: number;
  dateLabel: string;
  createdAtMs?: number;
  isHouse?: boolean;
}

const PENALTY_BEST_STREAK_KEY = 'mc_penalty_best_streak';
const PENALTY_BEST_ROUND_KEY = 'mc_penalty_best_round';
const JUGGLE_BEST_KEY = 'mc_juggle_best';
const PENALTY_RECORDS_KEY = 'mc_arcade_records_penalties_v1';
const JUGGLE_RECORDS_KEY = 'mc_arcade_records_juggle_v1';
const PLAYER_NAME_KEY = 'mc_arcade_player_name_v1';

const MAX_LEADERBOARD_ENTRIES = 40;
const COLLAPSED_LEADERBOARD_COUNT = 8;

const DEFAULT_PENALTY_RECORDS: ArcadeRecord[] = [
  { id: 'house-p-1', name: 'MARTÍN C.', score: 5, streak: 5, dateLabel: 'Club MC', isHouse: true },
  { id: 'house-p-2', name: 'LUCAS 10', score: 4, streak: 4, dateLabel: 'Club MC', isHouse: true },
  { id: 'house-p-3', name: 'MATEO 9', score: 3, streak: 2, dateLabel: 'Club MC', isHouse: true },
];

const DEFAULT_JUGGLE_RECORDS: ArcadeRecord[] = [
  { id: 'house-j-1', name: 'LUCAS 10', score: 15, dateLabel: 'Club MC', isHouse: true },
  { id: 'house-j-2', name: 'MARTÍN C.', score: 10, dateLabel: 'Club MC', isHouse: true },
  { id: 'house-j-3', name: 'TOMÁS 1', score: 6, dateLabel: 'Club MC', isHouse: true },
];

const CANVAS_W = 460;
const CANVAS_H = 340;

// Goal geometry inside CANVAS_W x CANVAS_H
const GOAL = {
  left: 72,
  right: 388,
  top: 52,
  bottom: 204,
  width: 316,
  height: 152,
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
  color: string;
}

const readStoredNumber = (key: string): number => {
  try {
    const val = Number(localStorage.getItem(key));
    return Number.isFinite(val) && val > 0 ? Math.floor(val) : 0;
  } catch {
    return 0;
  }
};

const writeStoredNumber = (key: string, value: number) => {
  try {
    localStorage.setItem(key, String(Math.floor(value)));
  } catch {
    // Ignore storage errors
  }
};

const sortRecords = (mode: MiniGameMode, list: ArcadeRecord[]): ArcadeRecord[] => {
  return [...list]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (mode === 'penalties') {
        const streakDiff = (b.streak || 0) - (a.streak || 0);
        if (streakDiff !== 0) return streakDiff;
      }
      if (a.isHouse && !b.isHouse) return 1;
      if (!a.isHouse && b.isHouse) return -1;
      return (b.createdAtMs || 0) - (a.createdAtMs || 0);
    })
    .slice(0, MAX_LEADERBOARD_ENTRIES);
};

const readStoredRecords = (key: string, fallback: ArcadeRecord[], mode: MiniGameMode): ArcadeRecord[] => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return sortRecords(mode, fallback);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return sortRecords(mode, fallback);
    const clean: ArcadeRecord[] = parsed
      .filter(
        (item): item is ArcadeRecord =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          typeof item.score === 'number' &&
          Number.isFinite(item.score)
      )
      .map((item) => ({
        id: item.id,
        name: item.name.slice(0, 14),
        score: Math.max(0, Math.floor(item.score)),
        streak: typeof item.streak === 'number' ? Math.max(0, Math.floor(item.streak)) : undefined,
        dateLabel: typeof item.dateLabel === 'string' ? item.dateLabel : 'Hoy',
        isHouse: Boolean(item.isHouse),
      }));
    return clean.length > 0 ? sortRecords(mode, clean) : sortRecords(mode, fallback);
  } catch {
    return sortRecords(mode, fallback);
  }
};

const writeStoredRecords = (key: string, list: ArcadeRecord[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
};

const readStoredPlayerName = (): string => {
  try {
    return (localStorage.getItem(PLAYER_NAME_KEY) || '').slice(0, 14);
  } catch {
    return '';
  }
};

const writeStoredPlayerName = (name: string) => {
  try {
    localStorage.setItem(PLAYER_NAME_KEY, name.slice(0, 14));
  } catch {
    // Ignore storage errors
  }
};

const formatTodayShort = (): string => {
  try {
    return new Intl.DateTimeFormat('es-BO', { day: '2-digit', month: 'short' }).format(new Date());
  } catch {
    return 'Hoy';
  }
};

// Shared helper: draw a detailed rotating soccer ball on 2D canvas
function drawSoccerBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rotation: number,
  glowIntensity = 0
) {
  ctx.save();
  ctx.translate(x, y);

  if (glowIntensity > 0) {
    ctx.shadowColor = 'rgba(230, 0, 43, 0.85)';
    ctx.shadowBlur = 18 * glowIntensity;
  }

  // Base spherical gradient
  const grad = ctx.createRadialGradient(
    -radius * 0.32,
    -radius * 0.32,
    radius * 0.1,
    0,
    0,
    radius
  );
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.68, '#EAECEF');
  grad.addColorStop(1, '#AEB4BE');

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip panels inside circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(rotation);

  const drawPentagon = (cx: number, cy: number, r: number, fill: string) => {
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };

  drawPentagon(0, 0, radius * 0.36, '#141418');

  ctx.strokeStyle = 'rgba(20, 20, 24, 0.45)';
  ctx.lineWidth = Math.max(1, radius * 0.06);
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
    const ox = Math.cos(a) * radius * 0.88;
    const oy = Math.sin(a) * radius * 0.88;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.32, Math.sin(a) * radius * 0.32);
    ctx.lineTo(ox, oy);
    ctx.stroke();
    drawPentagon(ox, oy, radius * 0.32, i % 2 === 0 ? '#E6002B' : '#18181D');
  }

  ctx.restore();

  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(-radius * 0.28, -radius * 0.32, radius * 0.26, radius * 0.14, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fill();

  ctx.restore();
}

export const SoccerMiniGames: React.FC = () => {
  const { isAdmin } = useAuth();
  const [gameMode, setGameMode] = useState<MiniGameMode>('penalties');
  const [cloudRankingStatus, setCloudRankingStatus] = useState<'connecting' | 'synced' | 'local'>('connecting');
  const [showFullTop40, setShowFullTop40] = useState(false);

  // Persistent Personal Records & Named Arcade Leaderboards (Synced to Firebase Top 40)
  const [penaltyBestStreak, setPenaltyBestStreak] = useState<number>(() =>
    readStoredNumber(PENALTY_BEST_STREAK_KEY)
  );
  const [penaltyBestRound, setPenaltyBestRound] = useState<number>(() =>
    readStoredNumber(PENALTY_BEST_ROUND_KEY)
  );
  const [juggleBest, setJuggleBest] = useState<number>(() => readStoredNumber(JUGGLE_BEST_KEY));

  const [penaltyRecords, setPenaltyRecords] = useState<ArcadeRecord[]>(() =>
    readStoredRecords(PENALTY_RECORDS_KEY, DEFAULT_PENALTY_RECORDS, 'penalties')
  );
  const [juggleRecords, setJuggleRecords] = useState<ArcadeRecord[]>(() =>
    readStoredRecords(JUGGLE_RECORDS_KEY, DEFAULT_JUGGLE_RECORDS, 'juggle')
  );

  // Real-time Firestore listener for Global Arcade Hall of Fame (auto-prunes #41+ when admin is signed in)
  useEffect(() => {
    const colRef = collection(db, 'arcade_records');
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        setCloudRankingStatus('synced');
        const remotePenalties: ArcadeRecord[] = [];
        const remoteJuggle: ArcadeRecord[] = [];

        snapshot.docs.forEach((d) => {
          const data = d.data();
          const rec: ArcadeRecord = {
            id: d.id,
            name: String(data.name || 'JUGADOR MC').slice(0, 14),
            score: Math.max(0, Math.floor(Number(data.score) || 0)),
            streak: typeof data.streak === 'number' ? Math.max(0, Math.floor(data.streak)) : 0,
            dateLabel: String(data.dateLabel || 'Club MC').slice(0, 24),
            createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : 0,
            isHouse: false,
          };
          if (data.game === 'penalties') remotePenalties.push(rec);
          else if (data.game === 'juggle') remoteJuggle.push(rec);
        });

        const sortRaw = (mode: MiniGameMode, list: ArcadeRecord[]) =>
          [...list].sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (mode === 'penalties') {
              const streakDiff = (b.streak || 0) - (a.streak || 0);
              if (streakDiff !== 0) return streakDiff;
            }
            return (b.createdAtMs || 0) - (a.createdAtMs || 0);
          });

        const sortedP = sortRaw('penalties', remotePenalties);
        const sortedJ = sortRaw('juggle', remoteJuggle);

        // Auto-prune overflow beyond Top 40 per game when an admin session is active
        if (isAdmin) {
          const overflowIds = [
            ...sortedP.slice(MAX_LEADERBOARD_ENTRIES).map((r) => r.id),
            ...sortedJ.slice(MAX_LEADERBOARD_ENTRIES).map((r) => r.id),
          ];
          if (overflowIds.length > 0) {
            const batch = writeBatch(db);
            overflowIds.forEach((id) => batch.delete(doc(db, 'arcade_records', id)));
            void batch.commit().catch(() => {
              // Ignore background prune errors silently
            });
          }
        }

        const nextPenalties =
          sortedP.length > 0
            ? sortedP.slice(0, MAX_LEADERBOARD_ENTRIES)
            : sortRecords('penalties', DEFAULT_PENALTY_RECORDS);
        const nextJuggle =
          sortedJ.length > 0
            ? sortedJ.slice(0, MAX_LEADERBOARD_ENTRIES)
            : sortRecords('juggle', DEFAULT_JUGGLE_RECORDS);

        setPenaltyRecords(nextPenalties);
        setJuggleRecords(nextJuggle);
        writeStoredRecords(PENALTY_RECORDS_KEY, nextPenalties);
        writeStoredRecords(JUGGLE_RECORDS_KEY, nextJuggle);
      },
      (error) => {
        setCloudRankingStatus('local');
        const code = (error as { code?: string })?.code || '';
        if (code !== 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, 'arcade_records', false);
        }
      }
    );

    return () => unsubscribe();
  }, [isAdmin]);

  // Classic Arcade End-of-Game Flow ("Ingresa tu Nombre" -> "¿Jugar de nuevo? 9..0")
  const [arcadeEndStep, setArcadeEndStep] = useState<ArcadeEndStep>('none');
  const [playerNameInput, setPlayerNameInput] = useState<string>(() => readStoredPlayerName());
  const [continueCountdown, setContinueCountdown] = useState<number>(9);
  const [lastSavedRecordId, setLastSavedRecordId] = useState<string | null>(null);
  const [lastSavedRank, setLastSavedRank] = useState<number | null>(null);
  const [finishedRun, setFinishedRun] = useState<{
    mode: MiniGameMode;
    score: number;
    streak?: number;
  } | null>(null);

  // Penalty Shootout UI State
  const [shotsHistory, setShotsHistory] = useState<Array<'goal' | 'miss' | null>>([
    null,
    null,
    null,
    null,
    null,
  ]);
  const [penaltyScore, setPenaltyScore] = useState(0);
  const [penaltyStreak, setPenaltyStreak] = useState(0);
  const [roundComplete, setRoundComplete] = useState(false);
  const [penaltyBanner, setPenaltyBanner] = useState<{
    text: string;
    subtext?: string;
    tone: 'goal' | 'save' | 'record';
  } | null>(null);
  const [isShooting, setIsShooting] = useState(false);

  // Juggle UI State
  const [juggleScore, setJuggleScore] = useState(0);
  const [juggleState, setJuggleState] = useState<'ready' | 'playing' | 'gameover'>('ready');
  const [newJuggleRecord, setNewJuggleRecord] = useState(false);
  const [juggleComboLabel, setJuggleComboLabel] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shotTimeoutRef = useRef<number | null>(null);
  const maxRoundStreakRef = useRef<number>(0);

  // Penalty mutable animation state
  const penaltyRef = useRef({
    aimX: CANVAS_W / 2,
    aimY: 112,
    phase: 'aim' as 'aim' | 'flying' | 'result',
    shotProgress: 0,
    startX: CANVAS_W / 2,
    startY: 294,
    targetX: CANVAS_W / 2,
    targetY: 112,
    ballX: CANVAS_W / 2,
    ballY: 294,
    ballR: 22,
    ballRot: 0,
    trail: [] as Array<{ x: number; y: number; r: number }>,
    keeperX: CANVAS_W / 2,
    keeperY: 162,
    keeperTargetX: CANVAS_W / 2,
    keeperTargetY: 162,
    keeperDiveDir: 0,
    keeperDiveProgress: 0,
    outcome: null as 'goal' | 'save' | null,
    netRipple: 0,
    netHitX: CANVAS_W / 2,
    netHitY: 112,
    particles: [] as Particle[],
    deflectVx: 0,
    deflectVy: 0,
  });

  // Refs for latest React states inside callbacks
  const penaltyStreakRef = useRef(penaltyStreak);
  penaltyStreakRef.current = penaltyStreak;
  const penaltyBestStreakRef = useRef(penaltyBestStreak);
  penaltyBestStreakRef.current = penaltyBestStreak;
  const penaltyBestRoundRef = useRef(penaltyBestRound);
  penaltyBestRoundRef.current = penaltyBestRound;
  const shotsHistoryRef = useRef(shotsHistory);
  shotsHistoryRef.current = shotsHistory;
  const penaltyScoreRef = useRef(penaltyScore);
  penaltyScoreRef.current = penaltyScore;
  const roundCompleteRef = useRef(roundComplete);
  roundCompleteRef.current = roundComplete;
  const arcadeEndStepRef = useRef(arcadeEndStep);
  arcadeEndStepRef.current = arcadeEndStep;

  // Juggle mutable physics state
  const juggleRef = useRef({
    status: 'ready' as 'ready' | 'playing' | 'gameover',
    x: CANVAS_W / 2,
    y: 165,
    vx: 0,
    vy: 0,
    rot: 0,
    vrot: 0.02,
    radius: 30,
    score: 0,
    best: readStoredNumber(JUGGLE_BEST_KEY),
    beatenBestThisRun: false,
    particles: [] as Particle[],
    ripples: [] as Ripple[],
    glow: 0,
    floatTime: 0,
  });

  const clearPendingShotTimeout = useCallback(() => {
    if (shotTimeoutRef.current !== null) {
      window.clearTimeout(shotTimeoutRef.current);
      shotTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearPendingShotTimeout();
  }, [clearPendingShotTimeout]);

  // Arcade "CONTINUE? 9..8..7..0" Countdown Timer
  useEffect(() => {
    if (arcadeEndStep !== 'continue_prompt') return;
    if (continueCountdown <= 0) return;

    const timer = window.setTimeout(() => {
      playArcadeTickSound();
      setContinueCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [arcadeEndStep, continueCountdown]);

  const fireGoalConfetti = useCallback(() => {
    try {
      confetti({
        particleCount: 45,
        spread: 60,
        origin: { y: 0.65 },
        colors: ['#E6002B', '#FFFFFF', '#F59E0B'],
      });
    } catch {
      // Confetti fallback
    }
  }, []);

  const resetPenaltyRound = useCallback(
    (playCoin = false) => {
      clearPendingShotTimeout();
      if (playCoin) playArcadeCoinSound();
      else playUiClick();

      setShotsHistory([null, null, null, null, null]);
      setPenaltyScore(0);
      setRoundComplete(false);
      setPenaltyBanner(null);
      setIsShooting(false);
      setArcadeEndStep('none');
      setFinishedRun(null);
      setLastSavedRank(null);
      maxRoundStreakRef.current = 0;

      const p = penaltyRef.current;
      p.phase = 'aim';
      p.shotProgress = 0;
      p.ballX = CANVAS_W / 2;
      p.ballY = 294;
      p.ballR = 22;
      p.trail = [];
      p.keeperX = CANVAS_W / 2;
      p.keeperY = 162;
      p.keeperDiveDir = 0;
      p.keeperDiveProgress = 0;
      p.outcome = null;
      p.netRipple = 0;
    },
    [clearPendingShotTimeout]
  );

  const shootPenaltyAt = useCallback(
    (rawX: number, rawY: number) => {
      const p = penaltyRef.current;
      if (p.phase !== 'aim' || roundComplete || arcadeEndStep !== 'none') return;

      const targetX = Math.max(GOAL.left + 16, Math.min(GOAL.right - 16, rawX));
      const targetY = Math.max(GOAL.top + 16, Math.min(GOAL.bottom - 16, rawY));

      playKickSound();
      setIsShooting(true);
      setPenaltyBanner(null);

      p.phase = 'flying';
      p.shotProgress = 0;
      p.startX = CANVAS_W / 2;
      p.startY = 294;
      p.targetX = targetX;
      p.targetY = targetY;
      p.trail = [];

      // Goalkeeper AI (~32% save chance)
      const zones = [GOAL.left + 50, CANVAS_W / 2, GOAL.right - 50];
      const smartGuess = Math.random() < 0.34;
      let chosenX: number;
      if (smartGuess) {
        chosenX = targetX + (Math.random() - 0.5) * 34;
      } else {
        chosenX = zones[Math.floor(Math.random() * zones.length)] + (Math.random() - 0.5) * 40;
      }
      chosenX = Math.max(GOAL.left + 32, Math.min(GOAL.right - 32, chosenX));

      const chosenY = Math.max(
        GOAL.top + 38,
        Math.min(GOAL.bottom - 26, targetY + (Math.random() - 0.5) * 46)
      );
      p.keeperTargetX = chosenX;
      p.keeperTargetY = chosenY;
      p.keeperDiveDir = chosenX < CANVAS_W / 2 - 20 ? -1 : chosenX > CANVAS_W / 2 + 20 ? 1 : 0;
      p.keeperDiveProgress = 0;

      const dist = Math.hypot(chosenX - targetX, (chosenY - targetY) * 1.15);
      const isSaved = dist < 44;
      p.outcome = isSaved ? 'save' : 'goal';
      p.deflectVx = (targetX < CANVAS_W / 2 ? -1 : 1) * (3 + Math.random() * 2.5);
      p.deflectVy = -2.5 - Math.random() * 2;
    },
    [roundComplete, arcadeEndStep]
  );

  const resetJuggleGame = useCallback((autoStart = false, playCoin = false) => {
    if (playCoin) playArcadeCoinSound();

    const j = juggleRef.current;
    j.x = CANVAS_W / 2;
    j.y = 155;
    j.vx = autoStart ? (Math.random() - 0.5) * 90 : 0;
    j.vy = autoStart ? -390 : 0;
    j.rot = 0;
    j.vrot = autoStart ? 0.14 : 0.02;
    j.score = autoStart ? 1 : 0;
    j.beatenBestThisRun = false;
    j.particles = [];
    j.ripples = [];
    j.glow = autoStart ? 1 : 0;
    j.status = autoStart ? 'playing' : 'ready';

    setJuggleScore(autoStart ? 1 : 0);
    setJuggleState(autoStart ? 'playing' : 'ready');
    setNewJuggleRecord(false);
    setJuggleComboLabel(null);
    setArcadeEndStep('none');
    setFinishedRun(null);
    setLastSavedRank(null);

    if (autoStart) {
      playKickSound();
      if (1 > j.best) {
        j.best = 1;
        j.beatenBestThisRun = true;
        setJuggleBest(1);
        setNewJuggleRecord(true);
        writeStoredNumber(JUGGLE_BEST_KEY, 1);
      }
    }
  }, []);

  const handleSwitchMode = (mode: MiniGameMode) => {
    if (mode === gameMode) return;
    clearPendingShotTimeout();
    playUiClick();
    setGameMode(mode);
    setArcadeEndStep('none');
    setFinishedRun(null);
    setLastSavedRank(null);

    if (mode === 'juggle') {
      resetJuggleGame(false);
    } else {
      setShotsHistory([null, null, null, null, null]);
      setPenaltyScore(0);
      setRoundComplete(false);
      setPenaltyBanner(null);
      setIsShooting(false);
      maxRoundStreakRef.current = 0;

      const p = penaltyRef.current;
      p.phase = 'aim';
      p.ballX = CANVAS_W / 2;
      p.ballY = 294;
      p.ballR = 22;
      p.trail = [];
      p.keeperX = CANVAS_W / 2;
      p.keeperY = 162;
      p.keeperDiveDir = 0;
      p.keeperDiveProgress = 0;
      p.outcome = null;
    }
  };

  const handleSaveRecord = (e: React.FormEvent) => {
    e.preventDefault();
    if (!finishedRun) return;

    const cleanName = playerNameInput.trim().toUpperCase().slice(0, 14) || 'JUGADOR MC';
    writeStoredPlayerName(cleanName);
    setPlayerNameInput(cleanName);

    const nowMs = Date.now();
    const safeId = sanitizeId(
      `rec-${finishedRun.mode}-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      'rec'
    );
    const boundedScore =
      finishedRun.mode === 'penalties'
        ? Math.max(1, Math.min(5, Math.floor(finishedRun.score)))
        : Math.max(1, Math.min(999, Math.floor(finishedRun.score)));
    const boundedStreak =
      finishedRun.mode === 'penalties'
        ? Math.max(0, Math.min(999, Math.floor(finishedRun.streak || 0)))
        : 0;
    const dateLabel = formatTodayShort().slice(0, 24) || 'Hoy';

    const newRecord: ArcadeRecord = {
      id: safeId,
      name: cleanName,
      score: boundedScore,
      streak: boundedStreak,
      dateLabel,
      createdAtMs: nowMs,
      isHouse: false,
    };

    const currentList = finishedRun.mode === 'penalties' ? penaltyRecords : juggleRecords;
    const realCloudList = currentList.filter((r) => !r.isHouse);
    const updated = sortRecords(finishedRun.mode, [...realCloudList, newRecord]);
    const rankIdx = updated.findIndex((r) => r.id === safeId);
    const qualifiedForTop40 = rankIdx !== -1;

    if (finishedRun.mode === 'penalties') {
      const nextDisplay = updated.length > 0 ? updated : sortRecords('penalties', [...currentList, newRecord]);
      setPenaltyRecords(nextDisplay);
      writeStoredRecords(PENALTY_RECORDS_KEY, nextDisplay);
    } else {
      const nextDisplay = updated.length > 0 ? updated : sortRecords('juggle', [...currentList, newRecord]);
      setJuggleRecords(nextDisplay);
      writeStoredRecords(JUGGLE_RECORDS_KEY, nextDisplay);
    }

    setLastSavedRecordId(qualifiedForTop40 ? safeId : null);
    setLastSavedRank(qualifiedForTop40 ? rankIdx + 1 : null);
    if (qualifiedForTop40 && rankIdx < 3) fireGoalConfetti();

    // Persist to Firebase Firestore only if it enters the Top 40 (prevents DB bloat)
    if (qualifiedForTop40) {
      void setDoc(doc(db, 'arcade_records', safeId), {
        id: safeId,
        game: finishedRun.mode,
        name: cleanName,
        score: boundedScore,
        streak: boundedStreak,
        dateLabel,
        createdAtMs: nowMs,
        createdAt: serverTimestamp(),
      }).catch((err) => {
        const code = (err as { code?: string })?.code || '';
        if (code === 'permission-denied') {
          setCloudRankingStatus('local');
        } else {
          handleFirestoreError(err, OperationType.CREATE, `arcade_records/${safeId}`, false);
        }
      });
    }

    playArcadeCoinSound();
    setContinueCountdown(9);
    setArcadeEndStep('continue_prompt');
  };

  const handleAdminDeleteRecord = async (recordId: string) => {
    if (!isAdmin) return;
    playUiClick();
    try {
      await deleteDoc(doc(db, 'arcade_records', recordId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `arcade_records/${recordId}`, false);
    }
  };

  const handleSkipSave = () => {
    playUiClick();
    setLastSavedRank(null);
    setContinueCountdown(9);
    setArcadeEndStep('continue_prompt');
  };

  const handleArcadeContinueYes = () => {
    if (gameMode === 'penalties') {
      resetPenaltyRound(true);
    } else {
      resetJuggleGame(true, true);
    }
  };

  const handleArcadeContinueNo = () => {
    playUiClick();
    if (gameMode === 'penalties') {
      resetPenaltyRound(false);
    } else {
      resetJuggleGame(false, false);
    }
  };

  // Main Canvas Animation Loop (60fps)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;

    let rafId = 0;
    let lastTime = performance.now();

    const finishPenaltyShot = () => {
      const p = penaltyRef.current;
      const isGoal = p.outcome === 'goal';

      const currentHistory = [...shotsHistoryRef.current];
      const nextSlot = currentHistory.findIndex((s) => s === null);
      if (nextSlot !== -1) {
        currentHistory[nextSlot] = isGoal ? 'goal' : 'miss';
        setShotsHistory(currentHistory);
      }

      let finalRoundScore = penaltyScoreRef.current;

      if (isGoal) {
        playGoalCheer();
        const nextScore = penaltyScoreRef.current + 1;
        const nextStreak = penaltyStreakRef.current + 1;
        finalRoundScore = nextScore;
        maxRoundStreakRef.current = Math.max(maxRoundStreakRef.current, nextStreak);
        setPenaltyScore(nextScore);
        setPenaltyStreak(nextStreak);

        let brokeStreak = false;
        if (nextStreak > penaltyBestStreakRef.current) {
          brokeStreak = true;
          setPenaltyBestStreak(nextStreak);
          writeStoredNumber(PENALTY_BEST_STREAK_KEY, nextStreak);
        }
        if (nextScore > penaltyBestRoundRef.current) {
          setPenaltyBestRound(nextScore);
          writeStoredNumber(PENALTY_BEST_ROUND_KEY, nextScore);
        }

        p.netRipple = 1;
        p.netHitX = p.targetX;
        p.netHitY = p.targetY;

        for (let i = 0; i < 24; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.5 + Math.random() * 4.5;
          p.particles.push({
            x: p.targetX,
            y: p.targetY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 1.2,
            life: 1,
            maxLife: 1,
            color: i % 3 === 0 ? '#FFFFFF' : i % 3 === 1 ? '#E6002B' : '#FACC15',
            size: 2.5 + Math.random() * 3,
          });
        }

        setPenaltyBanner({
          text: brokeStreak && nextStreak >= 2 ? '¡GOLAZO + RÉCORD!' : '¡GOLAZO MC!',
          subtext:
            nextStreak >= 2 ? `Racha de ${nextStreak} goles seguidos` : 'Imposible para el arquero',
          tone: brokeStreak && nextStreak >= 2 ? 'record' : 'goal',
        });
        fireGoalConfetti();
      } else {
        playSaveSound();
        setPenaltyStreak(0);
        for (let i = 0; i < 14; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = 1.2 + Math.random() * 3;
          p.particles.push({
            x: p.targetX,
            y: p.targetY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1,
            maxLife: 1,
            color: i % 2 === 0 ? '#FFFFFF' : '#94A3B8',
            size: 2 + Math.random() * 2.5,
          });
        }
        setPenaltyBanner({
          text: '¡ATAJADÓN!',
          subtext: 'El arquero adivinó el palo',
          tone: 'save',
        });
      }

      const isLastShot = nextSlot === 4 || currentHistory.every((s) => s !== null);
      const runStreak = maxRoundStreakRef.current;

      clearPendingShotTimeout();
      shotTimeoutRef.current = window.setTimeout(() => {
        if (isLastShot) {
          setRoundComplete(true);
          setIsShooting(false);
          setFinishedRun({ mode: 'penalties', score: finalRoundScore, streak: runStreak });
          playArcadeGameOverSound();
          if (finalRoundScore > 0) {
            setArcadeEndStep('enter_name');
          } else {
            setContinueCountdown(9);
            setArcadeEndStep('continue_prompt');
          }
        } else {
          p.phase = 'aim';
          p.shotProgress = 0;
          p.ballX = CANVAS_W / 2;
          p.ballY = 294;
          p.ballR = 22;
          p.trail = [];
          p.keeperX = CANVAS_W / 2;
          p.keeperY = 162;
          p.keeperDiveDir = 0;
          p.keeperDiveProgress = 0;
          p.outcome = null;
          setIsShooting(false);
        }
      }, 1000);
    };

    const drawNightStadiumBackdrop = (time: number, isPenalty: boolean) => {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, isPenalty ? 204 : 265);
      skyGrad.addColorStop(0, '#07080D');
      skyGrad.addColorStop(0.55, '#13070D');
      skyGrad.addColorStop(1, '#1A0B12');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      const drawFloodlight = (lx: number) => {
        const beam = ctx.createRadialGradient(lx, 12, 4, lx, 12, 170);
        beam.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
        beam.addColorStop(0.35, 'rgba(230, 0, 43, 0.14)');
        beam.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = beam;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      };
      drawFloodlight(58);
      drawFloodlight(CANVAS_W - 58);

      for (let i = 0; i < 18; i++) {
        const bx = ((i * 29 + 14) % (CANVAS_W - 20)) + 10;
        const by = 22 + (i % 4) * 14;
        const pulse = 0.18 + 0.16 * Math.sin(time * 0.003 + i * 1.3);
        ctx.fillStyle =
          i % 3 === 0 ? `rgba(230, 0, 43, ${pulse})` : `rgba(255, 255, 255, ${pulse * 0.7})`;
        ctx.beginPath();
        ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      const horizonY = isPenalty ? GOAL.bottom : 272;
      const grassGrad = ctx.createLinearGradient(0, horizonY, 0, CANVAS_H);
      grassGrad.addColorStop(0, '#0F4D2A');
      grassGrad.addColorStop(0.45, '#136336');
      grassGrad.addColorStop(1, '#0C3B21');
      ctx.fillStyle = grassGrad;
      ctx.fillRect(0, horizonY, CANVAS_W, CANVAS_H - horizonY);

      ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
      for (let i = 0; i < 6; i += 2) {
        const y0 = horizonY + i * ((CANVAS_H - horizonY) / 6);
        const h = (CANVAS_H - horizonY) / 6;
        ctx.fillRect(0, y0, CANVAS_W, h);
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(CANVAS_W, horizonY);
      ctx.stroke();

      if (isPenalty) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(42, horizonY);
        ctx.lineTo(10, CANVAS_H);
        ctx.moveTo(CANVAS_W - 42, horizonY);
        ctx.lineTo(CANVAS_W - 10, CANVAS_H);
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.beginPath();
        ctx.ellipse(CANVAS_W / 2, 298, 8, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawPenaltyScene = (dt: number, now: number) => {
      const p = penaltyRef.current;
      drawNightStadiumBackdrop(now, true);

      ctx.save();
      ctx.fillStyle = 'rgba(5, 8, 12, 0.55)';
      ctx.fillRect(GOAL.left, GOAL.top, GOAL.width, GOAL.height);

      if (p.netRipple > 0) {
        p.netRipple = Math.max(0, p.netRipple - dt * 1.4);
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.19)';
      ctx.lineWidth = 1;
      const cols = 18;
      const rows = 9;
      for (let c = 1; c < cols; c++) {
        const gx = GOAL.left + (GOAL.width / cols) * c;
        ctx.beginPath();
        for (let r = 0; r <= rows; r++) {
          const gy = GOAL.top + (GOAL.height / rows) * r;
          let offsetX = 0;
          if (p.netRipple > 0) {
            const d = Math.hypot(gx - p.netHitX, gy - p.netHitY);
            offsetX =
              Math.sin(now * 0.04 - d * 0.08) * p.netRipple * Math.max(0, 1 - d / 160) * 10;
          }
          if (r === 0) ctx.moveTo(gx + offsetX, gy);
          else ctx.lineTo(gx + offsetX, gy);
        }
        ctx.stroke();
      }
      for (let r = 1; r < rows; r++) {
        const gy = GOAL.top + (GOAL.height / rows) * r;
        ctx.beginPath();
        for (let c = 0; c <= cols; c++) {
          const gx = GOAL.left + (GOAL.width / cols) * c;
          let offsetY = 0;
          if (p.netRipple > 0) {
            const d = Math.hypot(gx - p.netHitX, gy - p.netHitY);
            offsetY =
              Math.cos(now * 0.04 - d * 0.08) * p.netRipple * Math.max(0, 1 - d / 160) * 7;
          }
          if (c === 0) ctx.moveTo(gx, gy + offsetY);
          else ctx.lineTo(gx, gy + offsetY);
        }
        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(230, 0, 43, 0.14)';
      ctx.fillRect(GOAL.left, GOAL.top, GOAL.width, 16);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CLUB MC · MARTÍN CAREAGA · CUMPLIENDO SUEÑOS', CANVAS_W / 2, GOAL.top + 11);

      if (p.phase === 'flying') {
        p.shotProgress = Math.min(1, p.shotProgress + dt * 2.15);
        const t = p.shotProgress;
        const ease = 1 - Math.pow(1 - t, 2.2);

        const arc = Math.sin(t * Math.PI) * 44;
        p.ballX = p.startX + (p.targetX - p.startX) * ease;
        p.ballY = p.startY + (p.targetY - p.startY) * ease - arc;
        p.ballR = 22 - 10.5 * ease;
        p.ballRot += dt * 15;

        p.trail.push({ x: p.ballX, y: p.ballY, r: p.ballR });
        if (p.trail.length > 10) p.trail.shift();

        p.keeperDiveProgress = Math.min(1, p.keeperDiveProgress + dt * 2.5);
        const kEase = 1 - Math.pow(1 - p.keeperDiveProgress, 3);
        p.keeperX = CANVAS_W / 2 + (p.keeperTargetX - CANVAS_W / 2) * kEase;
        p.keeperY = 162 + (p.keeperTargetY - 162) * kEase;

        if (p.shotProgress >= 1) {
          p.phase = 'result';
          finishPenaltyShot();
        }
      } else if (p.phase === 'result') {
        if (p.outcome === 'save') {
          p.ballX += p.deflectVx;
          p.ballY += p.deflectVy;
          p.deflectVy += 0.25;
          p.ballRot += dt * 10;
        } else {
          p.ballY = Math.min(GOAL.bottom - 12, p.ballY + dt * 65);
        }
      } else {
        p.keeperX = CANVAS_W / 2 + Math.sin(now * 0.004) * 14;
        p.keeperY = 164 + Math.abs(Math.cos(now * 0.008)) * 3;
      }

      // Draw Goalkeeper
      ctx.save();
      ctx.translate(p.keeperX, p.keeperY);
      const diveAngle = p.keeperDiveDir * p.keeperDiveProgress * 0.92;
      ctx.rotate(diveAngle);

      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 36, 22, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, 14);
      ctx.lineTo(-10, 34);
      ctx.moveTo(7, 14);
      ctx.lineTo(10, 34);
      ctx.stroke();

      ctx.fillStyle = '#0EA5E9';
      ctx.beginPath();
      ctx.roundRect(-14, -14, 28, 30, 7);
      ctx.fill();
      ctx.fillStyle = '#E6002B';
      ctx.fillRect(-14, -2, 28, 5);

      const reach = 26 + p.keeperDiveProgress * 12;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(-13, -8);
      ctx.lineTo(-reach, -16 - p.keeperDiveProgress * 6);
      ctx.moveTo(13, -8);
      ctx.lineTo(reach, -16 - p.keeperDiveProgress * 6);
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#E6002B';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(-reach, -16 - p.keeperDiveProgress * 6, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(reach, -16 - p.keeperDiveProgress * 6, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F3C9A8';
      ctx.beginPath();
      ctx.arc(0, -24, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1F2937';
      ctx.beginPath();
      ctx.arc(0, -27, 9.5, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Goalposts & Crossbar
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 6.5;
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(GOAL.left, GOAL.bottom);
      ctx.lineTo(GOAL.left, GOAL.top);
      ctx.lineTo(GOAL.right, GOAL.top);
      ctx.lineTo(GOAL.right, GOAL.bottom);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Aim Reticle
      if (p.phase === 'aim' && !roundCompleteRef.current && arcadeEndStepRef.current === 'none') {
        const pulse = 1 + Math.sin(now * 0.008) * 0.14;
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.strokeStyle = 'rgba(230, 0, 43, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(CANVAS_W / 2, 294);
        ctx.lineTo(p.aimX, p.aimY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();

        ctx.save();
        ctx.translate(p.aimX, p.aimY);
        ctx.strokeStyle = '#E6002B';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, 15 * pulse, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgba(230, 0, 43, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, 15 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(8, 0);
        ctx.moveTo(0, -8);
        ctx.lineTo(0, 8);
        ctx.stroke();
        ctx.restore();
      }

      // Ball trail
      for (let i = 0; i < p.trail.length; i++) {
        const tr = p.trail[i];
        const alpha = ((i + 1) / p.trail.length) * 0.28;
        ctx.fillStyle = `rgba(230, 0, 43, ${alpha})`;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }

      if (p.phase === 'aim') {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(p.ballX, p.ballY + p.ballR - 2, p.ballR * 0.9, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      drawSoccerBall(ctx, p.ballX, p.ballY, p.ballR, p.ballRot, p.phase === 'flying' ? 0.9 : 0.25);

      for (let i = p.particles.length - 1; i >= 0; i--) {
        const pt = p.particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.12;
        pt.life -= dt * 1.5;
        if (pt.life <= 0) {
          p.particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, pt.life);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    };

    const drawJuggleScene = (dt: number, now: number) => {
      const j = juggleRef.current;
      drawNightStadiumBackdrop(now, false);

      const groundY = 294;

      if (j.status === 'ready') {
        j.floatTime += dt * 3;
        j.x = CANVAS_W / 2;
        j.y = 152 + Math.sin(j.floatTime) * 10;
        j.rot += dt * 0.7;
      } else if (j.status === 'playing') {
        j.vy += 980 * dt;
        j.x += j.vx * dt;
        j.y += j.vy * dt;
        j.rot += j.vrot;
        j.vrot *= 0.992;
        j.glow = Math.max(0, j.glow - dt * 2.5);

        if (j.x - j.radius < 12) {
          j.x = 12 + j.radius;
          j.vx = Math.abs(j.vx) * 0.78;
          j.vrot = -j.vrot;
        } else if (j.x + j.radius > CANVAS_W - 12) {
          j.x = CANVAS_W - 12 - j.radius;
          j.vx = -Math.abs(j.vx) * 0.78;
          j.vrot = -j.vrot;
        }

        if (j.y - j.radius < 10) {
          j.y = 10 + j.radius;
          j.vy = Math.abs(j.vy) * 0.35;
        }

        if (j.y + j.radius >= groundY) {
          j.y = groundY - j.radius;
          j.vy = 0;
          j.vx = 0;
          j.status = 'gameover';
          const finalTouches = j.score;
          playArcadeGameOverSound();
          setJuggleState('gameover');
          setFinishedRun({ mode: 'juggle', score: finalTouches });
          if (finalTouches > 0) {
            setArcadeEndStep('enter_name');
          } else {
            setContinueCountdown(9);
            setArcadeEndStep('continue_prompt');
          }
        }
      }

      if (j.status === 'playing' || j.status === 'gameover') {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.font = 'italic 900 110px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(j.score), CANVAS_W / 2, 148);
        ctx.restore();
      }

      const heightRatio = Math.max(0, Math.min(1, (groundY - j.y) / 240));
      const shadowRx = j.radius * (1.15 - heightRatio * 0.58);
      const shadowRy = 9 * (1.1 - heightRatio * 0.5);
      ctx.fillStyle = `rgba(0, 0, 0, ${0.52 - heightRatio * 0.32})`;
      ctx.beginPath();
      ctx.ellipse(j.x, groundY + 2, shadowRx, shadowRy, 0, 0, Math.PI * 2);
      ctx.fill();

      for (let i = j.ripples.length - 1; i >= 0; i--) {
        const rp = j.ripples[i];
        rp.r += dt * 140;
        rp.alpha -= dt * 2.2;
        if (rp.alpha <= 0) {
          j.ripples.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.strokeStyle = rp.color;
        ctx.globalAlpha = Math.max(0, rp.alpha);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (j.status === 'ready') {
        const pulse = 1 + Math.sin(now * 0.006) * 0.12;
        ctx.save();
        ctx.strokeStyle = 'rgba(230, 0, 43, 0.65)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(j.x, j.y, j.radius * 1.45 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      drawSoccerBall(ctx, j.x, j.y, j.radius, j.rot, j.glow);

      for (let i = j.particles.length - 1; i >= 0; i--) {
        const pt = j.particles[i];
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vy += 0.18;
        pt.life -= dt * 2.1;
        if (pt.life <= 0) {
          j.particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, pt.life);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    };

    const render = (now: number) => {
      const dt = Math.min(0.04, (now - lastTime) / 1000);
      lastTime = now;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

      if (gameMode === 'penalties') {
        drawPenaltyScene(dt, now);
      } else {
        drawJuggleScene(dt, now);
      }

      ctx.restore();
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [gameMode, fireGoalConfetti, clearPendingShotTimeout]);

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((e.clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameMode !== 'penalties') return;
    const p = penaltyRef.current;
    if (p.phase !== 'aim' || roundComplete || arcadeEndStep !== 'none') return;
    const pt = getCanvasPoint(e);
    p.aimX = Math.max(GOAL.left + 16, Math.min(GOAL.right - 16, pt.x));
    p.aimY = Math.max(GOAL.top + 16, Math.min(GOAL.bottom - 16, pt.y));
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (arcadeEndStep !== 'none') return;

    const pt = getCanvasPoint(e);

    if (gameMode === 'penalties') {
      if (roundComplete) return;
      shootPenaltyAt(pt.x, pt.y);
      return;
    }

    const j = juggleRef.current;
    if (j.status === 'gameover') return;

    const dist = Math.hypot(pt.x - j.x, pt.y - j.y);
    const generousHitRadius = j.status === 'ready' ? 110 : j.radius + 34;

    if (dist <= generousHitRadius) {
      playKickSound();
      if (j.status === 'ready') {
        j.status = 'playing';
        setJuggleState('playing');
      }

      const dx = j.x - pt.x;
      j.vx = Math.max(-280, Math.min(280, dx * 6.4 + (Math.random() - 0.5) * 35));
      j.vy = -445 - Math.min(45, j.score * 2);
      j.vrot = (j.vx / 260) * 0.24;
      j.glow = 1;
      j.score += 1;

      setJuggleScore(j.score);

      if (j.score === 5) setJuggleComboLabel('¡BUEN CONTROL!');
      else if (j.score === 10) setJuggleComboLabel('¡CRACK MC!');
      else if (j.score === 20) setJuggleComboLabel('¡LEYENDA ROJINEGRA!');
      else if (j.score === 35) setJuggleComboLabel('¡NIVEL SELECCIÓN!');

      if (j.score > j.best) {
        j.best = j.score;
        setJuggleBest(j.score);
        writeStoredNumber(JUGGLE_BEST_KEY, j.score);
        if (!j.beatenBestThisRun && j.score >= 3) {
          j.beatenBestThisRun = true;
          setNewJuggleRecord(true);
          playGoalCheer();
          fireGoalConfetti();
        }
      }

      j.ripples.push({
        x: pt.x,
        y: pt.y,
        r: 10,
        maxR: 65,
        alpha: 0.9,
        color: j.score >= 10 ? '#FACC15' : '#E6002B',
      });

      for (let i = 0; i < 12; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1.5 + Math.random() * 3.8;
        j.particles.push({
          x: pt.x,
          y: pt.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          life: 1,
          maxLife: 1,
          color: i % 3 === 0 ? '#FFFFFF' : i % 3 === 1 ? '#E6002B' : '#FACC15',
          size: 2.2 + Math.random() * 2.2,
        });
      }
    }
  };

  const getRankLabel = (score: number) => {
    if (score >= 5) return 'LEYENDA MC PERFECTA';
    if (score >= 4) return 'GOLEADOR DE PRIMERA';
    if (score >= 3) return 'TITULAR DEL CLUB MC';
    return 'CANTERANO EN FORMACIÓN';
  };

  const activeRecords = gameMode === 'penalties' ? penaltyRecords : juggleRecords;
  const topLeader = activeRecords[0];

  const isBeatingLeader =
    finishedRun &&
    topLeader &&
    (finishedRun.score > topLeader.score ||
      (finishedRun.mode === 'penalties' &&
        finishedRun.score === topLeader.score &&
        (finishedRun.streak || 0) > (topLeader.streak || 0)));

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* LEFT: Compact Arcade Cabinet Viewport (never overflows laptop screens) */}
      <div className="lg:col-span-7 w-full max-w-[540px] mx-auto flex flex-col gap-3">
        {/* Top Mode Switcher + Champion Indicator */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-neutral-950 border border-slate-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => handleSwitchMode('penalties')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                gameMode === 'penalties'
                  ? 'bg-[#E6002B] text-white shadow-sm'
                  : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>Penales MC</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMode('juggle')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                gameMode === 'juggle'
                  ? 'bg-[#E6002B] text-white shadow-sm'
                  : 'text-slate-600 dark:text-neutral-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Dominaditas</span>
            </button>
          </div>

          {topLeader && (
            <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600 dark:text-neutral-300">
              <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="font-bold text-slate-900 dark:text-white">{topLeader.name}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-600 dark:text-amber-400 font-bold">
                {gameMode === 'penalties'
                  ? `${topLeader.score}/5`
                  : `${topLeader.score} toques`}
              </span>
            </div>
          )}
        </div>

        {/* Arcade Cabinet Bezel */}
        <div className="rounded-2xl bg-[#101015] border-2 border-neutral-800 shadow-2xl overflow-hidden">
          {/* Cabinet Marquee Strip */}
          <div className="px-3.5 py-2 bg-gradient-to-r from-[#181820] via-[#220B12] to-[#181820] border-b border-neutral-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Gamepad2 className="w-3.5 h-3.5 text-[#E6002B] shrink-0" />
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-white truncate">
                {gameMode === 'penalties' ? 'ARCADE PENALES · 5 TIROS' : 'ARCADE DOMINADITAS · SIN CAER'}
              </span>
            </div>
            <span className="text-[10px] font-mono tabular-nums text-amber-400 font-bold whitespace-nowrap shrink-0">
              {gameMode === 'penalties'
                ? `MEJOR RACHA: ${penaltyBestStreak}`
                : `TU RÉCORD: ${juggleBest}`}
            </span>
          </div>

          {/* Live Game Screen (compact 460x340 aspect capped cleanly inside max-w-[540px]) */}
          <div className="relative w-full aspect-[460/340] bg-[#07080D] select-none overflow-hidden">
            <canvas
              ref={canvasRef}
              onPointerMove={handleCanvasPointerMove}
              onPointerDown={handleCanvasPointerDown}
              className="w-full h-full block touch-none cursor-crosshair"
            />

            {/* TOP HUD OVERLAY */}
            {arcadeEndStep === 'none' && (
              <div className="absolute top-2.5 inset-x-3 flex items-center justify-between pointer-events-none">
                {gameMode === 'penalties' ? (
                  <>
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/75 border border-white/15 backdrop-blur-md">
                      {shotsHistory.map((res, idx) => (
                        <span
                          key={idx}
                          className={`w-2.5 h-2.5 rounded-full border ${
                            res === 'goal'
                              ? 'bg-emerald-400 border-emerald-200 shadow-[0_0_8px_#34d399]'
                              : res === 'miss'
                              ? 'bg-[#E6002B] border-red-300'
                              : 'bg-white/15 border-white/30'
                          }`}
                        />
                      ))}
                      <span className="ml-1.5 text-[11px] font-mono tabular-nums font-bold text-white">
                        {penaltyScore}/5
                      </span>
                    </div>

                    <div className="px-2.5 py-1 rounded-lg bg-black/75 border border-white/15 backdrop-blur-md text-[10px] font-mono tabular-nums font-bold text-neutral-200">
                      Racha: <span className="text-[#FF3355]">{penaltyStreak}</span> · Mejor:{' '}
                      <span className="text-amber-400">{penaltyBestRound}/5</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="px-2.5 py-1 rounded-lg bg-black/75 border border-white/15 backdrop-blur-md text-xs font-mono tabular-nums font-bold text-white flex items-center gap-2">
                      <span>Toques:</span>
                      <span className="text-[#FF3355] text-sm font-black">{juggleScore}</span>
                    </div>
                    {newJuggleRecord ? (
                      <div className="px-2.5 py-1 rounded-lg bg-amber-400 text-black text-[10px] font-mono font-black uppercase tracking-wider">
                        ★ ¡Nuevo Récord!
                      </div>
                    ) : juggleComboLabel ? (
                      <div className="px-2.5 py-1 rounded-lg bg-[#E6002B] text-white text-[10px] font-mono font-bold uppercase tracking-wider">
                        {juggleComboLabel}
                      </div>
                    ) : (
                      <div className="px-2.5 py-1 rounded-lg bg-black/75 border border-white/15 text-[10px] font-mono text-neutral-200">
                        ¡Que no toque el césped!
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* PENALTY SHOT RESULT BANNER */}
            {gameMode === 'penalties' && penaltyBanner && arcadeEndStep === 'none' && !roundComplete && (
              <div className="absolute inset-x-0 bottom-10 flex flex-col items-center pointer-events-none animate-in fade-in zoom-in-95">
                <div
                  className={`px-4 py-1 rounded-lg font-display font-black italic text-base tracking-wider uppercase shadow-xl border ${
                    penaltyBanner.tone === 'record'
                      ? 'bg-amber-400 text-black border-amber-200'
                      : penaltyBanner.tone === 'goal'
                      ? 'bg-emerald-500 text-white border-emerald-300'
                      : 'bg-neutral-900/95 text-white border-white/25'
                  }`}
                >
                  {penaltyBanner.text}
                </div>
                {penaltyBanner.subtext && (
                  <span className="mt-1 px-2.5 py-0.5 rounded bg-black/80 text-[10px] font-mono text-neutral-200">
                    {penaltyBanner.subtext}
                  </span>
                )}
              </div>
            )}

            {/* JUGGLE READY HINT */}
            {gameMode === 'juggle' && juggleState === 'ready' && arcadeEndStep === 'none' && (
              <div className="absolute inset-x-0 bottom-3.5 flex justify-center pointer-events-none">
                <div className="px-3.5 py-1.5 rounded-lg bg-black/85 border border-white/20 text-[11px] font-mono text-white flex items-center gap-2 shadow-lg">
                  <Play className="w-3 h-3 text-[#E6002B] fill-[#E6002B]" />
                  <span>Toca o haz clic en el balón para empezar</span>
                </div>
              </div>
            )}

            {/* ARCADE END STEP 1: INGRESA TU NOMBRE PARA EL RÉCORD */}
            {arcadeEndStep === 'enter_name' && finishedRun && (
              <div className="absolute inset-0 bg-[#07070B]/92 backdrop-blur-sm flex flex-col items-center justify-center p-4 text-center z-20 animate-in fade-in">
                <div className="w-full max-w-[340px] flex flex-col items-center">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>
                      {isBeatingLeader
                        ? '¡NUEVO RÉCORD #1 DEL CLUB!'
                        : finishedRun.mode === 'penalties'
                        ? getRankLabel(finishedRun.score)
                        : '¡FIN DE PARTIDA · GUARDA TU MARCA!'}
                    </span>
                  </div>

                  <h4 className="text-2xl sm:text-3xl font-black font-display italic text-white mt-0.5 tracking-tight tabular-nums">
                    {finishedRun.mode === 'penalties'
                      ? `${finishedRun.score} DE 5 GOLES`
                      : `${finishedRun.score} ${finishedRun.score === 1 ? 'TOQUE' : 'TOQUES'}`}
                  </h4>

                  {finishedRun.mode === 'penalties' && (finishedRun.streak || 0) > 0 && (
                    <p className="text-[11px] font-mono text-neutral-300">
                      Mejor racha en la tanda:{' '}
                      <strong className="text-emerald-400">{finishedRun.streak}</strong>
                    </p>
                  )}

                  <form onSubmit={handleSaveRecord} className="w-full mt-3 space-y-2.5">
                    <label className="block text-[10px] font-mono uppercase tracking-widest text-neutral-300">
                      Ingresa tu nombre para el tablero de récords
                    </label>
                    <input
                      type="text"
                      value={playerNameInput}
                      onChange={(e) => setPlayerNameInput(e.target.value.toUpperCase())}
                      maxLength={14}
                      autoFocus
                      placeholder="EJ: CARLOS 10"
                      className="w-full px-3.5 py-2 rounded-lg bg-black/90 border-2 border-[#E6002B]/70 focus:border-amber-400 focus:outline-none text-center font-mono font-black tracking-[0.2em] text-sm text-white placeholder:text-neutral-500 uppercase"
                    />
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        type="submit"
                        className="py-2 px-3 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-[#E6002B]/30 transition-all active:scale-95 whitespace-nowrap"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Guardar Récord</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSkipSave}
                        className="py-2 px-3 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 text-xs font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span>Omitir</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}

            {/* ARCADE END STEP 2: CLASSIC "¿CONTINUAR? 9..8..7.." + TOP 3 */}
            {arcadeEndStep === 'continue_prompt' && (
              <div className="absolute inset-0 bg-[#06060A]/94 backdrop-blur-sm flex flex-col items-center justify-between p-3.5 sm:p-4 text-center z-20 animate-in fade-in">
                {/* Saved Rank Banner + Mini Top 3 */}
                <div className="w-full max-w-[360px] space-y-1.5">
                  {lastSavedRank !== null ? (
                    <div className="px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-1.5">
                      <Award className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Récord guardado en el puesto #{lastSavedRank} · {playerNameInput || 'JUGADOR MC'}
                      </span>
                    </div>
                  ) : (
                    <div className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 font-bold">
                      {finishedRun?.score === 0 ? 'SIN PUNTOS ESTA VEZ · ¡INTÉNTALO OTRA VEZ!' : 'TOP 3 DEL ARCADE CLUB MC'}
                    </div>
                  )}

                  {/* Compact Top 3 Preview inside End Screen */}
                  <div className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5 divide-y divide-white/5">
                    {activeRecords.slice(0, 3).map((rec, idx) => {
                      const isJustSaved = rec.id === lastSavedRecordId;
                      return (
                        <div
                          key={rec.id}
                          className={`flex items-center justify-between py-1 text-[11px] font-mono tabular-nums ${
                            isJustSaved ? 'text-amber-300 font-black' : 'text-neutral-200'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`w-5 text-left font-bold ${
                                idx === 0
                                  ? 'text-amber-400'
                                  : idx === 1
                                  ? 'text-slate-300'
                                  : 'text-orange-400'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <span className="truncate">{rec.name}</span>
                          </div>
                          <span className="font-bold text-white shrink-0">
                            {gameMode === 'penalties'
                              ? `${rec.score}/5${rec.streak ? ` · R${rec.streak}` : ''}`
                              : `${rec.score} toques`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Classic Arcade Continue Countdown */}
                <div className="my-auto py-1 flex flex-col items-center">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-[0.22em] text-[#FF3355]">
                    {continueCountdown > 0 ? '¿QUIERES JUGAR DE NUEVO?' : 'GAME OVER'}
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-xs font-mono uppercase tracking-widest text-neutral-400">
                      {continueCountdown > 0 ? 'CONTINUAR' : 'INSERTA FICHA'}
                    </span>
                    <span
                      className={`text-4xl font-black font-display italic tabular-nums leading-none ${
                        continueCountdown <= 3 && continueCountdown > 0
                          ? 'text-[#FF3355]'
                          : 'text-amber-400'
                      }`}
                    >
                      {continueCountdown}
                    </span>
                  </div>
                </div>

                {/* Arcade Action Buttons */}
                <div className="w-full max-w-[360px] grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleArcadeContinueYes}
                    className="py-2.5 px-3 rounded-lg bg-[#E6002B] hover:bg-[#FF1A40] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-[#E6002B]/35 transition-all active:scale-95 whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    <span>Sí, Jugar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleArcadeContinueNo}
                    className="py-2.5 px-3 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>No, Salir</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Arcade Cabinet Control Deck */}
          <div className="px-3.5 py-2.5 bg-[#14141B] border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            {gameMode === 'penalties' ? (
              <>
                <span className="text-neutral-300 font-medium">
                  Apunta en el arco o usa los botones:
                </span>
                <div className="flex items-center gap-1.5">
                  {[
                    { label: '↖ Izq', x: GOAL.left + 36, y: GOAL.top + 32 },
                    { label: '↑ Centro', x: CANVAS_W / 2, y: GOAL.top + 30 },
                    { label: '↗ Der', x: GOAL.right - 36, y: GOAL.top + 32 },
                  ].map((corner) => (
                    <button
                      key={corner.label}
                      type="button"
                      disabled={isShooting || roundComplete || arcadeEndStep !== 'none'}
                      onClick={() => shootPenaltyAt(corner.x, corner.y)}
                      className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-[#E6002B] text-white border border-neutral-700 hover:border-[#E6002B] font-bold transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      {corner.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <span className="text-neutral-300 font-medium">
                  Toca debajo del balón para darle altura y efecto.
                </span>
                <button
                  type="button"
                  onClick={() => resetJuggleGame(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-white font-semibold flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reiniciar</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT: Hall of Fame / Tabla de Récords Arcade (Firebase Global Top 40) */}
      <div className="lg:col-span-5 bg-slate-50 dark:bg-[#0D0D12] border border-slate-200 dark:border-neutral-800 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-neutral-800">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-[#E6002B]">
              <Trophy className="w-3.5 h-3.5" />
              <span>
                {cloudRankingStatus === 'synced'
                  ? 'Ranking Global Firebase · Top 40'
                  : 'Salón de la Fama Arcade'}
              </span>
            </div>
            <h4 className="text-lg font-bold font-display text-slate-900 dark:text-white mt-0.5">
              {gameMode === 'penalties' ? 'RÉCORDS · PENALES MC' : 'RÉCORDS · DOMINADITAS'}
            </h4>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-neutral-400 whitespace-nowrap">
            {activeRecords.length}/{MAX_LEADERBOARD_ENTRIES}
          </span>
        </div>

        {/* High Score Table */}
        <div
          className={`space-y-1.5 ${
            showFullTop40 ? 'max-h-[420px] overflow-y-auto pr-1' : ''
          }`}
        >
          {(showFullTop40
            ? activeRecords
            : activeRecords.slice(0, COLLAPSED_LEADERBOARD_COUNT)
          ).map((rec, idx) => {
            const isRecent = rec.id === lastSavedRecordId;
            return (
              <div
                key={rec.id}
                className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors group ${
                  isRecent
                    ? 'bg-[#E6002B]/10 border-[#E6002B] dark:bg-[#E6002B]/15'
                    : idx === 0
                    ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/30'
                    : 'bg-white dark:bg-neutral-900/70 border-slate-200 dark:border-neutral-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-mono font-black tabular-nums shrink-0 ${
                      idx === 0
                        ? 'bg-amber-400 text-black'
                        : idx === 1
                        ? 'bg-slate-300 text-slate-900'
                        : idx === 2
                        ? 'bg-orange-400 text-black'
                        : 'bg-slate-100 dark:bg-neutral-800 text-slate-600 dark:text-neutral-400'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
                        {rec.name}
                      </span>
                      {isRecent && (
                        <span className="text-[10px] font-mono font-bold text-[#E6002B] whitespace-nowrap">
                          · Tú
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 dark:text-neutral-400 block">
                      {rec.dateLabel}
                      {gameMode === 'penalties' && rec.streak
                        ? ` · Racha máx. ${rec.streak}`
                        : ''}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <span className="text-sm font-black text-slate-900 dark:text-white">
                      {gameMode === 'penalties' ? `${rec.score}/5` : rec.score}
                    </span>
                    <span className="block text-[10px] text-slate-500 dark:text-neutral-400">
                      {gameMode === 'penalties' ? 'goles' : rec.score === 1 ? 'toque' : 'toques'}
                    </span>
                  </div>
                  {isAdmin && !rec.isHouse && (
                    <button
                      type="button"
                      onClick={() => handleAdminDeleteRecord(rec.id)}
                      title="Eliminar registro del ranking"
                      aria-label={`Eliminar récord de ${rec.name}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-slate-400 hover:text-[#E6002B] hover:bg-red-50 dark:hover:bg-red-950/40 transition-all cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {activeRecords.length > COLLAPSED_LEADERBOARD_COUNT && (
          <button
            type="button"
            onClick={() => {
              playUiClick();
              setShowFullTop40((prev) => !prev);
            }}
            className="w-full py-1.5 rounded-lg border border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 hover:border-[#E6002B] text-xs font-semibold text-slate-700 dark:text-neutral-300 transition-colors cursor-pointer"
          >
            {showFullTop40
              ? `Mostrar solo Top ${COLLAPSED_LEADERBOARD_COUNT}`
              : `Ver los ${activeRecords.length} récords guardados`}
          </button>
        )}

        <p className="text-[11px] text-slate-500 dark:text-neutral-400 leading-relaxed pt-1 border-t border-slate-200 dark:border-neutral-800">
          {cloudRankingStatus === 'synced'
            ? 'Ranking sincronizado en vivo con Firebase. Se conservan los mejores 40 puntajes de cada juego automáticamente.'
            : 'Al terminar tu partida podrás registrar tu nombre en este tablero y continuar jugando al estilo arcade.'}
        </p>
      </div>
    </div>
  );
};
