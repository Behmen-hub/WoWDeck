import streamDeck, {
	action,
	SingletonAction,
	type DidReceiveSettingsEvent,
	type KeyDownEvent,
	type PropertyInspectorDidAppearEvent,
	type SendToPluginEvent,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import {
	getCandidateKeyByPoolIndex,
	MAX_ACTION_SLOTS,
	MAX_CANDIDATE_POOL_SIZE,
	type DecodedSlotTelemetry,
} from "../telemetry-decoder.js";
import type {
	TelemetrySnapshot,
	WoWTelemetryManager,
} from "../telemetry-manager.js";

export type SlotActionSettings = {
	slot?: number | string;
	category?: string;
	buttonIndex?: number;
};

export type SlotPiRequestPayload = {
	event?: string;
	slot?: number;
};

@action({ UUID: "com.behmen.wowdeck.slot" })
export class WoWSlotAction extends SingletonAction<SlotActionSettings> {
	private readonly manager: WoWTelemetryManager;
	private readonly actionSettings = new Map<string, number>();
	private readonly lastRenderSignatures = new Map<string, string>();
	private lastPiSignature = "";

	constructor(manager: WoWTelemetryManager) {
		super();
		this.manager = manager;
	}

	private parseSlot(settings: SlotActionSettings | undefined): number {
		const raw = settings?.slot;
		const parsed =
			typeof raw === "number"
				? raw
				: Number.parseInt(String(raw ?? "1"), 10);
		if (Number.isNaN(parsed) || parsed < 1) return 1;
		if (parsed > MAX_ACTION_SLOTS) return MAX_ACTION_SLOTS;
		return parsed;
	}

	public override async onWillAppear(
		ev: WillAppearEvent<SlotActionSettings>,
	): Promise<void> {
		const slot = this.parseSlot(ev.payload.settings);
		this.actionSettings.set(ev.action.id, slot);
		this.lastRenderSignatures.delete(ev.action.id);

		if (ev.payload.settings?.slot === undefined) {
			await ev.action.setSettings({ slot: 1 });
		}

		this.manager.subscribe("slot-action", (snapshot) =>
			this.onTelemetrySnapshot(snapshot),
		);
		await this.renderStandbyIfNeeded(
			ev.action.id,
			slot,
			this.manager.getSnapshot(),
		);
	}

	public override onWillDisappear(
		ev: WillDisappearEvent<SlotActionSettings>,
	): void {
		this.actionSettings.delete(ev.action.id);
		this.lastRenderSignatures.delete(ev.action.id);
		if (this.actionSettings.size === 0) {
			this.manager.unsubscribe("slot-action");
		}
	}

	public override async onDidReceiveSettings(
		ev: DidReceiveSettingsEvent<SlotActionSettings>,
	): Promise<void> {
		const slot = this.parseSlot(ev.payload.settings);
		this.actionSettings.set(ev.action.id, slot);
		this.lastRenderSignatures.delete(ev.action.id);
		await this.onTelemetrySnapshot(this.manager.getSnapshot());
		await this.pushLiveBindingsToPropertyInspector(true, slot);
	}

	public override async onPropertyInspectorDidAppear(
		ev: PropertyInspectorDidAppearEvent<SlotActionSettings>,
	): Promise<void> {
		this.manager.subscribe("slot-action", (snapshot) =>
			this.onTelemetrySnapshot(snapshot),
		);
		const activeSlot = this.actionSettings.get(ev.action.id) ?? 1;
		await this.pushLiveBindingsToPropertyInspector(true, activeSlot);
	}

	public override async onSendToPlugin(
		ev: SendToPluginEvent<SlotPiRequestPayload, SlotActionSettings>,
	): Promise<void> {
		const requestedSlot =
			ev.payload && typeof ev.payload.slot === "number"
				? this.parseSlot({ slot: ev.payload.slot })
				: (this.actionSettings.get(ev.action.id) ?? 1);
		await this.pushLiveBindingsToPropertyInspector(true, requestedSlot);
	}

	public override async onKeyDown(
		ev: KeyDownEvent<SlotActionSettings>,
	): Promise<void> {
		const slot = this.parseSlot(ev.payload.settings);
		this.actionSettings.set(ev.action.id, slot);
		try {
			await this.manager.triggerSlot(slot);
		} catch (err) {
			streamDeck.logger.error(`Failed to trigger slot ${slot}:`, err);
		}
	}

	private async pushLiveBindingsToPropertyInspector(
		force = false,
		explicitSlot?: number,
		snapshotOverride?: TelemetrySnapshot,
	): Promise<void> {
		const currentPiAction = streamDeck.ui.action;
		if (
			currentPiAction &&
			this.manifestId &&
			currentPiAction.manifestId !== this.manifestId
		) {
			return;
		}
		if (!currentPiAction && !force) {
			return;
		}

		const snapshot = snapshotOverride ?? this.manager.getSnapshot();
		const activeSlot =
			explicitSlot ??
			(currentPiAction ? (this.actionSettings.get(currentPiAction.id) ?? 1) : 1);

		const poolBySlot: Record<string, number> = {};
		const comboBySlot: Record<string, string> = {};
		let mapSig = "";

		for (let s = 1; s <= MAX_ACTION_SLOTS; s++) {
			const pIdx = snapshot.slotKeyPoolMap.get(s);
			if (pIdx && pIdx >= 1 && pIdx <= MAX_CANDIDATE_POOL_SIZE) {
				poolBySlot[String(s)] = pIdx;
				comboBySlot[String(s)] = getCandidateKeyByPoolIndex(pIdx).wowComboString;
				mapSig += `${s}:${pIdx},`;
			}
		}

		const activePoolIdx = snapshot.slotKeyPoolMap.get(activeSlot) ?? null;
		const activeKeyCombo = activePoolIdx
			? getCandidateKeyByPoolIndex(activePoolIdx).wowComboString
			: null;

		const nextPiSig = `${snapshot.telemetryActive ? 1 : 0}|${snapshot.legacyV1Detected ? 1 : 0}|${snapshot.freeKeybinds ?? -1}|${snapshot.clientType ?? ""}|${snapshot.protocolVersion ?? 0}|${activeSlot}|${activePoolIdx ?? 0}|${mapSig}`;
		if (!force && nextPiSig === this.lastPiSignature) {
			return;
		}
		this.lastPiSignature = nextPiSig;

		try {
			await streamDeck.ui.sendToPropertyInspector({
				event: "activeKeyBinding",
				telemetryActive: snapshot.telemetryActive,
				legacyV1Detected: snapshot.legacyV1Detected,
				protocolVersion: snapshot.protocolVersion,
				clientType: snapshot.clientType,
				freeKeybinds: snapshot.freeKeybinds,
				slot: activeSlot,
				keyPoolIndex: activePoolIdx,
				activeKeyCombo,
				poolBySlot,
				comboBySlot,
			});
		} catch {
			// Ignore if Property Inspector closed concurrently
		}
	}

	private async onTelemetrySnapshot(snapshot: TelemetrySnapshot): Promise<void> {
		if (this.actionSettings.size === 0) {
			return;
		}

		await this.pushLiveBindingsToPropertyInspector(false, undefined, snapshot);

		for (const actionItem of this.actions) {
			const slotNumber = this.actionSettings.get(actionItem.id) ?? 1;

			if (snapshot.legacyV1Detected) {
				const warnSig = "legacy-v1-warning";
				if (this.lastRenderSignatures.get(actionItem.id) !== warnSig) {
					this.lastRenderSignatures.set(actionItem.id, warnSig);
					await actionItem.setImage(
						this.manager.renderer.renderOutdatedAddonWarningSvgDataUri(),
					);
					await actionItem.setTitle("");
				}
				continue;
			}

			if (!snapshot.slots) {
				await this.renderStandbyIfNeeded(actionItem.id, slotNumber, snapshot);
				continue;
			}

			const slotState: DecodedSlotTelemetry | undefined =
				snapshot.slots[slotNumber - 1];
			if (!slotState) {
				continue;
			}

			if (
				slotState.hasAction &&
				slotState.fileDataId > 0 &&
				this.manager.renderer.canAttemptResolve(slotState.fileDataId)
			) {
				void this.manager.renderer
					.resolveIconDataUri(slotState.fileDataId)
					.then((uri) => {
						if (uri) {
							this.lastRenderSignatures.delete(actionItem.id);
						}
					});
			}

			const sig = this.manager.renderer.computeRenderSignature(slotState);
			if (this.lastRenderSignatures.get(actionItem.id) === sig) {
				continue;
			}

			this.lastRenderSignatures.set(actionItem.id, sig);
			const dataUri = this.manager.renderer.renderSlotSvgDataUri(slotState);
			await actionItem.setImage(dataUri);
			await actionItem.setTitle("");
		}
	}

	private async renderStandbyIfNeeded(
		actionId: string,
		slot: number,
		snapshot: TelemetrySnapshot,
	): Promise<void> {
		if (snapshot.legacyV1Detected) {
			const warnSig = "legacy-v1-warning";
			if (this.lastRenderSignatures.get(actionId) === warnSig) {
				return;
			}
			for (const actionItem of this.actions) {
				if (actionItem.id === actionId) {
					this.lastRenderSignatures.set(actionId, warnSig);
					await actionItem.setImage(
						this.manager.renderer.renderOutdatedAddonWarningSvgDataUri(),
					);
					await actionItem.setTitle("");
					break;
				}
			}
			return;
		}

		const standbySig = `standby:${slot}`;
		if (this.lastRenderSignatures.get(actionId) === standbySig) {
			return;
		}

		for (const actionItem of this.actions) {
			if (actionItem.id === actionId) {
				this.lastRenderSignatures.set(actionId, standbySig);
				const emptyState: DecodedSlotTelemetry = {
					slot,
					fileDataId: 0,
					cooldown: 0,
					stacks: 0,
					rawMask: 0,
					keyPoolIndex: snapshot.slotKeyPoolMap.get(slot) ?? slot,
					hasAction: false,
					isUsable: false,
					notEnoughMana: false,
					outOfRange: false,
					onCooldown: false,
				};
				const svgUri = this.manager.renderer.renderSlotSvgDataUri(
					emptyState,
					null,
				);
				await actionItem.setImage(svgUri);
				await actionItem.setTitle("");
				break;
			}
		}
	}
}
