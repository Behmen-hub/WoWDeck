import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import * as readline from "node:readline";
import { fileURLToPath } from "node:url";
import {
	getCandidateKeyByPoolIndex,
	scanAndDecodeBgraBuffer,
	scanBgraBufferWithStatus,
	type DecodedSlotTelemetry,
	type DecodedTelemetryFrame,
	type TelemetryScanResult,
} from "./telemetry-decoder.js";

export interface CaptureHelperResponse {
	ok: boolean;
	width?: number;
	height?: number;
	originX?: number;
	originY?: number;
	bgraBase64?: string;
	wowRoot?: string;
	exePath?: string;
	source?: string;
	slot?: number;
	poolIndex?: number;
	vkCode?: number;
	error?: string;
}

export class Win32TelemetryBridge {
	private helperProcess: ChildProcessWithoutNullStreams | null = null;
	private rl: readline.Interface | null = null;
	private readonly pendingQueue: Array<{
		resolve: (res: CaptureHelperResponse) => void;
		reject: (err: Error) => void;
	}> = [];
	private readonly helperExePath: string;
	private isShuttingDown = false;

	constructor(customExePath?: string) {
		if (customExePath) {
			this.helperExePath = customExePath;
		} else {
			const currentDir = path.dirname(fileURLToPath(import.meta.url));
			const candidate1 = path.join(currentDir, "wowdeck-helper.exe");
			const candidate2 = path.resolve(
				process.cwd(),
				"com.behmen.wowdeck.sdPlugin",
				"bin",
				"wowdeck-helper.exe",
			);
			this.helperExePath = fs.existsSync(candidate1) ? candidate1 : candidate2;
		}
	}

	private ensureProcessStarted(): void {
		if (this.helperProcess && !this.helperProcess.killed) {
			return;
		}
		if (this.isShuttingDown) {
			return;
		}

		this.helperProcess = spawn(this.helperExePath, [], {
			stdio: ["pipe", "pipe", "pipe"],
			windowsHide: true,
		});

		this.rl = readline.createInterface({
			input: this.helperProcess.stdout,
			crlfDelay: Infinity,
		});

		this.rl.on("line", (line) => {
			const pending = this.pendingQueue.shift();
			if (!pending) return;
			try {
				const parsed = JSON.parse(line) as CaptureHelperResponse;
				pending.resolve(parsed);
			} catch (err) {
				pending.reject(
					err instanceof Error ? err : new Error(String(err)),
				);
			}
		});

		this.helperProcess.on("exit", () => {
			this.helperProcess = null;
			this.rl = null;
			while (this.pendingQueue.length > 0) {
				const item = this.pendingQueue.shift();
				item?.resolve({ ok: false, error: "Helper process exited" });
			}
		});

		this.helperProcess.on("error", (err) => {
			while (this.pendingQueue.length > 0) {
				const item = this.pendingQueue.shift();
				item?.reject(err);
			}
		});
	}

	private sendCommand(payload: Record<string, unknown>): Promise<CaptureHelperResponse> {
		this.ensureProcessStarted();
		return new Promise<CaptureHelperResponse>((resolve, reject) => {
			if (!this.helperProcess || !this.helperProcess.stdin.writable) {
				resolve({ ok: false, error: "Helper stdin not writable" });
				return;
			}
			this.pendingQueue.push({ resolve, reject });
			this.helperProcess.stdin.write(JSON.stringify(payload) + "\n");
		});
	}

	/** The corner where the strip was last found. The helper reads the field as "anchor". */
	private anchor: "top" | "bottom" = "top";

	/**
	 * Captures a 360x32 region at the top-left or bottom-left of the game window
	 * and returns full Protocol v2 telemetry or explicit legacy v1 addon detection
	 * status. Tries the last working corner first, then the other one.
	 */
	public async captureAndScanTelemetry(): Promise<TelemetryScanResult> {
		const first = this.anchor;
		const second = first === "top" ? "bottom" : "top";

		for (const anchor of [first, second] as const) {
			const res = await this.sendCommand({
				cmd: "capture",
				width: 360,
				height: 32,
				anchor,
			});
			if (!res.ok || !res.bgraBase64 || !res.width || !res.height) {
				break;
			}
			const bgraBuffer = Buffer.from(res.bgraBase64, "base64");
			const scan = scanBgraBufferWithStatus(bgraBuffer, res.width, res.height, 4);
			if (scan.status !== "none") {
				this.anchor = anchor;
				return scan;
			}
		}

		return {
			status: "none",
			frame: null,
			legacyV1Detected: false,
		};
	}

	/**
	 * Captures the top-left screen/window region via BitBlt (360x32) and decodes
	 * the hardened Protocol v2 frame (116 slots + metadata + hearthstone + rotation).
	 */
	public async captureAndDecodeFrame(): Promise<DecodedTelemetryFrame | null> {
		const scan = await this.captureAndScanTelemetry();
		return scan.frame;
	}

	/**
	 * Captures and returns only the 116 decoded action slots (or null if sync fails).
	 */
	public async captureAndDecodeTelemetry(): Promise<DecodedSlotTelemetry[] | null> {
		const frame = await this.captureAndDecodeFrame();
		return frame ? frame.slots : null;
	}

	/**
	 * Queries the helper (Registry first, running WoW process fallback) for the WoW root folder.
	 */
	public async getWoWInstallInfo(): Promise<{ wowRoot: string; exePath?: string; source?: string } | null> {
		const res = await this.sendCommand({ cmd: "getWowPath" });
		if (!res.ok || !res.wowRoot) {
			return null;
		}
		return {
			wowRoot: res.wowRoot,
			exePath: res.exePath,
			source: res.source,
		};
	}

	/**
	 * Triggers the hardware key combo for the dynamically assigned candidate pool index (1..174).
	 */
	public async triggerKeyPoolIndex(poolIndex: number): Promise<boolean> {
		const binding = getCandidateKeyByPoolIndex(poolIndex);
		const res = await this.sendCommand({
			cmd: "sendKey",
			poolIndex: binding.poolIndex,
			slot: binding.poolIndex,
			vkCode: binding.vkCode,
			ctrl: binding.ctrl,
			alt: binding.alt,
			shift: binding.shift,
		});
		return Boolean(res.ok);
	}

	/**
	 * Backwards-compatible alias that triggers the candidate key for a given pool index or slot.
	 */
	public async triggerSlotKey(slotOrPoolIndex: number): Promise<boolean> {
		return this.triggerKeyPoolIndex(slotOrPoolIndex);
	}

	public dispose(): void {
		this.isShuttingDown = true;
		if (this.helperProcess && !this.helperProcess.killed) {
			try {
				this.helperProcess.stdin.write('{"cmd":"exit"}\n');
				this.helperProcess.kill();
			} catch {
				// Ignore cleanup errors
			}
		}
		this.helperProcess = null;
	}
}
