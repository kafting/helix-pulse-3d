import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export class HapticsEngine {
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private vibrateFallback(ms: number): void {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // Ignore unsupported environments
    }
  }

  public light(): void {
    if (!this.enabled) return;
    Haptics.impact({ style: ImpactStyle.Light }).catch(() => this.vibrateFallback(10));
  }

  public medium(): void {
    if (!this.enabled) return;
    Haptics.impact({ style: ImpactStyle.Medium }).catch(() => this.vibrateFallback(20));
  }

  public heavy(): void {
    if (!this.enabled) return;
    Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => this.vibrateFallback(35));
  }

  public success(): void {
    if (!this.enabled) return;
    Haptics.notification({ type: NotificationType.Success }).catch(() => this.vibrateFallback(40));
  }

  public error(): void {
    if (!this.enabled) return;
    Haptics.notification({ type: NotificationType.Error }).catch(() => this.vibrateFallback(60));
  }
}
