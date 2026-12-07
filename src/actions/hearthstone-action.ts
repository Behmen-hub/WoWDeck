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
	private iconResolveTriggered = false;

	constructor(manager: WoWTelemetryManager) {
		super(manager, "hearthstone", HEARTHSTONE_ACTION_ID);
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

		if (
			!this.iconResolveTriggered &&
			this.manager.renderer.canAttemptResolve(HEARTHSTONE_ICON_FILEDATA_ID)
		) {
			this.iconResolveTriggered = true;
			void this.manager.renderer
				.resolveIconDataUri(HEARTHSTONE_ICON_FILEDATA_ID)
				.then((uri) => {
					if (uri) {
						this.lastRenderSignatures.delete(actionItem.id);
					}
				});
		}

		const poolIndex =
			snapshot.staticPoolByActionId[String(HEARTHSTONE_ACTION_ID)];
		const isBound = Boolean(poolIndex && poolIndex >= 1);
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
