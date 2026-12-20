import streamDeck from "@elgato/streamdeck";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { IconResolverAndRenderer } from "./icon-renderer.js";
import {
	getCandidateKeyByPoolIndex,
	MAX_CANDIDATE_POOL_SIZE,
	TELEMETRY_ROTATION_SLOTS_PER_FRAME,
	type DecodedMacroTelemetry,
	type DecodedSlotTelemetry,
	type HearthstoneTelemetry,
	type MacroTelemetryPacket,
	type RotationBindingEntry,
	type TelemetryScanResult,
	type WoWClientType,
} from "./telemetry-decoder.js";
import { Win32TelemetryBridge } from "./win32-bridge.js";

/**
 * Accumulates time-multiplexed static binding entries across multiple Protocol v2
 * capture frames and automatically prunes stale entries using real-time timestamps.
 */
export class RotationBindingAccumulator {
	private readonly bindings = new Map<number, number>(); // actionId -> poolIndex
	private readonly lastSeenAt = new Map<number, number>(); // actionId -> timestamp (ms)

	public ingest(
		entries: ReadonlyArray<RotationBindingEntry> | undefined,
		totalCount: number,
		nowMs = Date.now(),
	): void {
		if (totalCount <= 0) {
			if (this.bindings.size > 0 || this.lastSeenAt.size > 0) {
				this.bindings.clear();
				this.lastSeenAt.clear();
			}
			return;
		}

		if (entries) {
			for (const entry of entries) {
				if (
					entry.actionId > 0 &&
					entry.keyPoolIndex >= 1 &&
					entry.keyPoolIndex <= MAX_CANDIDATE_POOL_SIZE
				) {
					this.bindings.set(entry.actionId, entry.keyPoolIndex);
					this.lastSeenAt.set(entry.actionId, nowMs);
				}
			}
		}

		const pageCount = Math.max(
			1,
			Math.ceil(totalCount / TELEMETRY_ROTATION_SLOTS_PER_FRAME),
		);
		const staleMs = Math.max(6000, pageCount * 600 + 3000);
		for (const [actionId, seenAt] of this.lastSeenAt.entries()) {
			if (nowMs - seenAt > staleMs) {
				this.bindings.delete(actionId);
				this.lastSeenAt.delete(actionId);
			}
		}
	}

	public getPoolIndex(actionId: number): number | undefined {
		return this.bindings.get(actionId);
	}

	public getAllBindings(): Record<string, number> {
		const out: Record<string, number> = {};
		for (const [actionId, poolIndex] of this.bindings.entries()) {
			out[String(actionId)] = poolIndex;
		}
		return out;
	}

	public size(): number {
		return this.bindings.size;
	}

	public clear(): void {
		this.bindings.clear();
		this.lastSeenAt.clear();
	}
}

interface PendingMacroPart0 {
	generationParity: 0 | 1;
	scope: "account" | "character";
	keyPoolIndex: number;
	suffixByteLen: number;
	iconFileDataId: number;
	first6Bytes: number[];
}

/**
 * Reassembles 2-part WDA_/WDC_ macro packets from Row 1 (x=236..239), maintains
 * an up-to-date list of up to 20 macros, and prunes deleted/renamed macros.
 */
export class MacroTelemetryAccumulator {
	private readonly pendingPart0 = new Map<number, PendingMacroPart0>();
	private readonly macros = new Map<number, DecodedMacroTelemetry>();
	private readonly lastSeenAt = new Map<number, number>();

	public ingest(
		packet: MacroTelemetryPacket | null | undefined,
		macroTotalCount: number,
		nowMs = Date.now(),
	): void {
		if (macroTotalCount <= 0) {
			if (
				this.macros.size > 0 ||
				this.pendingPart0.size > 0 ||
				this.lastSeenAt.size > 0
			) {
				this.macros.clear();
				this.pendingPart0.clear();
				this.lastSeenAt.clear();
			}
			return;
		}

		for (const slotKey of Array.from(this.macros.keys())) {
			if (slotKey > macroTotalCount) {
				this.macros.delete(slotKey);
				this.lastSeenAt.delete(slotKey);
				this.pendingPart0.delete(slotKey);
			}
		}

		if (packet && packet.macroSlot >= 1 && packet.macroSlot <= macroTotalCount) {
			if (packet.part === 0) {
				const iconFid = packet.iconFileDataId ?? 0;
				this.pendingPart0.set(packet.macroSlot, {
					generationParity: packet.generationParity,
					scope: packet.scope,
					keyPoolIndex: packet.keyPoolIndex,
					suffixByteLen: packet.suffixByteLen ?? 0,
					iconFileDataId: iconFid,
					first6Bytes: packet.chunkBytes.slice(0, 6),
				});

				// Refresh liveness for already-known slots on valid Part 0 without mutating stored fields.
				if (
					this.macros.has(packet.macroSlot) &&
					packet.keyPoolIndex >= 1 &&
					packet.keyPoolIndex <= MAX_CANDIDATE_POOL_SIZE &&
					iconFid > 0
				) {
					this.lastSeenAt.set(packet.macroSlot, nowMs);
				}
			} else {
				const p0 = this.pendingPart0.get(packet.macroSlot);
				if (
					p0 &&
					p0.generationParity === packet.generationParity &&
					p0.scope === packet.scope &&
					p0.keyPoolIndex === packet.keyPoolIndex
				) {
					const combined = [...p0.first6Bytes, ...packet.chunkBytes.slice(0, 10)];
					const len = Math.min(16, Math.max(0, p0.suffixByteLen));
					const suffix = Buffer.from(combined.slice(0, len)).toString("utf8");
					const prefix = packet.scope === "character" ? "WDC_" : "WDA_";

					this.macros.set(packet.macroSlot, {
						macroSlot: packet.macroSlot,
						scope: packet.scope,
						name: `${prefix}${suffix}`,
						iconFileDataId: p0.iconFileDataId,
						keyPoolIndex: packet.keyPoolIndex,
					});
					this.lastSeenAt.set(packet.macroSlot, nowMs);
					this.pendingPart0.delete(packet.macroSlot);
				}
			}
		}

		const staleMs = Math.max(6000, macroTotalCount * 1000 + 3000);
		for (const [slotKey, seenAt] of this.lastSeenAt.entries()) {
			if (nowMs - seenAt > staleMs) {
				this.macros.delete(slotKey);
				this.lastSeenAt.delete(slotKey);
				this.pendingPart0.delete(slotKey);
			}
		}
	}

	public getAllMacros(): DecodedMacroTelemetry[] {
		return Array.from(this.macros.values()).sort(
			(a, b) => a.macroSlot - b.macroSlot,
		);
	}

	public findByName(name: string): DecodedMacroTelemetry | undefined {
		if (!name) return undefined;
		for (const m of this.macros.values()) {
			if (m.name === name) {
				return m;
			}
		}
		return undefined;
	}

	public size(): number {
		return this.macros.size;
	}

	public clear(): void {
		this.pendingPart0.clear();
		this.macros.clear();
		this.lastSeenAt.clear();
	}
}

export interface TelemetrySnapshot {
	telemetryActive: boolean;
	legacyV1Detected: boolean;
	protocolVersion: number | null;
	clientType: WoWClientType | null;
	freeKeybinds: number | null;
	slots: DecodedSlotTelemetry[] | null;
	hearthstone: HearthstoneTelemetry | null;
	slotKeyPoolMap: ReadonlyMap<number, number>;
	staticPoolByActionId: Readonly<Record<string, number>>;
	macros: ReadonlyArray<DecodedMacroTelemetry>;
}

export type TelemetryListener = (snapshot: TelemetrySnapshot) => Promise<void> | void;

export const NONE_STATUS_MISS_THRESHOLD = 12;
export const LEGACY_V1_CONFIRM_THRESHOLD = 10;

export class WoWTelemetryManager {
	public readonly bridge: Win32TelemetryBridge;
	public readonly renderer: IconResolverAndRenderer;

	private readonly listeners = new Map<string, TelemetryListener>();
	private readonly slotKeyPoolMap = new Map<number, number>();
	private readonly rotationAccumulator = new RotationBindingAccumulator();
	private readonly macroAccumulator = new MacroTelemetryAccumulator();

	private pollTimer: ReturnType<typeof setInterval> | null = null;
	private isPollingTick = false;
	private consecutiveNoneMisses = 0;
	private consecutiveLegacyV1Hits = 0;

	private telemetryActive = false;
	private legacyV1Detected = false;
	private protocolVersion: number | null = null;
	private clientType: WoWClientType | null = null;
	private freeKeybinds: number | null = null;
	private latestSlots: DecodedSlotTelemetry[] | null = null;
	private latestHearthstone: HearthstoneTelemetry | null = null;

	constructor() {
		const pluginDir = path.resolve(
			path.dirname(fileURLToPath(import.meta.url)),
			"..",
		);
		const cacheDir = path.join(pluginDir, "cache", "icons");
		this.bridge = new Win32TelemetryBridge();
		this.renderer = new IconResolverAndRenderer({
			cacheDir,
			resolveWowInstallInfo: () => this.bridge.getWoWInstallInfo(),
			logger: streamDeck.logger,
		});
	}

	public subscribe(listenerId: string, listener: TelemetryListener): void {
		this.listeners.set(listenerId, listener);
		this.ensurePollingLoop();
	}

	public unsubscribe(listenerId: string): void {
		this.listeners.delete(listenerId);
		if (this.listeners.size === 0 && this.pollTimer) {
			clearInterval(this.pollTimer);
			this.pollTimer = null;
		}
	}

	public ensurePollingLoop(): void {
		if (this.pollTimer) return;
		this.pollTimer = setInterval(() => {
			void this.pollOnce();
		}, 50); // 20 Hz (50ms) matching WoWDeckBridge.lua
	}

	public getSnapshot(): TelemetrySnapshot {
		return {
			telemetryActive: this.telemetryActive,
			legacyV1Detected: this.legacyV1Detected,
			protocolVersion: this.protocolVersion,
			clientType: this.clientType,
			freeKeybinds: this.freeKeybinds,
			slots: this.latestSlots,
			hearthstone: this.latestHearthstone,
			slotKeyPoolMap: this.slotKeyPoolMap,
			staticPoolByActionId: this.rotationAccumulator.getAllBindings(),
			macros: this.macroAccumulator.getAllMacros(),
		};
	}

	public findMacroByName(macroName: string): DecodedMacroTelemetry | null {
		return this.macroAccumulator.findByName(macroName) ?? null;
	}

	public async triggerMacroByName(macroName: string): Promise<boolean> {
		const macro = this.macroAccumulator.findByName(macroName);
		if (!macro) {
			streamDeck.logger.warn(
				`Macro "${macroName}" is not currently bound via telemetry (waiting for WoW / WDA_ or WDC_ scan).`,
			);
			return false;
		}
		return this.bridge.triggerKeyPoolIndex(macro.keyPoolIndex);
	}

	public getStaticPoolIndex(actionId: number): number | null {
		return this.rotationAccumulator.getPoolIndex(actionId) ?? null;
	}

	public getStaticComboString(actionId: number): string | null {
		const poolIdx = this.getStaticPoolIndex(actionId);
		return poolIdx ? getCandidateKeyByPoolIndex(poolIdx).wowComboString : null;
	}

	public async triggerSlot(slot: number): Promise<boolean> {
		const poolIndex = this.slotKeyPoolMap.get(slot) ?? slot;
		return this.bridge.triggerKeyPoolIndex(poolIndex);
	}

	public async triggerStaticAction(actionId: number): Promise<boolean> {
		const poolIndex = this.rotationAccumulator.getPoolIndex(actionId);
		if (!poolIndex) {
			streamDeck.logger.warn(
				`Static action ${actionId} has no active pool key binding yet (waiting for WoW telemetry).`,
			);
			return false;
		}
		return this.bridge.triggerKeyPoolIndex(poolIndex);
	}

	public applyScanResult(scan: TelemetryScanResult): void {
		if (scan.status === "v2" && scan.frame) {
			const frame = scan.frame;
			this.consecutiveNoneMisses = 0;
			this.consecutiveLegacyV1Hits = 0;
			this.telemetryActive = true;
			this.legacyV1Detected = false;
			this.latestSlots = frame.slots;
			this.latestHearthstone = frame.hearthstone ?? null;

			if (frame.meta) {
				this.protocolVersion = frame.meta.protocolVersion;
				this.clientType = frame.meta.clientType;
				this.freeKeybinds = frame.meta.freeKeybinds;
				this.rotationAccumulator.ingest(
					frame.rotationEntries,
					frame.meta.rotationTotalCount,
				);
			}
			this.macroAccumulator.ingest(
				frame.macroPacket,
				frame.macroTotalCount ?? 0,
			);

			for (const st of frame.slots) {
				if (
					st.keyPoolIndex >= 1 &&
					st.keyPoolIndex <= MAX_CANDIDATE_POOL_SIZE
				) {
					this.slotKeyPoolMap.set(st.slot, st.keyPoolIndex);
				}
			}
		} else if (scan.status === "legacy_v1") {
			this.consecutiveNoneMisses = 0;
			this.consecutiveLegacyV1Hits++;
			if (this.consecutiveLegacyV1Hits >= LEGACY_V1_CONFIRM_THRESHOLD) {
				this.telemetryActive = false;
				this.legacyV1Detected = true;
				this.protocolVersion = 1;
				this.clientType = null;
				this.freeKeybinds = null;
				this.latestSlots = null;
				this.latestHearthstone = null;
				this.rotationAccumulator.clear();
				this.macroAccumulator.clear();
			}
		} else {
			this.consecutiveLegacyV1Hits = 0;
			this.consecutiveNoneMisses++;
			if (
				!this.telemetryActive ||
				this.consecutiveNoneMisses >= NONE_STATUS_MISS_THRESHOLD
			) {
				this.telemetryActive = false;
				this.legacyV1Detected = false;
				this.protocolVersion = null;
				this.clientType = null;
				this.freeKeybinds = null;
				this.latestSlots = null;
				this.latestHearthstone = null;
			}
		}
	}

	public async pollOnce(): Promise<void> {
		if (this.isPollingTick || this.listeners.size === 0) {
			return;
		}
		this.isPollingTick = true;

		try {
			const scan = await this.bridge.captureAndScanTelemetry();
			this.applyScanResult(scan);

			const snapshot = this.getSnapshot();
			for (const listener of this.listeners.values()) {
				await listener(snapshot);
			}
		} catch (err) {
			streamDeck.logger.error("Telemetry poll error:", err);
		} finally {
			this.isPollingTick = false;
		}
	}
}
