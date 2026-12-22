# WoWDeck (Stream Deck Plugin + WoW Addon)

**Author:** Behmen | **Current Release:** `v2.0.1` (Addons `v2.0.1` / Plugin `2.0.1.0`) | **Target Clients:** World of Warcraft: Forever (Build `16001`) & World of Warcraft: Retail (`11.x / 12.x`)

**WoWDeck** connects **World of Warcraft** with your **Elgato Stream Deck** in real time. It mirrors 116 action slots, 39 static utility actions (markers, group tools, world pings, interaction, emotes, dedicated Hearthstone), and up to 20 prefix-filtered in-game macros (`WDA_` / `WDC_`) directly onto your Stream Deck keys with zero manual keybind configuration.

*Currently supported clients: **WoW: Forever (Build `16001`)** (`WoWDeckBridgeForever`) & **WoW: Retail (`11.x / 12.x`)** (`WoWDeckBridgeRetail`). Ports to other WoW clients (e.g., Classic Era) are created on request only.*

> **⚠️ Mandatory Upgrade Notice (v1 → v2):**
> **Both the Stream Deck Plugin (`v2.0.1.0`) and the WoW Addon (`WoWDeckBridgeForever` / `WoWDeckBridgeRetail` `v2.0.1`) must be updated together for Protocol v2.**
> Telemetry Protocol v2 (`242×2`) is not wire-compatible with v1 addons (`v1.0.0–v1.0.3`). If an outdated v1 addon is still running, all active Stream Deck keys automatically display an `UPDATE ADDON` warning icon and every Property Inspector displays a red CurseForge update banner.

> **Installation Channels (Both Components Required):**
> 1. **Elgato Stream Deck Plugin (`v2.0.1.0`)** – [Elgato Marketplace (Recommended – Automatic Updates)](https://marketplace.elgato.com/product/wowdeck-185b9a91-e085-475e-8c5a-4e22a2158a06) or manual `com.behmen.wowdeck_v2.0.1.streamDeckPlugin` download via [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest)
> 2. **WoW In-Game Addon (`v2.0.1`)** (`WoWDeckBridgeForever_v2.0.1.zip` or `WoWDeckBridgeRetail_v2.0.1.zip`) – [CurseForge](https://www.curseforge.com/wow/addons/wowdeckbridge) or [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest)
>
> *Note on Plugin Updates:* Because new plugin versions must pass Elgato's official review process, updates on the Elgato Marketplace can be delayed compared to CurseForge addon updates and immediate GitHub Releases.

---

## How It Works
1. **In-Game Telemetry (Protocol v2):** The WoW addon transmits live slot state, cooldowns, stacks, Hearthstone cooldown, static rotation bindings, free 255-pool keybinds, and up to 20 `WDA_`/`WDC_` macros via a tiny `242×2` physical pixel strip at `TOPLEFT (0,0)` (or the bottom left, with `/wowdeck strip bottom`; `/wowdeck strip top` moves it back; the bottom position needs a plugin version that supports it) guarded by dual-row XOR checksums (`x=240`) and end-sync markers (`x=241`). Your in-game action bars can remain completely hidden.
2. **Real-Time Display:** The Stream Deck plugin reads this optical strip in real time and renders authentic icons, status overlays, 8-bit stacks, and clockwise radial cooldown sweeps directly onto your Stream Deck keys.
3. **Zero Configuration:** No setup or manual keybinds required; only the optional strip position is saved. On login, the addon allocates free override bindings from a safe dynamic pool—just drag any of the 5 WoWDeck actions onto a Stream Deck key and play.

---

## Stream Deck Actions (5 Actions) & Features

* **1. WoW Action Slot (`116` Supported Slots, Even When Hidden):**
  * **Slot 1–96:** Action Bars 1–8 (including dynamic paging on Bar 1 when switching stances/forms).
  * **Slot 97–106:** Stance / Shapeshift Bar (1–10).
  * **Slot 107–116:** Pet Action Bar (1–10).
  * Displays authentic spell/item icons, clockwise radial cooldown sweeps (`0–120s` exact seconds, `2m`–`137m` above `120s`), Out-of-Range/Out-of-Mana indicators, and two-pass high-contrast 8-bit stack/charge badges (`0..255`).
* **2. Markers & Group Tools (`25` Static Utility Actions):**
  * **Raid Target Markers (`9`):** Star, Circle, Diamond, Triangle, Moon, Square, Cross, Skull, plus Clear Target Marker.
  * **World Markers (`9`):** 8 ground markers (`/wm [@cursor] 1..8`) plus Clear All World Markers (`/cwm all`)—requires an active party or raid.
  * **Group Tools (`2`):** Ready Check and Pull Countdown (`10s`).
  * **World Ping System (`5`):** Direct native pings (Ping, Assist/Attack, Warning, On My Way, Need Help).
* **3. Interaction & Emotes (`13` Static Utility Actions):**
  * **Interaction:** Native `INTERACTTARGET` binding (interact with current target/NPC without chat commands).
  * **Emotes (`12`):** Wave, Cheer, Dance, Salute, Point, Applaud, Thank, Yes, No, Charge, Incoming, and Follow Me via native Lua `DoEmote`.
* **4. Hearthstone (Dedicated Action):**
  * Dedicated **Hearthstone** (`item:6948`) button outside your Action Bars with live radial cooldown sweep and minute/second timer synced directly from Row 1 telemetry.
* **5. Macro (Zero-Config In-Game Macros via `WDA_` / `WDC_`):**
  * Automatically discovers and syncs up to **20** in-game macros via telemetry time-multiplexing (no `SavedVariables`), updating live on `UPDATE_MACROS` without `/reload`.

### Expanded 255-Key Dynamic Pool & In-Game Options Menu
* **Zero-Config 255-Key Dynamic Pool:** Expanded from `174` to **`255` safe bindings** (`1..255`), dynamically including `F1–F12` (excluding hard Windows system shortcuts like `ALT-F4`, `CTRL-F4`, `SHIFT-F10`, `ALT-TAB`, `CTRL-ALT-DEL`, `CTRL-SHIFT-ESC`, `ALT-ESC`) and safe `ALT-CTRL-SHIFT` combinations with strict AltGr safety (`F13–F24` remain excluded). Never overwrites `W, A, S, D, Q, E, R` or existing player bindings. Every Property Inspector displays live pool capacity (`X / 255 free`).
* **Localized In-Game Options Panel (`enUS` / `deDE` / `frFR`):** Accessible natively via WoW **Options → AddOns → WoWDeckBridge**—shows 255-key pool usage (`116 Action Slots + X Static Actions + Y Macros`), read-only Graphics CVar health, `ActionButtonUseKeyDown` synchronization (`SendInput` Down + 30ms + Up), and a one-click out-of-combat keybind resync button.
* **Resilient 3-Stage Offline-First Icon Architecture:**
  1. **Local Read-Only CASC Reader (Primary, 100% Offline):** Extracts icons directly from your local WoW installation (`<WoW-Root>\Data`) and converts `BLP2` textures to PNG in pure TypeScript.
  2. **Bundled `icon-map.json` + Static CDNs (Fallback):** 33,898 plain-text mappings resolving against static Blizzard/Zamimg CDNs (no HTML scraping).
  3. **`wago.tools` + BLP2 Conversion (Last Resort):** Protected by a `60m` negative cache, `30m` host circuit breaker, and serial request queue.
* **100% Combat-Lockdown, Secret-Value Safe & ToS Compliant:** Built specifically for WoW: Forever (Build `16001`) and Retail (`11.x / 12.x`). Reads only the `242×2` optical pixel strip (top left by default, or bottom left) and sends one hardware keystroke per physical press (`1-Click = 1-Action`).

---

## Mandatory Usage Notes & Limitations

### Macro Naming & `#showtooltip` Limitations (`WDA_` / `WDC_`)
* **Strict Uppercase Prefix & Tab Separation:**
  * **Account macros** (*General Macros* tab, slots `1–120`) **must** start with exact uppercase `WDA_`.
  * **Character macros** (*Character Specific Macros* tab, slots `121–138`) **must** start with exact uppercase `WDC_`.
  * Putting `WDA_` in the Character tab or `WDC_` in the General tab (or lowercase `wda_`/`wdc_`) will intentionally not be synced.
* **Capacity & Priority:** Up to **20 macros total** are synced across both tabs and assigned with the **lowest priority** in the 255-key pool (behind Action Slots `1–116` and the `39` static utility actions). Macros without matching prefixes consume zero pool keys.
* **Renaming Macros:** Stream Deck saves the selected macro by name; if you rename a macro in WoW, you must re-select the new name in the **Macro** Property Inspector.
* **Icon Rendering & `#showtooltip` Limitation:** Fixed macro icons and simple `#showtooltip` spell/item macros automatically display their resolved in-game icon without any text overlay. **Complex conditional macros** (for example `[@mouseover,help][harm]`) remain displayed as the `?` icon (`134400`) and do **not** provide live cooldown sweeps. If you need full dynamic conditional `#showtooltip` icons and cooldown timers, place the macro on **Action Bars 5–8** and use a regular **WoW Action Slot** key instead.

### Graphics CVars & HDR Requirement
* **Default Color Values Required:** WoWDeck requires exact unclipped 8-bit RGB values on the pixel strip (`contrast 50`, `brightness 50`, `gamma 1.0`) and **HDR disabled** (including in-game HDR via **`/console HDROutput 0`**).
* **`Panorama Forever` / `Config.wtf` Warning:** Graphics CVar addons such as **Panorama Forever** can write modified values (`contrast`, `brightness`, `gamma`) persistently into `Config.wtf`—and those values remain active even after disabling or uninstalling the addon. When non-default values are detected on login, WoWDeck shows a read-only warning dialog and chat reminder (it never overwrites your CVars automatically). Reset them in-game anytime via:
  ```text
  /console contrast 50
  /console brightness 50
  /console gamma 1
  /console HDROutput 0
  ```

---

## Screenshots

![WoWDeck Actionbar](imgs/actionbar.png)
![WoWDeck Stream Deck Menu](imgs/Streamdeckmenu.png)
![WoWDeck Stream Deck Overview](imgs/streamdeckoverview.png)

---

## Installation & Requirements

> **Note for Users:** Do **not** download the raw source code from this repository. Install the plugin via the [Elgato Marketplace](https://marketplace.elgato.com/product/wowdeck-185b9a91-e085-475e-8c5a-4e22a2158a06) or use the ready-to-install packages from [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest).

### Step 1: Install the WoW Addon (`WoWDeckBridgeForever` / `WoWDeckBridgeRetail` `v2.0.1`)
Install the matching addon via the [CurseForge App](https://www.curseforge.com/wow/addons/wowdeckbridge) or download it from [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest):
* **Forever:** `WoWDeckBridgeForever_v2.0.1.zip` → Extract to `...\World of Warcraft\_forever_\Interface\AddOns\WoWDeckBridgeForever`
* **Retail:** `WoWDeckBridgeRetail_v2.0.1.zip` → Extract to `...\World of Warcraft\_retail_\Interface\AddOns\WoWDeckBridgeRetail`

### Step 2: Install the Stream Deck Plugin (`com.behmen.wowdeck` `v2.0.1.0`)
* **Minimum Software Requirement:** **Elgato Stream Deck `7.1+`** (`SDKVersion: 3`, `Node.js 24+`).
1. **Recommended:** Install **WoWDeck** directly from the [Elgato Marketplace](https://marketplace.elgato.com/product/wowdeck-185b9a91-e085-475e-8c5a-4e22a2158a06) for automatic updates. *(Note: Marketplace updates may be delayed compared to GitHub/CurseForge due to Elgato's review process.)*
2. **Manual Alternative:** Download `com.behmen.wowdeck_v2.0.1.streamDeckPlugin` from [GitHub Releases](https://github.com/Behmen-hub/WoWDeck/releases/latest) and double-click the file to install it in the Elgato Stream Deck software. Works for both Forever and Retail.
3. Drag any **WoWDeck** action (`WoW Action Slot`, `Markers & Group Tools`, `Interaction & Emotes`, `Hearthstone`, or `Macro`) onto a key.

### Display Requirements (`v2.0.1+`)
* **Display Mode, Multi-Monitor & Spanning:** Supports **Fullscreen (Windowed) / Borderless**, **multi-monitor spanning**, **secondary monitors (including negative coordinates)**, and **classic windowed mode** via dynamic `HWND` / `ClientToScreen` / `GetDC(IntPtr.Zero)` detection with Per-Monitor DPI Awareness V2.
* **Native 1:1 Resolution:** Keep WoW non-minimized with an in-game resolution matching your native monitor resolution 1:1 (**in-game Render Scale and in-game UI Scale do not matter**).
* **No Overlays or Color Filters:** Ensure the top-left (or, if you moved the strip, bottom-left) `242×2` pixels of the WoW client area (the bottom strip starts 24 pixels in) are not physically covered by other windows or overlays (Discord, GeForce Experience, FPS counters, top-bar addons). Disable Windows HDR, Auto-HDR, GPU color filters, run **`/console HDROutput 0`** if in-game HDR is active, and keep Contrast/Brightness/Gamma at defaults (`50` / `50` / `1.0`).
* **Administrator Privileges (Windows UIPI):** If WoW runs as Administrator, the Elgato Stream Deck software must also run as Administrator.

---

## Windows SmartScreen / Antivirus Note
The Stream Deck plugin uses a lightweight native C# Windows helper to read the `242×2` pixel strip via GDI and forward keystrokes to the WoW window.
* Because the executable is not signed with a commercial Microsoft EV certificate, Windows SmartScreen may show a warning on first launch (*"Windows protected your PC"* → *More info* → *Run anyway*).
* **100% Open Source:** No memory reading and no injection. The full source code (`src/`, `com.behmen.wowdeck.sdPlugin/`, `WoWDeckBridgeForever/`, `WoWDeckBridgeRetail/`) is publicly inspectable in this repository.

---

## Repository Structure (For Developers)
* `WoWDeckBridgeForever/` – Lua in-game addon for WoW: Forever (Build `16001`).
* `WoWDeckBridgeRetail/` – Lua in-game addon for WoW: Retail (`11.x / 12.x`).
* `src/` – TypeScript source code of the Stream Deck plugin (`actions/`, `telemetry-decoder.ts`, `telemetry-manager.ts`, `icon-renderer.ts`, `static-actions.ts`, `blp-decoder.ts`, `casc-reader.ts`) & C# helper source (`src/native/Win32Helper.cs`).
* `com.behmen.wowdeck.sdPlugin/` – Stream Deck plugin structure, `manifest.json` (`SDKVersion: 3`, `MinimumVersion: "7.1"`, `Node.js 24+`), Property Inspectors (`ui/`), and assets (`icon-map.json`).
* `scripts/` – Build & utility scripts (`generate-icon-map.mjs`).
* `tests/` – Unit & integration tests (`vitest`).
* `package.json` / `tsconfig.json` – Build configuration (`npm install && npm run build`).

---

## Changelog
*(Full detailed history is maintained in `Dokumentation/changelog.md`)*

* **v2.0.1** *(Maintenance & Stability Release | Addons `v2.0.1` | Plugin `v2.0.1.0` | `2026-12-20`)*
  * **Multi-Monitor, Spanning & Windowed Mode (`Win32Helper.cs`):** Dynamic `HWND` discovery, `ClientToScreen(wowHwnd, {0,0})`, virtual-screen `GetDC(IntPtr.Zero)`, and Per-Monitor DPI Awareness V2 enable secondary monitors (including negative coordinates), spanning, and windowed mode.
  * **Rotation Anti-Aliasing & Focus/Resize Stability:** Added `ROTATION_HOLD_TICKS = 3` (`150ms` hold per static page / macro half-frame; Action Slots & Hearthstone remain at `50ms`), scaled real-time `staleMs` timeouts, `NONE_STATUS_MISS_THRESHOLD = 12` (`~750ms`), `LEGACY_V1_CONFIRM_THRESHOLD = 10` (`~625ms`), widened v2 End-Sync exclusion window (`x + 225..260`), and Case-B limit `174`.
  * **Macro & Static Action Stability:** Real-time timestamps in `MacroTelemetryAccumulator` & `RotationBindingAccumulator`, `UpdateTelemetry(advanceRotation)` remainder preservation, `1500ms` UI debounce for `NOT FOUND` & `UNBOUND`, and `pendingIconResolve` guard in Hearthstone.
* **v2.0.0** *(Major Release | Addons `v2.0.0` | Plugin `v2.0.0.0` | Stream Deck `7.1+` / `Node.js 24+` | `2026-12-07`)*
  * **Breaking Change (Protocol v2 `242×2`):** Synchronized update for both addons (`2.0.0`) and plugin (`2.0.0.0`); dual-row XOR checksums & end-sync markers, plus automatic `UPDATE ADDON` key warning and red Property Inspector banner when running an outdated v1 addon.
  * **Expanded 255-Key Dynamic Pool:** Grew from `174` to `255` safe bindings including `F1–F12` (excluding Windows system shortcuts) and `ALT-CTRL-SHIFT` combinations with AltGr protection (`F13–F24` excluded) and live `X / 255 free` telemetry in every Property Inspector.
  * **4 New Stream Deck Actions & 39 Static Utilities:** Added `Markers & Group Tools` (8 Raid Target Markers + Clear, 8 World Markers + Clear, Ready Check, 10s Pull Timer, 5 direct World Pings), `Interaction & Emotes` (`INTERACTTARGET` + 12 `DoEmote` commands), `Hearthstone` (live radial cooldown sweep), and `Macro`.
  * **Zero-Config In-Game Macros (`WDA_` / `WDC_`):** Syncs up to 20 prefix macros via telemetry time-multiplexing without `SavedVariables`, instant `UPDATE_MACROS` refresh, pure in-game icon rendering (with documented `#showtooltip` conditional limits).
  * **Localized In-Game Options & CVar Diagnostics:** Added native `Settings` panel (`enUS`, `deDE`, `frFR`), `ActionButtonUseKeyDown` synchronization, and read-only Graphics CVar startup check (`StaticPopup` + `/console` chat reminder).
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
