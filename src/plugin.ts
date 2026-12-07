import streamDeck from "@elgato/streamdeck";
import { WoWGroupToolsAction } from "./actions/group-tools-action.js";
import { WoWHearthstoneAction } from "./actions/hearthstone-action.js";
import { WoWInteractionAction } from "./actions/interaction-action.js";
import { WoWMacroAction } from "./actions/macro-action.js";
import { WoWSlotAction } from "./actions/slot-action.js";
import { WoWTelemetryManager } from "./telemetry-manager.js";

streamDeck.logger.setLevel("info");

const telemetryManager = new WoWTelemetryManager();

streamDeck.actions.registerAction(new WoWSlotAction(telemetryManager));
streamDeck.actions.registerAction(new WoWGroupToolsAction(telemetryManager));
streamDeck.actions.registerAction(new WoWInteractionAction(telemetryManager));
streamDeck.actions.registerAction(new WoWHearthstoneAction(telemetryManager));
streamDeck.actions.registerAction(new WoWMacroAction(telemetryManager));

void streamDeck.connect();
