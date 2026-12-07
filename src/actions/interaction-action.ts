import { action } from "@elgato/streamdeck";
import type { WoWTelemetryManager } from "../telemetry-manager.js";
import { BaseStaticAction } from "./base-static-action.js";

@action({ UUID: "com.behmen.wowdeck.interaction" })
export class WoWInteractionAction extends BaseStaticAction {
	constructor(manager: WoWTelemetryManager) {
		super(manager, "interaction", 401);
	}
}
