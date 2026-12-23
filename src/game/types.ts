export type GameState = 'menu' | 'playing' | 'paused' | 'gameover' | 'levelclear';

export type SegmentType = 'safe' | 'hazard' | 'empty';

export interface ThemeConfig {
  id: string;
  name: string;
  price: number;
  isLight?: boolean;
  skyTop: string;
  skyBottom: string;
  accentHex: string;
  accent2Hex: string;
  fogColor: number;
  pillarColor: number;
  pillarEmissive: number;
  safeColor: number;
  safeEdgeColor: number;
  hazardColor: number;
  hazardEmissive: number;
  feverColor: number;
  finishColor: number;
  gemColor: number;
}

export interface BallSkin {
  id: string;
  name: string;
  price: number;
  color: number;
  emissive: number;
  emissiveIntensity: number;
  metalness: number;
  roughness: number;
  splashColor: number;
  swatchCss: string;
}

export interface SaveData {
  bestScore: number;
  gems: number;
  level: number;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  language: string;
  selectedThemeId: string;
  selectedBallId: string;
  unlockedThemes: string[];
  unlockedBalls: string[];
}

export interface GameCallbacks {
  onStateChange: (state: GameState) => void;
  onScoreChange: (score: number) => void;
  onProgressChange: (progress: number, level: number) => void;
  onGemCollected: (totalGems: number) => void;
  onCombo: (combo: number, isSmash: boolean) => void;
  onGameOver: (payload: {
    score: number;
    bestScore: number;
    isNewRecord: boolean;
    progressPct: number;
    level: number;
  }) => void;
  onLevelClear: (payload: {
    score: number;
    bonusGems: number;
    completedLevel: number;
  }) => void;
}
