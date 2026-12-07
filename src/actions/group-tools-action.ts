import { action } from "@elgato/streamdeck";
import type { WoWTelemetryManager } from "../telemetry-manager.js";
import { BaseStaticAction } from "./base-static-action.js";

@action({ UUID: "com.behmen.wowdeck.group-tools" })
export class WoWGroupToolsAction extends BaseStaticAction {
	constructor(manager: WoWTelemetryManager) {
		super(manager, "group-tools", 101);
	}
}
