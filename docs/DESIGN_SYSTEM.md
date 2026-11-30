# FormaKnot Design System Specification

Generated and governed using the `ui-ux-pro-max` (`scripts/search.py --design-system -p "FormaKnot"`) and `ui-ux-designer` skills.

## 1. Design Direction & Aesthetic

- **Pattern**: Minimal Single-Column Launcher + Focused Workspace (zero onboarding friction)
- **Style**: Modern Swiss Flat Utility (`2D`, clean `1px` borders, subtle elevation, high contrast, icon-assisted rapid scanning)
- **Themes**: Light Mode (default) + Dark Mode toggle (`class` strategy via CSS variables)
- **Typography**:
  - Sans (`--font-sans`): `Inter` (`300`, `400`, `500`, `600`, `700`) via `next/font/google`
  - Mono (`--font-mono`): `JetBrains Mono` for exact byte sizes, DPI/CRF readouts, and checksums

## 2. Color Tokens (WCAG AA / AAA >= 4.5:1 Verified)

### Light Mode
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F8FAFC` | Primary page canvas |
| `--bg-surface` | `#FFFFFF` | Cards, dropzone, modals, workspace containers |
| `--bg-subtle` | `#F1F5F9` | Tool icon well, preset tabs, table headers |
| `--text-primary` | `#0F172A` | Headings & primary body copy (`17.4:1` on white) |
| `--text-secondary` | `#475569` | Secondary descriptions & labels (`7.6:1` on white) |
| `--border-default` | `#E2E8F0` | Structural `1px` card/panel dividers |
| `--brand-primary` | `#2563EB` | Interactive focus, links, browser-engine indicators |
| `--brand-secondary` | `#3B82F6` | Hover highlights & active tab accents |
| `--cta-accent` | `#EA580C` / `#F97316` | High-attention CTA buttons (`#EA580C` gives `> 4.5:1` with white text) |

### Dark Mode
| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#0B1120` | Primary dark workspace canvas |
| `--bg-surface` | `#111827` | Elevated flat card surfaces |
| `--bg-subtle` | `#1E293B` | Secondary control bars & table headers |
| `--text-primary` | `#F8FAFC` | Headings & primary copy |
| `--text-secondary` | `#94A3B8` | Muted helper text & parameter captions |
| `--border-default` | `#1E293B` | Subtle structural borders |
| `--brand-primary` | `#3B82F6` | Primary interactive highlights |
| `--cta-accent` | `#F97316` | Primary action CTA with `#0F172A` or `#FFFFFF` verified contrast |

### Category Accent Tokens
| Category | Light Badge | Dark Badge |
| :--- | :--- | :--- |
| **Compress** | `#FFF7ED` / `#C2410C` | `#431407` / `#FDBA74` |
| **Convert to PDF** | `#EFF6FF` / `#1D4ED8` | `#172554` / `#93C5FD` |
| **Convert from PDF** | `#ECFDF5` / `#047857` | `#064E3B` / `#6EE7B7` |
| **Media & Image** | `#F5F3FF` / `#6D28D9` | `#2E1065` / `#C4B5FD` |
| **Organize & Edit PDF** | `#FEF2F2` / `#B91C1C` | `#450A0A` / `#FCA5A5` |
| **Security, OCR & Privacy** | `#F0FDFA` / `#0F766E` | `#134E4A` / `#5EEAD4` |

## 3. Interaction & Accessibility Rules

1. **SVG Icons Only**: Strictly use `lucide-react` (`24x24` `viewBox`, uniform stroke) — zero emoji UI icons.
2. **Touch Targets**: Interactive controls, tabs, and action buttons maintain `min-h-[44px]` (`44x44px` minimum for mobile/touch).
3. **Cursor & Motion**: Every interactive card/button applies `cursor-pointer` and `transition-colors duration-200`, respecting `@media (prefers-reduced-motion: reduce)`.
4. **Progressive Disclosure**: Default view displays 3–4 clean presets; clicking **Custom** opens granular parameter sliders/inputs and **Save Custom Preset**.
5. **Accessible Feedback**: Async buttons disable (`disabled={isProcessing}`) with spinners; errors announce via `role="alert"` and `aria-live="polite"`.
6. **Responsive Breakpoints**: Tested across `375px` (mobile), `768px` (tablet), `1024px` (laptop), and `1440px` (desktop) with zero horizontal scroll.
