import { BALL_SKINS, THEMES } from './themes';
import type { SaveData } from './types';

const STORAGE_KEY = 'helix_pulse_save_v2';
const LEGACY_STORAGE_KEY = 'helix_pulse_save_v1';

export function createDefaultSave(): SaveData {
  return {
    bestScore: 0,
    gems: 0,
    level: 1,
    soundEnabled: true,
    hapticsEnabled: true,
    language: 'auto',
    selectedThemeId: THEMES[0].id,
    selectedBallId: BALL_SKINS[0].id,
    unlockedThemes: [THEMES[0].id, 'neon-cyber'],
    unlockedBalls: [BALL_SKINS[0].id],
  };
}

export function loadSave(): SaveData {
  const fallback = createDefaultSave();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        bestScore:
          typeof parsed.bestScore === 'number' && parsed.bestScore >= 0 ? Math.floor(parsed.bestScore) : 0,
        gems: typeof parsed.gems === 'number' && parsed.gems >= 0 ? Math.floor(parsed.gems) : 0,
        level: typeof parsed.level === 'number' && parsed.level >= 1 ? Math.floor(parsed.level) : 1,
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
        hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
        language: typeof parsed.language === 'string' ? parsed.language : 'auto',
        selectedThemeId:
          typeof parsed.selectedThemeId === 'string' ? parsed.selectedThemeId : fallback.selectedThemeId,
        selectedBallId:
          typeof parsed.selectedBallId === 'string' ? parsed.selectedBallId : fallback.selectedBallId,
        unlockedThemes: Array.isArray(parsed.unlockedThemes)
          ? Array.from(new Set([THEMES[0].id, 'neon-cyber', ...parsed.unlockedThemes]))
          : fallback.unlockedThemes,
        unlockedBalls: Array.isArray(parsed.unlockedBalls)
          ? Array.from(new Set([BALL_SKINS[0].id, ...parsed.unlockedBalls]))
          : fallback.unlockedBalls,
      };
    }

    // Migrate progress from v1 while switching default theme to ivory-cream
    const legacyRaw = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Partial<SaveData>;
      const migrated: SaveData = {
        bestScore:
          typeof parsed.bestScore === 'number' && parsed.bestScore >= 0 ? Math.floor(parsed.bestScore) : 0,
        gems: typeof parsed.gems === 'number' && parsed.gems >= 0 ? Math.floor(parsed.gems) : 0,
        level: typeof parsed.level === 'number' && parsed.level >= 1 ? Math.floor(parsed.level) : 1,
        soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
        hapticsEnabled: typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true,
        language: typeof parsed.language === 'string' ? parsed.language : 'auto',
        selectedThemeId: 'ivory-cream',
        selectedBallId:
          typeof parsed.selectedBallId === 'string' ? parsed.selectedBallId : fallback.selectedBallId,
        unlockedThemes: Array.isArray(parsed.unlockedThemes)
          ? Array.from(new Set([THEMES[0].id, 'neon-cyber', ...parsed.unlockedThemes]))
          : fallback.unlockedThemes,
        unlockedBalls: Array.isArray(parsed.unlockedBalls)
          ? Array.from(new Set([BALL_SKINS[0].id, ...parsed.unlockedBalls]))
          : fallback.unlockedBalls,
      };
      persistSave(migrated);
      return migrated;
    }

    return fallback;
  } catch {
    return fallback;
  }
}

export function persistSave(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function clearSave(): SaveData {
  const fresh = createDefaultSave();
  persistSave(fresh);
  return fresh;
}
