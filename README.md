# HoYo Deck

A Stream Deck plugin for HoYoverse games. Track your Genshin Impact, Honkai: Star Rail, and Zenless Zone Zero stats directly on your Stream Deck — with rich visual feedback, multi-account support, and encoder (dial) controls.

## Features

### Genshin Impact

- **Resin** — Real-time Original Resin count with fill-level visual overlay
- **Commissions** — Daily commission progress with animated character display
- **Expeditions** — Completed/total expeditions with character avatar icons
- **Teapot** — Serenitea Pot realm currency percentage, alerts when capped
- **Transformer** — Parametric Transformer cooldown (icon or text mode)
- **Endgame** — Spiral Abyss stars, Imaginarium Theater medals, or Stygian Onslaught difficulty — with auto-selection for the soonest-ending content
- **Banner** — Active wish banner countdown with character/weapon art (encoder support)

### Honkai: Star Rail

- **Wish Tracker** — Manual pity counter with optional automatic HoYoLAB sync for HSR Character and Light Cone Warps on Stream Deck+. Select Automatic in the HSR slot settings. Counts refresh every 5 minutes while displayed; press the dial or long-touch to refresh. Manual counts are preserved. When the dial shows "Sign in again", press it to open login and reconnect the selected account.
- **Trailblaze Power** — Real-time Trailblaze Power count with fill-level visual overlay
- **Endgame** — Memory of Chaos, Pure Fiction, Apocalyptic Shadow, or Anomaly Arbitration progress
- **Banner** — Active warp banner countdown with character/light cone art (encoder support)

### Zenless Zone Zero

- **Battery Charge** — Real-time Battery Charge count with fill-level visual overlay
- **Endgame** — Shiyu Defense, Deadly Assault, and Annihilation Simulacrum progress, Threshold Simulation score, or Lost Void bounty progress. Includes reset timers and an ending-soonest view; Threshold countdowns capped at over 42 days are excluded from auto-selection.
- **Banner** — Active Signal Search banner countdown with agent/W-Engine art (encoder support)

### Cross-Game

- **Daily Reward** — HoYoLAB daily check-in for any game, with one-press claiming
- **Redeem Codes** — Browse HoYoverse gift codes across all games and redeem manually on the official website

## Installation

### From Stream Deck Store

Coming soon to the Stream Deck Store.

### Manual Installation

1. Download the latest `.streamDeckPlugin` file from [Releases](https://github.com/fcannizzaro/hoyodeck/releases)
2. Double-click to install, or import through the Stream Deck app

### Development Setup

```bash
# Clone the repository
git clone https://github.com/fcannizzaro/hoyodeck.git
cd hoyodeck

# Install dependencies
vp install

# Open the plugin directory
cd plugin

# Link the plugin for local development
vp run link

# Start development mode (watch + rebuild)
vp run dev
```

## Setup

### Authentication

The plugin requires HoYoLAB authentication to access your game data.

1. **Log in to HoYoLAB**
   - Go to [hoyolab.com](https://www.hoyolab.com) and log in with your account

2. **Extract Cookies**
   - Open browser DevTools (F12)
   - Go to the Network tab
   - Refresh the page
   - Find any request to `hoyolab.com`
   - Copy the entire `Cookie` header value

3. **Configure Plugin**
   - Add any HoYo Deck action to your Stream Deck
   - Open the Property Inspector and navigate to account management
   - Paste the cookie string and parse it
   - Your game UIDs will be resolved automatically

The plugin supports **multiple accounts** — each action can be bound to a different HoYoLAB account.

## Actions

### Genshin Impact (7 actions)

| Action          | Description                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Resin**       | Current / max Original Resin (e.g. `45/200`) with fill gauge. Press to refresh.                                           |
| **Commissions** | Daily commission progress (e.g. `2/4`) with animated character.                                                           |
| **Expeditions** | Completed / total expeditions with character avatar circles (auto-layout for 1–5).                                        |
| **Teapot**      | Realm currency fill %. Shows alert when capped.                                                                           |
| **Transformer** | Parametric Transformer cooldown — icon mode or text countdown.                                                            |
| **Endgame**     | Spiral Abyss ★ / Imaginarium Theater 🏅 / Stygian Onslaught — with reset timer. Supports "ending soonest" auto-selection. |
| **Banner**      | Active wish banner countdown with featured art. Encoder dial cycles banners.                                              |

### Honkai: Star Rail (3 actions)

| Action               | Description                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------- |
| **Trailblaze Power** | Current / max Trailblaze Power (e.g. `150/300`) with fill gauge. Press to refresh.            |
| **Endgame**          | Memory of Chaos / Pure Fiction / Apocalyptic Shadow / Anomaly Arbitration — with reset timer. |
| **Banner**           | Active warp banner countdown with featured art. Encoder dial cycles banners.                  |

### Zenless Zone Zero (3 actions)

| Action             | Description                                                                                                                                  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Battery Charge** | Current / max Battery Charge (e.g. `120/240`) with fill gauge. Press to refresh.                                                             |
| **Endgame**        | Shiyu Defense / Deadly Assault / Annihilation Simulacrum stars, Threshold Simulation score, or Lost Void bounty progress, with reset timers. |
| **Banner**         | Active Signal Search banner countdown with featured art. Encoder dial cycles banners.                                                        |

### Cross-Game (2 actions)

| Action           | Description                                                                             |
| ---------------- | --------------------------------------------------------------------------------------- |
| **Daily Reward** | Today's HoYoLAB check-in reward for GI, HSR, or ZZZ. Press to claim.                    |
| **Redeem Codes** | Shows available code count. Press to view all codes and open official redemption links. |

## Requirements

- Stream Deck software **7.1** or later
- Windows 10+ or macOS 13+
- Node.js 24+ (for development only)

## Tech Stack

| Layer              | Technology                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------ |
| Runtime            | Node.js 24 via Stream Deck SDK 3                                                                 |
| Language           | TypeScript 6 (strict mode)                                                                       |
| Plugin Rendering   | React 19 → image via [Takumi](https://github.com/nicholasgasior/takumi-rs) (Rust-based renderer) |
| Property Inspector | React 19 + Tailwind CSS 4 (single-file HTML)                                                     |
| Data Fetching      | TanStack Query 5                                                                                 |
| Validation         | Zod 4                                                                                            |
| Bundler            | Vite+ (Vite 8 / Rolldown)                                                                        |
| Monorepo           | Vite+ tasks + pnpm workspaces                                                                    |
| Package Manager    | pnpm via Vite+                                                                                   |

## Development

### Project Structure

```
hoyodeck/
├── packages/shared/src/           # @hoyodeck/shared — shared types, validation, constants
│   ├── types/                     # GameId, HoyoAuth, settings types, Zod schemas
│   ├── cookies/                   # Cookie parsing, auth extraction, validation
│   └── games/                     # Game registry (GAMES, GAME_LABELS, configs)
│
├── plugin/src/                    # Stream Deck plugin backend
│   ├── actions/
│   │   ├── gi/                    # Genshin Impact actions (7)
│   │   ├── hsr/                   # Honkai: Star Rail actions (3)
│   │   ├── zzz/                   # Zenless Zone Zero actions (3)
│   │   └── common/               # Cross-game actions (daily-reward, redeem-code)
│   ├── api/
│   │   ├── hoyolab/              # HoYoLAB API client, DS generation, constants
│   │   ├── manager/              # Codes Server REST client (ETag caching)
│   │   └── types/                # API response types per game
│   ├── services/
│   │   ├── data-controller.ts    # Centralized polling & data store
│   │   ├── game-controllers/     # Per-game fetch orchestrators
│   │   ├── auth-validator.ts     # Auth validation service
│   │   ├── hoyolab-login.ts      # Native webview login
│   │   └── query-client.ts       # TanStack Query client
│   ├── contexts/                  # React contexts (account, data, codes)
│   ├── components/                # Shared visual components (badge, banner, endgame)
│   ├── hooks/                     # Custom hooks (blink, game-data, image)
│   └── utils/                     # Helpers (time, region, image, debug)
│
├── property-inspector/src/        # Stream Deck UI panel (React + Tailwind)
│   ├── panels/                    # Settings panels per action type
│   ├── components/                # Reusable UI components
│   ├── hooks/                     # Stream Deck PI communication hook
│   ├── constants/                 # Game icons and labels
│   └── assets/                    # Game artwork
│
└── plugin/com.fcannizzaro.hoyodeck.sdPlugin/
    └── manifest.json              # Stream Deck plugin manifest
```

### Architecture

The plugin uses a **React-on-Stream-Deck** architecture via [`@fcannizzaro/streamdeck-react`](https://github.com/fcannizzaro/streamdeck-react):

- Each action is a **React component** rendered to a Stream Deck key image via [Takumi](https://github.com/nicholasgasior/takumi-rs) (a Rust-based image renderer)
- A centralized **DataController** polls the HoYoLAB API every 5 minutes and pushes updates to subscribed actions
- Per-game **GameControllers** orchestrate multiple API calls with `Promise.allSettled` for fault isolation
- **Multi-account** support — each action can be bound to a different HoYoLAB account
- The Property Inspector is a **single-file React + Tailwind CSS** app bundled via `vite-plugin-singlefile`

### Scripts

| Script             | Description                             |
| ------------------ | --------------------------------------- |
| `vp run dev`       | Watch the plugin and property inspector |
| `vp run build`     | Type-check and build all workspaces     |
| `vp run typecheck` | Type-check all workspaces               |

TypeScript stays on 6.0.3 because `@fcannizzaro/streamdeck-react` requires TypeScript 6
and the website's `astro check` does not support TypeScript 7 yet. The website shares
the root pnpm workspace and lockfile. Run `vp run website#build` to build it alone.

The plugin enables the SDK 3 legacy settings-event behavior so startup settings
reads still trigger pending login cleanup and account validation.

After `vp run build`, run `vp test --run` to check production startup
against a local mock Stream Deck connection. These checks use synthetic settings.

## Contributing

Contributions are welcome! Whether it's a bug fix, a new game action, or a UI improvement — we'd love your help.

### How It Works

HoYo Deck is a **pnpm monorepo** with four workspace packages:

| Package              | Path                  | Description                                                                                                                                                                   |
| -------------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@hoyodeck/shared`   | `packages/shared/`    | Shared types, Zod schemas, cookie utilities, and game constants. Has **no build step** — consumers import `.ts` source directly.                                              |
| `plugin`             | `plugin/`             | Stream Deck plugin backend. React components are rendered to key images via [Takumi](https://github.com/nicholasgasior/takumi-rs) (a Rust-based renderer), not a browser DOM. |
| `property-inspector` | `property-inspector/` | Stream Deck settings UI panel. A React + Tailwind CSS app bundled as a single HTML file via `vite-plugin-singlefile`.                                                         |
| `website`            | `website/`            | Astro marketing website.                                                                                                                                                      |

Data flows like this: the **plugin** polls the HoYoLAB API on a 5-minute interval via a centralized `DataController`, which pushes updates to subscribed actions. Each action is a React component that renders to a Stream Deck key/dial image. The **Property Inspector** communicates with the plugin over the Stream Deck SDK messaging bridge to configure accounts and action settings.

### Getting Started

```bash
# 1. Fork and clone
git clone https://github.com/<your-username>/hoyodeck.git
cd hoyodeck

# 2. Install dependencies (Vite+ is required)
vp install

# 3. Link the plugin for local Stream Deck development
cd plugin
vp run link
cd ..

# 4. Start development mode (watches the plugin and property inspector)
vp run dev
```

> **Prerequisites:** [Vite+](https://viteplus.dev/guide/), Node.js 24.11+, and the [Stream Deck](https://developer.elgato.com/documentation/stream-deck/) desktop app.

### Available Scripts

Run these from the **repository root**:

| Script             | Description                                     |
| ------------------ | ----------------------------------------------- |
| `vp run dev`       | Watch the plugin and property inspector (Vite+) |
| `vp run build`     | Type-check and build all workspaces             |
| `vp run typecheck` | Type-check all workspaces without building      |
| `vp run format`    | Format code with Vite+                          |

### Submitting Changes

1. **Fork** the repository and create a **feature branch** from `main`
   ```bash
   git checkout -b feat/my-feature
   ```
2. **Make your changes** — keep commits focused and descriptive
3. **Verify your work** before pushing:
   ```bash
   vp run typecheck   # must pass with no errors
   vp run build       # must build successfully
   ```
4. **Push** your branch and open a **Pull Request** against `main`

### Coding Guidelines

The project follows strict TypeScript conventions documented in [`AGENTS.md`](./AGENTS.md). The key principles are:

- **Simplicity** — prefer readable code over clever abstractions; keep functions small (<20 lines)
- **Type safety** — no `any`; use Zod for runtime validation; discriminated unions for state
- **Feature-based organization** — code is organized by game/domain (`gi/`, `hsr/`, `zzz/`), not by type
- **Shared code** — types, schemas, and utilities shared across packages go in `@hoyodeck/shared`
- **Plugin styling** — action components use Tailwind classes (not inline styles) resolved by Takumi; see the theme system in `plugin/src/theme.css`
- **Error handling** — graceful degradation with fallback displays; use `Promise.allSettled` for non-critical operations

### Where to Put Things

| What you're adding         | Where it goes                                      |
| -------------------------- | -------------------------------------------------- |
| New game action            | `plugin/src/actions/<game>/` — one file per action |
| API response types         | `plugin/src/api/types/<game>.ts`                   |
| Shared types or schemas    | `packages/shared/src/types/`                       |
| Cookie / auth utilities    | `packages/shared/src/cookies/`                     |
| Settings panel UI          | `property-inspector/src/panels/`                   |
| Reusable plugin components | `plugin/src/components/`                           |
| Reusable PI components     | `property-inspector/src/components/`               |

## Support

- GitHub Issues: [Report bugs or request features](https://github.com/fcannizzaro/hoyodeck/issues)

## Disclaimer

This project is not affiliated with, endorsed by, or associated with COGNOSPHERE PTE. LTD. (HoYoverse), miHoYo, or any of their subsidiaries. All game titles, trademarks, and registered trademarks mentioned in this project are the property of their respective owners.

## License

Apache 2.0

### Multiple servers and China accounts

Choose **HoYoLAB (Global)** or **MiYouShe (China)** when adding an account. Log in or paste cookies for that service, then save. HoYo Deck discovers linked characters for Genshin Impact, Honkai: Star Rail, and Zenless Zone Zero.

After validation, edit the account to choose a character per game. The selector shows its server, nickname, and UID. Use **Add another region** on an account card to reuse its login in a separate entry, select the other characters, and give the entry a name such as "Main Europe". Assign each entry to the keys or dials that should show it. Existing entries keep their selected UIDs when refreshed.

China accounts use MiYouShe game records and daily check-in. For linked Genshin Impact characters, HoYo Deck enables Real-Time Notes when MiYouShe reports that they are disabled, then retries the stamina request once. Redeem gift codes in-game for China accounts; the browser redemption flow is intended for Global accounts.

### Troubleshooting game data

If an action stays on its background image, press the key to refresh, then check the newest log file in:

- Windows: `%APPDATA%\Elgato\StreamDeck\Plugins\com.fcannizzaro.hoyodeck.sdPlugin\logs`
- macOS: `~/Library/Application Support/com.elgato.StreamDeck/Plugins/com.fcannizzaro.hoyodeck.sdPlugin/logs`

Search for `[HoyolabClient] Request failed`, `[hsr] Failed to fetch`, or `[EndgameKey] Failed to format`. Request failures include the service region, endpoint, HTTP status when available, and API `retcode` when present. Fetch and formatting failures identify the affected game and mode. These diagnostics are included in normal releases and omit request headers, bodies, account UIDs, and upstream error messages. Share only the relevant lines when reporting a problem, and review them for personal information first.
