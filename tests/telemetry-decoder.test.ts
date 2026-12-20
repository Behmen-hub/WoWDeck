import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import * as zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { IconResolverAndRenderer } from "../src/icon-renderer.js";
import {
	renderStaticActionSvgMarkup,
	STATIC_ACTIONS,
} from "../src/static-actions.js";
import {
	LEGACY_V1_CONFIRM_THRESHOLD,
	MacroTelemetryAccumulator,
	NONE_STATUS_MISS_THRESHOLD,
	RotationBindingAccumulator,
	WoWTelemetryManager,
} from "../src/telemetry-manager.js";
import {
	CANDIDATE_KEY_POOL,
	decodeCooldownByte,
	decodeFileDataId,
	decodeSlotPixels,
	decodeStatusBitmask,
	decodeTelemetryStripAtOffset,
	detectLegacyV1Header,
	encodeCooldownByte,
	encodeFileDataId,
	encodeMacroTelemetryPackets,
	encodeSlotPixelB,
	encodeStatusBitmask,
	encodeTelemetryRow1Strip,
	encodeTelemetryStrip,
	encodeTelemetryStripV2,
	getCandidateKeyByPoolIndex,
	getWoWActionSlotForStreamDeckIndex,
	MACRO_QUESTION_MARK_ICON_ID,
	MAX_ACTION_SLOTS,
	MAX_CANDIDATE_POOL_SIZE,
	MAX_PREFIX_MACROS,
	scanAndDecodeBgraBuffer,
	scanBgraBufferWithStatus,
	STATUS_BITS,
	SYNC_END_ROW0,
	SYNC_END_ROW1,
	SYNC_HEADER_0,
	SYNC_HEADER_1,
	SYNC_HEADER_ROW1,
	TELEMETRY_PROTOCOL_VERSION,
	TELEMETRY_STRIP_WIDTH,
	TELEMETRY_STRIP_WIDTH_V2,
	type DecodedSlotTelemetry,
	type SlotStatusFlags,
} from "../src/telemetry-decoder.js";

/**
 * Mirrors the exact Lua CANDIDATE_KEY_POOL[poolIndex] from WoWDeckBridge.lua
 * and C# ResolvePoolIndexBinding(poolIndex) from Win32Helper.cs to prove 100% parity.
 */
function simulateLuaCandidatePoolKey(poolIndex: number): string {
	const BASE_KEYS_41 = [
		"1",
		"2",
		"3",
		"4",
		"5",
		"6",
		"7",
		"8",
		"9",
		"NUMPADMULTIPLY",
		"NUMPADPLUS",
		"NUMPADMINUS",
		"NUMPADDIVIDE",
		"INSERT",
		"DELETE",
		"HOME",
		"END",
		"PAGEUP",
		"PAGEDOWN",
		"BACKSPACE",
		"UP",
		"DOWN",
		"LEFT",
		"RIGHT",
		"B",
		"C",
		"F",
		"G",
		"H",
		"I",
		"J",
		"K",
		"L",
		"M",
		"N",
		"O",
		"P",
		"T",
		"U",
		"V",
		"X",
	];
	const NUMPAD_DIGITS_10 = [
		"NUMPAD0",
		"NUMPAD1",
		"NUMPAD2",
		"NUMPAD3",
		"NUMPAD4",
		"NUMPAD5",
		"NUMPAD6",
		"NUMPAD7",
		"NUMPAD8",
		"NUMPAD9",
	];

	const F_KEYS_12 = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];
	const F_KEYS_NO_F10 = ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F11", "F12"];
	const F_KEYS_NO_F4 = ["F1", "F2", "F3", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12"];

	if (poolIndex <= 41) {
		return `CTRL-SHIFT-${BASE_KEYS_41[poolIndex - 1]}`;
	}
	if (poolIndex <= 82) {
		return `ALT-SHIFT-${BASE_KEYS_41[poolIndex - 42]}`;
	}
	if (poolIndex <= 123) {
		return `CTRL-${BASE_KEYS_41[poolIndex - 83]}`;
	}
	if (poolIndex <= 164) {
		return `ALT-${BASE_KEYS_41[poolIndex - 124]}`;
	}
	if (poolIndex <= 174) {
		return `CTRL-${NUMPAD_DIGITS_10[poolIndex - 165]}`;
	}
	if (poolIndex <= 186) {
		return F_KEYS_12[poolIndex - 175];
	}
	if (poolIndex <= 197) {
		return `SHIFT-${F_KEYS_NO_F10[poolIndex - 187]}`;
	}
	if (poolIndex <= 208) {
		return `CTRL-${F_KEYS_NO_F4[poolIndex - 198]}`;
	}
	if (poolIndex <= 220) {
		return `CTRL-SHIFT-${F_KEYS_12[poolIndex - 209]}`;
	}
	if (poolIndex <= 232) {
		return `ALT-SHIFT-${F_KEYS_12[poolIndex - 221]}`;
	}
	if (poolIndex <= 244) {
		return `ALT-CTRL-SHIFT-${F_KEYS_12[poolIndex - 233]}`;
	}
	return `ALT-CTRL-SHIFT-${BASE_KEYS_41[poolIndex - 245]}`;
}

function simulateCSharpResolvePoolIndexBinding(poolIndex: number): {
	vk: number;
	ctrl: boolean;
	alt: boolean;
	shift: boolean;
} {
	const BASE_KEYS_41_VK = [
		0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x6a, 0x6b, 0x6d,
		0x6f, 0x2d, 0x2e, 0x24, 0x23, 0x21, 0x22, 0x08, 0x26, 0x28, 0x25, 0x27,
		0x42, 0x43, 0x46, 0x47, 0x48, 0x49, 0x4a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f,
		0x50, 0x54, 0x55, 0x56, 0x58,
	];
	const NUMPAD_DIGITS_10_VK = [
		0x60, 0x61, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
	];
	const F_KEYS_12_VK = [
		0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x7b,
	];
	const F_KEYS_NO_F10_11_VK = [
		0x70, 0x71, 0x72, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x7a, 0x7b,
	];
	const F_KEYS_NO_F4_11_VK = [
		0x70, 0x71, 0x72, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x7b,
	];

	if (poolIndex <= 41) {
		return { vk: BASE_KEYS_41_VK[poolIndex - 1], ctrl: true, alt: false, shift: true };
	}
	if (poolIndex <= 82) {
		return { vk: BASE_KEYS_41_VK[poolIndex - 42], ctrl: false, alt: true, shift: true };
	}
	if (poolIndex <= 123) {
		return { vk: BASE_KEYS_41_VK[poolIndex - 83], ctrl: true, alt: false, shift: false };
	}
	if (poolIndex <= 164) {
		return { vk: BASE_KEYS_41_VK[poolIndex - 124], ctrl: false, alt: true, shift: false };
	}
	if (poolIndex <= 174) {
		return { vk: NUMPAD_DIGITS_10_VK[poolIndex - 165], ctrl: true, alt: false, shift: false };
	}
	if (poolIndex <= 186) {
		return { vk: F_KEYS_12_VK[poolIndex - 175], ctrl: false, alt: false, shift: false };
	}
	if (poolIndex <= 197) {
		return { vk: F_KEYS_NO_F10_11_VK[poolIndex - 187], ctrl: false, alt: false, shift: true };
	}
	if (poolIndex <= 208) {
		return { vk: F_KEYS_NO_F4_11_VK[poolIndex - 198], ctrl: true, alt: false, shift: false };
	}
	if (poolIndex <= 220) {
		return { vk: F_KEYS_12_VK[poolIndex - 209], ctrl: true, alt: false, shift: true };
	}
	if (poolIndex <= 232) {
		return { vk: F_KEYS_12_VK[poolIndex - 221], ctrl: false, alt: true, shift: true };
	}
	if (poolIndex <= 244) {
		return { vk: F_KEYS_12_VK[poolIndex - 233], ctrl: true, alt: true, shift: true };
	}
	return { vk: BASE_KEYS_41_VK[poolIndex - 245], ctrl: true, alt: true, shift: true };
}

describe("WoWDeck 234-Pixel (116 Slots) Telemetry Protocol & 255-Key Zero-Collision Dynamic Pool", () => {
	it("verifies protocol dimensions (116 slots = 234 pixels, 255 pool keys) and Sync Header constants", () => {
		expect(MAX_ACTION_SLOTS).toBe(116);
		expect(MAX_CANDIDATE_POOL_SIZE).toBe(255);
		expect(CANDIDATE_KEY_POOL).toHaveLength(255);
		expect(TELEMETRY_STRIP_WIDTH).toBe(234);
		expect(SYNC_HEADER_0).toEqual({ r: 18, g: 52, b: 86 });
		expect(SYNC_HEADER_1).toEqual({ r: 120, g: 154, b: 188 });
	});

	it("maps Stream-Deck-Indices 1..96 to exact WoW Action-Slots for Action Bars 1..8", () => {
		const expectedRanges: Array<{ startIdx: number; endIdx: number; wowStart: number; wowEnd: number }> = [
			{ startIdx: 1, endIdx: 12, wowStart: 1, wowEnd: 12 }, // Aktionsleiste 1
			{ startIdx: 13, endIdx: 24, wowStart: 61, wowEnd: 72 }, // Aktionsleiste 2
			{ startIdx: 25, endIdx: 36, wowStart: 49, wowEnd: 60 }, // Aktionsleiste 3
			{ startIdx: 37, endIdx: 48, wowStart: 25, wowEnd: 36 }, // Aktionsleiste 4
			{ startIdx: 49, endIdx: 60, wowStart: 37, wowEnd: 48 }, // Aktionsleiste 5
			{ startIdx: 61, endIdx: 72, wowStart: 145, wowEnd: 156 }, // Aktionsleiste 6
			{ startIdx: 73, endIdx: 84, wowStart: 157, wowEnd: 168 }, // Aktionsleiste 7
			{ startIdx: 85, endIdx: 96, wowStart: 169, wowEnd: 180 }, // Aktionsleiste 8
		];

		for (const range of expectedRanges) {
			for (let offset = 0; offset < 12; offset++) {
				const sdIndex = range.startIdx + offset;
				const expectedWoWSlot = range.wowStart + offset;
				expect(getWoWActionSlotForStreamDeckIndex(sdIndex)).toBe(expectedWoWSlot);
			}
			expect(getWoWActionSlotForStreamDeckIndex(range.endIdx)).toBe(range.wowEnd);
		}

		// Stance (97..106) and Pet (107..116) return null from action slot mapper
		for (let idx = 97; idx <= 116; idx++) {
			expect(getWoWActionSlotForStreamDeckIndex(idx)).toBeNull();
		}
	});

	it("encodes and decodes 24-bit FileDataIDs bit-accurately across the full 24-bit range", () => {
		const testIds = [
			0,
			1,
			255,
			256,
			65535,
			65536,
			132152, // PET_ACTION_ATTACK
			132328, // PET_ACTION_FOLLOW
			136106, // PET_ACTION_WAIT
			457329, // PET_ACTION_MOVE_TO
			132270, // PET_MODE_AGGRESSIVE
			132110, // PET_MODE_DEFENSIVE
			132311, // PET_MODE_PASSIVE
			524348, // PET_MODE_ASSIST
			0x123456,
			0xabcdef,
			0xffffff,
		];

		for (const id of testIds) {
			const pixel = encodeFileDataId(id);
			expect(pixel.r).toBe((id >>> 16) & 0xff);
			expect(pixel.g).toBe((id >>> 8) & 0xff);
			expect(pixel.b).toBe(id & 0xff);
			expect(decodeFileDataId(pixel)).toBe(id);
		}
	});

	it("encodes and decodes all 32 combinations of the 5-bit status bitmask bit-accurately", () => {
		expect(STATUS_BITS.HAS_ACTION).toBe(1);
		expect(STATUS_BITS.IS_USABLE).toBe(2);
		expect(STATUS_BITS.NOT_ENOUGH_MANA).toBe(4);
		expect(STATUS_BITS.OUT_OF_RANGE).toBe(8);
		expect(STATUS_BITS.ON_COOLDOWN).toBe(16);

		for (let mask = 0; mask < 32; mask++) {
			const decodedFlags = decodeStatusBitmask(mask);
			expect(encodeStatusBitmask(decodedFlags)).toBe(mask);
		}
	});

	it("encodes and decodes Cooldown (R), 5-bit Status + 3-bit Stacks (G), and dynamic keyPoolIndex (B) even when hasAction is false", () => {
		const flags: SlotStatusFlags = {
			hasAction: true,
			isUsable: false,
			notEnoughMana: true,
			outOfRange: true,
			onCooldown: true,
		};

		const pixelA = encodeFileDataId(136048);
		const pixelB = encodeSlotPixelB({
			cooldown: 42,
			flags,
			stacks: 5,
			keyPoolIndex: 147,
		});
		const slotState = decodeSlotPixels(100, pixelA, pixelB);

		expect(slotState.slot).toBe(100);
		expect(slotState.fileDataId).toBe(136048);
		expect(slotState.cooldown).toBe(42);
		expect(slotState.stacks).toBe(5);
		expect(slotState.keyPoolIndex).toBe(147);
		expect(slotState.notEnoughMana).toBe(true);
		expect(slotState.outOfRange).toBe(true);
		expect(slotState.onCooldown).toBe(true);

		// Verify stacks clamping to 7 (3 bits: 0..7)
		const pixelBMaxStacks = encodeSlotPixelB({
			cooldown: 10,
			flags,
			stacks: 19,
			keyPoolIndex: 174,
		});
		const stateMaxStacks = decodeSlotPixels(12, pixelA, pixelBMaxStacks);
		expect(stateMaxStacks.stacks).toBe(7);
		expect(stateMaxStacks.keyPoolIndex).toBe(174);

		// Verify empty slot (hasAction == false) STILL preserves keyPoolIndex in Blue channel!
		const emptyPixelB = encodeSlotPixelB({
			cooldown: 0,
			flags: {
				hasAction: false,
				isUsable: false,
				notEnoughMana: false,
				outOfRange: false,
				onCooldown: false,
			},
			stacks: 0,
			keyPoolIndex: 88,
		});
		expect(emptyPixelB).toEqual({ r: 0, g: 0, b: 88 });
		const emptyDecoded = decodeSlotPixels(5, { r: 0, g: 0, b: 0 }, emptyPixelB);
		expect(emptyDecoded.hasAction).toBe(false);
		expect(emptyDecoded.keyPoolIndex).toBe(88);
	});

	it("encodes and decodes a full 234-pixel strip for all 116 slots with dynamic keyPoolIndex", () => {
		const inputSlots: Array<Partial<DecodedSlotTelemetry>> = [];
		for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
			inputSlots.push({
				slot: s,
				hasAction: s % 3 !== 0, // Mix of populated and empty slots
				fileDataId: 130000 + s * 19,
				cooldown: (s * 2) % 256,
				stacks: s % 8,
				keyPoolIndex: s + 20, // Shifted pool index simulating runtime collision avoidance
				isUsable: s % 2 === 0,
				notEnoughMana: s % 5 === 0,
				outOfRange: s % 7 === 0,
				onCooldown: (s * 2) % 256 > 0,
			});
		}

		const strip = encodeTelemetryStrip(inputSlots);
		expect(strip).toHaveLength(234);
		expect(strip[0]).toEqual(SYNC_HEADER_0);
		expect(strip[1]).toEqual(SYNC_HEADER_1);

		const decoded = decodeTelemetryStripAtOffset(strip, 0);
		expect(decoded).not.toBeNull();
		expect(decoded).toHaveLength(116);

		for (let s = 1; s <= 116; s++) {
			const item = decoded![s - 1];
			expect(item.slot).toBe(s);
			// keyPoolIndex must ALWAYS be transmitted even for empty slots
			expect(item.keyPoolIndex).toBe(s + 20);
			if (s % 3 !== 0) {
				expect(item.hasAction).toBe(true);
				expect(item.fileDataId).toBe(130000 + s * 19);
				expect(item.cooldown).toBe(decodeCooldownByte(encodeCooldownByte((s * 2) % 256)));
				expect(item.stacks).toBe(s % 8);
			} else {
				expect(item.hasAction).toBe(false);
				expect(item.fileDataId).toBe(0);
			}
		}
	});

	it("scans and decodes a 2D 320x24 BGRA buffer containing the 234-pixel strip at a windowed offset", () => {
		const width = 320;
		const height = 24;
		const bgra = Buffer.alloc(width * height * 4, 0);

		const strip = encodeTelemetryStrip([
			{
				slot: 1,
				hasAction: true,
				fileDataId: 135932,
				cooldown: 12,
				stacks: 3,
				keyPoolIndex: 5,
				isUsable: true,
				notEnoughMana: false,
				outOfRange: false,
				onCooldown: true,
			},
			{
				slot: 61,
				hasAction: true,
				fileDataId: 136048,
				cooldown: 30,
				stacks: 1,
				keyPoolIndex: 77,
				isUsable: true,
				notEnoughMana: false,
				outOfRange: false,
				onCooldown: true,
			},
			{
				slot: 97,
				hasAction: true,
				fileDataId: 132270,
				cooldown: 0,
				stacks: 1,
				keyPoolIndex: 130,
				isUsable: true,
				notEnoughMana: false,
				outOfRange: false,
				onCooldown: false,
			},
			{
				slot: 116,
				hasAction: false,
				fileDataId: 0,
				cooldown: 0,
				stacks: 0,
				keyPoolIndex: 174,
			},
		]);

		const targetX = 19;
		const targetY = 5;
		for (let i = 0; i < strip.length; i++) {
			const px = strip[i];
			const offset = (targetY * width + (targetX + i)) * 4;
			bgra[offset] = px.b;
			bgra[offset + 1] = px.g;
			bgra[offset + 2] = px.r;
			bgra[offset + 3] = 255;
		}

		const scanResult = scanAndDecodeBgraBuffer(bgra, width, height, 4, { allowLegacyV1: true });
		expect(scanResult).not.toBeNull();
		expect(scanResult!.syncX).toBe(targetX);
		expect(scanResult!.syncY).toBe(targetY);
		expect(scanResult!.slots).toHaveLength(116);
		expect(scanResult!.slots[0].fileDataId).toBe(135932);
		expect(scanResult!.slots[0].keyPoolIndex).toBe(5);
		expect(scanResult!.slots[60].fileDataId).toBe(136048);
		expect(scanResult!.slots[60].keyPoolIndex).toBe(77);
		expect(scanResult!.slots[96].fileDataId).toBe(132270);
		expect(scanResult!.slots[96].keyPoolIndex).toBe(130);
		expect(scanResult!.slots[115].hasAction).toBe(false);
		expect(scanResult!.slots[115].keyPoolIndex).toBe(174);
	});

	it("guarantees all 255 CANDIDATE_KEY_POOL entries are 100% identical across Lua, TypeScript, and C#, exclude Windows system shortcuts & F13..F24, and remain AltGr-free", () => {
		const seenComboStrings = new Set<string>();
		const seenVkTuples = new Set<string>();
		const f13ToF24Regex = /\bF(1[3-9]|2[0-4])\b/;
		const forbiddenSystemCombos = new Set([
			"ALT-F4",
			"CTRL-F4",
			"SHIFT-F10",
			"ALT-TAB",
			"CTRL-ALT-DEL",
			"ALT-CTRL-DEL",
			"CTRL-ALT-DELETE",
			"ALT-CTRL-DELETE",
			"CTRL-SHIFT-ESC",
			"ALT-ESC",
		]);
		const forbiddenKeyNames = new Set([
			"0",
			"NUMPADADD",
			"NUMPADSUBTRACT",
			"PAUSE",
			"SCROLLLOCK",
			"Q",
			"E",
			"R",
			"W",
			"A",
			"S",
			"D",
			"Y",
			"Z",
		]);

		const directLuaPath = path.resolve(
			process.cwd(),
			"WoWDeckBridgeForever",
			"WoWDeckBridge.lua",
		);
		const luaPath = fs.existsSync(directLuaPath)
			? directLuaPath
			: path.resolve(
					process.cwd(),
					"..",
					"wow-addon",
					"WoWDeckBridgeForever",
					"WoWDeckBridge.lua",
				);
		const luaSource = fs.readFileSync(luaPath, "utf-8");
		expect(luaSource).toContain("local MAX_SLOTS = 116");
		expect(luaSource).toContain("local TOTAL_PIXELS = 242");
		expect(luaSource).toContain("ClearOverrideBindings(bindingOwner)");
		expect(luaSource).toContain("GetBindingAction(wowKey, false)");
		expect(luaSource).toContain(
			'SetOverrideBindingClick(bindingOwner, false, candidateKey, btnName, "LeftButton")',
		);

		for (let poolIdx = 1; poolIdx <= 255; poolIdx++) {
			const tsEntry = getCandidateKeyByPoolIndex(poolIdx);
			const luaCombo = simulateLuaCandidatePoolKey(poolIdx);
			const csEntry = simulateCSharpResolvePoolIndexBinding(poolIdx);

			// 1. Exact parity across Lua, TypeScript, and C#
			expect(tsEntry.poolIndex).toBe(poolIdx);
			expect(tsEntry.wowComboString).toBe(luaCombo);
			expect(tsEntry.vkCode).toBe(csEntry.vk);
			expect(tsEntry.ctrl).toBe(csEntry.ctrl);
			expect(tsEntry.alt).toBe(csEntry.alt);
			expect(tsEntry.shift).toBe(csEntry.shift);

			// 2. Zero forbidden key names (no "0", "NUMPADADD", "NUMPADSUBTRACT", "PAUSE", "SCROLLLOCK", Q/E/R/W/A/S/D/Y/Z)
			expect(forbiddenKeyNames.has(tsEntry.keyName)).toBe(false);
			expect(tsEntry.wowComboString).not.toContain("NUMPADADD");
			expect(tsEntry.wowComboString).not.toContain("NUMPADSUBTRACT");
			expect(tsEntry.wowComboString).not.toContain("PAUSE");
			expect(tsEntry.wowComboString).not.toContain("SCROLLLOCK");

			// 3. No hard Windows system shortcuts
			expect(forbiddenSystemCombos.has(tsEntry.wowComboString)).toBe(false);

			// 4. Zero F13..F24 (ignored by WoW Forever), only safe F1..F12 allowed
			expect(f13ToF24Regex.test(tsEntry.wowComboString)).toBe(false);
			expect(tsEntry.vkCode >= 0x7c && tsEntry.vkCode <= 0x87).toBe(false);

			// 5. Zero pure CTRL+ALT combinations without SHIFT (100% AltGr-free)
			expect(tsEntry.ctrl && tsEntry.alt && !tsEntry.shift).toBe(false);

			// 6. Unique across all 255 entries
			expect(seenComboStrings.has(tsEntry.wowComboString)).toBe(false);
			seenComboStrings.add(tsEntry.wowComboString);

			const vkTuple = `${tsEntry.vkCode}:${tsEntry.ctrl ? 1 : 0}:${tsEntry.alt ? 1 : 0}:${tsEntry.shift ? 1 : 0}`;
			expect(seenVkTuples.has(vkTuple)).toBe(false);
			seenVkTuples.add(vkTuple);
		}

		expect(seenComboStrings.size).toBe(255);
		expect(seenVkTuples.size).toBe(255);
	});

	it("renders 144x144 SVG with radial clockwise cooldown sweep, correct Z-Order, and ZERO <filter> tags", () => {
		const renderer = new IconResolverAndRenderer();
		const initialState: DecodedSlotTelemetry = {
			slot: 2,
			fileDataId: 136048,
			cooldown: 36,
			stacks: 4,
			rawMask: 31,
			keyPoolIndex: 2,
			hasAction: true,
			isUsable: true,
			notEnoughMana: false,
			outOfRange: false,
			onCooldown: true,
		};
		// First frame establishes maxCooldown = 36s for slot 2
		renderer.renderSlotSvgMarkup(initialState, "data:image/png;base64,AAAA");

		// Second frame at 18s remaining (50% cooldown remaining -> clockwise pie sweep from 6 o'clock to 12 o'clock)
		const state: DecodedSlotTelemetry = {
			...initialState,
			cooldown: 18,
		};

		const svg = renderer.renderSlotSvgMarkup(state, "data:image/png;base64,AAAA");
		expect(svg).toContain('width="144"');
		expect(svg).toContain('height="144"');
		// Strictly no <filter> or <feColorMatrix> (prevents Stream Deck black icon bug)
		expect(svg).not.toContain("<filter");
		expect(svg).not.toContain("feColorMatrix");
		// Layer 1: Unfiltered base image at full brightness
		const imageTag =
			'<image x="0" y="0" width="144" height="144" preserveAspectRatio="xMidYMid slice" href="data:image/png;base64,AAAA"/>';
		expect(svg).toContain(imageTag);
		// Layer 2: Radial Cooldown-Sweep pie sector
		expect(svg).toContain('<path d="M 72 72 L ');
		expect(svg).toContain('A 108 108 0 ');
		expect(svg).toContain('1 72 -36 Z" fill="#000000" fill-opacity="0.65" />');
		// Layer 3: Cooldown-Text in pure white (#FFFFFF) without black stroke on top
		const cooldownTextStyle =
			'font-family="Arial Black, sans-serif" font-size="46" font-weight="900" fill="#FFFFFF"';
		expect(svg).toContain(cooldownTextStyle);
		expect(svg).toContain(">18</text>");
		expect(svg).toContain(">4</text>");

		// Verify strict Z-Order: 1. Base Icon -> 2. Radial Cooldown-Sweep -> 3. Cooldown-Text
		const imageIndex = svg.indexOf("<image ");
		const sweepIndex = svg.indexOf('<path d="M 72 72 L ');
		const textIndex = svg.indexOf(">18</text>");
		expect(imageIndex).toBeGreaterThan(-1);
		expect(sweepIndex).toBeGreaterThan(imageIndex);
		expect(textIndex).toBeGreaterThan(sweepIndex);
	});

	it("renders smooth sub-second floating-point cooldown sweep (progress 0.0..1.0) without coarse jumps on short 10s cooldowns", () => {
		const renderer = new IconResolverAndRenderer();
		const paths = new Set<string>();
		const signatures = new Set<string>();

		// Simulate 20 sub-second steps within a single second (from rem = 10.0s down to 9.05s on a 10.0s cooldown)
		// Even though integer cooldown stays at 10s for all 20 frames, every frame produces a distinct smooth sweep path & render signature
		for (let i = 0; i < 20; i++) {
			const rem = 10.0 - i * 0.05; // 10.00, 9.95, 9.90, ..., 9.05
			const progress = rem / 10.0; // 1.000, 0.995, 0.990, ..., 0.905
			const state: DecodedSlotTelemetry = {
				slot: 5,
				fileDataId: 136048,
				cooldown: 10,
				cooldownProgress: progress,
				cooldownTotalDuration: 10,
				stacks: 0,
				rawMask: 19,
				keyPoolIndex: 5,
				hasAction: true,
				isUsable: true,
				notEnoughMana: false,
				outOfRange: false,
				onCooldown: true,
			};

			const sig = renderer.computeRenderSignature(state);
			const sweepPath = renderer.buildRadialCooldownSweepPath(
				state.slot,
				state.cooldown,
				state.cooldownProgress,
				state.cooldownTotalDuration,
			);
			signatures.add(sig);
			paths.add(sweepPath);
		}

		expect(signatures.size).toBe(20);
		expect(paths.size).toBe(20);
	});

	it("encodes and decodes cooldown bytes with 120s threshold and supports up to 137 minutes (8220s)", () => {
		// Exact seconds 0..120
		expect(encodeCooldownByte(0)).toBe(0);
		expect(decodeCooldownByte(0)).toBe(0);

		expect(encodeCooldownByte(1)).toBe(1);
		expect(decodeCooldownByte(1)).toBe(1);

		expect(encodeCooldownByte(119)).toBe(119);
		expect(decodeCooldownByte(119)).toBe(119);

		expect(encodeCooldownByte(120)).toBe(120);
		expect(decodeCooldownByte(120)).toBe(120);

		// > 120 seconds: minute increments
		// 121 seconds -> ceil((121-120)/60) = 1 minute step -> byte 121 -> decodes to 120 + 1*60 = 180s (3m)
		expect(encodeCooldownByte(121)).toBe(121);
		expect(decodeCooldownByte(121)).toBe(180);

		// 1800s (30m) -> 120 + ceil((1800-120)/60) = 120 + 28 = 148 -> decodes to 120 + 28*60 = 1800s (30m)
		expect(encodeCooldownByte(1800)).toBe(148);
		expect(decodeCooldownByte(148)).toBe(1800);

		// 3600s (60m) -> 120 + ceil((3600-120)/60) = 120 + 58 = 178 -> decodes to 120 + 58*60 = 3600s (60m)
		expect(encodeCooldownByte(3600)).toBe(178);
		expect(decodeCooldownByte(178)).toBe(3600);

		// 8220s (137m) -> 120 + ceil((8220-120)/60) = 120 + 135 = 255 -> decodes to 120 + 135*60 = 8220s (137m)
		expect(encodeCooldownByte(8220)).toBe(255);
		expect(decodeCooldownByte(255)).toBe(8220);

		// > 8220s (e.g. 10000s) -> capped at byte 255 -> decodes to 8220s (137m)
		expect(encodeCooldownByte(10000)).toBe(255);
		expect(decodeCooldownByte(encodeCooldownByte(10000))).toBe(8220);
	});

	it("renders minute-based cooldowns (e.g. 30m, 60m, 137m) cleanly centered without overflow", () => {
		const renderer = new IconResolverAndRenderer();
		const baseState: DecodedSlotTelemetry = {
			slot: 1,
			fileDataId: 136048,
			cooldown: 0,
			stacks: 0,
			rawMask: 1,
			keyPoolIndex: 1,
			hasAction: true,
			isUsable: true,
			notEnoughMana: false,
			outOfRange: false,
			onCooldown: true,
		};

		// 30m (1800s) -> 3 chars -> font-size 40
		const svg30m = renderer.renderSlotSvgMarkup({ ...baseState, cooldown: 1800 }, "data:image/png;base64,AAAA");
		expect(svg30m).toContain('>30m</text>');
		expect(svg30m).toContain('font-size="40"');

		// 60m (3600s) -> 3 chars -> font-size 40
		const svg60m = renderer.renderSlotSvgMarkup({ ...baseState, cooldown: 3600 }, "data:image/png;base64,AAAA");
		expect(svg60m).toContain('>60m</text>');
		expect(svg60m).toContain('font-size="40"');

		// 137m (8220s) -> 4 chars -> font-size 36
		const svg137m = renderer.renderSlotSvgMarkup({ ...baseState, cooldown: 8220 }, "data:image/png;base64,AAAA");
		expect(svg137m).toContain('>137m</text>');
		expect(svg137m).toContain('font-size="36"');
	});

	it("renders high-contrast stacks/charges badge (pill + outline + white text) above overlays and cooldown sweep with dynamic sizing", () => {
		const renderer = new IconResolverAndRenderer();
		const baseState: DecodedSlotTelemetry = {
			slot: 3,
			fileDataId: 136048,
			cooldown: 12,
			cooldownProgress: 0.5,
			cooldownTotalDuration: 24,
			stacks: 4,
			rawMask: 31,
			keyPoolIndex: 3,
			hasAction: true,
			isUsable: true,
			notEnoughMana: true,
			outOfRange: true,
			onCooldown: true,
		};

		// 1-digit stack (4) -> font-size 36
		const svg4 = renderer.renderSlotSvgMarkup(baseState, "data:image/png;base64,AAAA");
		expect(svg4).toContain('fill="#000000" fill-opacity="0.72"');
		expect(svg4).toContain('text-anchor="end" font-family="Arial Black, sans-serif" font-size="36" font-weight="900" fill="#000000" stroke="#000000" stroke-width="5" stroke-linejoin="round" paint-order="stroke fill">4</text>');
		expect(svg4).toContain('text-anchor="end" font-family="Arial Black, sans-serif" font-size="36" font-weight="900" fill="#FFFFFF">4</text>');

		// Verify Z-Order: Base Icon < Mana/Range Overlays < Cooldown Sweep < Stack Pill < Stack Outline < Stack Fill
		const iconIdx = svg4.indexOf("<image ");
		const manaIdx = svg4.indexOf('fill="#0032B4"');
		const rangeIdx = svg4.indexOf('fill="#B40000"');
		const sweepIdx = svg4.indexOf('<path d="M 72 72 L ');
		const pillIdx = svg4.indexOf('fill="#000000" fill-opacity="0.72"');
		const stackOutlineIdx = svg4.indexOf('stroke="#000000" stroke-width="5"');
		const stackFillIdx = svg4.indexOf('fill="#FFFFFF">4</text>');
		expect(iconIdx).toBeGreaterThan(-1);
		expect(manaIdx).toBeGreaterThan(iconIdx);
		expect(rangeIdx).toBeGreaterThan(manaIdx);
		expect(sweepIdx).toBeGreaterThan(rangeIdx);
		expect(pillIdx).toBeGreaterThan(sweepIdx);
		expect(stackOutlineIdx).toBeGreaterThan(pillIdx);
		expect(stackFillIdx).toBeGreaterThan(stackOutlineIdx);

		// 2-digit stack (20) -> font-size 34
		const svg20 = renderer.renderSlotSvgMarkup({ ...baseState, stacks: 20 }, "data:image/png;base64,AAAA");
		expect(svg20).toContain('font-size="34" font-weight="900" fill="#FFFFFF">20</text>');

		// 3-digit stack (100) -> font-size 28
		const svg100 = renderer.renderSlotSvgMarkup({ ...baseState, stacks: 100 }, "data:image/png;base64,AAAA");
		expect(svg100).toContain('font-size="28" font-weight="900" fill="#FFFFFF">100</text>');
	});

	it("verifies full English Property Inspector UI and live active keybinding telemetry listener in slot-action.html", () => {
		const htmlPath = path.resolve(
			process.cwd(),
			"com.behmen.wowdeck.sdPlugin",
			"ui",
			"slot-action.html",
		);
		const html = fs.readFileSync(htmlPath, "utf-8");

		expect(html).toContain('<html lang="en">');
		expect(html).toContain("Action Bar 1 – Button 1");
		expect(html).toContain("Stream Deck Index:");
		expect(html).toContain("WoW Action Slot / Target:");
		expect(html).toContain("Zero-Config Keybinding:");
		expect(html).toContain(
			"No manual keybinding required in WoW! The <strong>WoWDeckBridge</strong> addon automatically links the 8 action bars, stance bar &amp; pet bar (116 slots) in the background.",
		);
		expect(html).toContain("Dynamic (Zero-Collision, active: ");
		expect(html).toContain("sendToPropertyInspector");
	});

	it("avoids Wowhead scraping and negatively caches failed icon fetches", async () => {
		const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wowdeck-icon-neg-"));
		const originalFetch = globalThis.fetch;
		const requests: Array<{ url: string; userAgent: string | null; accept: string | null }> = [];

		globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> => {
			const url = typeof input === "string" ? input : input.toString();
			const headers = new Headers(init?.headers);
			requests.push({
				url,
				userAgent: headers.get("User-Agent"),
				accept: headers.get("Accept"),
			});
			return new Response("Not Found", { status: 404 });
		}) as typeof fetch;

		try {
			const renderer = new IconResolverAndRenderer({
				cacheDir: tempDir,
				minRequestIntervalMs: 0,
				enableLocalCasc: false,
			});

			const first = await renderer.resolveIconDataUri(999999);
			expect(first).toBeNull();
			expect(requests).toHaveLength(1);
			expect(requests[0].url).toBe("https://wago.tools/api/casc/999999?format=png");
			expect(requests.some((r) => r.url.includes("wowhead.com"))).toBe(false);
			expect(requests[0].userAgent).toBeNull();
			expect(requests[0].accept).toContain("image/png");
			expect(renderer.isNegativelyCached(999999)).toBe(true);
			expect(renderer.canAttemptResolve(999999)).toBe(false);

			const second = await renderer.resolveIconDataUri(999999);
			expect(second).toBeNull();
			expect(requests).toHaveLength(1);
		} finally {
			globalThis.fetch = originalFetch;
			fs.rmSync(tempDir, { recursive: true, force: true });
		}
	});

	it("triggers host circuit breaker on HTTP 403 and 429 responses", async () => {
		const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wowdeck-icon-cb-"));
		const iconMapPath = path.join(tempDir, "icon-map.json");
		fs.writeFileSync(
			iconMapPath,
			JSON.stringify({
				"777001": "spell_fire_fireball",
				"777002": "spell_frost_frostbolt",
			}),
			"utf8",
		);
		const originalFetch = globalThis.fetch;
		const requestedUrls: string[] = [];

		globalThis.fetch = (async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
			const url = typeof input === "string" ? input : input.toString();
			requestedUrls.push(url);
			if (url.includes("render.worldofwarcraft.com")) {
				return new Response("Too Many Requests", { status: 429 });
			}
			if (url.includes("wago.tools")) {
				return new Response("Forbidden", { status: 403 });
			}
			return new Response("Not Found", { status: 404 });
		}) as typeof fetch;

		try {
			const renderer = new IconResolverAndRenderer({
				cacheDir: tempDir,
				iconMapPath,
				minRequestIntervalMs: 0,
				enableLocalCasc: false,
			});

			await renderer.resolveIconDataUri(777001);
			expect(renderer.isHostBlocked("render.worldofwarcraft.com")).toBe(true);
			expect(renderer.isHostBlocked("wago.tools")).toBe(true);

			const countAfterFirst = requestedUrls.length;
			await renderer.resolveIconDataUri(777002);

			const extraUrls = requestedUrls.slice(countAfterFirst);
			expect(extraUrls.some((u) => u.includes("render.worldofwarcraft.com"))).toBe(false);
			expect(extraUrls.some((u) => u.includes("wago.tools"))).toBe(false);
			expect(requestedUrls.filter((u) => u.includes("render.worldofwarcraft.com"))).toHaveLength(1);
			expect(requestedUrls.filter((u) => u.includes("wago.tools"))).toHaveLength(1);
		} finally {
			globalThis.fetch = originalFetch;
			fs.rmSync(tempDir, { recursive: true, force: true });
		}
	});

	it("serializes concurrent icon downloads through a paced queue", async () => {
		const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wowdeck-icon-queue-"));
		const originalFetch = globalThis.fetch;
		const validPng = Buffer.alloc(70, 0);
		validPng[0] = 0x89;
		validPng[1] = 0x50;
		validPng[2] = 0x4e;
		validPng[3] = 0x47;

		let active = 0;
		let maxConcurrent = 0;
		const startTimes: number[] = [];

		globalThis.fetch = (async (): Promise<Response> => {
			active += 1;
			maxConcurrent = Math.max(maxConcurrent, active);
			startTimes.push(Date.now());
			await new Promise((resolve) => setTimeout(resolve, 5));
			active -= 1;
			return new Response(validPng, { status: 200 });
		}) as typeof fetch;

		try {
			const renderer = new IconResolverAndRenderer({
				cacheDir: tempDir,
				minRequestIntervalMs: 35,
				enableLocalCasc: false,
			});

			const results = await Promise.all([
				renderer.resolveIconDataUri(700001),
				renderer.resolveIconDataUri(700002),
				renderer.resolveIconDataUri(700003),
			]);

			expect(results.every((uri) => uri?.startsWith("data:image/png;base64,"))).toBe(true);
			expect(maxConcurrent).toBe(1);
			expect(startTimes).toHaveLength(3);
			expect(startTimes[1] - startTimes[0]).toBeGreaterThanOrEqual(25);
			expect(startTimes[2] - startTimes[1]).toBeGreaterThanOrEqual(25);
		} finally {
			globalThis.fetch = originalFetch;
			fs.rmSync(tempDir, { recursive: true, force: true });
		}
	});

	it("encodes and decodes full 8-bit stacks (0..255) via Row 1 both on and off cooldown with Lua parity", () => {
		const testSlots: Array<Partial<DecodedSlotTelemetry>> = [
			{ slot: 1, hasAction: true, fileDataId: 136048, stacks: 67, onCooldown: false, cooldown: 0 },
			{
				slot: 2,
				hasAction: true,
				fileDataId: 135813,
				stacks: 200,
				onCooldown: true,
				cooldown: 5,
				cooldownProgress: 0.4,
				cooldownTotalDuration: 12,
			},
			{ slot: 3, hasAction: true, fileDataId: 135907, stacks: 255, onCooldown: false, cooldown: 0 },
			{ slot: 4, hasAction: true, fileDataId: 132328, stacks: 7, onCooldown: false, cooldown: 0 },
			{
				slot: 5,
				hasAction: true,
				fileDataId: 132152,
				stacks: 1,
				onCooldown: true,
				cooldown: 3,
				cooldownProgress: 0.25,
				cooldownTotalDuration: 10,
			},
			{ slot: 6, hasAction: true, fileDataId: 136106, stacks: 0, onCooldown: false, cooldown: 0 },
		];

		const row0 = encodeTelemetryStrip(testSlots);
		const row1 = encodeTelemetryRow1Strip(testSlots);
		expect(row1[1]).toEqual(SYNC_HEADER_ROW1);

		const bgra = new Uint8Array(TELEMETRY_STRIP_WIDTH * 2 * 4);
		for (let x = 0; x < TELEMETRY_STRIP_WIDTH; x++) {
			const off0 = x * 4;
			bgra[off0] = row0[x].b;
			bgra[off0 + 1] = row0[x].g;
			bgra[off0 + 2] = row0[x].r;
			bgra[off0 + 3] = 255;

			const off1 = (TELEMETRY_STRIP_WIDTH + x) * 4;
			bgra[off1] = row1[x].b;
			bgra[off1 + 1] = row1[x].g;
			bgra[off1 + 2] = row1[x].r;
			bgra[off1 + 3] = 255;
		}

		const decoded = scanAndDecodeBgraBuffer(bgra, TELEMETRY_STRIP_WIDTH, 2, 4, { allowLegacyV1: true });
		expect(decoded).not.toBeNull();
		const slots = decoded!.slots;

		expect(slots[0].stacks).toBe(67);
		expect(slots[0].cooldownProgress).toBe(0);

		expect(slots[1].stacks).toBe(200);
		expect(slots[1].cooldownProgress).toBeCloseTo(0.4, 3);
		expect(slots[1].cooldownTotalDuration).toBe(12);

		expect(slots[2].stacks).toBe(255);
		expect(slots[2].cooldownProgress).toBe(0);

		expect(slots[3].stacks).toBe(7);
		expect(slots[4].stacks).toBe(1);
		expect(slots[4].cooldownProgress).toBeCloseTo(0.25, 3);
		expect(slots[5].stacks).toBe(0);

		const resolveLuaPath = (addonFolder: string): string => {
			const directPath = path.resolve(process.cwd(), addonFolder, "WoWDeckBridge.lua");
			return fs.existsSync(directPath)
				? directPath
				: path.resolve(process.cwd(), "..", "wow-addon", addonFolder, "WoWDeckBridge.lua");
		};
		const luaForever = fs.readFileSync(resolveLuaPath("WoWDeckBridgeForever"), "utf8");
		const luaRetail = fs.readFileSync(resolveLuaPath("WoWDeckBridgeRetail"), "utf8");
		for (const luaSource of [luaForever, luaRetail]) {
			expect(luaSource).toContain("local fullStacksByte = ClampByte(floor(stacks))");
			expect(luaSource).toContain("progTexB:SetColorTexture(prog8Byte / 255, fullStacksByte / 255, 0, 1)");
			expect(luaSource).toContain("progTexB:SetColorTexture(0, fullStacksByte / 255, 0, 1)");
		}
	});

	it("logs diagnostic warnings and errors for circuit breaker, HTTP errors, invalid buffers, fetch exceptions, and negative caching", async () => {
		const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wowdeck-icon-log-"));
		const iconMapPath = path.join(tempDir, "icon-map.json");
		fs.writeFileSync(
			iconMapPath,
			JSON.stringify({
				"888101": "spell_holy_heal",
			}),
			"utf8",
		);
		const originalFetch = globalThis.fetch;
		const warns: string[] = [];
		const errors: string[] = [];

		globalThis.fetch = (async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
			const url = typeof input === "string" ? input : input.toString();
			if (url.includes("render.worldofwarcraft.com")) {
				return new Response("Forbidden", {
					status: 403,
					headers: { "content-type": "text/html; charset=utf-8" },
				});
			}
			if (url.includes("wow.zamimg.com")) {
				return new Response("Not Found", {
					status: 404,
					headers: { "content-type": "text/plain" },
				});
			}
			if (url.includes("888101")) {
				const err = new Error("connect ETIMEDOUT") as Error & { cause?: unknown };
				err.cause = new Error("socket hang up");
				throw err;
			}
			// 888102: returns invalid non-PNG/JPEG payload (e.g. WebP / HTML challenge)
			return new Response(Buffer.from("RIFFxxxxWEBP", "ascii"), {
				status: 200,
				headers: { "content-type": "image/webp" },
			});
		}) as typeof fetch;

		try {
			const renderer = new IconResolverAndRenderer({
				cacheDir: tempDir,
				iconMapPath,
				minRequestIntervalMs: 0,
				enableLocalCasc: false,
				logger: {
					warn: (msg) => warns.push(msg),
					error: (msg) => errors.push(msg),
				},
			});

			// 1. 403 circuit breaker + 404 + Error with cause + negative cache warn
			expect(await renderer.resolveIconDataUri(888101)).toBeNull();
			expect(warns.some((m) => m.includes("403") && m.includes("30m") && m.includes("text/html"))).toBe(true);
			expect(warns.some((m) => m.includes("404") && m.includes("wow.zamimg.com") && m.includes("text/plain"))).toBe(true);
			expect(
				errors.some(
					(m) =>
						m.includes("https://wago.tools/api/casc/888101?format=png") &&
						m.includes("Error:connect ETIMEDOUT") &&
						m.includes("Error:socket hang up"),
				),
			).toBe(true);
			expect(warns.filter((m) => m.includes("Negative-caching fileDataId=888101"))).toHaveLength(1);

			// 2. Invalid buffer (200 image/webp -> hex prefix + length + status)
			expect(await renderer.resolveIconDataUri(888102)).toBeNull();
			expect(
				warns.some(
					(m) =>
						m.includes("https://wago.tools/api/casc/888102?format=png") &&
						m.includes("status=200") &&
						m.includes("content-type=image/webp") &&
						m.includes("length=12") &&
						m.includes("hex=5249464678787878"),
				),
			).toBe(true);
			expect(warns.filter((m) => m.includes("Negative-caching fileDataId=888102"))).toHaveLength(1);
		} finally {
			globalThis.fetch = originalFetch;
			fs.rmSync(tempDir, { recursive: true, force: true });
		}
	});

	it("follows Stage 1 -> Stage 2 -> Stage 3 icon resolution cascade cleanly", async () => {
		const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "wowdeck-icon-cascade-"));
		const iconMapPath = path.join(tempDir, "icon-map.json");
		fs.writeFileSync(
			iconMapPath,
			JSON.stringify({
				"900001": "spell_stage1_icon",
				"900002": "spell_stage2_icon",
			}),
			"utf8",
		);

		// Minimal 4x4 uncompressed BGRA BLP2 buffer
		const makeMiniBlp2 = (b: number, g: number, r: number): Buffer => {
			const header = Buffer.alloc(148, 0);
			header.write("BLP2", 0, "ascii");
			header.writeUInt32LE(1, 4);
			header[8] = 3; // uncompressed BGRA
			header[9] = 8;
			header.writeUInt32LE(2, 12);
			header.writeUInt32LE(2, 16);
			header.writeUInt32LE(148, 20);
			header.writeUInt32LE(16, 84);
			const pixels = Buffer.alloc(16);
			for (let i = 0; i < 4; i++) {
				pixels[i * 4] = b;
				pixels[i * 4 + 1] = g;
				pixels[i * 4 + 2] = r;
				pixels[i * 4 + 3] = 255;
			}
			return Buffer.concat([header, pixels]);
		};

		const validPng = Buffer.alloc(70, 0);
		validPng[0] = 0x89;
		validPng[1] = 0x50;
		validPng[2] = 0x4e;
		validPng[3] = 0x47;

		const originalFetch = globalThis.fetch;
		const fetchedUrls: string[] = [];
		const infos: string[] = [];
		const warns: string[] = [];

		globalThis.fetch = (async (input: Parameters<typeof fetch>[0]): Promise<Response> => {
			const url = typeof input === "string" ? input : input.toString();
			fetchedUrls.push(url);
			if (url.includes("render.worldofwarcraft.com/eu/icons/56/spell_stage2_icon.jpg")) {
				return new Response(validPng, {
					status: 200,
					headers: { "content-type": "image/jpeg" },
				});
			}
			if (url === "https://wago.tools/api/casc/900003?format=png") {
				return new Response(makeMiniBlp2(255, 0, 0), {
					status: 200,
					headers: { "content-type": "application/octet-stream" },
				});
			}
			if (url === "https://wago.tools/api/casc/900004?format=png") {
				return new Response("Service Unavailable", {
					status: 503,
					headers: { "content-type": "text/plain" },
				});
			}
			return new Response("Not Found", { status: 404 });
		}) as typeof fetch;

		try {
			const renderer = new IconResolverAndRenderer({
				cacheDir: tempDir,
				iconMapPath,
				minRequestIntervalMs: 0,
				cascReader: {
					async readFileByDataId(fdid: number): Promise<Buffer | null> {
						if (fdid === 900001) return makeMiniBlp2(0, 200, 100);
						if (fdid === 900002) throw new Error("Simulated CASC failure");
						return null;
					},
				},
				logger: {
					info: (msg) => infos.push(msg),
					warn: (msg) => warns.push(msg),
					error: () => undefined,
				},
			});

			// 1. Stage 1 resolves offline without any HTTP requests
			const stage1Uri = await renderer.resolveIconDataUri(900001);
			expect(stage1Uri?.startsWith("data:image/png;base64,")).toBe(true);
			expect(fetchedUrls).toHaveLength(0);
			expect(infos.some((m) => m.includes("Stage 1") && m.includes("900001"))).toBe(true);

			// 2. Stage 1 throws -> falls back cleanly to Stage 2 CDN without hitting wago.tools
			const stage2Uri = await renderer.resolveIconDataUri(900002);
			expect(stage2Uri?.startsWith("data:image/png;base64,")).toBe(true);
			expect(fetchedUrls).toEqual([
				"https://render.worldofwarcraft.com/eu/icons/56/spell_stage2_icon.jpg",
			]);
			expect(warns.some((m) => m.includes("Stage 1 failed") && m.includes("900002"))).toBe(true);

			// 3. Stage 1 & 2 miss -> Stage 3 wago.tools returns raw BLP2 bytes, converted to PNG
			const stage3Uri = await renderer.resolveIconDataUri(900003);
			expect(stage3Uri?.startsWith("data:image/png;base64,")).toBe(true);
			expect(fetchedUrls).toContain("https://wago.tools/api/casc/900003?format=png");
			expect(infos.some((m) => m.includes("Stage 3") && m.includes("900003"))).toBe(true);

			// 4. Stage 3 fails with 503 -> trips wago.tools circuit breaker & negative caches cleanly
			expect(await renderer.resolveIconDataUri(900004)).toBeNull();
			expect(renderer.isHostBlocked("wago.tools")).toBe(true);
			expect(renderer.isNegativelyCached(900004)).toBe(true);
		} finally {
			globalThis.fetch = originalFetch;
			fs.rmSync(tempDir, { recursive: true, force: true });
		}
	});

	it("verifies bundled assets/icon-map.json contains valid lowercase icon names without .blp suffix", () => {
		const mapPath = path.resolve(process.cwd(), "com.behmen.wowdeck.sdPlugin", "assets", "icon-map.json");
		expect(fs.existsSync(mapPath)).toBe(true);
		const parsed = JSON.parse(fs.readFileSync(mapPath, "utf8")) as Record<string, string>;
		const entries = Object.entries(parsed);
		expect(entries.length).toBeGreaterThan(10000);
		expect(parsed["132796"]).toBe("inv_drink_09");
		expect(parsed["136048"]).toBe("spell_nature_lightning");
		expect(entries.every(([, val]) => val === val.toLowerCase() && !val.endsWith(".blp"))).toBe(true);
	});

	it("encodes and decodes full 242x2 Protocol v2 frames (client flag, free keybinds, rotation, hearthstone) and rejects corrupted/shifted frames", () => {
		const { row0, row1 } = encodeTelemetryStripV2({
			clientType: "retail",
			freeKeybinds: 42,
			rotationTotalCount: 9,
			rotationFrameIndex: 1,
			rotationEntries: [
				{ actionId: 1001, keyPoolIndex: 117 },
				{ actionId: 2042, keyPoolIndex: 118 },
			],
			hearthstone: {
				hasHearthstone: true,
				isUsable: true,
				onCooldown: true,
				cooldown: 900,
				cooldownProgress: 0.5,
				cooldownTotalDuration: 1800,
			},
			slots: [
				{
					slot: 1,
					hasAction: true,
					fileDataId: 136048,
					isUsable: true,
					onCooldown: true,
					cooldown: 1800,
					cooldownProgress: 0.4,
					cooldownTotalDuration: 3600,
					stacks: 150,
					keyPoolIndex: 1,
				},
				{ slot: 2, hasAction: true, fileDataId: 132796, stacks: 67, keyPoolIndex: 2 },
			],
		});

		expect(row0).toHaveLength(TELEMETRY_STRIP_WIDTH_V2);
		expect(row1).toHaveLength(TELEMETRY_STRIP_WIDTH_V2);
		expect(row0[241]).toEqual(SYNC_END_ROW0);
		expect(row1[241]).toEqual(SYNC_END_ROW1);

		const width = 360;
		const height = 10;
		const bgra = new Uint8Array(width * height * 4);
		const targetX = 12;
		const targetY = 3;

		// Plant a false/incomplete Start Sync at (2, 1) to ensure blind First-Match is NOT accepted
		const decoyOff = (1 * width + 2) * 4;
		bgra[decoyOff] = SYNC_HEADER_0.b;
		bgra[decoyOff + 1] = SYNC_HEADER_0.g;
		bgra[decoyOff + 2] = SYNC_HEADER_0.r;
		bgra[decoyOff + 3] = 255;
		bgra[decoyOff + 4] = SYNC_HEADER_1.b;
		bgra[decoyOff + 5] = SYNC_HEADER_1.g;
		bgra[decoyOff + 6] = SYNC_HEADER_1.r;
		bgra[decoyOff + 7] = 255;

		for (let x = 0; x < TELEMETRY_STRIP_WIDTH_V2; x++) {
			const off0 = (targetY * width + targetX + x) * 4;
			bgra[off0] = row0[x].b;
			bgra[off0 + 1] = row0[x].g;
			bgra[off0 + 2] = row0[x].r;
			bgra[off0 + 3] = 255;

			const off1 = ((targetY + 1) * width + targetX + x) * 4;
			bgra[off1] = row1[x].b;
			bgra[off1 + 1] = row1[x].g;
			bgra[off1 + 2] = row1[x].r;
			bgra[off1 + 3] = 255;
		}

		const decoded = scanAndDecodeBgraBuffer(bgra, width, height);
		expect(decoded).not.toBeNull();
		expect(decoded!.syncX).toBe(targetX);
		expect(decoded!.syncY).toBe(targetY);
		expect(decoded!.meta).toEqual({
			protocolVersion: TELEMETRY_PROTOCOL_VERSION,
			clientType: "retail",
			freeKeybinds: 42,
			rotationTotalCount: 9,
			rotationFrameIndex: 1,
		});
		expect(decoded!.rotationEntries).toEqual([
			{ actionId: 1001, keyPoolIndex: 117 },
			{ actionId: 2042, keyPoolIndex: 118 },
		]);
		expect(decoded!.hearthstone?.hasHearthstone).toBe(true);
		expect(decoded!.hearthstone?.onCooldown).toBe(true);
		expect(decoded!.hearthstone?.cooldown).toBe(900);
		expect(decoded!.hearthstone?.cooldownProgress).toBeCloseTo(0.5, 3);
		expect(decoded!.hearthstone?.cooldownTotalDuration).toBe(1800);
		expect(decoded!.slots[0].stacks).toBe(150);
		expect(decoded!.slots[0].cooldownTotalDuration).toBe(3600);
		expect(decoded!.slots[1].stacks).toBe(67);

		// Simulate Panorama Forever / contrast shift corruption (G=3 -> G=2 on Slot 2 Pixel B)
		const corruptSlot2B = (targetY * width + targetX + 5) * 4;
		const corrupted = new Uint8Array(bgra);
		corrupted[corruptSlot2B + 1] ^= 1;
		expect(scanAndDecodeBgraBuffer(corrupted, width, height)).toBeNull();

		// Remove End-Sync marker -> must be rejected cleanly
		const noEndSync = new Uint8Array(bgra);
		const endOff = (targetY * width + targetX + 241) * 4;
		noEndSync[endOff] = 0;
		noEndSync[endOff + 1] = 0;
		noEndSync[endOff + 2] = 0;
		expect(scanAndDecodeBgraBuffer(noEndSync, width, height)).toBeNull();
	});

	it("verifies Protocol v2 encoding, Read-Only CVar diagnostics, and English free-keybinds PI across both Lua addons and HTML UI", () => {
		const resolveLuaPath = (addonFolder: string): string => {
			const directPath = path.resolve(process.cwd(), addonFolder, "WoWDeckBridge.lua");
			return fs.existsSync(directPath)
				? directPath
				: path.resolve(process.cwd(), "..", "wow-addon", addonFolder, "WoWDeckBridge.lua");
		};

		const foreverLua = fs.readFileSync(resolveLuaPath("WoWDeckBridgeForever"), "utf8");
		const retailLua = fs.readFileSync(resolveLuaPath("WoWDeckBridgeRetail"), "utf8");

		expect(foreverLua).toContain("local CLIENT_FLAG = 0");
		expect(retailLua).toContain("local CLIENT_FLAG = 1");

		for (const lua of [foreverLua, retailLua]) {
			expect(lua).toContain("local PROTOCOL_VERSION = 2");
			expect(lua).toContain("local TOTAL_PIXELS = 242");
			expect(lua).toContain("local HEARTHSTONE_ITEM_ID = 6948");
			expect(lua).toContain("local function CheckGraphicsCVarsOnce()");
			expect(lua).toContain('GetCVar, "contrast"');
			expect(lua).toContain('GetCVar, "brightness"');
			expect(lua).toContain('GetCVar, "gamma"');
			expect(lua).toContain("/console contrast 50 | /console brightness 50 | /console gamma 1");
			expect(lua).not.toContain("SetCVar");
			expect(lua).toContain("freePoolKeyCount = freeCount");
			expect(lua).toContain("pixels[240]:SetColorTexture(row0XorR / 255");
			expect(lua).toContain("progressPixels[240]:SetColorTexture(row1XorR / 255");
		}

		const htmlPath = path.resolve(
			process.cwd(),
			"com.behmen.wowdeck.sdPlugin",
			"ui",
			"slot-action.html",
		);
		const html = fs.readFileSync(htmlPath, "utf8");
		expect(html).toContain("Free Pool Keybinds:");
		expect(html).toContain("Waiting for WoW...");
		expect(html).toContain("Warning: 0 free keybinds remaining in the 255-key pool.");
	});

	it("detects legacy Protocol v1 addons cleanly without misclassifying contrast-corrupted Protocol v2 frames", () => {
		const width = 360;
		const height = 10;

		// 1. Legacy v1.0.3 (234x2 strip, no v2 End-Sync at x=241)
		const v1Slots = [{ slot: 1, hasAction: true, fileDataId: 136048, stacks: 3, keyPoolIndex: 1 }];
		const v1Row0 = encodeTelemetryStrip(v1Slots);
		const v1Row1 = encodeTelemetryRow1Strip(v1Slots);
		const bgraV1TwoRow = new Uint8Array(width * height * 4);
		for (let x = 0; x < v1Row0.length; x++) {
			const off0 = (2 * width + 5 + x) * 4;
			bgraV1TwoRow[off0] = v1Row0[x].b;
			bgraV1TwoRow[off0 + 1] = v1Row0[x].g;
			bgraV1TwoRow[off0 + 2] = v1Row0[x].r;
			bgraV1TwoRow[off0 + 3] = 255;

			const off1 = (3 * width + 5 + x) * 4;
			bgraV1TwoRow[off1] = v1Row1[x].b;
			bgraV1TwoRow[off1 + 1] = v1Row1[x].g;
			bgraV1TwoRow[off1 + 2] = v1Row1[x].r;
			bgraV1TwoRow[off1 + 3] = 255;
		}
		const scanV1TwoRow = scanBgraBufferWithStatus(bgraV1TwoRow, width, height);
		expect(scanV1TwoRow.status).toBe("legacy_v1");
		expect(scanV1TwoRow.legacyV1Detected).toBe(true);
		expect(scanV1TwoRow.frame).toBeNull();
		expect(scanV1TwoRow.legacySyncX).toBe(5);
		expect(scanV1TwoRow.legacySyncY).toBe(2);

		// 2. Legacy v1.0.0 / v1.0.1 (single-row 234x1 strip)
		const bgraV1OneRow = new Uint8Array(width * height * 4);
		for (let x = 0; x < v1Row0.length; x++) {
			const off0 = (1 * width + x) * 4;
			bgraV1OneRow[off0] = v1Row0[x].b;
			bgraV1OneRow[off0 + 1] = v1Row0[x].g;
			bgraV1OneRow[off0 + 2] = v1Row0[x].r;
			bgraV1OneRow[off0 + 3] = 255;
		}
		const scanV1OneRow = scanBgraBufferWithStatus(bgraV1OneRow, width, height);
		expect(scanV1OneRow.status).toBe("legacy_v1");
		expect(scanV1OneRow.legacyV1Detected).toBe(true);

		// 3. Corrupted v2 frame (End-Sync at x=241 present, payload altered) must NOT trigger legacy_v1
		const { row0, row1 } = encodeTelemetryStripV2({
			clientType: "forever",
			freeKeybinds: 18,
			slots: [{ slot: 1, hasAction: true, fileDataId: 136048, keyPoolIndex: 1 }],
		});
		const bgraCorruptV2 = new Uint8Array(width * height * 4);
		for (let x = 0; x < TELEMETRY_STRIP_WIDTH_V2; x++) {
			const off0 = x * 4;
			bgraCorruptV2[off0] = row0[x].b;
			bgraCorruptV2[off0 + 1] = row0[x].g;
			bgraCorruptV2[off0 + 2] = row0[x].r;
			bgraCorruptV2[off0 + 3] = 255;
			const off1 = (width + x) * 4;
			bgraCorruptV2[off1] = row1[x].b;
			bgraCorruptV2[off1 + 1] = row1[x].g;
			bgraCorruptV2[off1 + 2] = row1[x].r;
			bgraCorruptV2[off1 + 3] = 255;
		}
		bgraCorruptV2[5 * 4 + 1] ^= 0x04;
		expect(detectLegacyV1Header(bgraCorruptV2, width, height)).toBeNull();
		const scanCorruptV2 = scanBgraBufferWithStatus(bgraCorruptV2, width, height);
		expect(scanCorruptV2.status).toBe("none");
		expect(scanCorruptV2.legacyV1Detected).toBe(false);
	});

	it("accumulates time-multiplexed static bindings across multi-frame Protocol v2 captures and prunes removed entries", () => {
		expect(STATIC_ACTIONS).toHaveLength(39);
		expect(STATIC_ACTIONS.some((a) => a.actionId === 206)).toBe(false);
		const allPairs = STATIC_ACTIONS.map((a, idx) => ({
			actionId: a.actionId,
			keyPoolIndex: 117 + idx,
		}));

		const acc = new RotationBindingAccumulator();
		const width = 360;
		const height = 4;

		const totalPages = Math.ceil(allPairs.length / 4);
		for (let page = 0; page < totalPages; page++) {
			const slice = allPairs.slice(page * 4, page * 4 + 4);
			const { row0, row1 } = encodeTelemetryStripV2({
				clientType: "forever",
				freeKeybinds: 100,
				rotationTotalCount: allPairs.length,
				rotationFrameIndex: page,
				rotationEntries: slice,
				slots: [],
			});
			const bgra = new Uint8Array(width * height * 4);
			for (let x = 0; x < TELEMETRY_STRIP_WIDTH_V2; x++) {
				const o0 = x * 4;
				bgra[o0] = row0[x].b;
				bgra[o0 + 1] = row0[x].g;
				bgra[o0 + 2] = row0[x].r;
				bgra[o0 + 3] = 255;
				const o1 = (width + x) * 4;
				bgra[o1] = row1[x].b;
				bgra[o1 + 1] = row1[x].g;
				bgra[o1 + 2] = row1[x].r;
				bgra[o1 + 3] = 255;
			}
			const scan = scanBgraBufferWithStatus(bgra, width, height);
			expect(scan.status).toBe("v2");
			expect(scan.frame!.meta!.freeKeybinds).toBe(100);
			acc.ingest(scan.frame!.rotationEntries, scan.frame!.meta!.rotationTotalCount);
		}

		expect(acc.size()).toBe(39);
		for (const pair of allPairs) {
			expect(acc.getPoolIndex(pair.actionId)).toBe(pair.keyPoolIndex);
		}

		// Clearing rotationTotalCount resets accumulator cleanly
		acc.ingest([], 0);
		expect(acc.size()).toBe(0);
	});

	it("renders UPDATE ADDON warning SVG, Hearthstone cooldown SVG, and all 39 static action SVGs without <filter> tags", () => {
		const renderer = new IconResolverAndRenderer();

		const warnSvg = renderer.renderOutdatedAddonWarningSvgMarkup();
		expect(warnSvg).toContain("UPDATE");
		expect(warnSvg).toContain("ADDON");
		expect(warnSvg).toContain("CurseForge");
		expect(warnSvg).not.toContain("<filter");

		const hsReadySvg = renderer.renderHearthstoneSvgMarkup(
			{
				hasHearthstone: true,
				isUsable: true,
				onCooldown: false,
				cooldown: 0,
				cooldownProgress: 0,
				cooldownTotalDuration: 0,
			},
			null,
			true,
		);
		expect(hsReadySvg).toContain("HEARTHSTONE");
		expect(hsReadySvg).not.toContain("<filter");

		const hsCdSvg = renderer.renderHearthstoneSvgMarkup(
			{
				hasHearthstone: true,
				isUsable: true,
				onCooldown: true,
				cooldown: 900,
				cooldownProgress: 0.5,
				cooldownTotalDuration: 1800,
			},
			"data:image/png;base64,AAAA",
			true,
		);
		expect(hsCdSvg).toContain(">15m</text>");
		expect(hsCdSvg).toContain('<path d="M 72 72 L ');
		expect(hsCdSvg).not.toContain("<filter");

		for (const def of STATIC_ACTIONS) {
			const svg = renderStaticActionSvgMarkup(def.actionId, true);
			expect(svg).toContain('width="144" height="144"');
			expect(svg).toContain(def.shortLabel);
			expect(svg).not.toContain("<filter");
		}
	});

	it("verifies Etappe 2 localized StaticPopup, Settings UI, ActionButtonUseKeyDown, static actions, white icons, and English PIs", () => {
		const resolveLuaPath = (addonFolder: string): string => {
			const directPath = path.resolve(process.cwd(), addonFolder, "WoWDeckBridge.lua");
			return fs.existsSync(directPath)
				? directPath
				: path.resolve(process.cwd(), "..", "wow-addon", addonFolder, "WoWDeckBridge.lua");
		};

		for (const folder of ["WoWDeckBridgeForever", "WoWDeckBridgeRetail"]) {
			const lua = fs.readFileSync(resolveLuaPath(folder), "utf8");
			expect(lua).toContain("GetLocale()");
			expect(lua).toContain("deDE = {");
			expect(lua).toContain("frFR = {");
			expect(lua).toContain('StaticPopupDialogs["WOWDECK_CVAR_WARNING"]');
			expect(lua).toContain("Stream Deck keys remain blank/empty");
			expect(lua).toContain("bleiben alle Stream-Deck-Tasten leer");
			expect(lua).toContain("toutes les touches du Stream Deck restent vides");
			expect(lua).toContain("Settings.RegisterCanvasLayoutCategory");
			expect(lua).toContain("ActionButtonUseKeyDown");
			expect(lua).toContain("CVAR_UPDATE");
			expect(lua).toContain("Used: %d / 255");
			expect(lua).toContain("RAIDTARGET1");
			expect(lua).toContain("RAIDTARGETNONE");
			expect(lua).toContain("/wm [@cursor] 1");
			expect(lua).toContain("/cwm all");
			expect(lua).not.toContain("TOGGLEPINGLISTENER");
			expect(lua).toContain("DoReadyCheck()");
			expect(lua).toContain("C_PartyInfo.DoCountdown(10)");
			expect(lua).toContain("INTERACTTARGET");
			expect(lua).toContain('DoEmote("WAVE")');
			expect(lua).toContain('"item:" .. HEARTHSTONE_ITEM_ID');
			expect(lua).not.toContain("SetCVar");
		}

		const uiFiles = [
			"slot-action.html",
			"group-tools-action.html",
			"interaction-action.html",
			"hearthstone-action.html",
		];
		for (const uiFile of uiFiles) {
			const uiPath = path.resolve(process.cwd(), "com.behmen.wowdeck.sdPlugin", "ui", uiFile);
			const html = fs.readFileSync(uiPath, "utf8");
			expect(html).toContain('<html lang="en">');
			expect(html).toContain("Free Pool Keybinds:");
			expect(html).toContain("/ 255 free");
			expect(html).toContain("Warning: 0 free keybinds remaining in the 255-key pool.");
			expect(html).toContain("Outdated WoWDeckBridge addon detected (v1) – please update via CurseForge.");
			if (uiFile === "group-tools-action.html") {
				expect(html).toContain("World Ping System (5 Commands)");
				expect(html).not.toContain("TOGGLEPINGLISTENER");
			}
		}

		const manifestPath = path.resolve(process.cwd(), "com.behmen.wowdeck.sdPlugin", "manifest.json");
		const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
			Version: string;
			SDKVersion: number;
			Software: { MinimumVersion: string };
			Nodejs: { Version: string };
			Actions: Array<{ UUID: string }>;
		};
		expect(manifest.Version).toBe("2.0.1.0");
		expect(manifest.SDKVersion).toBe(3);
		expect(manifest.Software.MinimumVersion).toBe("7.1");
		expect(manifest.Nodejs.Version).toBe("24");
		expect(manifest.Actions.map((a) => a.UUID)).toEqual([
			"com.behmen.wowdeck.slot",
			"com.behmen.wowdeck.group-tools",
			"com.behmen.wowdeck.interaction",
			"com.behmen.wowdeck.hearthstone",
			"com.behmen.wowdeck.macro",
		]);
	});
});

function readPngRgbaPixels(pngPath: string): {
	width: number;
	height: number;
	whitePixels: number;
	nonWhitePixels: number;
} {
	const buf = fs.readFileSync(pngPath);
	expect(buf.subarray(0, 8)).toEqual(
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
	);

	let offset = 8;
	let width = 0;
	let height = 0;
	let bitDepth = 0;
	let colorType = 0;
	const idatChunks: Buffer[] = [];

	while (offset < buf.length) {
		const length = buf.readUInt32BE(offset);
		const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
		const data = buf.subarray(offset + 8, offset + 8 + length);
		offset += 12 + length;

		if (type === "IHDR") {
			width = data.readUInt32BE(0);
			height = data.readUInt32BE(4);
			bitDepth = data.readUInt8(8);
			colorType = data.readUInt8(9);
		} else if (type === "IDAT") {
			idatChunks.push(data);
		} else if (type === "IEND") {
			break;
		}
	}

	expect(bitDepth).toBe(8);
	expect(colorType).toBe(6); // 32-bit RGBA

	const raw = zlib.inflateSync(Buffer.concat(idatChunks));
	const bpp = 4;
	const stride = width * bpp;
	const recon = Buffer.alloc(height * stride);

	const paeth = (a: number, b: number, c: number): number => {
		const p = a + b - c;
		const pa = Math.abs(p - a);
		const pb = Math.abs(p - b);
		const pc = Math.abs(p - c);
		if (pa <= pb && pa <= pc) return a;
		if (pb <= pc) return b;
		return c;
	};

	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const rowInOffset = y * (stride + 1) + 1;
		const rowOutOffset = y * stride;

		for (let i = 0; i < stride; i++) {
			const xByte = raw[rowInOffset + i];
			const left = i >= bpp ? recon[rowOutOffset + i - bpp] : 0;
			const up = y > 0 ? recon[rowOutOffset - stride + i] : 0;
			const upLeft =
				y > 0 && i >= bpp ? recon[rowOutOffset - stride + i - bpp] : 0;

			let val = xByte;
			if (filter === 1) val = (xByte + left) & 0xff;
			else if (filter === 2) val = (xByte + up) & 0xff;
			else if (filter === 3) val = (xByte + ((left + up) >> 1)) & 0xff;
			else if (filter === 4) val = (xByte + paeth(left, up, upLeft)) & 0xff;
			recon[rowOutOffset + i] = val;
		}
	}

	let whitePixels = 0;
	let nonWhitePixels = 0;
	for (let i = 0; i < recon.length; i += 4) {
		const r = recon[i];
		const g = recon[i + 1];
		const b = recon[i + 2];
		const a = recon[i + 3];
		if (a > 0) {
			if (r === 255 && g === 255 && b === 255) {
				whitePixels++;
			} else {
				nonWhitePixels++;
			}
		}
	}

	return { width, height, whitePixels, nonWhitePixels };
}

function v2RowsToBgra(strip: {
	row0: Array<{ r: number; g: number; b: number }>;
	row1: Array<{ r: number; g: number; b: number }>;
}): Uint8Array {
	const bgra = new Uint8Array(TELEMETRY_STRIP_WIDTH_V2 * 2 * 4);
	for (let x = 0; x < TELEMETRY_STRIP_WIDTH_V2; x++) {
		const o0 = x * 4;
		bgra[o0] = strip.row0[x].b;
		bgra[o0 + 1] = strip.row0[x].g;
		bgra[o0 + 2] = strip.row0[x].r;
		bgra[o0 + 3] = 255;

		const o1 = (TELEMETRY_STRIP_WIDTH_V2 + x) * 4;
		bgra[o1] = strip.row1[x].b;
		bgra[o1 + 1] = strip.row1[x].g;
		bgra[o1 + 2] = strip.row1[x].r;
		bgra[o1 + 3] = 255;
	}
	return bgra;
}

describe("Etappe 3: Prefix Macros (WDA_ / WDC_), pure SVG, pure white icons, and English UI", () => {
	it("encodes and decodes 2-part macro packets including 16-byte UTF-8 truncation", () => {
		const accMacro = {
			macroSlot: 1,
			scope: "account" as const,
			name: "WDA_InterruptFocusFastTarget",
			iconFileDataId: 132357,
			keyPoolIndex: 185,
		};
		const charMacro = {
			macroSlot: 2,
			scope: "character" as const,
			name: "WDC_ÄÖÜTrinket",
			iconFileDataId: MACRO_QUESTION_MARK_ICON_ID,
			keyPoolIndex: 186,
		};

		const directPackets = encodeMacroTelemetryPackets(accMacro, 1);
		expect(directPackets.part0).toHaveLength(4);
		expect(directPackets.part1).toHaveLength(4);

		const strip0 = v2RowsToBgra(
			encodeTelemetryStripV2({
				clientType: "forever",
				slots: [],
				macroTotalCount: 2,
				macroPacket: { macro: accMacro, part: 0, generationParity: 1 },
			}),
		);
		const strip1 = v2RowsToBgra(
			encodeTelemetryStripV2({
				clientType: "forever",
				slots: [],
				macroTotalCount: 2,
				macroPacket: { macro: accMacro, part: 1, generationParity: 1 },
			}),
		);

		const decoded0 = scanAndDecodeBgraBuffer(strip0, TELEMETRY_STRIP_WIDTH_V2, 2);
		const decoded1 = scanAndDecodeBgraBuffer(strip1, TELEMETRY_STRIP_WIDTH_V2, 2);
		expect(decoded0?.macroTotalCount).toBe(2);
		expect(decoded0?.macroPacket?.part).toBe(0);
		expect(decoded1?.macroPacket?.part).toBe(1);

		const stripChar0 = v2RowsToBgra(
			encodeTelemetryStripV2({
				clientType: "retail",
				slots: [],
				macroTotalCount: 2,
				macroPacket: { macro: charMacro, part: 0, generationParity: 0 },
			}),
		);
		const stripChar1 = v2RowsToBgra(
			encodeTelemetryStripV2({
				clientType: "retail",
				slots: [],
				macroTotalCount: 2,
				macroPacket: { macro: charMacro, part: 1, generationParity: 0 },
			}),
		);

		const acc = new MacroTelemetryAccumulator();
		acc.ingest(decoded0?.macroPacket, decoded0?.macroTotalCount ?? 0);
		expect(acc.getAllMacros()).toHaveLength(0);
		acc.ingest(decoded1?.macroPacket, decoded1?.macroTotalCount ?? 0);
		expect(acc.getAllMacros()).toEqual([
			{
				macroSlot: 1,
				scope: "account",
				name: "WDA_InterruptFocusFa",
				iconFileDataId: 132357,
				keyPoolIndex: 185,
			},
		]);

		const decC0 = scanAndDecodeBgraBuffer(stripChar0, TELEMETRY_STRIP_WIDTH_V2, 2);
		const decC1 = scanAndDecodeBgraBuffer(stripChar1, TELEMETRY_STRIP_WIDTH_V2, 2);
		expect(decC0).not.toBeNull();
		expect(decC1).not.toBeNull();
		acc.ingest(decC0?.macroPacket, decC0?.macroTotalCount ?? 0);
		acc.ingest(decC1?.macroPacket, decC1?.macroTotalCount ?? 0);
		const afterChar = acc.getAllMacros();
		expect(afterChar).toHaveLength(2);
		expect(afterChar[1]).toEqual({
			macroSlot: 2,
			scope: "character",
			name: "WDC_ÄÖÜTrinket",
			iconFileDataId: MACRO_QUESTION_MARK_ICON_ID,
			keyPoolIndex: 186,
		});
	});

	it("MacroTelemetryAccumulator rejects mismatched parity and clears when macroTotalCount becomes 0", () => {
		const acc = new MacroTelemetryAccumulator();
		const healsMacro = {
			macroSlot: 1,
			scope: "account" as const,
			name: "WDA_Heals",
			iconFileDataId: 135907,
			keyPoolIndex: 201,
		};

		const f0 = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 1,
					macroPacket: { macro: healsMacro, part: 0, generationParity: 0 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;
		const f1Mismatch = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 1,
					macroPacket: { macro: healsMacro, part: 1, generationParity: 1 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;

		acc.ingest(f0.macroPacket, f0.macroTotalCount ?? 0);
		acc.ingest(f1Mismatch.macroPacket, f1Mismatch.macroTotalCount ?? 0);
		expect(acc.getAllMacros()).toEqual([]);

		const f1Ok = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 1,
					macroPacket: { macro: healsMacro, part: 1, generationParity: 0 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;
		acc.ingest(f1Ok.macroPacket, f1Ok.macroTotalCount ?? 0);
		expect(acc.getAllMacros()).toHaveLength(1);

		const fCleared = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({ clientType: "forever", slots: [], macroTotalCount: 0 }),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;
		acc.ingest(fCleared.macroPacket, fCleared.macroTotalCount ?? 0);
		expect(acc.getAllMacros()).toEqual([]);
	});

	it("renders pure full-bleed SVG icon for macros with zero text overlay or cooldown sweep", () => {
		const renderer = new IconResolverAndRenderer(
			path.join(os.tmpdir(), "wowdeck-macro-svg-test"),
		);
		const readySvg = renderer.renderMacroSvgMarkup("data:image/png;base64,AAAA", "ready");
		expect(readySvg).toContain('<image x="0" y="0" width="144" height="144"');
		expect(readySvg).not.toContain("<text");
		expect(readySvg).not.toContain("<filter");

		const offlineSvg = renderer.renderMacroSvgMarkup(null, "offline");
		expect(offlineSvg).toContain(">OFFLINE</text>");
		expect(offlineSvg).not.toContain("<filter");

		const notFoundSvg = renderer.renderMacroSvgMarkup(null, "not_found");
		expect(notFoundSvg).toContain(">NOT FOUND</text>");
		expect(notFoundSvg).not.toContain("<filter");
	});

	it("verifies Etappe 3 Lua WDA_/WDC_ macro sync, English UI, and pure #FFFFFF sidebar icons", () => {
		expect(MAX_PREFIX_MACROS).toBe(20);
		expect(MACRO_QUESTION_MARK_ICON_ID).toBe(134400);

		const resolveLuaPath = (addonFolder: string): string => {
			const directPath = path.resolve(process.cwd(), addonFolder, "WoWDeckBridge.lua");
			return fs.existsSync(directPath)
				? directPath
				: path.resolve(process.cwd(), "..", "wow-addon", addonFolder, "WoWDeckBridge.lua");
		};

		for (const folder of ["WoWDeckBridgeForever", "WoWDeckBridgeRetail"]) {
			const lua = fs.readFileSync(resolveLuaPath(folder), "utf8");
			expect(lua).toContain("local MAX_PREFIX_MACROS = 20");
			expect(lua).toContain("local TOTAL_PIXELS = 242");
			expect(lua).toContain('"WDA_"');
			expect(lua).toContain('"WDC_"');
			expect(lua).toContain("UPDATE_MACROS");
			expect(lua).toContain("GetMacroInfo");
			expect(lua).toContain("GetMacroSpell");
			expect(lua).toContain("GetMacroItem");
			expect(lua).toContain("134400");
			expect(lua).toContain("WoWDeckMacroBtn");
			expect(lua).toContain("+ %d Macros");
			expect(lua).toContain("local function UpdateTelemetry(advanceRotation)");
			expect(lua).toContain("UpdateTelemetry(true)");
			expect(lua).toContain("UpdateTelemetry(false)");
			expect(lua).toContain("min(UPDATE_INTERVAL, elapsedAccumulator - UPDATE_INTERVAL)");
			expect(lua).not.toContain("SetCVar");
		}

		const macroHtmlPath = path.resolve(
			process.cwd(),
			"com.behmen.wowdeck.sdPlugin",
			"ui",
			"macro-action.html",
		);
		const html = fs.readFileSync(macroHtmlPath, "utf8");
		expect(html).toContain('<html lang="en">');
		expect(html).toContain("Account Macros (WDA_)");
		expect(html).toContain("Character Macros (WDC_)");
		expect(html).toContain("#showtooltip");
		expect(html).toContain("[@mouseover,help][harm]");
		expect(html).toContain("/ 255 free");
		expect(html).toContain("Warning: 0 free keybinds remaining in the 255-key pool.");
		expect(html).toContain("Outdated WoWDeckBridge addon detected (v1) – please update via CurseForge.");

		for (const fileName of ["icon.png", "icon@2x.png"]) {
			const iconPath = path.resolve(
				process.cwd(),
				"com.behmen.wowdeck.sdPlugin",
				"imgs",
				"actions",
				"macro",
				fileName,
			);
			const pixels = readPngRgbaPixels(iconPath);
			expect(pixels.width).toBe(fileName === "icon.png" ? 20 : 40);
			expect(pixels.height).toBe(fileName === "icon.png" ? 20 : 40);
			expect(pixels.whitePixels).toBeGreaterThan(0);
			expect(pixels.nonWhitePixels).toBe(0);
		}
	});

	it("preserves decoded macros across skipped part 0/1 frames and >42 repeated polls within real-time staleMs window", () => {
		const acc = new MacroTelemetryAccumulator();
		const m1 = {
			macroSlot: 1,
			scope: "account" as const,
			name: "WDA_Interrupt",
			iconFileDataId: 132357,
			keyPoolIndex: 185,
		};
		const m1UpdatedIcon = {
			...m1,
			iconFileDataId: 135907,
		};
		const m2Other = {
			macroSlot: 2,
			scope: "account" as const,
			name: "WDA_Other",
			iconFileDataId: 134400,
			keyPoolIndex: 186,
		};

		const f1P0 = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 5,
					macroPacket: { macro: m1, part: 0, generationParity: 0 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;
		const f1P1 = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 5,
					macroPacket: { macro: m1, part: 1, generationParity: 0 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;
		const f2P0 = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 5,
					macroPacket: { macro: m2Other, part: 0, generationParity: 0 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;
		const f1P0NewIcon = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 5,
					macroPacket: { macro: m1UpdatedIcon, part: 0, generationParity: 1 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;

		let t = 10_000;
		acc.ingest(f1P0.macroPacket, 5, t);
		t += 50;
		acc.ingest(f1P1.macroPacket, 5, t);
		expect(acc.getAllMacros()).toHaveLength(1);

		// Simulate 50 consecutive polls (2500ms < 8000ms for macroTotalCount=5) with repeated/other frames & skipped m1 packets
		for (let i = 0; i < 50; i++) {
			t += 50;
			acc.ingest(f2P0.macroPacket, 5, t);
		}
		expect(acc.getAllMacros()).toHaveLength(1);
		expect(acc.getAllMacros()[0]?.iconFileDataId).toBe(132357);

		// Valid part 0 for known slot refreshes liveness without mutating stored iconFileDataId before part 1 arrives
		t += 1500; // total ~4000ms since last part 1
		acc.ingest(f1P0NewIcon.macroPacket, 5, t);
		expect(acc.getAllMacros()).toHaveLength(1);
		expect(acc.getAllMacros()[0]?.iconFileDataId).toBe(132357);

		// Another 6000ms later (< staleMs 8000ms since part 0 refresh) -> still alive
		t += 6000;
		acc.ingest(null, 5, t);
		expect(acc.getAllMacros()).toHaveLength(1);

		// After > staleMs (max(6000, 5*1000+3000) = 8000ms) without any valid packet -> pruned
		t += 2100;
		acc.ingest(null, 5, t);
		expect(acc.getAllMacros()).toEqual([]);

		// Re-populate two macros and confirm immediate shrink + zero-clear
		const f2P1 = scanAndDecodeBgraBuffer(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					slots: [],
					macroTotalCount: 2,
					macroPacket: { macro: m2Other, part: 1, generationParity: 0 },
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		)!;
		acc.ingest(f1P0.macroPacket, 2, t);
		acc.ingest(f1P1.macroPacket, 2, t + 50);
		acc.ingest(f2P0.macroPacket, 2, t + 100);
		acc.ingest(f2P1.macroPacket, 2, t + 150);
		expect(acc.getAllMacros().map((m) => m.macroSlot)).toEqual([1, 2]);

		// slotKey > macroTotalCount shrinks immediately
		acc.ingest(null, 1, t + 200);
		expect(acc.getAllMacros().map((m) => m.macroSlot)).toEqual([1]);

		// macroTotalCount === 0 clears immediately
		acc.ingest(null, 0, t + 250);
		expect(acc.getAllMacros()).toEqual([]);
	});

	it("preserves all 39 static RotationBindingAccumulator entries across >21 polls & skipped pages within real-time staleMs", () => {
		const acc = new RotationBindingAccumulator();
		const allPairs = STATIC_ACTIONS.map((a, idx) => ({
			actionId: a.actionId,
			keyPoolIndex: 117 + idx,
		}));
		const totalPages = Math.ceil(allPairs.length / 4);
		expect(allPairs).toHaveLength(39);
		expect(totalPages).toBe(10);

		let t = 10_000;
		for (let page = 0; page < totalPages; page++) {
			acc.ingest(allPairs.slice(page * 4, page * 4 + 4), allPairs.length, t);
			t += 50;
		}
		expect(acc.size()).toBe(39);

		// Simulate 30 consecutive polls (> staleThreshold=21 legacy polls) refreshing only Pages 0..6,
		// skipping Pages 7..9 (which hold Emotes 411..422 and Hearthstone 501) within < 9000ms
		for (let poll = 0; poll < 30; poll++) {
			const page = poll % 7;
			t += 50;
			acc.ingest(allPairs.slice(page * 4, page * 4 + 4), allPairs.length, t);
		}
		expect(acc.size()).toBe(39);
		expect(acc.getPoolIndex(411)).toBeDefined();
		expect(acc.getPoolIndex(501)).toBeDefined();

		// At 6000ms since Pages 7..9 were last seen (< staleMs 9000ms) -> still alive
		t += 4500;
		acc.ingest(allPairs.slice(0, 4), allPairs.length, t);
		expect(acc.getPoolIndex(411)).toBeDefined();
		expect(acc.getPoolIndex(501)).toBeDefined();

		// Advance beyond staleMs = max(6000, 10*600 + 3000) = 9000ms since Pages 7..9 were last seen,
		// while continuing to refresh Page 0: Page 0 entries remain, stale unrefreshed Emote/HS entries prune.
		t += 4600;
		acc.ingest(allPairs.slice(0, 4), allPairs.length, t);
		expect(acc.getPoolIndex(allPairs[0].actionId)).toBe(allPairs[0].keyPoolIndex);
		expect(acc.getPoolIndex(411)).toBeUndefined();
		expect(acc.getPoolIndex(501)).toBeUndefined();

		// totalCount = 0 clears immediately
		acc.ingest([], 0, t + 50);
		expect(acc.size()).toBe(0);
	});

	it("tolerates transient status === 'none' frames before dropping telemetryActive, slots, and hearthstone", () => {
		expect(NONE_STATUS_MISS_THRESHOLD).toBe(12);
		expect(LEGACY_V1_CONFIRM_THRESHOLD).toBe(10);

		const manager = new WoWTelemetryManager();
		const macroObj = {
			macroSlot: 1,
			scope: "account" as const,
			name: "WDA_Test",
			iconFileDataId: 132357,
			keyPoolIndex: 150,
		};
		const validV2 = scanBgraBufferWithStatus(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					freeKeybinds: 80,
					slots: [{ slot: 1, hasAction: true, fileDataId: 136048, keyPoolIndex: 1 }],
					rotationTotalCount: 1,
					rotationFrameIndex: 0,
					rotationEntries: [{ actionId: 416, keyPoolIndex: 140 }],
					macroTotalCount: 1,
					macroPacket: { macro: macroObj, part: 0, generationParity: 0 },
					hearthstone: {
						hasHearthstone: true,
						isUsable: true,
						onCooldown: false,
						cooldown: 0,
						cooldownProgress: 0,
					},
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		);
		const validV2Part1 = scanBgraBufferWithStatus(
			v2RowsToBgra(
				encodeTelemetryStripV2({
					clientType: "forever",
					freeKeybinds: 80,
					slots: [{ slot: 1, hasAction: true, fileDataId: 136048, keyPoolIndex: 1 }],
					rotationTotalCount: 1,
					rotationFrameIndex: 0,
					rotationEntries: [{ actionId: 416, keyPoolIndex: 140 }],
					macroTotalCount: 1,
					macroPacket: { macro: macroObj, part: 1, generationParity: 0 },
					hearthstone: {
						hasHearthstone: true,
						isUsable: true,
						onCooldown: false,
						cooldown: 0,
						cooldownProgress: 0,
					},
				}),
			),
			TELEMETRY_STRIP_WIDTH_V2,
			2,
		);
		expect(validV2.status).toBe("v2");
		expect(validV2Part1.status).toBe("v2");

		const noneScan = {
			status: "none" as const,
			frame: null,
			legacyV1Detected: false,
		};

		const legacyScan = {
			status: "legacy_v1" as const,
			frame: null,
			legacyV1Detected: true,
		};

		manager.applyScanResult(validV2);
		manager.applyScanResult(validV2Part1);
		expect(manager.getSnapshot().telemetryActive).toBe(true);
		expect(manager.getSnapshot().hearthstone?.hasHearthstone).toBe(true);
		expect(manager.getSnapshot().staticPoolByActionId["416"]).toBe(140);
		expect(manager.getSnapshot().macros).toHaveLength(1);

		// Up to NONE_STATUS_MISS_THRESHOLD - 1 consecutive none scans keep active state intact
		for (let i = 0; i < NONE_STATUS_MISS_THRESHOLD - 1; i++) {
			manager.applyScanResult(noneScan);
			const snap = manager.getSnapshot();
			expect(snap.telemetryActive).toBe(true);
			expect(snap.slots).not.toBeNull();
			expect(snap.hearthstone?.hasHearthstone).toBe(true);
		}

		// Valid v2 resets miss counter
		manager.applyScanResult(validV2);
		for (let i = 0; i < NONE_STATUS_MISS_THRESHOLD - 1; i++) {
			manager.applyScanResult(noneScan);
			expect(manager.getSnapshot().telemetryActive).toBe(true);
		}

		// N-th consecutive none scan clears telemetryActive, slots, and hearthstone cleanly
		manager.applyScanResult(noneScan);
		const offlineSnap = manager.getSnapshot();
		expect(offlineSnap.telemetryActive).toBe(false);
		expect(offlineSnap.slots).toBeNull();
		expect(offlineSnap.hearthstone).toBeNull();

		// Re-activate v2 and verify LEGACY_V1_CONFIRM_THRESHOLD hysteresis protects accumulators
		manager.applyScanResult(validV2);
		for (let i = 0; i < LEGACY_V1_CONFIRM_THRESHOLD - 1; i++) {
			manager.applyScanResult(legacyScan);
			const snap = manager.getSnapshot();
			expect(snap.legacyV1Detected).toBe(false);
			expect(snap.telemetryActive).toBe(true);
			expect(snap.staticPoolByActionId["416"]).toBe(140);
			expect(snap.macros).toHaveLength(1);
		}

		// Valid v2 resets legacy_v1 counter
		manager.applyScanResult(validV2);
		for (let i = 0; i < LEGACY_V1_CONFIRM_THRESHOLD - 1; i++) {
			manager.applyScanResult(legacyScan);
			expect(manager.getSnapshot().legacyV1Detected).toBe(false);
		}

		// N-th consecutive legacy_v1 confirms legacy_v1 and clears both accumulators
		manager.applyScanResult(legacyScan);
		const legacySnap = manager.getSnapshot();
		expect(legacySnap.legacyV1Detected).toBe(true);
		expect(legacySnap.telemetryActive).toBe(false);
		expect(legacySnap.staticPoolByActionId).toEqual({});
		expect(legacySnap.macros).toEqual([]);
	});

	it("rejects scaled v2 End-Sync markers in x+225..260 and enforces legacy v1 pool limit 174 in Case B", () => {
		const width = 360;
		const height = 6;
		const v1Slots = [{ slot: 1, hasAction: true, fileDataId: 136048, stacks: 3, keyPoolIndex: 1 }];
		const v1Row0 = encodeTelemetryStrip(v1Slots);
		const v1Row1 = encodeTelemetryRow1Strip(v1Slots);

		// Scaled v2 frame: start sync intact at x=0, Row 0 & Row 1 End-Sync shifted to x+235 or x+248
		for (const shiftedEndX of [235, 248]) {
			const bgra = new Uint8Array(width * height * 4);
			for (let x = 0; x < v1Row0.length; x++) {
				const o0 = x * 4;
				bgra[o0] = v1Row0[x].b;
				bgra[o0 + 1] = v1Row0[x].g;
				bgra[o0 + 2] = v1Row0[x].r;
				bgra[o0 + 3] = 255;

				const o1 = (width + x) * 4;
				bgra[o1] = v1Row1[x].b;
				bgra[o1 + 1] = v1Row1[x].g;
				bgra[o1 + 2] = v1Row1[x].r;
				bgra[o1 + 3] = 255;
			}
			const e0 = shiftedEndX * 4;
			bgra[e0] = SYNC_END_ROW0.b;
			bgra[e0 + 1] = SYNC_END_ROW0.g;
			bgra[e0 + 2] = SYNC_END_ROW0.r;
			bgra[e0 + 3] = 255;

			const e1 = (width + shiftedEndX) * 4;
			bgra[e1] = SYNC_END_ROW1.b;
			bgra[e1 + 1] = SYNC_END_ROW1.g;
			bgra[e1 + 2] = SYNC_END_ROW1.r;
			bgra[e1 + 3] = 255;

			expect(detectLegacyV1Header(bgra, width, height)).toBeNull();
		}

		// Case B: single-row strip with pool bytes 180..183 (> 174) must NOT trigger legacy_v1
		const bgraOver174 = new Uint8Array(width * height * 4);
		for (let x = 0; x < v1Row0.length; x++) {
			const o0 = x * 4;
			bgraOver174[o0] = v1Row0[x].b;
			bgraOver174[o0 + 1] = v1Row0[x].g;
			bgraOver174[o0 + 2] = v1Row0[x].r;
			bgraOver174[o0 + 3] = 255;
		}
		for (let s = 1; s <= 4; s++) {
			const slotBOff = (2 + (s - 1) * 2 + 1) * 4;
			bgraOver174[slotBOff] = 179 + s; // 180..183
		}
		expect(detectLegacyV1Header(bgraOver174, width, height)).toBeNull();

		// Case B: single-row strip with pool bytes 1..4 (<= 174) still detects legacy_v1
		const bgraValidV1 = new Uint8Array(bgraOver174);
		for (let s = 1; s <= 4; s++) {
			const slotBOff = (2 + (s - 1) * 2 + 1) * 4;
			bgraValidV1[slotBOff] = s;
		}
		expect(detectLegacyV1Header(bgraValidV1, width, height)).toEqual({ syncX: 0, syncY: 0 });
	});

	it("verifies both Lua addons define ROTATION_HOLD_TICKS = 3 to prevent Nyquist aliasing", () => {
		const foreverLua = fs.readFileSync(
			path.resolve(process.cwd(), "WoWDeckBridgeForever", "WoWDeckBridge.lua"),
			"utf8",
		);
		const retailLua = fs.readFileSync(
			path.resolve(process.cwd(), "WoWDeckBridgeRetail", "WoWDeckBridge.lua"),
			"utf8",
		);
		for (const lua of [foreverLua, retailLua]) {
			expect(lua).toContain("local ROTATION_HOLD_TICKS = 3");
			expect(lua).toContain("if rotationHoldCounter >= ROTATION_HOLD_TICKS then");
			expect(lua).toContain("if macroHoldCounter >= ROTATION_HOLD_TICKS then");
		}
	});

	it("verifies Win32Helper uses Per-Monitor DPI awareness, ClientToScreen, IsIconic, and virtual-screen DC", () => {
		const helperPath = path.resolve(process.cwd(), "src", "native", "Win32Helper.cs");
		const source = fs.readFileSync(helperPath, "utf8");

		expect(source).toContain("SetProcessDpiAwarenessContext");
		expect(source).toContain("ClientToScreen(wowHwnd, ref clientOrigin)");
		expect(source).toContain("IsIconic(");
		expect(source).toContain("GetDC(IntPtr.Zero)");
		expect(source).toContain("ReleaseDC(IntPtr.Zero, hdcScreen)");
		expect(source).not.toContain("int originX = 0;");
		expect(source).not.toContain("int originY = 0;");
	});
});
