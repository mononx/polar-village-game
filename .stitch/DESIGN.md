---
name: Polar Village — Frosted Pine & Lantern Brass
colors:
  surface: '#06130e'
  surface-dim: '#040d0a'
  surface-bright: '#123026'
  surface-container-lowest: '#040d0a'
  surface-container-low: '#091b15'
  surface-container: '#0d241c'
  surface-container-high: '#132f25'
  surface-container-highest: '#1b3e31'
  on-surface: '#f5f3ea'
  on-surface-variant: '#b4cec2'
  inverse-surface: '#f5f3ea'
  inverse-on-surface: '#06130e'
  outline: '#5e7e71'
  outline-variant: '#254a3d'
  surface-tint: '#dfb860'
  primary: '#dfb860'
  on-primary: '#06130e'
  primary-container: '#3b2e13'
  on-primary-container: '#f7e5b4'
  inverse-primary: '#8e6b23'
  secondary: '#275948'
  on-secondary: '#edf6f2'
  secondary-container: '#123026'
  on-secondary-container: '#bfe0d2'
  tertiary: '#be1d3c'
  on-tertiary: '#fff1f3'
  tertiary-container: '#490914'
  on-tertiary-container: '#fecdd3'
  error: '#f43f5e'
  on-error: '#1c050a'
  error-container: '#4c0a18'
  on-error-container: '#ffe4e6'
  primary-fixed: '#f7e5b4'
  primary-fixed-dim: '#dfb860'
  on-primary-fixed: '#06130e'
  on-primary-fixed-variant: '#5a4212'
  secondary-fixed: '#d1fae5'
  secondary-fixed-dim: '#6ee7b7'
  on-secondary-fixed: '#052e16'
  on-secondary-fixed-variant: '#166534'
  tertiary-fixed: '#bae6fd'
  tertiary-fixed-dim: '#38bdf8'
  on-tertiary-fixed: '#082f49'
  on-tertiary-fixed-variant: '#0c4a6e'
  background: '#06130e'
  on-background: '#f5f3ea'
  surface-variant: '#123026'
typography:
  display-lg:
    fontFamily: Noto Serif TC
    fontSize: 28px
    fontWeight: '800'
    lineHeight: 36px
    letterSpacing: 0.06em
  headline-md:
    fontFamily: Noto Serif TC
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
    letterSpacing: 0.03em
  body-base:
    fontFamily: Noto Sans TC
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 22px
    letterSpacing: 0.01em
  body-bold:
    fontFamily: Noto Sans TC
    fontSize: 14px
    fontWeight: '700'
    lineHeight: 22px
    letterSpacing: 0.01em
  label-caps:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: '700'
    lineHeight: 16px
    letterSpacing: 0.14em
  stat-lg:
    fontFamily: JetBrains Mono
    fontSize: 44px
    fontWeight: '800'
    lineHeight: 48px
    letterSpacing: 0.04em
rounded:
  sm: 0.5rem
  DEFAULT: 0.75rem
  md: 1rem
  lg: 1.25rem
  xl: 1.5rem
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 14px
  lg: 20px
  xl: 28px
  gutter: 12px
  margin-mobile: 14px
  margin-desktop: 24px
---

# Design System: 《聖誕極地山村》Polar Village — Frosted Pine & Lantern Brass

## 1. Visual Theme & Atmosphere

《聖誕極地山村》 is a mobile-first outdoor campus mystery & tactical survival companion app designed for CUHK night-and-day gameplay. Its aesthetic language is **Alpine Brass Field Almanac**: tactile, warm lantern-lit brass hardware resting atop deep frosted pine-needle darkness, evocative of an antique polar expedition ledger and engraved mechanical pocket compass.

The system maintains a calibrated **Dual-Act Narrative Palette** without sacrificing outdoor sunlight readability (7:1+ contrast on critical numbers, timers, and primary CTAs):
- **Act I — Frosted Pine & Hearth Brass (Pre-Twist):** Deep Pine Obsidian (`#06130e`) anchored by frosted cedar layers (`#0d241c`), subtle architectural brass gridlines, and warm candlelit gold (`#dfb860`) bevels. Density is Daily-App Balanced (5/10) with crisp spatial separation and disciplined micro-motion.
- **Act II — Aurora Obsidian & Crimson Seal (Post-Twist):** Shifts smoothly into Midnight Aurora Plum (`#0d0815`) illuminated by muted crimson (`#be1d3c`) and polar aurora blue (`#1d6fc4`) accents, keeping Starlight Brass (`#dfb860`) as the unifying ceremonial metal across both acts.

## 2. Color Palette & Roles

### Primary Foundation
- **Deep Pine Obsidian** (`#06130e`) — Act I root canvas background; never pure `#000000`.
- **Recessed Pine Well** (`#040d0a`) — Inset input wells, monospace readouts, alignment tracks, and quiet recessed containers.
- **Frosted Cedar Surface** (`#0d241c`) — Elevated ledger cards and interactive panels with subtle top-edge specular highlight.
- **Midnight Aurora Plum** (`#0d0815`) — Act II root canvas background with soft crimson/aurora-blue radial ambiance.
- **Velvet Night Surface** (`#190f22`) — Act II elevated ledger cards and sticky score HUD.

### Accent & Interactive
- **Lantern Brass** (`#dfb860`) — Singular primary accent for primary CTAs, active segmented pills, focus rings, and hairline filigree rules.
- **Champagne Highlight** (`#f7e5b4`) — High-contrast display headings, active labels, and top-bevel highlights on brass buttons.
- **Burnished Bronze** (`#9e762c`) — Pressed brass depth, subtle engraved dividers, and lower button gradient stops.

### Typography & Text Hierarchy
- **Snow Parchment** (`#f5f3ea`) — Primary body copy and high-contrast values.
- **Frosted Sage** (`#b4cec2`) — Secondary subtitles, helper labels, and metadata (Act I).
- **Dusk Mist** (`#d3c1cf`) — Secondary subtitles and metadata (Act II).
- **Pine Slate** (`#6f9183`) — Muted placeholders and inactive tab icons.

### Functional States
- **Evergreen Signal** (`#34d399` / `#064e3b`) — Verified authentic seals, open routes, solved status, positive score deltas.
- **Crimson Alert** (`#fb7185` / `#6d1020`) — Closed routes, counterfeit alarms, negative coal deductions, urgent <60s timers, and Red Faction markers.
- **Polar Cobalt** (`#38bdf8` / `#0e2d56`) — Blue Faction markers and technical inspection metadata.
- **Hearth Amber** (`#fbbf24` / `#451a03`) — Cooldown warnings, 2-tap safety confirmations, and privacy-veil notices.

## 3. Typography Rules

### Font Families
- **Display & Ceremonial Headings:** `Noto Serif TC`, `Songti TC`, `PMingLiU`, serif — Used on page hero titles, modal headers, and ceremonial banners to give an authentic Polar Village Almanac identity.
- **UI & Outdoor Body Copy:** `Noto Sans TC`, system-ui, sans-serif — Clean geometric clarity at `13px–14px` with generous `1.55–1.65` line height for quick scanning while walking outdoors.
- **Telemetry, Timers & Serial Codes:** `JetBrains Mono`, ui-monospace, monospace — Strictly `tabular-nums` for countdown clocks, scores, serial numbers (`ISO/IEC 7810`), and step counters so digits never jitter.

### Hierarchy & Weights
- **Hero Display (`26px–28px`, `800`, `tracking-[0.06em]`):** Tight ceremonial presence in Champagne Highlight (`#f7e5b4`).
- **Page Header (`22px`, `800`, `tracking-tight`):** Crisp top-of-page title paired with a brass micro-label above.
- **Card Title (`14px–15px`, `800`):** High contrast against dark frosted cedar.
- **Metadata & Badges (`11px`, `700`):** Used sparingly for status indicators and counts; never oversized decorative walls of tags.

## 4. Component Stylings

### Buttons
- **Primary Brass CTA (`.pv-btn-brass`):** Tactile metallic vertical gradient (`#f6e0a5` → `#dfb860` → `#c4953b`), `1px` top inner highlight, deep Pine Obsidian text (`#06130e`), `min-h-[48px]`, `rounded-xl` (`12px`), crisp physical press (`active:translate-y-[1px] active:scale-[0.985]`). Zero neon outer glow.
- **Secondary Frosted Action (`.pv-btn-ghost`):** Translucent pine/plum surface with `1px` brass hairline border (`rgba(223,184,96,0.34)`), Champagne Highlight text, `min-h-[44px]`.
- **Segmented Controls:** Recessed well container (`#040d0a`) with crisp pill buttons; active segment fills solid Lantern Brass with Pine Obsidian ink.

### Cards & Containers
- **Hero Almanac Plaque (`.pv-hero-plaque`):** Elevated frosted surface with subtle corner brass filigree ticks (`::before` / `::after` L-brackets), top inner sheen, and balanced padding.
- **Ledger Card (`.pv-gold-card` / `.pv-twist-card`):** `rounded-2xl` (`16px`), `1px` warm brass or rose-brass hairline border, subtle glass blur (`backdrop-filter: blur(10px)`), directional dark depth shadow (`0 10px 28px rgba(0,0,0,0.42)`).
- **Recessed Well (`.pv-well`):** Darker inset container (`rgba(4,13,10,0.82)`) with `inset 0 2px 6px rgba(0,0,0,0.35)` for inputs, telemetry readouts, and grouped rows divided by `1px` hairline rules instead of nested boxes.

### Navigation & Modals
- **Bottom Dock (`NavBar`):** Frosted obsidian bar (`backdrop-blur-xl`), top hairline brass sheen, `pb-[env(safe-area-inset-bottom)]`, `min-h-[52px]` tab items with top active indicator pill and crisp `lucide-react` icons.
- **Bottom Sheet Modal (`BottomSheetModal`):** Portal `z-50` over dimmed blurred backdrop (`bg-black/75 backdrop-blur-sm`), top drag-pill visual affordance, sticky header & one-thumb close footer, spring-eased entrance.

### Domain-Specific Components
- **Expedition Telemetry Strip:** Single-tap live phase card with brass pill badge + crisp dot indicators (`emerald` open / `rose` closed) for the 3 route/facility statuses.
- **ISO/IEC 7810 Inspection Terminal (`VerifierPage`):** Monospace serial wells, live cooldown bar, security seal verdict cards, and a calibrated dual-diamond physical alignment simulator with visual slot detents.
- **GM Cockpit Timer & Privacy Veil (`GmDashboardPage`):** Large `48px` tabular countdown with live horizontal progress track, 2-tap running-clock confirmation banner, and frosted Privacy Veil with auto-hide countdown pill.

## 5. Layout Principles

- **Mobile-First Single Column (`max-w-lg mx-auto`):** Optimized for one-handed outdoor phone operation (`375px–430px` primary viewport), cleanly centered on desktop with generous edge gutters (`px-3.5` / `px-4`).
- **4px / 8px Spacing Rhythm:** Consistent `space-y-3` / `space-y-3.5` vertical cadence; avoid box-within-box clutter by using recessed wells and hairline horizontal dividers inside cards.
- **Touch Ergonomics:** Every interactive control meets `min-h-[44px]` (`48px–52px` for primary CTAs and bottom tabs) with `overscroll-behavior: none` and `select-none` on interactive chrome.
- **Reduced Motion Compliance:** Subtle CSS keyframe transitions (`transform` and `opacity` only) disabled cleanly under `@media (prefers-reduced-motion: reduce)`.

## 6. Design System Notes for Stitch Generation

### Language to Use
Describe Polar Village screens as *"a mobile-first alpine brass field almanac on deep frosted pine obsidian (`#06130e`), accented with warm lantern brass (`#dfb860`) hairlines, recessed dark wells, Noto Serif TC ceremonial display titles, and high-contrast JetBrains Mono tabular telemetry."*

### Color References
- Act I Canvas: Deep Pine Obsidian (`#06130e`) + Frosted Cedar (`#0d241c`) + Lantern Brass (`#dfb860`) + Snow Parchment (`#f5f3ea`)
- Act II Canvas: Midnight Aurora Plum (`#0d0815`) + Velvet Night (`#190f22`) + Crimson Seal (`#be1d3c`) + Polar Cobalt (`#38bdf8`) + Lantern Brass (`#dfb860`)

### Anti-Patterns (Banned)
- No pure black (`#000000`) or neon purple/cyan outer glows
- No flat repetitive identical boxes stacked 3 levels deep
- No raw OS emojis as primary navigation icons or status chrome where crisp vector icons belong
- No `h-screen` (always `min-h-[100dvh]`) and no touch targets smaller than `44px`
- No fabricated metrics, placeholder names, or spoiler copy leaked into Act I screens
