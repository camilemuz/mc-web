import { Match } from '../types';

export interface LiveClockSnapshot {
  minute: number;
  seconds: number;
  formatted: string;
  phaseLabel: string;
  isRunning: boolean;
}

/**
 * Computes the live running minute & second of a match from its persisted
 * `clockStartedAtMs` + `clockBaseMinute`, so all visitors see the clock tick
 * automatically without manual minute-by-minute updates.
 */
export function computeLiveClock(match: Match, nowMs = Date.now()): LiveClockSnapshot {
  const isRunning = Boolean(
    match.clockRunning &&
      typeof match.clockStartedAtMs === 'number' &&
      Number.isFinite(match.clockStartedAtMs) &&
      match.status === 'live'
  );

  let totalSeconds: number;
  if (isRunning && typeof match.clockStartedAtMs === 'number') {
    const baseMin = typeof match.clockBaseMinute === 'number' ? match.clockBaseMinute : 0;
    const elapsedSec = Math.max(0, Math.floor((nowMs - match.clockStartedAtMs) / 1000));
    totalSeconds = Math.min(120 * 60, baseMin * 60 + elapsedSec);
  } else {
    const storedMin = Math.max(
      0,
      Math.min(120, Math.floor(match.currentMinute ?? match.clockBaseMinute ?? 0))
    );
    totalSeconds = storedMin * 60;
  }

  const minute = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const displayMin = isRunning && minute === 0 ? 1 : minute;
  const formatted = `${String(minute).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  let phaseLabel = `MIN ${displayMin}'`;
  if (match.status === 'finished' || match.clockPhase === 'finished') {
    phaseLabel = 'FINALIZADO · FT';
  } else if (match.status === 'upcoming' || match.clockPhase === 'pre') {
    phaseLabel = 'POR INICIAR';
  } else if (match.clockPhase === 'halftime') {
    phaseLabel = 'ENTRETIEMPO · HT';
  } else if (match.clockPhase === 'first_half') {
    phaseLabel = `1ER TIEMPO · ${displayMin}'`;
  } else if (match.clockPhase === 'second_half') {
    phaseLabel = `2DO TIEMPO · ${displayMin}'`;
  }

  return {
    minute: displayMin,
    seconds,
    formatted,
    phaseLabel,
    isRunning,
  };
}
