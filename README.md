# WoWDeck (Stream Deck Plugin + WoW Addon)

**Author:** Behmen | **Current Release:** `v1.0.5` (Addons `v1.0.3` / Plugin `v1.0.5`) | **Target Clients:** World of Warcraft: Forever (Build `16001`) & World of Warcraft: Retail (`11.x / 12.x`)

**WoWDeck** connects **World of Warcraft** with your **Elgato Stream Deck** in real time. It mirrors action bars, icons, cooldowns (including a smooth clockwise radial sweep), range/mana states, and stack/charge counts (`0..255`) directly onto your Stream Deck keys with zero manual keybind configuration.

*Currently supported clients: **WoW: Forever (Build `16001`)** (`WoWDeckBridgeForever`) & **WoW: Retail (`11.x / 12.x`)** (`WoWDeckBridgeRetail`). Ports to other WoW clients (e.g., Classic Era) are created on request only.*

> **Important – Both Components Required:**
> 1. **Elgato Stream Deck Plugin (`v1.0.5`)** – [Elgato Marketplace (Recommended – Automatic Updates)](https://marketplace.elgato.com/product/wowdeck-185b9a91-e085-475e-8c5a-4e22a2158a06) or manual `.streamDeckPlugin` download via [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest)
> 2. **WoW In-Game Addon (`v1.0.3`)** (`WoWDeckBridgeForever` for Forever or `WoWDeckBridgeRetail` for Retail) – [CurseForge](https://www.curseforge.com/wow/addons/wowdeckbridge) or [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest)
>
> *Note on Plugin Updates:* Because new plugin versions must pass Elgato's official review process, updates on the Elgato Marketplace can be delayed compared to CurseForge addon updates and immediate GitHub Releases.

---

## How It Works
1. **In-Game Telemetry:** The WoW addon mirrors all 116 action slots (icons, cooldowns, range, mana, stacks) via a tiny `234×2` physical pixel strip in the top-left corner (`0,0`). In-game action bars can remain completely hidden.
2. **Real-Time Display:** The Stream Deck plugin reads this optical strip in real time and renders your abilities smoothly onto your Stream Deck keys, including a radial cooldown sweep.
3. **Zero Configuration:** No macros or manual keybinds needed. On login, the addon automatically allocates free override keybindings from a safe pool. Just drag the action onto a Stream Deck key and play.

---

## Features
* **Zero-Config Dynamic Keybindings:** Automatically allocates free key combinations on login from a pool of 174 safe bindings without overwriting protected or existing player keys (`W, A, S, D, Q, E, R`, etc.).
* **116 Supported Slots (Even When Hidden):**
  * **Slot 1–96:** Action Bars 1–8 (including dynamic paging on Bar 1 when switching stances/forms)
  * **Slot 97–106:** Stance / Shapeshift Bar (1–10)
  * **Slot 107–116:** Pet Action Bar (1–10)
* **Authentic Visuals & Smooth Radial Cooldown:** Smooth clockwise semi-transparent cooldown sweep with crisp pure-white numbers (exact seconds up to `120s`, minute display `2m`–`137m` above `120s`), Out-of-Range and Out-of-Mana indicators, and high-contrast 8-bit stack/charge badges (`0..255`).
* **Resilient 3-Stage Offline-First Icon Architecture:**
  1. **Local Read-Only CASC Reader (Primary, 100% Offline):** Extracts icons directly from your local WoW installation (`<WoW-Root>\Data`) and converts `BLP2` textures to PNG in pure TypeScript.
  2. **Bundled `icon-map.json` + Static CDNs (Fallback):** 33,898 plain-text mappings resolving against static Blizzard/Zamimg CDNs (no HTML scraping).
  3. **`wago.tools` + BLP2 Conversion (Last Resort):** Protected by a `60m` negative cache, `30m` host circuit breaker, and serial request queue.
* **Multi-Resolution Support:** Automatic 1:1 physical pixel scaling for all native resolutions (`1080p`, `1440p`, `4K`, `8K` at `100%` render scale) with self-healing layout recalibration.
* **100% Combat-Lockdown & Secret-Value Safe:** Built specifically for WoW: Forever (Build `16001`) and Retail (`11.x / 12.x`)—zero Lua errors in combat.
* **100% ToS Compliant:** Reads only the `234×2` optical pixel strip at `(0,0)` and sends exactly one hardware keystroke per physical button press (`1-Click = 1-Action`). No memory reading, no injection, no automation.

---

## Screenshots

![WoWDeck Actionbar](imgs/actionbar.png)
![WoWDeck Stream Deck Menu](imgs/Streamdeckmenu.png)
![WoWDeck Stream Deck Overview](imgs/streamdeckoverview.png)

---

## Installation & Requirements

> **Note for Users:** Do **not** download the raw source code from this repository. Install the plugin via the [Elgato Marketplace](https://marketplace.elgato.com/product/wowdeck-185b9a91-e085-475e-8c5a-4e22a2158a06) or use the ready-to-install packages from [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest).

### Step 1: Install the WoW Addon (`WoWDeckBridgeForever` / `WoWDeckBridgeRetail`)
Install the matching addon via the [CurseForge App](https://www.curseforge.com/wow/addons/wowdeckbridge) or download it from [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest):
* **Forever:** `WoWDeckBridgeForever_v1.0.3.zip` → Extract to `...\World of Warcraft\_forever_\Interface\AddOns\WoWDeckBridgeForever`
* **Retail:** `WoWDeckBridgeRetail_v1.0.3.zip` → Extract to `...\World of Warcraft\_retail_\Interface\AddOns\WoWDeckBridgeRetail`

### Step 2: Install the Stream Deck Plugin (`com.behmen.wowdeck`)
1. **Recommended:** Install **WoWDeck** directly from the [Elgato Marketplace](https://marketplace.elgato.com/product/wowdeck-185b9a91-e085-475e-8c5a-4e22a2158a06) for automatic updates. *(Note: Marketplace updates may be delayed compared to GitHub/CurseForge due to Elgato's review process.)*
2. **Manual Alternative:** Download `com.behmen.wowdeck_v1.0.5.streamDeckPlugin` from [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest) and double-click the file to install it in the Elgato Stream Deck software. Works for both Forever and Retail.
3. Drag the **"WoW Action Slot"** action from the **WoWDeck** category onto a key and select your Action Bar + Slot (`1–116`).

### Display Requirements
* **Display Mode:** Must run in **Fullscreen** or **Windowed (Maximized) / Borderless** mode. Classic floating windowed mode (with visible Windows title bar and borders) is not supported.
* **Native 1:1 Resolution (`100%` Render Scale):** In-game resolution must match your primary monitor's native resolution at `100%` Render Scale and `100%` Windows DPI scaling (no upscaling/downscaling).
* **No Overlays or Color Filters on `(0,0)`:** Ensure the top-left corner is not covered by overlays (Discord, GeForce Experience, FPS counters, top-bar addons) and keep HDR, Auto-HDR, GPU color filters, and in-game Gamma/Contrast/Brightness at default values.
* **Administrator Privileges (Windows UIPI):** If WoW runs as Administrator, the Elgato Stream Deck software must also run as Administrator.

---

## Windows SmartScreen / Antivirus Note
The Stream Deck plugin uses a lightweight native C# Windows helper to read the `234×2` pixel strip via GDI and forward keystrokes to the WoW window.
* Because the executable is not signed with a commercial Microsoft EV certificate, Windows SmartScreen may show a warning on first launch (*"Windows protected your PC"* → *More info* → *Run anyway*).
* **100% Open Source:** No memory reading and no injection. The full source code (`src/`, `com.behmen.wowdeck.sdPlugin/`, `WoWDeckBridgeForever/`, `WoWDeckBridgeRetail/`) is publicly inspectable in this repository.

---

## Repository Structure (For Developers)
* `WoWDeckBridgeForever/` – Lua in-game addon for WoW: Forever (Build `16001`).
* `WoWDeckBridgeRetail/` – Lua in-game addon for WoW: Retail (`11.x / 12.x`).
* `src/` – TypeScript source code of the Stream Deck plugin & C# helper source code.
* `com.behmen.wowdeck.sdPlugin/` – Stream Deck plugin structure, manifest, Property Inspector & assets.
* `scripts/` – Build & utility scripts (`generate-icon-map.mjs`).
* `tests/` – Unit & integration tests.
* `package.json` / `tsconfig.json` – Build configuration (`npm install && npm run build`).

---

## Changelog
*(Full detailed history is maintained in `Dokumentation/changelog.md`)*

* **v1.0.5** *(Plugin-only Update | Addons `v1.0.3` | Plugin `v1.0.5`)*
  * Elgato Marketplace revision: converted sidebar category (`28×28` / `56×56`) and action (`20×20` / `40×40`) icons to pure white (`#FFFFFF`) on a transparent background.
* **v1.0.4** *(Addons `v1.0.3` | Plugin `v1.0.4`)*
  * **Resilient 3-Stage Icon Architecture:** Added local read-only CASC reader (`src/casc-reader.ts`), pure-TS `BLP2`-to-PNG decoder (`src/blp-decoder.ts`), zero-config WoW path detection (`Win32Helper.cs`), bundled `icon-map.json` (33,898 mappings), and `wago.tools` BLP2 fallback. Removed Wowhead HTML scraping and added negative caching, host circuit breaker, and serial request queue.
  * **8-Bit Stack / Charge Telemetry (`0..255`):** Extended telemetry strip to `234×2` (Row 1 green channel) with Row 0 3-bit backward compatibility.
* **v1.0.3** *(Plugin-only Update | Addons `v1.0.2` | Plugin `v1.0.3`)*
  * Improved bottom-right stack/charge legibility via QtSvg two-pass text rendering, rounded dark pill background (`fill-opacity="0.72"`), dynamic sizing (`36px`/`34px`/`28px`), and top Z-order.
* **v1.0.2** *(Addons `v1.0.2` | Plugin `v1.0.2`)*
  * Lowered cooldown byte threshold from `240s` to `120s` (supports minute display up to `137m` / `8220s`) with dynamic SVG font scaling.
  * Official initial release of **`WoWDeckBridgeRetail`** for WoW: Retail (`11.x / 12.x`).
* **v1.0.1** *(Addon `v1.0.1` | Plugin `v1.0.1`)*
  * 1:1 multi-resolution physical pixel scaling (`1080p`, `1440p`, `4K`, `8K`), auto-recovery on resolution change, extended cooldown display (`>240s` up to `19m`), and clearer Property Inspector action bar labels.
* **v1.0.0** *(Addon `v1.0.0` | Plugin `v1.0.0`)*
  * Initial release for WoW: Forever (Build `16001`).
