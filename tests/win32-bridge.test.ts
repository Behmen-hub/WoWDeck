import { describe, expect, it } from "vitest";
import { encodeTelemetryStripV2, type RGBPixel } from "../src/telemetry-decoder.js";
import { Win32TelemetryBridge, type CaptureHelperResponse } from "../src/win32-bridge.js";

const WIDTH = 360;
const HEIGHT = 32;

function capture(stripRow: number | null): CaptureHelperResponse {
	const bgra = Buffer.alloc(WIDTH * HEIGHT * 4);
	if (stripRow !== null) {
		const { row0, row1 } = encodeTelemetryStripV2({ slots: [] });
		[row0, row1].forEach((row: RGBPixel[], dy) => {
			row.forEach((p, x) => {
				bgra.set([p.b, p.g, p.r, 255], ((stripRow + dy) * WIDTH + x) * 4);
			});
		});
	}
	return { ok: true, width: WIDTH, height: HEIGHT, bgraBase64: bgra.toString("base64") };
}

/** A bridge whose helper answers from `screen` and records which corners were asked for. */
function fakeBridge(screen: { top: number | null; bottom: number | null; ok?: boolean }) {
	const asked: string[] = [];
	const bridge = new Win32TelemetryBridge("unused.exe");
	(bridge as any).sendCommand = async (payload: { anchor: "top" | "bottom" }) => {
		asked.push(payload.anchor);
		if (screen.ok === false) {
			return { ok: false, error: "WoW window not found or minimized" };
		}
		return capture(screen[payload.anchor]);
	};
	return { bridge, asked, screen };
}

describe("Win32TelemetryBridge strip corner", () => {
	it("finds a strip at the top with one capture", async () => {
		const { bridge, asked } = fakeBridge({ top: 0, bottom: null });
		expect((await bridge.captureAndScanTelemetry()).status).toBe("v2");
		expect(asked).toEqual(["top"]);
	});

	it("falls back to the bottom", async () => {
		const { bridge, asked } = fakeBridge({ top: null, bottom: HEIGHT - 2 });
		expect((await bridge.captureAndScanTelemetry()).status).toBe("v2");
		expect(asked).toEqual(["top", "bottom"]);
	});

	it("remembers the corner that worked", async () => {
		const { bridge, asked } = fakeBridge({ top: null, bottom: HEIGHT - 2 });
		await bridge.captureAndScanTelemetry();
		asked.length = 0;
		await bridge.captureAndScanTelemetry();
		expect(asked).toEqual(["bottom"]);
	});

	it("follows the strip when it moves back while running", async () => {
		const { bridge, screen } = fakeBridge({ top: null, bottom: HEIGHT - 2 });
		await bridge.captureAndScanTelemetry();
		screen.top = 0;
		screen.bottom = null;
		expect((await bridge.captureAndScanTelemetry()).status).toBe("v2");
	});

	it("returns none when neither corner has a strip", async () => {
		const { bridge, asked } = fakeBridge({ top: null, bottom: null });
		expect((await bridge.captureAndScanTelemetry()).status).toBe("none");
		expect(asked).toEqual(["top", "bottom"]);
	});

	it("does not try the other corner when the capture fails", async () => {
		const { bridge, asked } = fakeBridge({ top: 0, bottom: null, ok: false });
		expect((await bridge.captureAndScanTelemetry()).status).toBe("none");
		expect(asked).toEqual(["top"]);
	});
});
