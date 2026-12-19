# AquaSense Branding & Material Design 3 System

**Source:** APT Discord `#branding` channel + Material Design 3 (M3 Expressive) guidelines.

## Identity & Assets
- **Name:** AquaSense
- **Tagline:** *Intelligence That Flows.*
- **Slogan:** *Sense Beyond Sight.*
- **Iconmark (SVG):** [aquasense-logo.svg](../apps/web/public/aquasense-logo.svg) & favicon [icon.svg](../apps/web/src/app/icon.svg) (`#009FE3` droplet with `#00B4D8` sensor lens cutout)

## Color Tokens

| Role | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| **Background / Surface** | `--md-sys-color-background` | `#F7F8F8` | App canvas and page shell |
| **Surface Container Lowest** | `--md-sys-color-surface-container-lowest` | `#FFFFFF` | Primary cards, sidebars, drawers |
| **Surface Container Low** | `--md-sys-color-surface-container-low` | `#F0F4F7` | Tonal panels, inactive pills, input backgrounds |
| **Foreground / On-Surface** | `--md-sys-color-on-surface` | `#000000` | Primary headings and body text |
| **On-Surface Variant** | `--md-sys-color-on-surface-variant` | `#44474E` | Secondary labels, timestamps, metadata |
| **Primary** | `--md-sys-color-primary` | `#006689` | Filled buttons, active nav pills, key indicators, sliders |
| **On-Primary** | `--md-sys-color-on-primary` | `#FFFFFF` | Text/icons on Primary fills |
| **Primary Container** | `--md-sys-color-primary-container` | `#C2E8FF` | Tonal buttons, selected chips, active sidebar highlights, progress tracks |
| **On-Primary Container** | `--md-sys-color-on-primary-container` | `#001E2B` | Text/icons on Primary Container |
| **Secondary** | `--md-sys-color-secondary` | `#605A7D` | Secondary actions, AI/System-2 accents, lab badges |
| **On-Secondary** | `--md-sys-color-on-secondary` | `#FFFFFF` | Text/icons on Secondary fills |
| **Secondary Container** | `--md-sys-color-secondary-container` | `#E6DEFF` | AI narrative chips, System-2 badges, lab verification pills |
| **On-Secondary Container** | `--md-sys-color-on-secondary-container` | `#1C1736` | Text/icons on Secondary Container |
| **Outline Variant** | `--md-sys-color-outline-variant` | `#DFE3E7` | Subtle 1px card/table dividers |

### Semantic Water Safety Status Tokens (M3 Tonal Harmonized)
- **Safe:** Fill `#D8F3E5`, Text `#0D4A2B`, Accent `#1B7F4C`
- **Moderate / Watch:** Fill `#FEF3C7`, Text `#78350F`, Accent `#B45309`
- **High Risk:** Fill `#FFEDD5`, Text `#7C2D12`, Accent `#C2410C`
- **Critical / Lab-Confirmed Contamination:** Fill `#FFDAD6`, Text `#410002`, Accent `#BA1A1A`
- **Hardware Maintenance (Isolated):** Fill `#E6DEFF` / `#E2E8F0`, Text `#334155`, Accent `#475569`

## Shape, Elevation & Typography (M3 Expressive)
- **Corner Radii:** Large rounded surfaces (`24px` / `rounded-3xl` for main panels, `16px` / `rounded-2xl` for inner cards, `9999px` / `rounded-full` for buttons, segmented tabs, filter chips, and status pills).
- **Elevation:** Tonal surface layering (`#F7F8F8` canvas → `#FFFFFF` cards → `#F0F4F7` inset containers) with crisp `1px` outline-variant borders instead of heavy drop shadows.
- **Typography:** Clean geometric/humanist sans (`Plus Jakarta Sans` / `Inter` / `Roboto` fallback) with clear M3 type scale (Headline, Title, Body, Label) and `tabular-nums` for all water quality telemetry (`pH`, `NTU`, `mg/L`, `°C`, `confidenceScore`, `predictedTimeToBreachMinutes`).
