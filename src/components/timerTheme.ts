import type { ResolvedPlayerTimer } from '../lib/gameSchedule';

export type TimerThemeIconKey = 'alert' | 'pause' | 'clock' | 'sun' | 'sunset' | 'moon' | 'zap';

export interface TimerVisualTheme {
  surfaceClass: string;
  floatingClass: string;
  digitBoxClass: string;
  progressClass: string;
  dotClass: string;
  eyebrowClass: string;
  titleClass: string;
  eyebrowText: string;
  iconKey: TimerThemeIconKey;
  urgentPulseClass: string;
}

export function getTimerVisualTheme(timer: ResolvedPlayerTimer): TimerVisualTheme {
  if (timer.isUrgent) {
    return {
      surfaceClass:
        'bg-gradient-to-r from-[#7f0d22] via-[#b91c1c] to-[#7f0d22] border-rose-300 shadow-[0_10px_28px_rgba(225,29,72,0.5)]',
      floatingClass:
        'bg-[#7f0d22]/95 border-rose-200 text-white shadow-[0_8px_24px_rgba(225,29,72,0.55)]',
      digitBoxClass: 'bg-black/60 border-rose-200 text-white',
      progressClass: 'bg-gradient-to-r from-rose-200 via-rose-300 to-amber-200',
      dotClass: 'bg-rose-200 pv-live-dot',
      eyebrowClass: 'text-rose-100',
      titleClass: 'text-white',
      eyebrowText: timer.isFinalMinute ? '🚨 最後 1 分鐘衝刺！' : '⚠️ 最後衝刺（不足 3 分鐘）',
      iconKey: 'alert',
      urgentPulseClass: 'pv-urgent-banner',
    };
  }

  if (timer.isTimeUp) {
    return {
      surfaceClass:
        'bg-gradient-to-r from-[#4a1a05] via-[#6b2608] to-[#3f1604] border-amber-300 shadow-[0_8px_24px_rgba(0,0,0,0.48)]',
      floatingClass: 'bg-[#5c2106]/95 border-amber-300 text-amber-100 shadow-xl',
      digitBoxClass: 'bg-black/60 border-amber-300/90 text-amber-100',
      progressClass: 'bg-gradient-to-r from-amber-300 to-rose-400',
      dotClass: 'bg-amber-300',
      eyebrowClass: 'text-amber-100',
      titleClass: 'text-white',
      eyebrowText: timer.status === 'ended' ? '🏁 本場活動已結束' : '⏰ 本階段時間已到',
      iconKey: 'alert',
      urgentPulseClass: '',
    };
  }

  if (timer.isPaused) {
    return {
      surfaceClass:
        'bg-gradient-to-r from-[#452605] via-[#5c3307] to-[#3f2205] border-amber-300 shadow-[0_8px_24px_rgba(0,0,0,0.48)]',
      floatingClass: 'bg-[#4f2c06]/95 border-amber-300 text-amber-100 shadow-xl',
      digitBoxClass: 'bg-black/60 border-amber-300/90 text-amber-100',
      progressClass: 'bg-amber-300',
      dotClass: 'bg-amber-300',
      eyebrowClass: 'text-amber-100',
      titleClass: 'text-amber-50',
      eyebrowText: '⏸ 已暫停計時',
      iconKey: 'pause',
      urgentPulseClass: '',
    };
  }

  if (timer.status === 'upcoming' || timer.status === 'between') {
    return {
      surfaceClass:
        'bg-gradient-to-r from-[#0c2742] via-[#123659] to-[#0a2138] border-sky-300/85 shadow-[0_8px_24px_rgba(0,0,0,0.48)]',
      floatingClass: 'bg-[#0e2d4d]/95 border-sky-300/90 text-sky-100 shadow-xl',
      digitBoxClass: 'bg-black/55 border-sky-300/85 text-white',
      progressClass: 'bg-gradient-to-r from-sky-300 to-cyan-200',
      dotClass: 'bg-sky-300 pv-live-dot',
      eyebrowClass: 'text-sky-100',
      titleClass: 'text-white',
      eyebrowText: '⏳ 下一回合即將開始',
      iconKey: 'clock',
      urgentPulseClass: '',
    };
  }

  switch (timer.phaseKind) {
    case 'dusk':
      return {
        surfaceClass:
          'bg-gradient-to-r from-[#5c2607] via-[#7c350a] to-[#522106] border-amber-300/90 shadow-[0_8px_26px_rgba(180,83,9,0.4)]',
        floatingClass: 'bg-[#6c2d08]/95 border-amber-300 text-amber-50 shadow-xl',
        digitBoxClass: 'bg-black/55 border-amber-300 text-amber-50',
        progressClass: 'bg-gradient-to-r from-amber-300 via-orange-400 to-gold-200',
        dotClass: 'bg-amber-300 pv-live-dot',
        eyebrowClass: 'text-amber-100',
        titleClass: 'text-white',
        eyebrowText: '🌅 黃昏暗拍倒數中',
        iconKey: 'sunset',
        urgentPulseClass: '',
      };
    case 'night':
      return {
        surfaceClass:
          'bg-gradient-to-r from-[#4a0b1d] via-[#6b1029] to-[#3d0918] border-rose-400/90 shadow-[0_8px_26px_rgba(159,18,57,0.45)]',
        floatingClass: 'bg-[#5a0d23]/95 border-rose-300/90 text-rose-50 shadow-xl',
        digitBoxClass: 'bg-black/60 border-rose-300/90 text-white',
        progressClass: 'bg-gradient-to-r from-rose-400 via-crimson-400 to-amber-300',
        dotClass: 'bg-rose-300 pv-live-dot',
        eyebrowClass: 'text-rose-100',
        titleClass: 'text-white',
        eyebrowText: '🌙 夜晚警戒倒數中',
        iconKey: 'moon',
        urgentPulseClass: '',
      };
    case 'twist':
      return {
        surfaceClass:
          'bg-gradient-to-r from-[#3c0f32] via-[#581643] to-[#320c2b] border-gold-300/90 shadow-[0_8px_26px_rgba(147,51,120,0.42)]',
        floatingClass: 'bg-[#481238]/95 border-gold-300/90 text-gold-100 shadow-xl',
        digitBoxClass: 'bg-black/60 border-gold-300 text-gold-100',
        progressClass: 'bg-gradient-to-r from-rose-300 via-gold-300 to-amber-200',
        dotClass: 'bg-gold-300 pv-live-dot',
        eyebrowClass: 'text-gold-200',
        titleClass: 'text-white',
        eyebrowText: '⚡ 關鍵階段倒數中',
        iconKey: 'zap',
        urgentPulseClass: '',
      };
    case 'day':
    default:
      return {
        surfaceClass:
          'bg-gradient-to-r from-[#093624] via-[#0e4a33] to-[#083020] border-emerald-300/85 shadow-[0_8px_26px_rgba(16,185,129,0.28)]',
        floatingClass: 'bg-[#0b3f2b]/95 border-emerald-300/90 text-emerald-50 shadow-xl',
        digitBoxClass: 'bg-black/55 border-gold-300/90 text-white',
        progressClass: 'bg-gradient-to-r from-emerald-300 via-emerald-400 to-gold-300',
        dotClass: 'bg-emerald-300 pv-live-dot',
        eyebrowClass: 'text-emerald-100',
        titleClass: 'text-white',
        eyebrowText: '☀️ 日間倒數中',
        iconKey: 'sun',
        urgentPulseClass: '',
      };
  }
}
