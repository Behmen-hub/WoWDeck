/**
 * Binary RGB Telemetry Protocol Encoder, Decoder, Sync-Scanner & Dynamic Zero-Collision Key Pool
 * for WoWDeck (234x1 Pixel Strip @ TOPLEFT 0,0 for 116 Slots)
 *   Index 1-12:    Aktionsleiste 1 -> WoW Action-Slots 1..12
 *   Index 13-24:   Aktionsleiste 2 -> WoW Action-Slots 61..72
 *   Index 25-36:   Aktionsleiste 3 -> WoW Action-Slots 49..60
 *   Index 37-48:   Aktionsleiste 4 -> WoW Action-Slots 25..36
 *   Index 49-60:   Aktionsleiste 5 -> WoW Action-Slots 37..48
 *   Index 61-72:   Aktionsleiste 6 -> WoW Action-Slots 145..156
 *   Index 73-84:   Aktionsleiste 7 -> WoW Action-Slots 157..168
 *   Index 85-96:   Aktionsleiste 8 -> WoW Action-Slots 169..180
 *   Index 97-106:  Haltungsleiste  -> Stance-Slots 1..10
 *   Index 107-116: Begleiterleiste -> Pet-Slots 1..10
 *
 * Dynamic Runtime Key Allocation (Zero-Collision):
 *   WoW allocates unused keys from CANDIDATE_KEY_POOL (1..174) at runtime
 *   and transmits the assigned keyPoolIndex in the Blue channel of Pixel 2.
 */

export interface RGBPixel {
    r: number;
    g: number;
    b: number;
}

export interface SlotStatusFlags {
    hasAction: boolean;
    isUsable: boolean;
    notEnoughMana: boolean;
    outOfRange: boolean;
    onCooldown: boolean;
}

export interface DecodedSlotTelemetry extends SlotStatusFlags {
    slot: number;
    fileDataId: number;
    cooldown: number;
    /**
     * Floating-point remaining cooldown ratio (0.0 to 1.0, i.e. rem / totalDuration)
     * with sub-second millisecond precision.
     */
    cooldownProgress?: number;
    /**
     * Total cooldown duration in seconds when transmitted by WoWDeckBridge.lua.
     */
    cooldownTotalDuration?: number;
    stacks: number;
    rawMask: number;
    keyPoolIndex: number;
}

export interface CandidateKeyEntry {
    poolIndex: number;
    slot: number;
    keyName: string;
    vkCode: number;
    isExtendedKey: boolean;
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    wowComboString: string;
}

export type SlotKeyBinding = CandidateKeyEntry;

export const MAX_ACTION_SLOTS = 116;
export const MAX_CANDIDATE_POOL_SIZE = 255;
export const TELEMETRY_STRIP_WIDTH = 234; // Legacy v1 width: 2 Start Sync + 116 * 2 Slot pixels
export const TELEMETRY_PROTOCOL_VERSION = 2;
export const TELEMETRY_STRIP_WIDTH_V2 = 242; // 2 Start Sync + 232 Slot pixels + 6 v2 Extension pixels + 1 XOR Checksum + 1 End Sync
export const TELEMETRY_ROTATION_SLOTS_PER_FRAME = 4;
export const MAX_PREFIX_MACROS = 20;
export const MACRO_QUESTION_MARK_ICON_ID = 134400;

export const SYNC_HEADER_0: Readonly<RGBPixel> = Object.freeze({ r: 18, g: 52, b: 86 }); // 0x12, 0x34, 0x56
export const SYNC_HEADER_1: Readonly<RGBPixel> = Object.freeze({ r: 120, g: 154, b: 188 }); // 0x78, 0x9A, 0xBC
export const SYNC_HEADER_ROW1: Readonly<RGBPixel> = Object.freeze({ r: 188, g: 154, b: 120 }); // Row 1 sub-second cooldown progress marker
export const SYNC_END_ROW0: Readonly<RGBPixel> = Object.freeze({ r: 86, g: 52, b: 18 }); // Row 0 End Sync marker (x=241)
export const SYNC_END_ROW1: Readonly<RGBPixel> = Object.freeze({ r: 120, g: 188, b: 154 }); // Row 1 End Sync marker (x=241)

export type WoWClientType = "forever" | "retail";

export interface HearthstoneTelemetry {
    hasHearthstone: boolean;
    isUsable: boolean;
    onCooldown: boolean;
    cooldown: number;
    cooldownProgress: number;
    cooldownTotalDuration: number;
}

export interface RotationBindingEntry {
    actionId: number;
    keyPoolIndex: number;
}

export type MacroScope = "account" | "character";

export interface DecodedMacroTelemetry {
    macroSlot: number;
    scope: MacroScope;
    name: string;
    iconFileDataId: number;
    keyPoolIndex: number;
}

export interface MacroTelemetryPacket {
    part: 0 | 1;
    generationParity: 0 | 1;
    macroSlot: number;
    scope: MacroScope;
    keyPoolIndex: number;
    suffixByteLen?: number;
    iconFileDataId?: number;
    chunkBytes: number[];
}

export interface TelemetryFrameMeta {
    protocolVersion: number;
    clientType: WoWClientType;
    freeKeybinds: number;
    rotationTotalCount: number;
    rotationFrameIndex: number;
}

export interface DecodedTelemetryFrame {
    slots: DecodedSlotTelemetry[];
    syncX: number;
    syncY: number;
    meta?: TelemetryFrameMeta;
    hearthstone?: HearthstoneTelemetry;
    rotationEntries?: RotationBindingEntry[];
    macroTotalCount?: number;
    macroPacket?: MacroTelemetryPacket | null;
}

export interface ScanDecodeOptions {
    allowLegacyV1?: boolean;
}

export type TelemetryScanStatus = "v2" | "legacy_v1" | "none";

export interface LegacyV1DetectionResult {
    syncX: number;
    syncY: number;
}

export interface TelemetryScanResult {
    status: TelemetryScanStatus;
    frame: DecodedTelemetryFrame | null;
    legacyV1Detected: boolean;
    legacySyncX?: number;
    legacySyncY?: number;
}

export const STATUS_BITS = Object.freeze({
    HAS_ACTION: 1 << 0, // 1
    IS_USABLE: 1 << 1, // 2
    NOT_ENOUGH_MANA: 1 << 2, // 4
    OUT_OF_RANGE: 1 << 3, // 8
    ON_COOLDOWN: 1 << 4, // 16
});

/**
 * Base WoW Action-Slot IDs for Action Bars 1 to 8.
 */
export const ACTION_BAR_BASE_WOW_SLOTS: ReadonlyArray<number> = Object.freeze([
    1, // Aktionsleiste 1 (Index 1-12)   -> WoW Slots 1-12
    61, // Aktionsleiste 2 (Index 13-24)  -> WoW Slots 61-72
    49, // Aktionsleiste 3 (Index 25-36)  -> WoW Slots 49-60
    25, // Aktionsleiste 4 (Index 37-48)  -> WoW Slots 25-36
    37, // Aktionsleiste 5 (Index 49-60)  -> WoW Slots 37-48
    145, // Aktionsleiste 6 (Index 61-72) -> WoW Slots 145-156
    157, // Aktionsleiste 7 (Index 73-84) -> WoW Slots 157-168
    169, // Aktionsleiste 8 (Index 85-96) -> WoW Slots 169-180
]);

/**
 * Maps a Stream Deck Action Bar Index (1..96) to its true WoW Action Slot ID.
 * Returns null for Stance (97..106) and Pet (107..116) indices.
 */
export function getWoWActionSlotForStreamDeckIndex(sdIndex: number): number | null {
    if (sdIndex < 1 || sdIndex > 96) {
        return null;
    }
    const barIdx = Math.floor((sdIndex - 1) / 12); // 0..7
    const btnOffset = (sdIndex - 1) % 12; // 0..11
    return ACTION_BAR_BASE_WOW_SLOTS[barIdx] + btnOffset;
}

export interface VirtualKeyDefinition {
    keyName: string;
    vkCode: number;
    isExtendedKey: boolean;
}

export const BASE_KEYS_41: ReadonlyArray<VirtualKeyDefinition> = Object.freeze([
    { keyName: "1", vkCode: 0x31, isExtendedKey: false },
    { keyName: "2", vkCode: 0x32, isExtendedKey: false },
    { keyName: "3", vkCode: 0x33, isExtendedKey: false },
    { keyName: "4", vkCode: 0x34, isExtendedKey: false },
    { keyName: "5", vkCode: 0x35, isExtendedKey: false },
    { keyName: "6", vkCode: 0x36, isExtendedKey: false },
    { keyName: "7", vkCode: 0x37, isExtendedKey: false },
    { keyName: "8", vkCode: 0x38, isExtendedKey: false },
    { keyName: "9", vkCode: 0x39, isExtendedKey: false },
    { keyName: "NUMPADMULTIPLY", vkCode: 0x6a, isExtendedKey: false },
    { keyName: "NUMPADPLUS", vkCode: 0x6b, isExtendedKey: false },
    { keyName: "NUMPADMINUS", vkCode: 0x6d, isExtendedKey: false },
    { keyName: "NUMPADDIVIDE", vkCode: 0x6f, isExtendedKey: true },
    { keyName: "INSERT", vkCode: 0x2d, isExtendedKey: true },
    { keyName: "DELETE", vkCode: 0x2e, isExtendedKey: true },
    { keyName: "HOME", vkCode: 0x24, isExtendedKey: true },
    { keyName: "END", vkCode: 0x23, isExtendedKey: true },
    { keyName: "PAGEUP", vkCode: 0x21, isExtendedKey: true },
    { keyName: "PAGEDOWN", vkCode: 0x22, isExtendedKey: true },
    { keyName: "BACKSPACE", vkCode: 0x08, isExtendedKey: false },
    { keyName: "UP", vkCode: 0x26, isExtendedKey: true },
    { keyName: "DOWN", vkCode: 0x28, isExtendedKey: true },
    { keyName: "LEFT", vkCode: 0x25, isExtendedKey: true },
    { keyName: "RIGHT", vkCode: 0x27, isExtendedKey: true },
    { keyName: "B", vkCode: 0x42, isExtendedKey: false },
    { keyName: "C", vkCode: 0x43, isExtendedKey: false },
    { keyName: "F", vkCode: 0x46, isExtendedKey: false },
    { keyName: "G", vkCode: 0x47, isExtendedKey: false },
    { keyName: "H", vkCode: 0x48, isExtendedKey: false },
    { keyName: "I", vkCode: 0x49, isExtendedKey: false },
    { keyName: "J", vkCode: 0x4a, isExtendedKey: false },
    { keyName: "K", vkCode: 0x4b, isExtendedKey: false },
    { keyName: "L", vkCode: 0x4c, isExtendedKey: false },
    { keyName: "M", vkCode: 0x4d, isExtendedKey: false },
    { keyName: "N", vkCode: 0x4e, isExtendedKey: false },
    { keyName: "O", vkCode: 0x4f, isExtendedKey: false },
    { keyName: "P", vkCode: 0x50, isExtendedKey: false },
    { keyName: "T", vkCode: 0x54, isExtendedKey: false },
    { keyName: "U", vkCode: 0x55, isExtendedKey: false },
    { keyName: "V", vkCode: 0x56, isExtendedKey: false },
    { keyName: "X", vkCode: 0x58, isExtendedKey: false },
]);

export const NUMPAD_DIGITS_10: ReadonlyArray<VirtualKeyDefinition> = Object.freeze([
    { keyName: "NUMPAD0", vkCode: 0x60, isExtendedKey: false },
    { keyName: "NUMPAD1", vkCode: 0x61, isExtendedKey: false },
    { keyName: "NUMPAD2", vkCode: 0x62, isExtendedKey: false },
    { keyName: "NUMPAD3", vkCode: 0x63, isExtendedKey: false },
    { keyName: "NUMPAD4", vkCode: 0x64, isExtendedKey: false },
    { keyName: "NUMPAD5", vkCode: 0x65, isExtendedKey: false },
    { keyName: "NUMPAD6", vkCode: 0x66, isExtendedKey: false },
    { keyName: "NUMPAD7", vkCode: 0x67, isExtendedKey: false },
    { keyName: "NUMPAD8", vkCode: 0x68, isExtendedKey: false },
    { keyName: "NUMPAD9", vkCode: 0x69, isExtendedKey: false },
]);

export const F_KEYS_12: ReadonlyArray<VirtualKeyDefinition> = Object.freeze([
    { keyName: "F1", vkCode: 0x70, isExtendedKey: false },
    { keyName: "F2", vkCode: 0x71, isExtendedKey: false },
    { keyName: "F3", vkCode: 0x72, isExtendedKey: false },
    { keyName: "F4", vkCode: 0x73, isExtendedKey: false },
    { keyName: "F5", vkCode: 0x74, isExtendedKey: false },
    { keyName: "F6", vkCode: 0x75, isExtendedKey: false },
    { keyName: "F7", vkCode: 0x76, isExtendedKey: false },
    { keyName: "F8", vkCode: 0x77, isExtendedKey: false },
    { keyName: "F9", vkCode: 0x78, isExtendedKey: false },
    { keyName: "F10", vkCode: 0x79, isExtendedKey: false },
    { keyName: "F11", vkCode: 0x7a, isExtendedKey: false },
    { keyName: "F12", vkCode: 0x7b, isExtendedKey: false },
]);

function buildCandidateKeyPool(): ReadonlyArray<CandidateKeyEntry> {
    const pool: CandidateKeyEntry[] = [];

    // 1..41: CTRL-SHIFT- + BASE_KEYS_41
    for (const def of BASE_KEYS_41) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: true,
                alt: false,
                shift: true,
                wowComboString: `CTRL-SHIFT-${def.keyName}`,
            }),
        );
    }

    // 42..82: ALT-SHIFT- + BASE_KEYS_41
    for (const def of BASE_KEYS_41) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: false,
                alt: true,
                shift: true,
                wowComboString: `ALT-SHIFT-${def.keyName}`,
            }),
        );
    }

    // 83..123: CTRL- + BASE_KEYS_41
    for (const def of BASE_KEYS_41) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: true,
                alt: false,
                shift: false,
                wowComboString: `CTRL-${def.keyName}`,
            }),
        );
    }

    // 124..164: ALT- + BASE_KEYS_41
    for (const def of BASE_KEYS_41) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: false,
                alt: true,
                shift: false,
                wowComboString: `ALT-${def.keyName}`,
            }),
        );
    }

    // 165..174: CTRL-NUMPAD0 .. CTRL-NUMPAD9
    for (const def of NUMPAD_DIGITS_10) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: true,
                alt: false,
                shift: false,
                wowComboString: `CTRL-${def.keyName}`,
            }),
        );
    }

    // 175..186: Unmodified F1..F12 (WoW Forever ignores F13..F24)
    for (const def of F_KEYS_12) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: false,
                alt: false,
                shift: false,
                wowComboString: def.keyName,
            }),
        );
    }

    // 187..197: SHIFT-F1..F12 excluding SHIFT-F10 (Windows context menu shortcut)
    for (const def of F_KEYS_12) {
        if (def.keyName === "F10") continue;
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: false,
                alt: false,
                shift: true,
                wowComboString: `SHIFT-${def.keyName}`,
            }),
        );
    }

    // 198..208: CTRL-F1..F12 excluding CTRL-F4 (Windows MDI close shortcut)
    for (const def of F_KEYS_12) {
        if (def.keyName === "F4") continue;
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: true,
                alt: false,
                shift: false,
                wowComboString: `CTRL-${def.keyName}`,
            }),
        );
    }

    // 209..220: CTRL-SHIFT-F1..F12
    for (const def of F_KEYS_12) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: true,
                alt: false,
                shift: true,
                wowComboString: `CTRL-SHIFT-${def.keyName}`,
            }),
        );
    }

    // 221..232: ALT-SHIFT-F1..F12
    for (const def of F_KEYS_12) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: false,
                alt: true,
                shift: true,
                wowComboString: `ALT-SHIFT-${def.keyName}`,
            }),
        );
    }

    // 233..244: ALT-CTRL-SHIFT-F1..F12 (canonical WoW 3-modifier syntax; never pure CTRL-ALT)
    for (const def of F_KEYS_12) {
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: true,
                alt: true,
                shift: true,
                wowComboString: `ALT-CTRL-SHIFT-${def.keyName}`,
            }),
        );
    }

    // 245..255: ALT-CTRL-SHIFT- + first 11 layout-independent keys (1..9, NUMPADMULTIPLY, NUMPADPLUS)
    for (let i = 0; i < 11; i++) {
        const def = BASE_KEYS_41[i];
        const idx = pool.length + 1;
        pool.push(
            Object.freeze({
                poolIndex: idx,
                slot: idx,
                keyName: def.keyName,
                vkCode: def.vkCode,
                isExtendedKey: def.isExtendedKey,
                ctrl: true,
                alt: true,
                shift: true,
                wowComboString: `ALT-CTRL-SHIFT-${def.keyName}`,
            }),
        );
    }

    return Object.freeze(pool);
}

export const CANDIDATE_KEY_POOL: ReadonlyArray<CandidateKeyEntry> = buildCandidateKeyPool();

export function getCandidateKeyByPoolIndex(poolIndex: number): CandidateKeyEntry {
    const clamped = Math.max(
        1,
        Math.min(MAX_CANDIDATE_POOL_SIZE, Math.floor(Number(poolIndex) || 1)),
    );
    return CANDIDATE_KEY_POOL[clamped - 1];
}

export function getSlotKeyBinding(slotOrPoolIndex: number): CandidateKeyEntry {
    return getCandidateKeyByPoolIndex(slotOrPoolIndex);
}

export function clampByte(value: number): number {
    if (!Number.isFinite(value) || value <= 0) return 0;
    if (value >= 255) return 255;
    return Math.floor(value) & 0xff;
}

export function encodeFileDataId(fileDataId: number): RGBPixel {
    if (!Number.isFinite(fileDataId) || fileDataId <= 0) {
        return { r: 0, g: 0, b: 0 };
    }
    const id = Math.floor(fileDataId) >>> 0;
    return {
        r: (id >>> 16) & 0xff,
        g: (id >>> 8) & 0xff,
        b: id & 0xff,
    };
}

export function decodeFileDataId(pixel: RGBPixel): number {
    const r = pixel.r & 0xff;
    const g = pixel.g & 0xff;
    const b = pixel.b & 0xff;
    return ((r << 16) | (g << 8) | b) >>> 0;
}

export function encodeStatusBitmask(flags: SlotStatusFlags): number {
    let mask = 0;
    if (flags.hasAction) mask |= STATUS_BITS.HAS_ACTION;
    if (flags.isUsable) mask |= STATUS_BITS.IS_USABLE;
    if (flags.notEnoughMana) mask |= STATUS_BITS.NOT_ENOUGH_MANA;
    if (flags.outOfRange) mask |= STATUS_BITS.OUT_OF_RANGE;
    if (flags.onCooldown) mask |= STATUS_BITS.ON_COOLDOWN;
    return mask & 0x1f;
}

export function decodeStatusBitmask(mask: number): SlotStatusFlags {
    const m = mask & 0x1f;
    return {
        hasAction: (m & STATUS_BITS.HAS_ACTION) !== 0,
        isUsable: (m & STATUS_BITS.IS_USABLE) !== 0,
        notEnoughMana: (m & STATUS_BITS.NOT_ENOUGH_MANA) !== 0,
        outOfRange: (m & STATUS_BITS.OUT_OF_RANGE) !== 0,
        onCooldown: (m & STATUS_BITS.ON_COOLDOWN) !== 0,
    };
}

export function encodeCooldownByte(seconds: number): number {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    const rounded = Math.ceil(seconds);
    if (rounded <= 120) return rounded;
    return Math.min(255, 120 + Math.ceil((rounded - 120) / 60));
}

export function decodeCooldownByte(byteVal: number): number {
    const b = clampByte(byteVal);
    if (b <= 120) return b;
    return 120 + (b - 120) * 60;
}

export function encodeSlotPixelB(params: {
    cooldown: number;
    flags: SlotStatusFlags;
    stacks: number;
    keyPoolIndex?: number;
}): RGBPixel {
    const poolIdx = clampByte(params.keyPoolIndex ?? 0);
    if (!params.flags.hasAction) {
        return { r: 0, g: 0, b: poolIdx };
    }
    const statusMask = encodeStatusBitmask(params.flags) & 0x1f;
    const clampedStacks = Math.min(7, Math.max(0, Math.floor(params.stacks || 0))) & 0x07;
    const gByte = (statusMask | (clampedStacks << 5)) & 0xff;
    return {
        r: encodeCooldownByte(params.cooldown),
        g: gByte,
        b: poolIdx,
    };
}

export function decodeSlotPixels(
    slot: number,
    pixelA: RGBPixel,
    pixelB: RGBPixel,
): DecodedSlotTelemetry {
    const fileDataId = decodeFileDataId(pixelA);
    const cooldown = decodeCooldownByte(pixelB.r);
    const rawG = clampByte(pixelB.g);
    const rawMask = rawG & 0x1f;
    const stacks = (rawG >>> 5) & 0x07;
    const keyPoolIndex = clampByte(pixelB.b);
    const flags = decodeStatusBitmask(rawMask);

    return {
        slot,
        fileDataId: flags.hasAction ? fileDataId : 0,
        cooldown: flags.hasAction ? cooldown : 0,
        stacks: flags.hasAction ? stacks : 0,
        rawMask,
        keyPoolIndex,
        ...flags,
    };
}

export function encodeTelemetryStrip(
    slots: ReadonlyArray<Partial<DecodedSlotTelemetry>>,
): RGBPixel[] {
    const strip: RGBPixel[] = new Array(TELEMETRY_STRIP_WIDTH);
    strip[0] = { ...SYNC_HEADER_0 };
    strip[1] = { ...SYNC_HEADER_1 };

    for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
        const idxA = 2 + (s - 1) * 2;
        const idxB = idxA + 1;
        const slotState = slots.find((item) => item.slot === s) ?? slots[s - 1];
        const poolIndex = slotState?.keyPoolIndex ?? s;

        if (slotState && slotState.hasAction) {
            strip[idxA] = encodeFileDataId(slotState.fileDataId ?? 0);
            strip[idxB] = encodeSlotPixelB({
                cooldown: slotState.cooldown ?? 0,
                stacks: slotState.stacks ?? 0,
                keyPoolIndex: poolIndex,
                flags: {
                    hasAction: true,
                    isUsable: Boolean(slotState.isUsable),
                    notEnoughMana: Boolean(slotState.notEnoughMana),
                    outOfRange: Boolean(slotState.outOfRange),
                    onCooldown: Boolean(slotState.onCooldown),
                },
            });
        } else {
            strip[idxA] = { r: 0, g: 0, b: 0 };
            strip[idxB] = { r: 0, g: 0, b: clampByte(poolIndex) };
        }
    }

    return strip;
}

/**
 * Encodes Row 1 (234 RGB pixels) matching WoWDeckBridge.lua:
 *   Pixel 0 = SYNC_HEADER_0, Pixel 1 = SYNC_HEADER_ROW1
 *   Pixel A = { r: pHigh, g: pLow, b: durByte } when on cooldown else {0,0,0}
 *   Pixel B = { r: prog8, g: fullStacksByte, b: 0 } when on cooldown else {0, fullStacksByte, 0}
 */
export function encodeTelemetryRow1Strip(
    slots: ReadonlyArray<Partial<DecodedSlotTelemetry>>,
): RGBPixel[] {
    const strip: RGBPixel[] = new Array(TELEMETRY_STRIP_WIDTH);
    strip[0] = { ...SYNC_HEADER_0 };
    strip[1] = { ...SYNC_HEADER_ROW1 };

    for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
        const idxA = 2 + (s - 1) * 2;
        const idxB = idxA + 1;
        const slotState = slots.find((item) => item.slot === s) ?? slots[s - 1];

        if (!slotState || !slotState.hasAction) {
            strip[idxA] = { r: 0, g: 0, b: 0 };
            strip[idxB] = { r: 0, g: 0, b: 0 };
            continue;
        }

        const fullStacksByte = clampByte(Math.floor(slotState.stacks ?? 0));
        const cdProgress = Math.min(1.0, Math.max(0.0, slotState.cooldownProgress ?? 0));

        if (slotState.onCooldown && cdProgress > 0) {
            const prog16 = Math.min(65535, Math.max(0, Math.floor(cdProgress * 65535 + 0.5)));
            const pHigh = (prog16 >> 8) & 0xff;
            const pLow = prog16 & 0xff;
            const durByte = encodeCooldownByte(slotState.cooldownTotalDuration ?? 0);
            const prog8 = clampByte(Math.round(cdProgress * 255));
            strip[idxA] = { r: pHigh, g: pLow, b: durByte };
            strip[idxB] = { r: prog8, g: fullStacksByte, b: 0 };
        } else {
            strip[idxA] = { r: 0, g: 0, b: 0 };
            strip[idxB] = { r: 0, g: fullStacksByte, b: 0 };
        }
    }

    return strip;
}

export interface EncodeTelemetryV2Params {
    slots: ReadonlyArray<Partial<DecodedSlotTelemetry>>;
    clientType?: WoWClientType;
    freeKeybinds?: number;
    rotationTotalCount?: number;
    rotationFrameIndex?: number;
    rotationEntries?: ReadonlyArray<RotationBindingEntry>;
    hearthstone?: Partial<HearthstoneTelemetry>;
    macroTotalCount?: number;
    macroPacket?: {
        macro: DecodedMacroTelemetry;
        part: 0 | 1;
        generationParity?: 0 | 1;
    };
}

function truncateUtf8ForMacroSuffix(name: string, scope: MacroScope): Uint8Array {
    const prefix = scope === "character" ? "WDC_" : "WDA_";
    const suffix = name.startsWith(prefix)
        ? name.slice(4)
        : (name.startsWith("WDA_") || name.startsWith("WDC_") ? name.slice(4) : name);
    const raw = Buffer.from(suffix, "utf8");
    if (raw.length <= 16) {
        return raw;
    }
    let cut = 16;
    while (cut > 0 && (raw[cut] & 0xc0) === 0x80) {
        cut--;
    }
    return raw.subarray(0, cut);
}

/**
 * Encodes one WDA_/WDC_ prefix macro into two 4-pixel Row 1 payloads (x=236..239)
 * matching WoWDeckBridge.lua byte-for-byte.
 */
export function encodeMacroTelemetryPackets(
    macro: DecodedMacroTelemetry,
    generationParity: 0 | 1 = 0,
): { part0: RGBPixel[]; part1: RGBPixel[] } {
    const suffixBytes = truncateUtf8ForMacroSuffix(macro.name, macro.scope);
    const suffixLen = Math.min(16, suffixBytes.length);
    const padded = new Uint8Array(16);
    padded.set(suffixBytes.subarray(0, suffixLen));

    const scopeBit = macro.scope === "character" ? 1 : 0;
    const slotBits = Math.max(1, Math.min(MAX_PREFIX_MACROS, Math.floor(macro.macroSlot))) & 0x1f;
    const poolIdx = clampByte(macro.keyPoolIndex);
    const fid = Math.floor(macro.iconFileDataId) >>> 0;

    const hdr0 = (0 << 7) | ((generationParity & 1) << 6) | (scopeBit << 5) | slotBits;
    const part0: RGBPixel[] = [
        { r: hdr0, g: poolIdx, b: suffixLen },
        { r: (fid >>> 16) & 0xff, g: (fid >>> 8) & 0xff, b: fid & 0xff },
        { r: padded[0], g: padded[1], b: padded[2] },
        { r: padded[3], g: padded[4], b: padded[5] },
    ];

    const hdr1 = (1 << 7) | ((generationParity & 1) << 6) | (scopeBit << 5) | slotBits;
    const part1: RGBPixel[] = [
        { r: hdr1, g: poolIdx, b: padded[6] },
        { r: padded[7], g: padded[8], b: padded[9] },
        { r: padded[10], g: padded[11], b: padded[12] },
        { r: padded[13], g: padded[14], b: padded[15] },
    ];

    return { part0, part1 };
}

function xorRowsRange(pixels: ReadonlyArray<RGBPixel>, startIdx: number, endIdxInclusive: number): RGBPixel {
    let r = 0;
    let g = 0;
    let b = 0;
    for (let i = startIdx; i <= endIdxInclusive; i++) {
        const px = pixels[i];
        r ^= clampByte(px.r);
        g ^= clampByte(px.g);
        b ^= clampByte(px.b);
    }
    return { r, g, b };
}

/**
 * Encodes a complete 242x2 Protocol v2 strip (Row 0 + Row 1) matching WoWDeckBridge.lua:
 *   x=0..1     : Start sync markers
 *   x=2..233   : 116 slots (Row 0 FileDataID/Status/KeyPool, Row 1 16-bit progress + 8-bit stacks)
 *   x=234      : Row 0 {r:2, g:clientFlag, b:freeKeybinds} | Row 1 {r:hsCd, g:hsMask, b:hsDur}
 *   x=235      : Row 0 {r:rotTotal, g:rotFrameIdx, b:0}   | Row 1 {r:hsPHigh, g:hsPLow, b:hsProg8}
 *   x=236..239 : Row 0 up to 4 time-multiplexed rotation entries | Row 1 reserved (0,0,0)
 *   x=240      : Exact XOR checksum over x=2..239 for each row
 *   x=241      : End sync markers (SYNC_END_ROW0 / SYNC_END_ROW1)
 */
export function encodeTelemetryStripV2(params: EncodeTelemetryV2Params): { row0: RGBPixel[]; row1: RGBPixel[] } {
    const row0: RGBPixel[] = new Array(TELEMETRY_STRIP_WIDTH_V2);
    const row1: RGBPixel[] = new Array(TELEMETRY_STRIP_WIDTH_V2);

    const legacyRow0 = encodeTelemetryStrip(params.slots);
    const legacyRow1 = encodeTelemetryRow1Strip(params.slots);
    for (let x = 0; x < TELEMETRY_STRIP_WIDTH; x++) {
        row0[x] = legacyRow0[x];
        if (x >= 2 && x % 2 === 1) {
            const slotIdx = Math.floor((x - 2) / 2) + 1;
            const slotState = params.slots.find((item) => item.slot === slotIdx) ?? params.slots[slotIdx - 1];
            const cdProgress = Math.min(1.0, Math.max(0.0, slotState?.cooldownProgress ?? 0));
            const prog8 = slotState?.hasAction && slotState?.onCooldown && cdProgress > 0
                ? clampByte(Math.floor(cdProgress * 255 + 0.5))
                : 0;
            row1[x] = { ...legacyRow1[x], r: prog8 };
        } else {
            row1[x] = legacyRow1[x];
        }
    }

    const clientFlag = params.clientType === "retail" ? 1 : 0;
    const freeKeybinds = clampByte(params.freeKeybinds ?? 0);
    const rotTotal = clampByte(params.rotationTotalCount ?? 0);
    const rotFrameIdx = clampByte(params.rotationFrameIndex ?? 0);
    const macroTotalCount = clampByte(params.macroTotalCount ?? 0);

    row0[234] = { r: TELEMETRY_PROTOCOL_VERSION, g: clientFlag, b: freeKeybinds };
    row0[235] = { r: rotTotal, g: rotFrameIdx, b: macroTotalCount };

    const entries = params.rotationEntries ?? [];
    for (let i = 0; i < TELEMETRY_ROTATION_SLOTS_PER_FRAME; i++) {
        const entry = entries[i];
        if (entry && entry.actionId > 0 && entry.keyPoolIndex > 0) {
            row0[236 + i] = {
                r: (entry.actionId >> 8) & 0xff,
                g: entry.actionId & 0xff,
                b: clampByte(entry.keyPoolIndex),
            };
        } else {
            row0[236 + i] = { r: 0, g: 0, b: 0 };
        }
    }

    const hs = params.hearthstone;
    if (hs && hs.hasHearthstone) {
        let hsMask = STATUS_BITS.HAS_ACTION;
        if (hs.isUsable) hsMask |= STATUS_BITS.IS_USABLE;
        if (hs.onCooldown) hsMask |= STATUS_BITS.ON_COOLDOWN;

        const hsProgress = Math.min(1.0, Math.max(0.0, hs.cooldownProgress ?? 0));
        row1[234] = {
            r: encodeCooldownByte(hs.cooldown ?? 0),
            g: hsMask,
            b: encodeCooldownByte(hs.cooldownTotalDuration ?? 0),
        };
        if (hs.onCooldown && hsProgress > 0) {
            const prog16 = Math.min(65535, Math.max(0, Math.floor(hsProgress * 65535 + 0.5)));
            row1[235] = {
                r: (prog16 >> 8) & 0xff,
                g: prog16 & 0xff,
                b: clampByte(Math.floor(hsProgress * 255 + 0.5)),
            };
        } else {
            row1[235] = { r: 0, g: 0, b: 0 };
        }
    } else {
        row1[234] = { r: 0, g: 0, b: 0 };
        row1[235] = { r: 0, g: 0, b: 0 };
    }

    if (params.macroPacket && macroTotalCount > 0) {
        const packets = encodeMacroTelemetryPackets(
            params.macroPacket.macro,
            params.macroPacket.generationParity ?? 0,
        );
        const chosen = params.macroPacket.part === 1 ? packets.part1 : packets.part0;
        for (let i = 0; i < 4; i++) {
            row1[236 + i] = { ...chosen[i] };
        }
    } else {
        for (let i = 0; i < TELEMETRY_ROTATION_SLOTS_PER_FRAME; i++) {
            row1[236 + i] = { r: 0, g: 0, b: 0 };
        }
    }

    row0[240] = xorRowsRange(row0, 2, 239);
    row1[240] = xorRowsRange(row1, 2, 239);
    row0[241] = { ...SYNC_END_ROW0 };
    row1[241] = { ...SYNC_END_ROW1 };

    return { row0, row1 };
}

export function isPixelMatch(a: RGBPixel, b: RGBPixel, tolerance = 0): boolean {
    return (
        Math.abs(a.r - b.r) <= tolerance &&
        Math.abs(a.g - b.g) <= tolerance &&
        Math.abs(a.b - b.b) <= tolerance
    );
}

export function decodeTelemetryStripAtOffset(
    pixels: ReadonlyArray<RGBPixel>,
    offset = 0,
    tolerance = 0,
): DecodedSlotTelemetry[] | null {
    if (pixels.length < offset + TELEMETRY_STRIP_WIDTH) {
        return null;
    }
    if (
        !isPixelMatch(pixels[offset], SYNC_HEADER_0, tolerance) ||
        !isPixelMatch(pixels[offset + 1], SYNC_HEADER_1, tolerance)
    ) {
        return null;
    }

    const result: DecodedSlotTelemetry[] = new Array(MAX_ACTION_SLOTS);
    for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
        const pixelA = pixels[offset + 2 + (s - 1) * 2];
        const pixelB = pixels[offset + 2 + (s - 1) * 2 + 1];
        result[s - 1] = decodeSlotPixels(s, pixelA, pixelB);
    }
    return result;
}

function matchesSyncAt(
    bgra: Uint8Array | Buffer,
    pixelByteOffset: number,
    expected: RGBPixel,
    tolerance: number,
): boolean {
    return (
        Math.abs(bgra[pixelByteOffset + 2] - expected.r) <= tolerance &&
        Math.abs(bgra[pixelByteOffset + 1] - expected.g) <= tolerance &&
        Math.abs(bgra[pixelByteOffset] - expected.b) <= tolerance
    );
}

function decodeRow1SlotOverlay(
    bgra: Uint8Array | Buffer,
    progRowIdx0: number,
    slots: DecodedSlotTelemetry[],
): void {
    for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
        const slotEntry = slots[s - 1];
        if (!slotEntry.hasAction) {
            slotEntry.cooldownProgress = 0;
            continue;
        }

        const progOffsetA = progRowIdx0 + (2 + (s - 1) * 2) * 4;
        const progOffsetB = progOffsetA + 4;

        // Row 1 Pixel B Green encodes full 8-bit stacks (0..255) regardless of cooldown state.
        slotEntry.stacks = clampByte(bgra[progOffsetB + 1]);

        if (slotEntry.cooldown <= 0 && !slotEntry.onCooldown) {
            slotEntry.cooldownProgress = 0;
            continue;
        }

        const pHigh = bgra[progOffsetA + 2];
        const pLow = bgra[progOffsetA + 1];
        const durByte = bgra[progOffsetA];
        const directFloatByte = bgra[progOffsetB + 2];

        const prog16 = ((pHigh << 8) | pLow) / 65535;
        const prog8 = directFloatByte / 255;
        const resolvedProgress = prog16 > 0 ? prog16 : prog8;

        if (resolvedProgress > 0) {
            slotEntry.cooldownProgress = Math.min(1.0, Math.max(0.0, resolvedProgress));
        }
        if (durByte > 0) {
            slotEntry.cooldownTotalDuration = decodeCooldownByte(durByte);
        }
    }
}

/**
 * Scans a 2D BGRA pixel buffer (as returned by Windows GDI GetDIBits)
 * in the top-left region for the 1:1 Physical Pixel Sync Header:
 *   Row 0 Start == [18, 52, 86] + [120, 154, 188], Row 1 Start == [18, 52, 86] + [188, 154, 120]
 *   Row 0 End   == [86, 52, 18],                  Row 1 End   == [120, 188, 154] (at x=241)
 * Protocol v2 validates Row 1, End-Sync markers, and exact XOR checksums over x=2..239.
 */
export function scanAndDecodeBgraBuffer(
    bgra: Uint8Array | Buffer,
    width: number,
    height: number,
    tolerance = 4,
    options?: ScanDecodeOptions,
): DecodedTelemetryFrame | null {
    if (width < TELEMETRY_STRIP_WIDTH || height < 1) {
        return null;
    }
    const requiredBytes = width * height * 4;
    if (bgra.length < requiredBytes) {
        return null;
    }

    // Strict Protocol v2 pass (Row 0 + Row 1 sync, End-Sync, version/bounds check, XOR checksum)
    if (width >= TELEMETRY_STRIP_WIDTH_V2 && height >= 2) {
        const maxSearchXV2 = width - TELEMETRY_STRIP_WIDTH_V2;
        for (let y = 0; y <= height - 2; y++) {
            const row0Offset = y * width * 4;
            const row1Offset = (y + 1) * width * 4;
            for (let x = 0; x <= maxSearchXV2; x++) {
                const idx0 = row0Offset + x * 4;
                const r1Idx0 = row1Offset + x * 4;
                if (
                    !matchesSyncAt(bgra, idx0, SYNC_HEADER_0, tolerance) ||
                    !matchesSyncAt(bgra, idx0 + 4, SYNC_HEADER_1, tolerance) ||
                    !matchesSyncAt(bgra, r1Idx0, SYNC_HEADER_0, tolerance) ||
                    !matchesSyncAt(bgra, r1Idx0 + 4, SYNC_HEADER_ROW1, tolerance) ||
                    !matchesSyncAt(bgra, idx0 + 241 * 4, SYNC_END_ROW0, tolerance) ||
                    !matchesSyncAt(bgra, r1Idx0 + 241 * 4, SYNC_END_ROW1, tolerance)
                ) {
                    continue;
                }

                const metaOff = idx0 + 234 * 4;
                const protocolVersion = bgra[metaOff + 2];
                const clientByte = bgra[metaOff + 1];
                const freeKeybinds = bgra[metaOff];
                if (protocolVersion !== TELEMETRY_PROTOCOL_VERSION || freeKeybinds > MAX_CANDIDATE_POOL_SIZE) {
                    continue;
                }

                // Exact XOR checksum verification across payload x=2..239 for BOTH rows
                let xr0 = 0;
                let xg0 = 0;
                let xb0 = 0;
                let xr1 = 0;
                let xg1 = 0;
                let xb1 = 0;
                for (let px = 2; px <= 239; px++) {
                    const p0 = idx0 + px * 4;
                    const p1 = r1Idx0 + px * 4;
                    xb0 ^= bgra[p0];
                    xg0 ^= bgra[p0 + 1];
                    xr0 ^= bgra[p0 + 2];
                    xb1 ^= bgra[p1];
                    xg1 ^= bgra[p1 + 1];
                    xr1 ^= bgra[p1 + 2];
                }
                const chkOff0 = idx0 + 240 * 4;
                const chkOff1 = r1Idx0 + 240 * 4;
                if (
                    xr0 !== bgra[chkOff0 + 2] ||
                    xg0 !== bgra[chkOff0 + 1] ||
                    xb0 !== bgra[chkOff0] ||
                    xr1 !== bgra[chkOff1 + 2] ||
                    xg1 !== bgra[chkOff1 + 1] ||
                    xb1 !== bgra[chkOff1]
                ) {
                    continue;
                }

                const slots: DecodedSlotTelemetry[] = new Array(MAX_ACTION_SLOTS);
                for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
                    const offsetA = idx0 + (2 + (s - 1) * 2) * 4;
                    const offsetB = offsetA + 4;
                    slots[s - 1] = decodeSlotPixels(
                        s,
                        { r: bgra[offsetA + 2], g: bgra[offsetA + 1], b: bgra[offsetA] },
                        { r: bgra[offsetB + 2], g: bgra[offsetB + 1], b: bgra[offsetB] },
                    );
                }
                decodeRow1SlotOverlay(bgra, r1Idx0, slots);

                const rotInfoOff = idx0 + 235 * 4;
                const meta: TelemetryFrameMeta = {
                    protocolVersion,
                    clientType: clientByte === 1 ? "retail" : "forever",
                    freeKeybinds,
                    rotationTotalCount: bgra[rotInfoOff + 2],
                    rotationFrameIndex: bgra[rotInfoOff + 1],
                };

                const rotationEntries: RotationBindingEntry[] = [];
                for (let i = 0; i < TELEMETRY_ROTATION_SLOTS_PER_FRAME; i++) {
                    const rOff = idx0 + (236 + i) * 4;
                    const actionId = ((bgra[rOff + 2] << 8) | bgra[rOff + 1]) >>> 0;
                    const keyPoolIndex = clampByte(bgra[rOff]);
                    if (actionId > 0 && keyPoolIndex > 0) {
                        rotationEntries.push({ actionId, keyPoolIndex });
                    }
                }

                const hsOff0 = r1Idx0 + 234 * 4;
                const hsOff1 = r1Idx0 + 235 * 4;
                const hsMask = bgra[hsOff0 + 1];
                const hasHearthstone = (hsMask & STATUS_BITS.HAS_ACTION) !== 0;
                const hsProg16 = ((bgra[hsOff1 + 2] << 8) | bgra[hsOff1 + 1]) / 65535;
                const hsProg8 = bgra[hsOff1] / 255;
                const hsProgress = hsProg16 > 0 ? hsProg16 : hsProg8;
                const hearthstone: HearthstoneTelemetry = {
                    hasHearthstone,
                    isUsable: hasHearthstone && (hsMask & STATUS_BITS.IS_USABLE) !== 0,
                    onCooldown: hasHearthstone && (hsMask & STATUS_BITS.ON_COOLDOWN) !== 0,
                    cooldown: hasHearthstone ? decodeCooldownByte(bgra[hsOff0 + 2]) : 0,
                    cooldownProgress: hasHearthstone ? Math.min(1.0, Math.max(0.0, hsProgress)) : 0,
                    cooldownTotalDuration: hasHearthstone && bgra[hsOff0] > 0 ? decodeCooldownByte(bgra[hsOff0]) : 0,
                };

                const macroTotalCount = bgra[rotInfoOff];
                let macroPacket: MacroTelemetryPacket | null = null;
                if (macroTotalCount > 0) {
                    const m0Off = r1Idx0 + 236 * 4;
                    const m1Off = r1Idx0 + 237 * 4;
                    const m2Off = r1Idx0 + 238 * 4;
                    const m3Off = r1Idx0 + 239 * 4;

                    const hdr = bgra[m0Off + 2];
                    const part: 0 | 1 = (hdr & 0x80) !== 0 ? 1 : 0;
                    const generationParity: 0 | 1 = (hdr & 0x40) !== 0 ? 1 : 0;
                    const scope: MacroScope = (hdr & 0x20) !== 0 ? "character" : "account";
                    const macroSlot = hdr & 0x1f;
                    const mPoolIdx = bgra[m0Off + 1];

                    if (
                        macroSlot >= 1 &&
                        macroSlot <= MAX_PREFIX_MACROS &&
                        mPoolIdx >= 1 &&
                        mPoolIdx <= MAX_CANDIDATE_POOL_SIZE
                    ) {
                        if (part === 0) {
                            const suffixByteLen = Math.min(16, bgra[m0Off]);
                            const iconFileDataId =
                                ((bgra[m1Off + 2] << 16) | (bgra[m1Off + 1] << 8) | bgra[m1Off]) >>> 0;
                            macroPacket = {
                                part: 0,
                                generationParity,
                                macroSlot,
                                scope,
                                keyPoolIndex: mPoolIdx,
                                suffixByteLen,
                                iconFileDataId,
                                chunkBytes: [
                                    bgra[m2Off + 2],
                                    bgra[m2Off + 1],
                                    bgra[m2Off],
                                    bgra[m3Off + 2],
                                    bgra[m3Off + 1],
                                    bgra[m3Off],
                                ],
                            };
                        } else {
                            macroPacket = {
                                part: 1,
                                generationParity,
                                macroSlot,
                                scope,
                                keyPoolIndex: mPoolIdx,
                                chunkBytes: [
                                    bgra[m0Off],
                                    bgra[m1Off + 2],
                                    bgra[m1Off + 1],
                                    bgra[m1Off],
                                    bgra[m2Off + 2],
                                    bgra[m2Off + 1],
                                    bgra[m2Off],
                                    bgra[m3Off + 2],
                                    bgra[m3Off + 1],
                                    bgra[m3Off],
                                ],
                            };
                        }
                    }
                }

                return {
                    slots,
                    syncX: x,
                    syncY: y,
                    meta,
                    hearthstone,
                    rotationEntries,
                    macroTotalCount,
                    macroPacket,
                };
            }
        }
    }

    if (!options?.allowLegacyV1) {
        return null;
    }

    const maxSearchX = width - TELEMETRY_STRIP_WIDTH;
    for (let y = 0; y < height; y++) {
        const rowOffset = y * width * 4;
        for (let x = 0; x <= maxSearchX; x++) {
            const idx0 = rowOffset + x * 4;
            if (
                matchesSyncAt(bgra, idx0, SYNC_HEADER_0, tolerance) &&
                matchesSyncAt(bgra, idx0 + 4, SYNC_HEADER_1, tolerance)
            ) {
                const slots: DecodedSlotTelemetry[] = new Array(MAX_ACTION_SLOTS);
                for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
                    const offsetA = idx0 + (2 + (s - 1) * 2) * 4;
                    const offsetB = offsetA + 4;
                    slots[s - 1] = decodeSlotPixels(
                        s,
                        { r: bgra[offsetA + 2], g: bgra[offsetA + 1], b: bgra[offsetA] },
                        { r: bgra[offsetB + 2], g: bgra[offsetB + 1], b: bgra[offsetB] },
                    );
                }

                const maxProgressRowY = Math.min(height - 1, y + 3);
                for (let progY = y + 1; progY <= maxProgressRowY; progY++) {
                    const progRowIdx0 = (progY * width + x) * 4;
                    if (
                        matchesSyncAt(bgra, progRowIdx0, SYNC_HEADER_0, tolerance) &&
                        matchesSyncAt(bgra, progRowIdx0 + 4, SYNC_HEADER_ROW1, tolerance)
                    ) {
                        decodeRow1SlotOverlay(bgra, progRowIdx0, slots);
                        break;
                    }
                }

                return { slots, syncX: x, syncY: y };
            }
        }
    }

    return null;
}

/**
 * Inspects a BGRA capture buffer for a legacy Protocol v1 strip (234 px wide)
 * when no valid Protocol v2 frame could be decoded.
 * Explicitly rejects buffers that carry a Protocol v2 End-Sync marker at x+241
 * so contrast/gamma-distorted v2 frames are NOT misclassified as outdated v1 addons.
 */
export function detectLegacyV1Header(
    bgra: Uint8Array | Buffer,
    width: number,
    height: number,
    tolerance = 2,
): LegacyV1DetectionResult | null {
    if (width < TELEMETRY_STRIP_WIDTH || height < 1) {
        return null;
    }
    const requiredBytes = width * height * 4;
    if (bgra.length < requiredBytes) {
        return null;
    }

    const maxSearchX = width - TELEMETRY_STRIP_WIDTH;
    for (let y = 0; y < height; y++) {
        const rowOffset = y * width * 4;
        for (let x = 0; x <= maxSearchX; x++) {
            const idx0 = rowOffset + x * 4;
            if (
                !matchesSyncAt(bgra, idx0, SYNC_HEADER_0, tolerance) ||
                !matchesSyncAt(bgra, idx0 + 4, SYNC_HEADER_1, tolerance)
            ) {
                continue;
            }

            // If x+225..260 carries the Protocol v2 End-Sync marker (even with loose tolerance),
            // this strip came from a v2 addon whose payload failed checksum/color validation or was briefly scaled during resize/spanning.
            const endMinX = x + 225;
            const endMaxX = Math.min(width - 1, x + 260);
            let hasV2EndSync = false;
            for (let ex = endMinX; ex <= endMaxX; ex++) {
                if (matchesSyncAt(bgra, rowOffset + ex * 4, SYNC_END_ROW0, 8)) {
                    hasV2EndSync = true;
                    break;
                }
                if (y + 1 < height) {
                    const r1End = ((y + 1) * width + ex) * 4;
                    if (matchesSyncAt(bgra, r1End, SYNC_END_ROW1, 8)) {
                        hasV2EndSync = true;
                        break;
                    }
                }
            }
            if (hasV2EndSync) {
                continue;
            }

            // Case A: Legacy v1.0.2/v1.0.3 (2-row strip with Row 1 start sync, no End-Sync at 241)
            let hasRow1Sync = false;
            const maxProgressRowY = Math.min(height - 1, y + 3);
            for (let progY = y + 1; progY <= maxProgressRowY; progY++) {
                const progRowIdx0 = (progY * width + x) * 4;
                if (
                    matchesSyncAt(bgra, progRowIdx0, SYNC_HEADER_0, tolerance) &&
                    matchesSyncAt(bgra, progRowIdx0 + 4, SYNC_HEADER_ROW1, tolerance)
                ) {
                    hasRow1Sync = true;
                    break;
                }
            }
            if (hasRow1Sync) {
                return { syncX: x, syncY: y };
            }

            // Case B: Legacy v1.0.0/v1.0.1 (single-row 234x1 strip): slots 1..4 carry distinct keyPoolIndex bytes 1..174
            const seenPoolBytes = new Set<number>();
            let plausiblePools = true;
            for (let s = 1; s <= 4; s++) {
                const slotBOff = idx0 + (2 + (s - 1) * 2 + 1) * 4;
                const poolByte = bgra[slotBOff];
                if (poolByte < 1 || poolByte > 174 || seenPoolBytes.has(poolByte)) {
                    plausiblePools = false;
                    break;
                }
                seenPoolBytes.add(poolByte);
            }
            if (plausiblePools) {
                return { syncX: x, syncY: y };
            }
        }
    }

    return null;
}

/**
 * Unified telemetry scanner: tries strict Protocol v2 decoding first and falls back to
 * legacy v1 header detection solely to warn users when an outdated v1 addon is running.
 */
export function scanBgraBufferWithStatus(
    bgra: Uint8Array | Buffer,
    width: number,
    height: number,
    tolerance = 4,
): TelemetryScanResult {
    const v2Frame = scanAndDecodeBgraBuffer(bgra, width, height, tolerance);
    if (v2Frame) {
        return {
            status: "v2",
            frame: v2Frame,
            legacyV1Detected: false,
        };
    }

    const legacy = detectLegacyV1Header(bgra, width, height, Math.min(2, tolerance));
    if (legacy) {
        return {
            status: "legacy_v1",
            frame: null,
            legacyV1Detected: true,
            legacySyncX: legacy.syncX,
            legacySyncY: legacy.syncY,
        };
    }

    return {
        status: "none",
        frame: null,
        legacyV1Detected: false,
    };
}