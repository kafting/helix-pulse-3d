import './styles.css';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SoundEngine } from './game/audio';
import { HapticsEngine } from './game/haptics';
import { HelixGame } from './game/HelixGame';
import { clearSave, loadSave, persistSave } from './game/storage';
import {
  SUPPORTED_LANGUAGES,
  getStrings,
  isRtlLanguage,
  resolveLanguage,
  type LangCode,
  type TranslationStrings,
} from './game/i18n';
import { BALL_SKINS, THEMES, getThemeById } from './game/themes';
import type { GameState, SaveData } from './game/types';

function byId<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as unknown as T;
}

const stage = byId<HTMLDivElement>('game-stage');
const canvas = byId<HTMLCanvasElement>('game-canvas');

const hud = byId<HTMLElement>('hud');
const hudScore = byId<HTMLDivElement>('hud-score');
const hudGemCount = byId<HTMLSpanElement>('hud-gem-count');
const hudLevelCurr = byId<HTMLSpanElement>('hud-level-curr');
const hudLevelNext = byId<HTMLSpanElement>('hud-level-next');
const hudProgressFill = byId<HTMLDivElement>('hud-progress-fill');
const comboToast = byId<HTMLDivElement>('combo-toast');

const iconSoundOn = byId<SVGElement>('icon-sound-on');
const iconSoundOff = byId<SVGElement>('icon-sound-off');

const screenStart = byId<HTMLElement>('screen-start');
const startBest = byId<HTMLSpanElement>('start-best');
const startGems = byId<HTMLSpanElement>('start-gems');
const startLevel = byId<HTMLSpanElement>('start-level');

const screenPause = byId<HTMLElement>('screen-pause');
const screenGameOver = byId<HTMLElement>('screen-gameover');
const gameoverRecord = byId<HTMLDivElement>('gameover-record');
const gameoverScore = byId<HTMLSpanElement>('gameover-score');
const gameoverPct = byId<HTMLSpanElement>('gameover-pct');
const gameoverLevel = byId<HTMLSpanElement>('gameover-level');
const gameoverBest = byId<HTMLSpanElement>('gameover-best');

const screenLevelClear = byId<HTMLElement>('screen-levelclear');
const clearScore = byId<HTMLSpanElement>('clear-score');
const clearBonus = byId<HTMLSpanElement>('clear-bonus');

const modalShop = byId<HTMLElement>('modal-shop');
const shopGems = byId<HTMLSpanElement>('shop-gems');
const shopList = byId<HTMLDivElement>('shop-list');
const tabThemes = byId<HTMLButtonElement>('tab-themes');
const tabBalls = byId<HTMLButtonElement>('tab-balls');

const modalSettings = byId<HTMLElement>('modal-settings');
const toggleSound = byId<HTMLButtonElement>('toggle-sound');
const toggleHaptics = byId<HTMLButtonElement>('toggle-haptics');
const selectLanguage = byId<HTMLSelectElement>('select-language');

let save: SaveData = loadSave();
let currentLang: LangCode = resolveLanguage(save.language);
let t: TranslationStrings = getStrings(currentLang);
let shopTab: 'themes' | 'balls' = 'themes';
let toastTimer: number | null = null;

function populateLanguageSelect(): void {
  selectLanguage.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = 'auto';
  autoOpt.textContent = t.autoLanguage;
  selectLanguage.appendChild(autoOpt);
  for (const lang of SUPPORTED_LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.label;
    selectLanguage.appendChild(opt);
  }
  selectLanguage.value = save.language || 'auto';
}

function applyTranslations(): void {
  currentLang = resolveLanguage(save.language);
  t = getStrings(currentLang);
  document.documentElement.lang = currentLang;
  document.documentElement.dir = isRtlLanguage(currentLang) ? 'rtl' : 'ltr';

  const nodes = document.querySelectorAll<HTMLElement>('[data-i18n]');
  for (const node of nodes) {
    const key = node.getAttribute('data-i18n') as keyof TranslationStrings | null;
    if (!key) continue;
    const val = t[key];
    if (typeof val === 'string') {
      node.textContent = val;
    }
  }
  populateLanguageSelect();
}

const sound = new SoundEngine();
const haptics = new HapticsEngine();
sound.setEnabled(save.soundEnabled);
haptics.setEnabled(save.hapticsEnabled);

function syncStatusBar(): void {
  const activeTheme = getThemeById(save.selectedThemeId);
  const style = activeTheme.isLight ? Style.Light : Style.Dark;
  StatusBar.setStyle({ style }).catch(() => {
    // Web browser fallback
  });
  StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {
    // Web browser fallback
  });
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', activeTheme.isLight ? '#f5ede0' : activeTheme.skyBottom);
  }
}

syncStatusBar();

function refreshStatsUI(): void {
  startBest.textContent = String(save.bestScore);
  startGems.textContent = String(save.gems);
  startLevel.textContent = String(save.level);
  hudGemCount.textContent = String(save.gems);
  shopGems.textContent = String(save.gems);

  iconSoundOn.classList.toggle('hidden', !save.soundEnabled);
  iconSoundOff.classList.toggle('hidden', save.soundEnabled);

  toggleSound.classList.toggle('active', save.soundEnabled);
  toggleSound.setAttribute('aria-pressed', String(save.soundEnabled));
  toggleHaptics.classList.toggle('active', save.hapticsEnabled);
  toggleHaptics.setAttribute('aria-pressed', String(save.hapticsEnabled));
}

function showToast(text: string): void {
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
    toastTimer = null;
  }
  comboToast.textContent = text;
  comboToast.classList.remove('hidden');
  // Restart pop animation
  comboToast.style.animation = 'none';
  void comboToast.offsetHeight;
  comboToast.style.animation = '';

  toastTimer = window.setTimeout(() => {
    comboToast.classList.add('hidden');
    toastTimer = null;
  }, 950);
}

function updateOverlays(state: GameState): void {
  hud.classList.toggle('hidden', state === 'menu');
  screenStart.classList.toggle('hidden', state !== 'menu');
  screenPause.classList.toggle('hidden', state !== 'paused');
  screenGameOver.classList.toggle('hidden', state !== 'gameover');
  screenLevelClear.classList.toggle('hidden', state !== 'levelclear');
}

function renderShop(): void {
  shopGems.textContent = String(save.gems);
  tabThemes.classList.toggle('active', shopTab === 'themes');
  tabBalls.classList.toggle('active', shopTab === 'balls');
  shopList.innerHTML = '';

  if (shopTab === 'themes') {
    for (const theme of THEMES) {
      const unlocked = save.unlockedThemes.includes(theme.id);
      const selected = save.selectedThemeId === theme.id;

      const row = document.createElement('div');
      row.className = `shop-item${selected ? ' selected' : ''}`;

      const left = document.createElement('div');
      left.className = 'shop-item-left';

      const swatch = document.createElement('div');
      swatch.className = 'shop-swatch';
      swatch.style.background = `linear-gradient(135deg, ${theme.skyTop}, ${theme.accentHex})`;

      const info = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'shop-name';
      name.textContent = t.themeNames[theme.id] ?? theme.name;
      const meta = document.createElement('div');
      meta.className = 'shop-meta';
      meta.textContent = selected ? t.active : unlocked ? t.unlocked : `${theme.price} ◆`;
      info.append(name, meta);
      left.append(swatch, info);

      const btn = document.createElement('button');
      btn.type = 'button';
      if (selected) {
        btn.className = 'shop-btn active';
        btn.textContent = t.selected;
      } else if (unlocked) {
        btn.className = 'shop-btn equip';
        btn.textContent = t.select;
      } else {
        btn.className = 'shop-btn';
        btn.textContent = `${theme.price} ◆`;
        btn.disabled = save.gems < theme.price;
      }

      btn.addEventListener('click', () => {
        sound.unlock();
        if (selected) return;
        if (unlocked) {
          save.selectedThemeId = theme.id;
          game.applyTheme(theme.id);
          syncStatusBar();
          sound.playClick();
          haptics.light();
        } else if (save.gems >= theme.price) {
          save.gems -= theme.price;
          save.unlockedThemes.push(theme.id);
          save.selectedThemeId = theme.id;
          game.applyTheme(theme.id);
          syncStatusBar();
          sound.playGem();
          haptics.medium();
        }
        persistSave(save);
        refreshStatsUI();
        renderShop();
      });

      row.append(left, btn);
      shopList.appendChild(row);
    }
  } else {
    for (const skin of BALL_SKINS) {
      const unlocked = save.unlockedBalls.includes(skin.id);
      const selected = save.selectedBallId === skin.id;

      const row = document.createElement('div');
      row.className = `shop-item${selected ? ' selected' : ''}`;

      const left = document.createElement('div');
      left.className = 'shop-item-left';

      const swatch = document.createElement('div');
      swatch.className = 'shop-swatch round';
      swatch.style.background = skin.swatchCss;

      const info = document.createElement('div');
      const name = document.createElement('div');
      name.className = 'shop-name';
      name.textContent = t.ballNames[skin.id] ?? skin.name;
      const meta = document.createElement('div');
      meta.className = 'shop-meta';
      meta.textContent = selected ? t.active : unlocked ? t.unlocked : `${skin.price} ◆`;
      info.append(name, meta);
      left.append(swatch, info);

      const btn = document.createElement('button');
      btn.type = 'button';
      if (selected) {
        btn.className = 'shop-btn active';
        btn.textContent = t.selected;
      } else if (unlocked) {
        btn.className = 'shop-btn equip';
        btn.textContent = t.select;
      } else {
        btn.className = 'shop-btn';
        btn.textContent = `${skin.price} ◆`;
        btn.disabled = save.gems < skin.price;
      }

      btn.addEventListener('click', () => {
        sound.unlock();
        if (selected) return;
        if (unlocked) {
          save.selectedBallId = skin.id;
          game.applyBallSkin(skin.id);
          sound.playClick();
          haptics.light();
        } else if (save.gems >= skin.price) {
          save.gems -= skin.price;
          save.unlockedBalls.push(skin.id);
          save.selectedBallId = skin.id;
          game.applyBallSkin(skin.id);
          sound.playGem();
          haptics.medium();
        }
        persistSave(save);
        refreshStatsUI();
        renderShop();
      });

      row.append(left, btn);
      shopList.appendChild(row);
    }
  }
}

const game = new HelixGame(stage, canvas, save, sound, haptics, {
  onStateChange: (state) => {
    updateOverlays(state);
    refreshStatsUI();
  },
  onScoreChange: (score) => {
    hudScore.textContent = String(score);
  },
  onProgressChange: (progress, level) => {
    hudLevelCurr.textContent = String(level);
    hudLevelNext.textContent = String(level + 1);
    hudProgressFill.style.width = `${Math.round(progress * 100)}%`;
  },
  onGemCollected: (totalGems) => {
    hudGemCount.textContent = String(totalGems);
    startGems.textContent = String(totalGems);
    persistSave(save);
  },
  onCombo: (combo, isSmash) => {
    if (isSmash) {
      showToast(t.smashToast);
    } else if (combo >= 2) {
      showToast(t.comboToast.replace('{n}', String(combo)));
    }
  },
  onGameOver: ({ score, bestScore, isNewRecord, progressPct, level }) => {
    persistSave(save);
    gameoverScore.textContent = String(score);
    gameoverPct.textContent = `%${progressPct}`;
    gameoverLevel.textContent = String(level);
    gameoverBest.textContent = String(bestScore);
    gameoverRecord.classList.toggle('hidden', !isNewRecord);
  },
  onLevelClear: ({ score, bonusGems }) => {
    persistSave(save);
    clearScore.textContent = String(score);
    clearBonus.textContent = `+${bonusGems} ◆`;
    refreshStatsUI();
  },
});

// Button bindings
byId<HTMLButtonElement>('btn-play').addEventListener('click', () => {
  sound.unlock();
  sound.playClick();
  haptics.light();
  game.startNewGame(false);
});

byId<HTMLButtonElement>('btn-mute').addEventListener('click', () => {
  save.soundEnabled = !save.soundEnabled;
  sound.setEnabled(save.soundEnabled);
  if (save.soundEnabled) {
    sound.unlock();
    sound.playClick();
  }
  persistSave(save);
  refreshStatsUI();
});

byId<HTMLButtonElement>('btn-pause').addEventListener('click', () => {
  sound.playClick();
  game.pause();
});

byId<HTMLButtonElement>('btn-resume').addEventListener('click', () => {
  sound.playClick();
  game.resume();
});

byId<HTMLButtonElement>('btn-pause-restart').addEventListener('click', () => {
  sound.playClick();
  game.restartLevel();
});

byId<HTMLButtonElement>('btn-pause-menu').addEventListener('click', () => {
  sound.playClick();
  game.goToMenu();
});

byId<HTMLButtonElement>('btn-retry').addEventListener('click', () => {
  sound.playClick();
  haptics.light();
  game.startNewGame(false);
});

byId<HTMLButtonElement>('btn-gameover-shop').addEventListener('click', () => {
  sound.playClick();
  renderShop();
  modalShop.classList.remove('hidden');
});

byId<HTMLButtonElement>('btn-gameover-menu').addEventListener('click', () => {
  sound.playClick();
  game.goToMenu();
});

byId<HTMLButtonElement>('btn-next-level').addEventListener('click', () => {
  sound.playClick();
  haptics.light();
  game.startNextLevel();
});

byId<HTMLButtonElement>('btn-clear-menu').addEventListener('click', () => {
  sound.playClick();
  game.goToMenu();
});

byId<HTMLButtonElement>('btn-open-shop').addEventListener('click', () => {
  sound.unlock();
  sound.playClick();
  renderShop();
  modalShop.classList.remove('hidden');
});

byId<HTMLButtonElement>('btn-close-shop').addEventListener('click', () => {
  sound.playClick();
  modalShop.classList.add('hidden');
});

tabThemes.addEventListener('click', () => {
  sound.playClick();
  shopTab = 'themes';
  renderShop();
});

tabBalls.addEventListener('click', () => {
  sound.playClick();
  shopTab = 'balls';
  renderShop();
});

byId<HTMLButtonElement>('btn-open-settings').addEventListener('click', () => {
  sound.unlock();
  sound.playClick();
  modalSettings.classList.remove('hidden');
});

byId<HTMLButtonElement>('btn-close-settings').addEventListener('click', () => {
  sound.playClick();
  modalSettings.classList.add('hidden');
});

toggleSound.addEventListener('click', () => {
  save.soundEnabled = !save.soundEnabled;
  sound.setEnabled(save.soundEnabled);
  if (save.soundEnabled) {
    sound.unlock();
    sound.playClick();
  }
  persistSave(save);
  refreshStatsUI();
});

toggleHaptics.addEventListener('click', () => {
  save.hapticsEnabled = !save.hapticsEnabled;
  haptics.setEnabled(save.hapticsEnabled);
  if (save.hapticsEnabled) haptics.light();
  sound.playClick();
  persistSave(save);
  refreshStatsUI();
});

selectLanguage.addEventListener('change', () => {
  save.language = selectLanguage.value;
  persistSave(save);
  applyTranslations();
  renderShop();
  sound.playClick();
});

byId<HTMLButtonElement>('btn-reset-progress').addEventListener('click', () => {
  sound.playClick();
  const confirmed = window.confirm(t.resetConfirm);
  if (!confirmed) return;
  save = clearSave();
  sound.setEnabled(save.soundEnabled);
  haptics.setEnabled(save.hapticsEnabled);
  game.syncSave(save);
  game.goToMenu();
  applyTranslations();
  refreshStatsUI();
  renderShop();
});

// Unlock Web Audio on any user gesture across the app
const unlockAudioOnce = () => {
  sound.unlock();
};
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true, capture: true });
window.addEventListener('touchstart', unlockAudioOnce, { passive: true, capture: true });
window.addEventListener('keydown', unlockAudioOnce, { passive: true, capture: true });

// Auto-pause when switching tabs / backgrounding iOS app
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.getState() === 'playing') {
    game.pause();
  }
});

// Initial sync
applyTranslations();
refreshStatsUI();
updateOverlays('menu');
