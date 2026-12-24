# DESIGN.md — ig-agy-bridge

Adapted from `awesome-design-md` (`vercel/DESIGN.md`) with WCAG AA+ contrast adjustments and a single dark interactive stage for the 21st.dev `ContainerScroll` component (`id: 1081`).

## Visual Direction
- **Canvas:** Architectural pure white (`#FFFFFF`) paired with quiet soft surfaces (`#FAFAFA`) and crisp 1px hairlines (`#E5E5E5`).
- **Focal Boldness (One Place):** A single dark interactive DM + pipeline stage (`#141416` shell, `#1D1D21` panel) mounted inside the 3D scroll-tilted 21st.dev `ContainerScroll` component. Surrounding sections stay quiet, structured, and free of floating shadow-card clutter.
- **Typography:** `Geist` (UI/display, clean geometric sans) + `Geist Mono` (commands, paths, webhook events).

## Color Tokens (`:root`)
| Token | Hex | Role | Contrast on Canvas |
|---|---|---|---|
| `--bg-canvas` | `#FFFFFF` | Page background | — |
| `--bg-surface` | `#FAFAFA` | Subtle recessed surfaces & code blocks | — |
| `--bg-surface-strong` | `#F4F4F5` | Active pills & secondary button hover | — |
| `--ink-primary` | `#171717` | Headlines, primary ink, primary CTA fill | 17.9:1 |
| `--ink-secondary` | `#525252` | Body copy & descriptions | 7.7:1 |
| `--ink-muted` | `#666666` | Captions & secondary metadata | 5.7:1 |
| `--border-hairline` | `#E5E5E5` | Structural 1px dividers | — |
| `--border-strong` | `#B8B8B8` | Focus & hover border | — |
| `--accent-signal` | `#005CC5` | Links, active states, focus rings | 6.3:1 |
| `--accent-soft` | `#EBF3FF` | Subtle active pill tint | — |
| `--stage-shell` | `#141416` | Dark interactive stage outer bezel | — |
| `--stage-panel` | `#1D1D21` | Dark stage inner pane | — |
| `--stage-border` | `#2E2E34` | Dark stage hairline divider | — |
| `--stage-ink` | `#F5F5F7` | Dark stage primary text | 15.6:1 on `#1D1D21` |
| `--stage-muted` | `#A1A1AA` | Dark stage secondary text | 6.6:1 on `#1D1D21` |
| `--stage-accent` | `#38BDF8` | Dark stage active trace highlight | 9.8:1 on `#1D1D21` |
| `--stage-ok` | `#4ADE80` | Dark stage verified check status | 10.6:1 on `#1D1D21` |

## Anti-Slop & Motion Guardrails
- No raw hex literals inside React components — every color references `:root` CSS variables.
- Eyebrows appear in at most two places (hero category and feature section), in sentence case.
- Numbered markers appear only on the real 5-step setup sequence.
- All icons are crisp `lucide-react` SVGs — zero emojis as UI chrome.
- Motion uses `motion/react` with `<MotionConfig reducedMotion="user">` and `useReducedMotion()` inside `ContainerScroll`.
