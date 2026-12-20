import { action } from "@elgato/streamdeck";
import { HEARTHSTONE_ICON_FILEDATA_ID } from "../icon-renderer.js";
import { HEARTHSTONE_ACTION_ID } from "../static-actions.js";
import type {
	TelemetrySnapshot,
	WoWTelemetryManager,
} from "../telemetry-manager.js";
import { BaseStaticAction } from "./base-static-action.js";

@action({ UUID: "com.behmen.wowdeck.hearthstone" })
export class WoWHearthstoneAction extends BaseStaticAction {
	private pendingIconResolve = false;

	constructor(manager: WoWTelemetryManager) {
		super(manager, "hearthstone", HEARTHSTONE_ACTION_ID);
	}

	private triggerIconResolve(): void {
		if (
			this.pendingIconResolve ||
			!this.manager.renderer.canAttemptResolve(HEARTHSTONE_ICON_FILEDATA_ID)
		) {
			return;
		}
		this.pendingIconResolve = true;
		void this.manager.renderer
			.resolveIconDataUri(HEARTHSTONE_ICON_FILEDATA_ID)
			.then(async (uri) => {
				if (!uri) {
					return;
				}
				const snapshot = this.manager.getSnapshot();
				for (const item of this.actions) {
					this.lastRenderSignatures.delete(item.id);
					await this.renderActionItem(item, HEARTHSTONE_ACTION_ID, snapshot);
				}
			})
			.finally(() => {
				this.pendingIconResolve = false;
			});
	}

	protected override async renderActionItem(
		actionItem: {
			id: string;
			setImage(image?: string): Promise<void>;
			setTitle(title?: string): Promise<void>;
		},
		_actionId: number,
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

		this.triggerIconResolve();

		const poolIndex =
			snapshot.staticPoolByActionId[String(HEARTHSTONE_ACTION_ID)];
		const rawIsBound = Boolean(poolIndex && poolIndex >= 1);
		const isBound = this.resolveDebouncedBoundState(
			actionItem.id,
			HEARTHSTONE_ACTION_ID,
			rawIsBound,
		);
		const sig = this.manager.renderer.computeHearthstoneRenderSignature(
			snapshot.hearthstone,
			isBound,
		);
		if (this.lastRenderSignatures.get(actionItem.id) === sig) {
			return;
		}
		this.lastRenderSignatures.set(actionItem.id, sig);
		await actionItem.setImage(
			this.manager.renderer.renderHearthstoneSvgDataUri(
				snapshot.hearthstone,
				isBound,
			),
		);
		await actionItem.setTitle("");
	}
}
