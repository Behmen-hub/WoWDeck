import streamDeck, {
	action,
	type DidReceiveSettingsEvent,
	type KeyDownEvent,
	type PropertyInspectorDidAppearEvent,
	type SendToPluginEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { MacroRenderStatus } from "../icon-renderer.js";
import {
	getCandidateKeyByPoolIndex,
	MACRO_QUESTION_MARK_ICON_ID,
} from "../telemetry-decoder.js";
import type {
	TelemetrySnapshot,
	WoWTelemetryManager,
} from "../telemetry-manager.js";

export type MacroActionSettings = {
	macroName?: string;
};

export type MacroPiRequestPayload = {
	event?: string;
	command?: string;
	action?: string;
	macroName?: string;
};

type RenderTarget = {
	id: string;
	setImage(image?: string): Promise<void>;
};

const NOT_FOUND_DEBOUNCE_MS = 1500;

@action({ UUID: "com.behmen.wowdeck.macro" })
export class WoWMacroAction extends SingletonAction<MacroActionSettings> {
	private readonly manager: WoWTelemetryManager;
	private readonly listenerKey = "macro-action";

	private readonly selectedMacroByActionId = new Map<string, string>();
	private readonly lastRenderSignatures = new Map<string, string>();
	private readonly pendingIconResolves = new Set<number>();
	private readonly lastReadyIconByActionId = new Map<
		string,
		{ macroName: string; iconFileDataId: number }
	>();
	private readonly missingSinceByActionId = new Map<string, number>();
	private lastPiSignature = "";

	constructor(manager: WoWTelemetryManager) {
		super();
		this.manager = manager;
	}

	private normalizeMacroName(settings: MacroActionSettings | undefined): string {
		return typeof settings?.macroName === "string"
			? settings.macroName.trim()
			: "";
	}

	public override async onWillAppear(
		ev: WillAppearEvent<MacroActionSettings>,
	): Promise<void> {
		const macroName = this.normalizeMacroName(ev.payload.settings);
		this.selectedMacroByActionId.set(ev.action.id, macroName);
		this.lastRenderSignatures.delete(ev.action.id);
		this.lastReadyIconByActionId.delete(ev.action.id);
		this.missingSinceByActionId.delete(ev.action.id);

		this.manager.subscribe(this.listenerKey, (snapshot) =>
			this.onTelemetrySnapshot(snapshot),
		);
		await this.renderActionItem(ev.action, macroName, this.manager.getSnapshot());
	}

	public override onWillDisappear(
		ev: WillDisappearEvent<MacroActionSettings>,
	): void {
		this.selectedMacroByActionId.delete(ev.action.id);
		this.lastRenderSignatures.delete(ev.action.id);
		this.lastReadyIconByActionId.delete(ev.action.id);
		this.missingSinceByActionId.delete(ev.action.id);
		if (this.selectedMacroByActionId.size === 0) {
			this.manager.unsubscribe(this.listenerKey);
		}
	}

	public override async onDidReceiveSettings(
		ev: DidReceiveSettingsEvent<MacroActionSettings>,
	): Promise<void> {
		const macroName = this.normalizeMacroName(ev.payload.settings);
		this.selectedMacroByActionId.set(ev.action.id, macroName);
		this.lastRenderSignatures.delete(ev.action.id);
		this.lastReadyIconByActionId.delete(ev.action.id);
		this.missingSinceByActionId.delete(ev.action.id);
		await this.renderActionItem(ev.action, macroName, this.manager.getSnapshot());
		await this.pushStateToPropertyInspector(true, macroName);
	}

	public override async onPropertyInspectorDidAppear(
		ev: PropertyInspectorDidAppearEvent<MacroActionSettings>,
	): Promise<void> {
		this.manager.subscribe(this.listenerKey, (snapshot) =>
			this.onTelemetrySnapshot(snapshot),
		);
		const macroName = this.selectedMacroByActionId.get(ev.action.id) ?? "";
		await this.pushStateToPropertyInspector(true, macroName);
	}

	public override async onSendToPlugin(
		ev: SendToPluginEvent<MacroPiRequestPayload, MacroActionSettings>,
	): Promise<void> {
		const payload = ev.payload;
		const requestedName =
			payload && typeof payload.macroName === "string"
				? payload.macroName.trim()
				: (this.selectedMacroByActionId.get(ev.action.id) ?? "");
		await this.pushStateToPropertyInspector(true, requestedName);
	}

	public override async onKeyDown(
		ev: KeyDownEvent<MacroActionSettings>,
	): Promise<void> {
		const macroName =
			this.normalizeMacroName(ev.payload.settings) ||
			(this.selectedMacroByActionId.get(ev.action.id) ?? "");
		this.selectedMacroByActionId.set(ev.action.id, macroName);
		if (!macroName) {
			return;
		}
		try {
			await this.manager.triggerMacroByName(macroName);
		} catch (err) {
			streamDeck.logger.error(
				`Failed to trigger WoW macro "${macroName}":`,
				err,
			);
		}
	}

	private async onTelemetrySnapshot(snapshot: TelemetrySnapshot): Promise<void> {
		await this.pushStateToPropertyInspector(false, undefined, snapshot);
		for (const actionItem of this.actions) {
			const macroName =
				this.selectedMacroByActionId.get(actionItem.id) ?? "";
			await this.renderActionItem(actionItem, macroName, snapshot);
		}
	}

	private triggerIconResolve(fileDataId: number): void {
		if (
			fileDataId <= 0 ||
			this.pendingIconResolves.has(fileDataId) ||
			!this.manager.renderer.canAttemptResolve(fileDataId)
		) {
			return;
		}
		this.pendingIconResolves.add(fileDataId);
		void this.manager.renderer
			.resolveIconDataUri(fileDataId)
			.then(async (uri) => {
				if (!uri) {
					return;
				}
				const snapshot = this.manager.getSnapshot();
				for (const actionItem of this.actions) {
					this.lastRenderSignatures.delete(actionItem.id);
					const macroName =
						this.selectedMacroByActionId.get(actionItem.id) ?? "";
					await this.renderActionItem(actionItem, macroName, snapshot);
				}
			})
			.finally(() => {
				this.pendingIconResolves.delete(fileDataId);
			});
	}

	private async renderActionItem(
		actionItem: RenderTarget,
		macroName: string,
		snapshot: TelemetrySnapshot,
	): Promise<void> {
		if (snapshot.legacyV1Detected) {
			this.missingSinceByActionId.delete(actionItem.id);
			const warnSig = "legacy-v1-warning";
			if (this.lastRenderSignatures.get(actionItem.id) === warnSig) {
				return;
			}
			this.lastRenderSignatures.set(actionItem.id, warnSig);
			await actionItem.setImage(
				this.manager.renderer.renderOutdatedAddonWarningSvgDataUri(),
			);
			return;
		}

		let status: MacroRenderStatus;
		let iconFileDataId = 0;

		if (!macroName) {
			this.lastReadyIconByActionId.delete(actionItem.id);
			this.missingSinceByActionId.delete(actionItem.id);
			status = "unassigned";
		} else if (!snapshot.telemetryActive) {
			this.lastReadyIconByActionId.delete(actionItem.id);
			this.missingSinceByActionId.delete(actionItem.id);
			status = "offline";
		} else {
			const found = snapshot.macros.find((m) => m.name === macroName);
			if (found) {
				status = "ready";
				iconFileDataId =
					found.iconFileDataId > 0
						? found.iconFileDataId
						: MACRO_QUESTION_MARK_ICON_ID;
				this.missingSinceByActionId.delete(actionItem.id);
				this.lastReadyIconByActionId.set(actionItem.id, {
					macroName,
					iconFileDataId,
				});
				this.triggerIconResolve(iconFileDataId);
			} else {
				const prevReady = this.lastReadyIconByActionId.get(actionItem.id);
				if (prevReady && prevReady.macroName === macroName) {
					const now = Date.now();
					let missingSince = this.missingSinceByActionId.get(actionItem.id);
					if (missingSince === undefined) {
						missingSince = now;
						this.missingSinceByActionId.set(actionItem.id, missingSince);
					}
					if (now - missingSince < NOT_FOUND_DEBOUNCE_MS) {
						status = "ready";
						iconFileDataId = prevReady.iconFileDataId;
					} else {
						this.lastReadyIconByActionId.delete(actionItem.id);
						this.missingSinceByActionId.delete(actionItem.id);
						status = "not_found";
					}
				} else {
					this.lastReadyIconByActionId.delete(actionItem.id);
					this.missingSinceByActionId.delete(actionItem.id);
					status = "not_found";
				}
			}
		}

		const sig = this.manager.renderer.computeMacroRenderSignature(
			iconFileDataId,
			status,
		);
		if (this.lastRenderSignatures.get(actionItem.id) === sig) {
			return;
		}
		this.lastRenderSignatures.set(actionItem.id, sig);
		await actionItem.setImage(
			this.manager.renderer.renderMacroSvgDataUri(iconFileDataId, status),
		);
	}

	private async pushStateToPropertyInspector(
		force = false,
		explicitMacroName?: string,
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
		const selectedMacroName =
			explicitMacroName ??
			(currentPiAction
				? (this.selectedMacroByActionId.get(currentPiAction.id) ?? "")
				: "");

		const macrosPayload = snapshot.macros.map((m) => ({
			macroSlot: m.macroSlot,
			name: m.name,
			scope: m.scope,
			iconFileDataId: m.iconFileDataId,
			keyPoolIndex: m.keyPoolIndex,
			keyCombo:
				m.keyPoolIndex > 0
					? getCandidateKeyByPoolIndex(m.keyPoolIndex).wowComboString
					: null,
		}));

		const macroSig = macrosPayload
			.map(
				(m) =>
					`${m.macroSlot}:${m.scope}:${m.name}:${m.iconFileDataId}:${m.keyPoolIndex}`,
			)
			.join(",");
		const nextPiSig = `${snapshot.telemetryActive ? 1 : 0}|${snapshot.legacyV1Detected ? 1 : 0}|${snapshot.freeKeybinds ?? -1}|${selectedMacroName}|${macroSig}`;
		if (!force && nextPiSig === this.lastPiSignature) {
			return;
		}
		this.lastPiSignature = nextPiSig;

		try {
			await streamDeck.ui.sendToPropertyInspector({
				event: "macroActionState",
				telemetryActive: snapshot.telemetryActive,
				legacyV1Detected: snapshot.legacyV1Detected,
				protocolVersion: snapshot.protocolVersion,
				clientType: snapshot.clientType,
				freeKeybinds: snapshot.freeKeybinds,
				selectedMacroName,
				macros: macrosPayload,
			});
		} catch {
			// Ignore if Property Inspector closed concurrently
		}
	}
}
