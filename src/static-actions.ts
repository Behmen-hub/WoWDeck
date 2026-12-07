export type StaticPluginAction = "group-tools" | "interaction" | "hearthstone";

export type StaticActionCategory =
	| "raid-marker"
	| "world-marker"
	| "world-ping"
	| "group-tool"
	| "interaction"
	| "emote"
	| "hearthstone";

export interface StaticActionDefinition {
	actionId: number;
	pluginAction: StaticPluginAction;
	category: StaticActionCategory;
	label: string;
	shortLabel: string;
	wowTarget: string;
	accentColor: string;
}

export const HEARTHSTONE_ACTION_ID = 501;

export const STATIC_ACTIONS: ReadonlyArray<StaticActionDefinition> = Object.freeze([
	// Raid Target Markers (101..109)
	{ actionId: 101, pluginAction: "group-tools", category: "raid-marker", label: "Star Marker", shortLabel: "STAR", wowTarget: "RAIDTARGET1", accentColor: "#FACC15" },
	{ actionId: 102, pluginAction: "group-tools", category: "raid-marker", label: "Circle Marker", shortLabel: "CIRCLE", wowTarget: "RAIDTARGET2", accentColor: "#FB923C" },
	{ actionId: 103, pluginAction: "group-tools", category: "raid-marker", label: "Diamond Marker", shortLabel: "DIAMOND", wowTarget: "RAIDTARGET3", accentColor: "#C084FC" },
	{ actionId: 104, pluginAction: "group-tools", category: "raid-marker", label: "Triangle Marker", shortLabel: "TRIANGLE", wowTarget: "RAIDTARGET4", accentColor: "#4ADE80" },
	{ actionId: 105, pluginAction: "group-tools", category: "raid-marker", label: "Moon Marker", shortLabel: "MOON", wowTarget: "RAIDTARGET5", accentColor: "#93C5FD" },
	{ actionId: 106, pluginAction: "group-tools", category: "raid-marker", label: "Square Marker", shortLabel: "SQUARE", wowTarget: "RAIDTARGET6", accentColor: "#38BDF8" },
	{ actionId: 107, pluginAction: "group-tools", category: "raid-marker", label: "Cross Marker", shortLabel: "CROSS", wowTarget: "RAIDTARGET7", accentColor: "#F87171" },
	{ actionId: 108, pluginAction: "group-tools", category: "raid-marker", label: "Skull Marker", shortLabel: "SKULL", wowTarget: "RAIDTARGET8", accentColor: "#F8FAFC" },
	{ actionId: 109, pluginAction: "group-tools", category: "raid-marker", label: "Clear Target Marker", shortLabel: "CLEAR", wowTarget: "RAIDTARGETNONE", accentColor: "#94A3B8" },

	// World Markers (111..119)
	{ actionId: 111, pluginAction: "group-tools", category: "world-marker", label: "World Marker 1 (Blue Square)", shortLabel: "WM 1", wowTarget: "/wm [@cursor] 1", accentColor: "#38BDF8" },
	{ actionId: 112, pluginAction: "group-tools", category: "world-marker", label: "World Marker 2 (Green Triangle)", shortLabel: "WM 2", wowTarget: "/wm [@cursor] 2", accentColor: "#4ADE80" },
	{ actionId: 113, pluginAction: "group-tools", category: "world-marker", label: "World Marker 3 (Purple Diamond)", shortLabel: "WM 3", wowTarget: "/wm [@cursor] 3", accentColor: "#C084FC" },
	{ actionId: 114, pluginAction: "group-tools", category: "world-marker", label: "World Marker 4 (Red Cross)", shortLabel: "WM 4", wowTarget: "/wm [@cursor] 4", accentColor: "#F87171" },
	{ actionId: 115, pluginAction: "group-tools", category: "world-marker", label: "World Marker 5 (Yellow Star)", shortLabel: "WM 5", wowTarget: "/wm [@cursor] 5", accentColor: "#FACC15" },
	{ actionId: 116, pluginAction: "group-tools", category: "world-marker", label: "World Marker 6 (Orange Circle)", shortLabel: "WM 6", wowTarget: "/wm [@cursor] 6", accentColor: "#FB923C" },
	{ actionId: 117, pluginAction: "group-tools", category: "world-marker", label: "World Marker 7 (Silver Moon)", shortLabel: "WM 7", wowTarget: "/wm [@cursor] 7", accentColor: "#93C5FD" },
	{ actionId: 118, pluginAction: "group-tools", category: "world-marker", label: "World Marker 8 (White Skull)", shortLabel: "WM 8", wowTarget: "/wm [@cursor] 8", accentColor: "#F8FAFC" },
	{ actionId: 119, pluginAction: "group-tools", category: "world-marker", label: "Clear All World Markers", shortLabel: "CLR WM", wowTarget: "/cwm all", accentColor: "#94A3B8" },

	// World Ping System (201..205)
	{ actionId: 201, pluginAction: "group-tools", category: "world-ping", label: "Ping (Default)", shortLabel: "PING", wowTarget: "PING / /ping", accentColor: "#38BDF8" },
	{ actionId: 202, pluginAction: "group-tools", category: "world-ping", label: "Ping: Attack", shortLabel: "ATTACK", wowTarget: "PINGATTACK / /ping attack", accentColor: "#FB923C" },
	{ actionId: 203, pluginAction: "group-tools", category: "world-ping", label: "Ping: Warning", shortLabel: "WARN", wowTarget: "PINGWARNING / /ping warning", accentColor: "#EF4444" },
	{ actionId: 204, pluginAction: "group-tools", category: "world-ping", label: "Ping: On My Way", shortLabel: "ON WAY", wowTarget: "PINGONMYWAY / /ping onmyway", accentColor: "#60A5FA" },
	{ actionId: 205, pluginAction: "group-tools", category: "world-ping", label: "Ping: Assist", shortLabel: "ASSIST", wowTarget: "PINGASSIST / /ping assist", accentColor: "#4ADE80" },

	// Group Tools (301..302)
	{ actionId: 301, pluginAction: "group-tools", category: "group-tool", label: "Ready Check", shortLabel: "READY", wowTarget: "DoReadyCheck()", accentColor: "#22C55E" },
	{ actionId: 302, pluginAction: "group-tools", category: "group-tool", label: "Pull Countdown (10s)", shortLabel: "PULL 10s", wowTarget: "C_PartyInfo.DoCountdown(10)", accentColor: "#F59E0B" },

	// Interaction & Emotes (401, 411..422)
	{ actionId: 401, pluginAction: "interaction", category: "interaction", label: "Interact with Target", shortLabel: "INTERACT", wowTarget: "INTERACTTARGET", accentColor: "#FBBF24" },
	{ actionId: 411, pluginAction: "interaction", category: "emote", label: "Emote: Wave", shortLabel: "WAVE", wowTarget: 'DoEmote("WAVE")', accentColor: "#38BDF8" },
	{ actionId: 412, pluginAction: "interaction", category: "emote", label: "Emote: Dance", shortLabel: "DANCE", wowTarget: 'DoEmote("DANCE")', accentColor: "#E879F9" },
	{ actionId: 413, pluginAction: "interaction", category: "emote", label: "Emote: Cheer", shortLabel: "CHEER", wowTarget: 'DoEmote("CHEER")', accentColor: "#FACC15" },
	{ actionId: 414, pluginAction: "interaction", category: "emote", label: "Emote: Laugh", shortLabel: "LAUGH", wowTarget: 'DoEmote("LAUGH")', accentColor: "#FB923C" },
	{ actionId: 415, pluginAction: "interaction", category: "emote", label: "Emote: Thank", shortLabel: "THANK", wowTarget: 'DoEmote("THANK")', accentColor: "#4ADE80" },
	{ actionId: 416, pluginAction: "interaction", category: "emote", label: "Emote: Hello", shortLabel: "HELLO", wowTarget: 'DoEmote("HELLO")', accentColor: "#60A5FA" },
	{ actionId: 417, pluginAction: "interaction", category: "emote", label: "Emote: Bye", shortLabel: "BYE", wowTarget: 'DoEmote("BYE")', accentColor: "#94A3B8" },
	{ actionId: 418, pluginAction: "interaction", category: "emote", label: "Emote: Applaud", shortLabel: "APPLAUD", wowTarget: 'DoEmote("APPLAUD")', accentColor: "#FBBF24" },
	{ actionId: 419, pluginAction: "interaction", category: "emote", label: "Emote: Bow", shortLabel: "BOW", wowTarget: 'DoEmote("BOW")', accentColor: "#A78BFA" },
	{ actionId: 420, pluginAction: "interaction", category: "emote", label: "Emote: Salute", shortLabel: "SALUTE", wowTarget: 'DoEmote("SALUTE")', accentColor: "#F87171" },
	{ actionId: 421, pluginAction: "interaction", category: "emote", label: "Emote: Sit", shortLabel: "SIT", wowTarget: 'DoEmote("SIT")', accentColor: "#2DD4BF" },
	{ actionId: 422, pluginAction: "interaction", category: "emote", label: "Emote: Cry", shortLabel: "CRY", wowTarget: 'DoEmote("CRY")', accentColor: "#38BDF8" },

	// Hearthstone (501)
	{ actionId: HEARTHSTONE_ACTION_ID, pluginAction: "hearthstone", category: "hearthstone", label: "Hearthstone", shortLabel: "HEARTH", wowTarget: "item:6948", accentColor: "#38BDF8" },
]);

const ACTION_BY_ID = new Map<number, StaticActionDefinition>(
	STATIC_ACTIONS.map((def) => [def.actionId, def]),
);

export function getStaticActionById(actionId: number): StaticActionDefinition | undefined {
	return ACTION_BY_ID.get(actionId);
}

export function getStaticActionsByPluginAction(
	pluginAction: StaticPluginAction,
): StaticActionDefinition[] {
	return STATIC_ACTIONS.filter((def) => def.pluginAction === pluginAction);
}

function buildMarkerGlyph(actionId: number, accent: string): string {
	switch (actionId) {
		case 101:
		case 115:
			// Star
			return `<polygon points="72,22 83,46 109,49 90,67 95,93 72,80 49,93 54,67 35,49 61,46" fill="${accent}" stroke="#FFFFFF" stroke-width="2.5" stroke-linejoin="round"/>`;
		case 102:
		case 116:
			// Circle
			return `<circle cx="72" cy="58" r="28" fill="none" stroke="${accent}" stroke-width="11"/><circle cx="72" cy="58" r="14" fill="${accent}" fill-opacity="0.35"/>`;
		case 103:
		case 113:
			// Diamond
			return `<polygon points="72,22 106,58 72,94 38,58" fill="${accent}" stroke="#FFFFFF" stroke-width="2.5" stroke-linejoin="round"/>`;
		case 104:
		case 112:
			// Triangle
			return `<polygon points="72,22 106,88 38,88" fill="${accent}" stroke="#FFFFFF" stroke-width="2.5" stroke-linejoin="round"/>`;
		case 105:
		case 117:
			// Crescent Moon
			return `<path d="M 86 24 A 34 34 0 1 0 86 92 A 25 25 0 1 1 86 24 Z" fill="${accent}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>`;
		case 106:
		case 111:
			// Square
			return `<rect x="42" y="28" width="60" height="60" rx="6" fill="${accent}" stroke="#FFFFFF" stroke-width="2.5"/>`;
		case 107:
		case 114:
			// Cross
			return `<path d="M 46 32 L 98 84 M 98 32 L 46 84" stroke="${accent}" stroke-width="14" stroke-linecap="round"/>`;
		case 108:
		case 118:
			// Stylized Skull
			return [
				`<circle cx="72" cy="50" r="26" fill="${accent}" stroke="#CBD5E1" stroke-width="2"/>`,
				`<rect x="57" y="68" width="30" height="16" rx="4" fill="${accent}"/>`,
				`<circle cx="62" cy="50" r="6" fill="#0F172A"/>`,
				`<circle cx="82" cy="50" r="6" fill="#0F172A"/>`,
				`<line x1="65" y1="74" x2="65" y2="84" stroke="#0F172A" stroke-width="3"/>`,
				`<line x1="72" y1="74" x2="72" y2="84" stroke="#0F172A" stroke-width="3"/>`,
				`<line x1="79" y1="74" x2="79" y2="84" stroke="#0F172A" stroke-width="3"/>`,
			].join("");
		case 109:
		case 119:
			// Clear / Prohibition Ring
			return `<circle cx="72" cy="58" r="28" fill="none" stroke="#EF4444" stroke-width="8"/><line x1="52" y1="38" x2="92" y2="78" stroke="#EF4444" stroke-width="8" stroke-linecap="round"/>`;
		default:
			return "";
	}
}

function buildPingOrToolGlyph(def: StaticActionDefinition): string {
	const accent = def.accentColor;
	switch (def.actionId) {
		case 201: // Ping default
			return `<polygon points="72,22 102,56 72,90 42,56" fill="none" stroke="${accent}" stroke-width="8"/><circle cx="72" cy="56" r="10" fill="${accent}"/>`;
		case 202: // Attack (crossed sword glyph)
			return `<path d="M 46 84 L 94 30 M 80 28 L 96 28 L 96 44 M 44 68 L 60 86" stroke="${accent}" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
		case 203: // Warning triangle
			return `<polygon points="72,22 106,86 38,86" fill="${accent}" stroke="#FFFFFF" stroke-width="2.5" stroke-linejoin="round"/><rect x="69" y="42" width="6" height="22" rx="2" fill="#111318"/><circle cx="72" cy="74" r="3.5" fill="#111318"/>`;
		case 204: // On My Way (arrow forward)
			return `<path d="M 38 58 L 96 58 M 74 34 L 100 58 L 74 82" fill="none" stroke="${accent}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
		case 205: // Assist (shield/flag)
			return `<path d="M 46 26 L 98 26 L 98 58 C 98 76 72 90 72 90 C 72 90 46 76 46 58 Z" fill="none" stroke="${accent}" stroke-width="7"/><line x1="72" y1="42" x2="72" y2="70" stroke="${accent}" stroke-width="6" stroke-linecap="round"/><line x1="58" y1="56" x2="86" y2="56" stroke="${accent}" stroke-width="6" stroke-linecap="round"/>`;
		case 301: // Ready Check
			return `<circle cx="72" cy="56" r="30" fill="#14532D" stroke="${accent}" stroke-width="6"/><path d="M 54 57 L 67 70 L 92 43" fill="none" stroke="#FFFFFF" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`;
		case 302: // Pull Countdown
			return `<circle cx="72" cy="58" r="28" fill="none" stroke="${accent}" stroke-width="6"/><path d="M 72 58 L 72 40 M 72 58 L 88 66" fill="none" stroke="#FFFFFF" stroke-width="6" stroke-linecap="round"/><rect x="64" y="20" width="16" height="6" rx="2" fill="${accent}"/>`;
		case 401: // Interact Target
			return `<circle cx="62" cy="52" r="22" fill="none" stroke="${accent}" stroke-width="7"/><path d="M 78 68 L 102 90" stroke="${accent}" stroke-width="9" stroke-linecap="round"/><circle cx="62" cy="52" r="7" fill="#FFFFFF"/>`;
		default:
			// Emote speech bubble
			return `<path d="M 38 30 L 106 30 Q 112 30 112 36 L 112 72 Q 112 78 106 78 L 66 78 L 48 92 L 52 78 L 38 78 Q 32 78 32 72 L 32 36 Q 32 30 38 30 Z" fill="#1E293B" stroke="${accent}" stroke-width="5" stroke-linejoin="round"/><circle cx="56" cy="54" r="4.5" fill="${accent}"/><circle cx="72" cy="54" r="4.5" fill="${accent}"/><circle cx="88" cy="54" r="4.5" fill="${accent}"/>`;
	}
}

/**
 * Renders a crisp 144x144 QtSvg-safe key SVG for any static utility/group action.
 */
export function renderStaticActionSvgMarkup(
	actionId: number,
	isBound = true,
): string {
	const def = getStaticActionById(actionId);
	if (!def) {
		return [
			`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">`,
			`<rect x="0" y="0" width="144" height="144" rx="16" ry="16" fill="#111318"/>`,
			`<text x="72" y="72" text-anchor="middle" dominant-baseline="central" font-family="Segoe UI, Arial, sans-serif" font-size="16" fill="#94A3B8">ACTION #${actionId}</text>`,
			`</svg>`,
		].join("");
	}

	const accent = def.accentColor;
	const layers: string[] = [
		`<rect x="0" y="0" width="144" height="144" rx="16" ry="16" fill="#121620"/>`,
		`<rect x="4" y="4" width="136" height="136" rx="13" ry="13" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="3"/>`,
	];

	if (def.category === "world-marker") {
		// Subtle ground-flare ring behind world marker symbols so they read differently from raid target markers
		layers.push(
			`<ellipse cx="72" cy="86" rx="40" ry="10" fill="${accent}" fill-opacity="0.22" stroke="${accent}" stroke-opacity="0.6" stroke-width="2"/>`,
		);
	}

	if (def.category === "raid-marker" || def.category === "world-marker") {
		layers.push(buildMarkerGlyph(def.actionId, accent));
	} else {
		layers.push(buildPingOrToolGlyph(def));
	}

	const fontSize = def.shortLabel.length >= 8 ? 17 : 19;
	layers.push(
		`<text x="72" y="122" text-anchor="middle" font-family="Arial Black, sans-serif" font-size="${fontSize}" font-weight="900" fill="#FFFFFF">${def.shortLabel}</text>`,
	);

	if (!isBound) {
		layers.push(
			`<rect x="0" y="0" width="144" height="144" rx="16" ry="16" fill="#000000" fill-opacity="0.35"/>`,
			`<circle cx="126" cy="18" r="7" fill="#F59E0B" stroke="#111318" stroke-width="2"/>`,
		);
	}

	return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${layers.join("")}</svg>`;
}

export function renderStaticActionSvgDataUri(
	actionId: number,
	isBound = true,
): string {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderStaticActionSvgMarkup(actionId, isBound))}`;
}
