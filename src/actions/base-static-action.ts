import streamDeck, {
	type DidReceiveSettingsEvent,
	type KeyDownEvent,
	type PropertyInspectorDidAppearEvent,
	type SendToPluginEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import {
	HEARTHSTONE_ICON_FILEDATA_ID,
} from "../icon-renderer.js";
import {
	getStaticActionById,
	renderStaticActionSvgDataUri,
	type StaticPluginAction,
} from "../static-actions.js";
import {
	getCandidateKeyByPoolIndex,
	MAX_CANDIDATE_POOL_SIZE,
} from "../telemetry-decoder.js";
import type {
	TelemetrySnapshot,
	WoWTelemetryManager,
} from "../telemetry-manager.js";

export type StaticActionSettings = {
	actionId?: number | string;
};

export type StaticPiRequestPayload = {
	event?: string;
	actionId?: number;
};

export const UNBOUND_DEBOUNCE_MS = 1500;

export abstract class BaseStaticAction extends SingletonAction<StaticActionSettings> {
	protected readonly manager: WoWTelemetryManager;
	protected readonly defaultActionId: number;
	protected readonly pluginAction: StaticPluginAction;
	protected readonly listenerKey: string;

	protected readonly actionSettings = new Map<string, number>();
	protected readonly lastRenderSignatures = new Map<string, string>();
	protected readonly lastBoundActionByItemId = new Map<string, number>();
	protected readonly unboundSinceByItemId = new Map<string, number>();
	private lastPiSignature = "";

	constructor(
		manager: WoWTelemetryManager,
		pluginAction: StaticPluginAction,
		defaultActionId: number,
	) {
		super();
		this.manager = manager;
		this.pluginAction = pluginAction;
		this.defaultActionId = defaultActionId;
		this.listenerKey = `static:${pluginAction}`;
	}

	protected parseActionId(settings: StaticActionSettings | undefined): number {
		const raw = settings?.actionId;
		const parsed =
			typeof raw === "number"
				? raw
				: Number.parseInt(String(raw ?? this.defaultActionId), 10);
		const def = getStaticActionById(parsed);
		if (!def || def.pluginAction !== this.pluginAction) {
			return this.defaultActionId;
		}
		return parsed;
	}

	public override async onWillAppear(
		ev: WillAppearEvent<StaticActionSettings>,
	): Promise<void> {
		const actionId = this.parseActionId(ev.payload.settings);
		this.actionSettings.set(ev.action.id, actionId);
		this.lastRenderSignatures.delete(ev.action.id);
		this.lastBoundActionByItemId.delete(ev.action.id);
		this.unboundSinceByItemId.delete(ev.action.id);

		if (ev.payload.settings?.actionId === undefined) {
			await ev.action.setSettings({ actionId });
		}

		this.manager.subscribe(this.listenerKey, (snapshot) =>
			this.onTelemetrySnapshot(snapshot),
		);
		await this.renderActionItem(ev.action, actionId, this.manager.getSnapshot());
	}

	public override onWillDisappear(
		ev: WillDisappearEvent<StaticActionSettings>,
	): void {
		this.actionSettings.delete(ev.action.id);
		this.lastRenderSignatures.delete(ev.action.id);
		this.lastBoundActionByItemId.delete(ev.action.id);
		this.unboundSinceByItemId.delete(ev.action.id);
		if (this.actionSettings.size === 0) {
			this.manager.unsubscribe(this.listenerKey);
		}
	}

	public override async onDidReceiveSettings(
		ev: DidReceiveSettingsEvent<StaticActionSettings>,
	): Promise<void> {
		const actionId = this.parseActionId(ev.payload.settings);
		this.actionSettings.set(ev.action.id, actionId);
		this.lastRenderSignatures.delete(ev.action.id);
		this.lastBoundActionByItemId.delete(ev.action.id);
		this.unboundSinceByItemId.delete(ev.action.id);
		await this.renderActionItem(ev.action, actionId, this.manager.getSnapshot());
		await this.pushStateToPropertyInspector(true, actionId);
	}

	public override async onPropertyInspectorDidAppear(
		ev: PropertyInspectorDidAppearEvent<StaticActionSettings>,
	): Promise<void> {
		this.manager.subscribe(this.listenerKey, (snapshot) =>
			this.onTelemetrySnapshot(snapshot),
		);
		const actionId =
			this.actionSettings.get(ev.action.id) ?? this.defaultActionId;
		await this.pushStateToPropertyInspector(true, actionId);
	}

	public override async onSendToPlugin(
		ev: SendToPluginEvent<StaticPiRequestPayload, StaticActionSettings>,
	): Promise<void> {
		const requestedId =
			ev.payload && typeof ev.payload.actionId === "number"
				? this.parseActionId({ actionId: ev.payload.actionId })
				: (this.actionSettings.get(ev.action.id) ?? this.defaultActionId);
		await this.pushStateToPropertyInspector(true, requestedId);
	}

	public override async onKeyDown(
		ev: KeyDownEvent<StaticActionSettings>,
	): Promise<void> {
		const actionId = this.parseActionId(ev.payload.settings);
		this.actionSettings.set(ev.action.id, actionId);
		try {
			await this.manager.triggerStaticAction(actionId);
		} catch (err) {
			streamDeck.logger.error(
				`Failed to trigger static action ${actionId}:`,
				err,
			);
		}
	}

	protected async onTelemetrySnapshot(
		snapshot: TelemetrySnapshot,
	): Promise<void> {
		await this.pushStateToPropertyInspector(false, undefined, snapshot);
		for (const actionItem of this.actions) {
			const actionId =
				this.actionSettings.get(actionItem.id) ?? this.defaultActionId;
			await this.renderActionItem(actionItem, actionId, snapshot);
		}
	}

	protected resolveDebouncedBoundState(
		actionItemId: string,
		actionId: number,
		rawIsBound: boolean,
		nowMs = Date.now(),
	): boolean {
		if (rawIsBound) {
			this.lastBoundActionByItemId.set(actionItemId, actionId);
			this.unboundSinceByItemId.delete(actionItemId);
			return true;
		}

		if (this.lastBoundActionByItemId.get(actionItemId) === actionId) {
			let unboundSince = this.unboundSinceByItemId.get(actionItemId);
			if (unboundSince === undefined) {
				unboundSince = nowMs;
				this.unboundSinceByItemId.set(actionItemId, unboundSince);
			}
			if (nowMs - unboundSince < UNBOUND_DEBOUNCE_MS) {
				return true;
			}
			this.lastBoundActionByItemId.delete(actionItemId);
			this.unboundSinceByItemId.delete(actionItemId);
			return false;
		}

		this.unboundSinceByItemId.delete(actionItemId);
		return false;
	}

	protected async renderActionItem(
		actionItem: {
			id: string;
			setImage(image?: string): Promise<void>;
			setTitle(title?: string): Promise<void>;
		},
		actionId: number,
		snapshot: TelemetrySnapshot,
	): Promise<void> {
		if (snapshot.legacyV1Detected) {
			this.unboundSinceByItemId.delete(actionItem.id);
			const warnSig = "legacy-v1-warning";
			if (this.lastRenderSignatures.get(actionItem.id) === warnSig) {
				return;
			}
			this.lastRenderSignatures.set(actionItem.id, warnSig);
			await actionItem.setImage(
				this.manager.renderer.renderOutdatedAddonWarningSvgDataUri(),
			);
			await actionItem.setTitle("");
			return;
		}

		const poolIndex = snapshot.staticPoolByActionId[String(actionId)];
		const rawIsBound = Boolean(poolIndex && poolIndex >= 1);
		const isBound = this.resolveDebouncedBoundState(
			actionItem.id,
			actionId,
			rawIsBound,
		);
		const sig = `static:${actionId}:${isBound ? 1 : 0}`;
		if (this.lastRenderSignatures.get(actionItem.id) === sig) {
			return;
		}
		this.lastRenderSignatures.set(actionItem.id, sig);
		await actionItem.setImage(renderStaticActionSvgDataUri(actionId, isBound));
		await actionItem.setTitle("");
	}

	protected async pushStateToPropertyInspector(
		force = false,
		explicitActionId?: number,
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
		const activeActionId =
			explicitActionId ??
			(currentPiAction
				? (this.actionSettings.get(currentPiAction.id) ??
					this.defaultActionId)
				: this.defaultActionId);

		const staticPoolByActionId: Record<string, number> = {};
		const staticComboByActionId: Record<string, string> = {};
		let mapSig = "";

		for (const [idStr, pIdx] of Object.entries(snapshot.staticPoolByActionId)) {
			if (pIdx >= 1 && pIdx <= MAX_CANDIDATE_POOL_SIZE) {
				staticPoolByActionId[idStr] = pIdx;
				staticComboByActionId[idStr] =
					getCandidateKeyByPoolIndex(pIdx).wowComboString;
				mapSig += `${idStr}:${pIdx},`;
			}
		}

		const activePoolIdx = staticPoolByActionId[String(activeActionId)] ?? null;
		const activeKeyCombo = activePoolIdx
			? getCandidateKeyByPoolIndex(activePoolIdx).wowComboString
			: null;

		const hs = snapshot.hearthstone;
		const nextPiSig = `${snapshot.telemetryActive ? 1 : 0}|${snapshot.legacyV1Detected ? 1 : 0}|${snapshot.freeKeybinds ?? -1}|${snapshot.clientType ?? ""}|${snapshot.protocolVersion ?? 0}|${activeActionId}|${activePoolIdx ?? 0}|${hs ? `${hs.hasHearthstone ? 1 : 0}:${hs.cooldown}` : "none"}|${mapSig}`;
		if (!force && nextPiSig === this.lastPiSignature) {
			return;
		}
		this.lastPiSignature = nextPiSig;

		try {
			await streamDeck.ui.sendToPropertyInspector({
				event: "staticActionState",
				telemetryActive: snapshot.telemetryActive,
				legacyV1Detected: snapshot.legacyV1Detected,
				protocolVersion: snapshot.protocolVersion,
				clientType: snapshot.clientType,
				freeKeybinds: snapshot.freeKeybinds,
				actionId: activeActionId,
				keyPoolIndex: activePoolIdx,
				activeKeyCombo,
				staticPoolByActionId,
				staticComboByActionId,
				hearthstone: hs
					? {
							hasHearthstone: hs.hasHearthstone,
							isUsable: hs.isUsable,
							onCooldown: hs.onCooldown,
							cooldown: hs.cooldown,
							cooldownTotalDuration: hs.cooldownTotalDuration,
							iconFileDataId: HEARTHSTONE_ICON_FILEDATA_ID,
						}
					: null,
			});
		} catch {
			// Ignore if Property Inspector closed concurrently
		}
	}
}
