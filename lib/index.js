import { createRequire } from "node:module";
import z from "@deepseek-ai/schemastery";
import WebServer from "@deepseek-ai/dsh-host-webserver";
import { homedir, networkInterfaces } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createServer, request } from "node:http";
import { StringDecoder } from "node:string_decoder";
import { constants, createGzip, gzipSync } from "node:zlib";
import { execFile, fork, spawn } from "node:child_process";
// lib/types/pairing.js
const random = () => randomBytes(32).toString("base64url");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const matches = (value, expected) => {
	const a = Buffer.from(hash(value), "hex"), b = Buffer.from(expected, "hex");
	return a.length === b.length && timingSafeEqual(a, b);
};
/** A name a person can tell devices apart by: model (or system) and browser, from the User-Agent. */
function deviceName(userAgent, reported) {
	const system = /iPad/.test(userAgent) ? "iPad" : /iPhone/.test(userAgent) ? "iPhone" : /Android/.test(userAgent) ? "Android" : /Windows/.test(userAgent) ? "Windows" : /Mac OS X/.test(userAgent) ? "Mac" : /Linux/.test(userAgent) ? "Linux" : "远程设备";
	const model = reported?.replace(/[^\p{L}\p{N} ._()+-]/gu, "").trim() || /Android [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/.exec(userAgent)?.[1]?.trim();
	const browser = [
		[/MicroMessenger/, "微信"],
		[/EdgA?\/|EdgiOS/, "Edge"],
		[/Quark/, "夸克"],
		[/HuaweiBrowser/, "华为浏览器"],
		[/MiuiBrowser/, "小米浏览器"],
		[/SamsungBrowser/, "三星浏览器"],
		[/VivoBrowser/, "vivo 浏览器"],
		[/HeyTapBrowser/, "OPPO 浏览器"],
		[/Firefox|FxiOS/, "Firefox"],
		[/Chrome|CriOS/, "Chrome"],
		[/Safari/, "Safari"]
	].find(([pattern]) => pattern.test(userAgent))?.[1];
	const device = model && model !== "K" && model.length <= 40 ? model : system;
	return browser ? `${device} · ${browser}` : device;
}
/** Only hashes of device secrets reach disk. Pending claims live in memory. */
var PairingService = class {
	options;
	devices = /* @__PURE__ */ new Map();
	pending = /* @__PURE__ */ new Map();
	token;
	now;
	idleMs;
	constructor(options) {
		this.options = options;
		this.now = options.now ?? Date.now;
		this.idleMs = options.idleMs ?? 2592e6;
		if (existsSync(options.file)) {
			const input = JSON.parse(readFileSync(options.file, "utf8"));
			if (!input || typeof input !== "object" || !("devices" in input) || !Array.isArray(input.devices)) throw new Error("设备授权文件格式不正确，请备份后修复；不会忽略损坏的授权记录。");
			for (const row of input.devices) {
				if (!row || typeof row.id !== "string" || typeof row.name !== "string" || !/^[a-f0-9]{64}$/.test(row.hash) || !Number.isFinite(row.lastSeenAt) || !Number.isFinite(row.createdAt) || row.host !== void 0 && typeof row.host !== "string") throw new Error("设备授权记录损坏。");
				this.devices.set(row.id, row);
			}
			this.expire();
		}
	}
	save() {
		mkdirSync(dirname(this.options.file), { recursive: true });
		const temporary = `${this.options.file}.${randomUUID()}.tmp`;
		writeFileSync(temporary, JSON.stringify({
			version: 1,
			devices: [...this.devices.values()]
		}), { mode: 384 });
		renameSync(temporary, this.options.file);
	}
	expire() {
		const expired = [...this.devices.values()].filter((d) => this.now() - d.lastSeenAt >= this.idleMs);
		if (expired.length) {
			for (const device of expired) this.devices.delete(device.id);
			try {
				this.save();
			} catch (failure) {
				for (const device of expired) this.devices.set(device.id, device);
				throw failure;
			}
			for (const device of expired) this.options.onRevoke?.(device.id);
		}
		for (const [id, claim] of this.pending) if (this.now() >= claim.expiresAt) this.pending.delete(id);
	}
	issue() {
		const token = random(), expiresAt = this.now() + 3e5;
		this.token = {
			hash: hash(token),
			expiresAt
		};
		this.pending.clear();
		return {
			token,
			expiresAt
		};
	}
	invalidate() {
		this.token = void 0;
		this.pending.clear();
	}
	request(token, userAgent, host, model) {
		this.expire();
		if (!this.token || this.now() >= this.token.expiresAt || !matches(token, this.token.hash)) throw new Error("二维码已过期或已刷新，请重新扫码。");
		if (this.pending.size >= 16) throw new Error("等待配对的设备过多，请稍后再试。");
		const id = randomUUID(), key = random(), expiresAt = Math.min(this.now() + 3e5, this.token.expiresAt);
		this.pending.set(id, {
			id,
			name: deviceName(userAgent, model),
			host: host?.toLowerCase(),
			expiresAt,
			keyHash: hash(key),
			state: "pending"
		});
		return {
			id,
			key,
			expiresAt
		};
	}
	requests() {
		this.expire();
		return [...this.pending.values()].filter((p) => p.state === "pending").map(({ id, name, expiresAt }) => ({
			id,
			name,
			expiresAt
		}));
	}
	approve(id) {
		this.expire();
		const claim = this.pending.get(id);
		if (!claim || claim.state !== "pending") throw new Error("配对请求已失效。");
		if (this.devices.size >= 32) {
			const idle = [...this.devices.values()].filter((d) => !this.options.isOnline?.(d.id)).sort((a, b) => a.lastSeenAt - b.lastSeenAt)[0];
			if (!idle) throw new Error(`已有 32 台设备在线，请先撤销不再使用的设备。`);
			this.revoke(idle.id);
		}
		const deviceId = randomUUID(), secret = random();
		const device = {
			id: deviceId,
			name: claim.name,
			hash: hash(secret),
			createdAt: this.now(),
			lastSeenAt: this.now(),
			...claim.host ? { host: claim.host } : {}
		};
		this.devices.set(deviceId, device);
		try {
			this.save();
		} catch (error) {
			this.devices.delete(deviceId);
			throw error;
		}
		claim.state = "approved";
		claim.credential = `${deviceId}.${secret}`;
	}
	reject(id) {
		const claim = this.pending.get(id);
		if (claim?.state === "pending") claim.state = "rejected";
	}
	claim(id, key) {
		this.expire();
		const claim = this.pending.get(id);
		if (!claim || !matches(key, claim.keyHash)) throw new Error("配对请求已失效。");
		const result = {
			state: claim.state,
			credential: claim.credential
		};
		if (claim.state !== "pending") this.pending.delete(id);
		return result;
	}
	authenticate(credential) {
		this.expire();
		if (!credential || credential.length > 128) return void 0;
		const [id, secret, extra] = credential.split(".");
		if (!id || !secret || extra) return void 0;
		const device = this.devices.get(id);
		if (!device || !matches(secret, device.hash)) return void 0;
		if (this.now() - device.lastSeenAt >= 6e4) {
			const previous = device.lastSeenAt;
			device.lastSeenAt = this.now();
			try {
				this.save();
			} catch (error) {
				device.lastSeenAt = previous;
				throw error;
			}
		}
		return device;
	}
	list() {
		this.expire();
		return [...this.devices.values()].map(({ hash: _hash, ...device }) => device);
	}
	revoke(id) {
		const previous = this.devices.get(id);
		if (!previous) return;
		this.devices.delete(id);
		try {
			this.save();
		} catch (error) {
			this.devices.set(id, previous);
			throw error;
		}
		this.options.onRevoke?.(id);
		for (const [key, claim] of this.pending) if (claim.credential?.startsWith(`${id}.`)) this.pending.delete(key);
	}
	rename(id, name) {
		const device = this.devices.get(id), next = name.trim().slice(0, 40);
		if (!device) throw new Error("设备不存在或已撤销。");
		if (!next) throw new Error("设备名称不能为空。");
		const previous = device.name;
		device.name = next;
		try {
			this.save();
		} catch (error) {
			device.name = previous;
			throw error;
		}
	}
	/** Remove every device the test matches, e.g. those paired through an address that no longer exists. */
	prune(gone) {
		for (const device of [...this.devices.values()]) if (gone(device)) try {
			this.revoke(device.id);
		} catch {}
	}
	revokeAll() {
		for (const id of [...this.devices.keys()]) this.revoke(id);
		this.invalidate();
	}
};
// lib/types/http.js
function json(res, status, value) {
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		"cache-control": "no-store",
		"referrer-policy": "no-referrer",
		"x-content-type-options": "nosniff"
	});
	res.end(JSON.stringify(value));
}
async function body(req, limit = 16384) {
	let size = 0;
	const chunks = [];
	for await (const chunk of req) {
		size += chunk.length;
		if (size > limit) throw new Error("请求过大。");
		chunks.push(Buffer.from(chunk));
	}
	const value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("请求格式不正确。");
	return value;
}
function isLoopback(value) {
	return value === "127.0.0.1" || value === "::1" || value === "::ffff:127.0.0.1";
}
function cookie(req, name = "dsh_rc") {
	return req.headers.cookie?.split(";").map((v) => v.trim()).find((v) => v.startsWith(`${name}=`))?.slice(name.length + 1);
}
/**
* Text travels compressed. The computer's upload is the narrow part of every remote connection,
* and the app's scripts are several megabytes before compression.
*/
function gzipFor(req, type) {
	if (!req || !/\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""))) return false;
	return !!type && !type.includes("event-stream") && /^(text\/|application\/(javascript|json|manifest\+json|xml)|image\/svg)/.test(type);
}
function sameOrigin(req) {
	if (!req.headers.origin) return req.headers["sec-fetch-site"] !== "cross-site";
	try {
		return new URL(req.headers.origin).host === req.headers.host;
	} catch {
		return false;
	}
}
// lib/types/accent.js
const ACCENTS = {
	orange: {
		name: "陶土橙",
		light: {
			accent: "#D97757",
			hover: "#C86748",
			ink: "#FFFFFF"
		},
		dark: {
			accent: "#D97757",
			hover: "#C86748",
			ink: "#FFFFFF"
		}
	},
	blue: {
		name: "蓝色",
		light: {
			accent: "#3D63E6",
			hover: "#3354C8",
			ink: "#FFFFFF"
		},
		dark: {
			accent: "#3D63E6",
			hover: "#3354C8",
			ink: "#FFFFFF"
		}
	},
	black: {
		name: "黑色",
		light: {
			accent: "#1F1E1D",
			hover: "#3A3835",
			ink: "#FFFFFF"
		},
		dark: {
			accent: "#F0EEE8",
			hover: "#D8D4CC",
			ink: "#242321"
		}
	}
};
const ACCENT_IDS = Object.keys(ACCENTS);
function isAccent(value) {
	return typeof value === "string" && value in ACCENTS;
}
const declarations = (colors) => `--rc-accent:${colors.accent};--rc-accent-hover:${colors.hover};--rc-accent-ink:${colors.ink}`;
/**
* CSS that sets the accent variables on `selector` from its `data-rc-accent`
* attribute. `dark` is either a selector prefix that marks the dark theme, or
* 'media' to follow the system setting.
*/
function accentCSS(selector, dark) {
	return ACCENT_IDS.map((id) => {
		const light = `${selector}[data-rc-accent=${id}]{${declarations(ACCENTS[id].light)}}`;
		const darkRule = `${selector}[data-rc-accent=${id}]{${declarations(ACCENTS[id].dark)}}`;
		return light + (dark === "media" ? `@media(prefers-color-scheme:dark){${darkRule}}` : `${dark}${darkRule}`);
	}).join("\n");
}
// lib/types/pages.js
const css = `:root{color-scheme:light dark;font-family:system-ui,-apple-system,"Microsoft YaHei",sans-serif;background:#FAF9F5;color:#292724}*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;padding:24px}.card{background:#FFFEFA;border:1px solid #E4E0D8;border-radius:12px;padding:32px;max-width:440px;width:100%;box-shadow:0 16px 60px #2927240b}.eyebrow{color:#77736C;font-size:12px;letter-spacing:.12em}h1{font-size:26px;letter-spacing:-.04em;margin:20px 0 12px}p{font-size:16px;line-height:1.8;color:#77736C}button{background:var(--rc-accent);border:0;color:var(--rc-accent-ink);border-radius:8px;padding:14px 18px;font:inherit;width:100%;cursor:pointer}.status{display:flex;align-items:center;gap:10px;margin:24px 0;color:var(--rc-accent);font-size:14px}.dot{width:9px;height:9px;border-radius:50%;background:var(--rc-accent)}small{color:#77736C;line-height:1.7;display:block} @media(prefers-color-scheme:dark){:root{background:#242321;color:#F0EEE8}.card{background:#2D2B28;border-color:#454039}p,small,.eyebrow{color:#B5AFA6}}`;
function pairingPage(accent = "orange") {
	return `<!doctype html><html lang="zh-CN" data-rc-accent="${accent}"><head><meta charset="utf-8"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><title>连接 DeepSeek Harness</title><style>${css}${accentCSS(":root", "media")}</style></head><body><main class="card"><span class="eyebrow">DSH · 远程</span><h1>连接你的电脑</h1><p>在电脑上确认这次配对后，你就可以在这里继续使用 DeepSeek Harness。</p><div class="status"><span class="dot"></span><span id="state">正在发送配对请求…</span></div><small>授权后，这台设备与本机拥有相同的操作权限。你可以随时在远程控制面板撤销设备。</small><button id="enter" hidden>进入 DeepSeek Harness</button></main><script>
  (async()=>{const state=document.getElementById('state');const enter=document.getElementById('enter');
  try{const token=new URLSearchParams(location.hash.slice(1)).get('pair');history.replaceState(null,'','/pair');
    const health=await fetch('/api/dsh-remote-control/manage',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'requests'})}).catch(()=>null);
    if(health&&health.ok){state.textContent='这台设备已经配对过，正在打开…';location.replace('/');return}
    if(!token)throw Error('请在电脑上开启远程控制并扫描新的二维码。');
    let model='';try{const hints=await navigator.userAgentData?.getHighEntropyValues(['model']);model=hints?.model||''}catch{}
    const request=await fetch('/rc/pair/request',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,model})});const claim=await request.json();if(!request.ok)throw Error(claim.error||'配对请求失败');
    state.textContent='等待电脑确认，请查看本机远程控制面板';
    while(Date.now()<claim.expiresAt){await new Promise(r=>setTimeout(r,1500));const response=await fetch('/rc/pair/claim',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:claim.id,key:claim.key})});const result=await response.json();if(!response.ok)throw Error(result.error||'请求已失效');if(result.state==='rejected')throw Error('电脑已拒绝本次配对。');if(result.state==='approved'){state.textContent='已连接，正在打开远程界面…';location.replace('/');return}}
    throw Error('配对请求已过期，请重新扫码。')
  }catch(error){state.textContent=error.message;enter.hidden=false;enter.textContent='重新检查连接';enter.onclick=()=>location.reload()}})();
  <\/script></body></html>`;
}
function deniedPage(accent = "orange") {
	return `<!doctype html><html lang="zh-CN" data-rc-accent="${accent}"><head><meta charset="utf-8"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width,initial-scale=1"><title>设备尚未授权</title><style>${css}${accentCSS(":root", "media")}</style></head><body><main class="card"><span class="eyebrow">DSH · 远程</span><h1>需要重新连接</h1><p>这台设备尚未配对，授权已过期，或已被撤销。请在电脑上打开远程控制面板，扫描新的二维码并确认配对。</p><small>“任意网络”方式每次开启都会换一个新地址，旧地址上的授权随之失效，需要重新扫码。</small></main></body></html>`;
}
// lib/types/boot.js
/** Runs before the remote app and the Host's client modules. No device or Host credential is embedded. */
function remoteBoot() {
	const globals = window;
	globals.__DSH_REMOTE_CONTROL__ = true;
	document.documentElement.lang = "zh-CN";
	document.documentElement.setAttribute("translate", "no");
	globals.__DSH_TRANSPORT__ = {
		...globals.__DSH_TRANSPORT__,
		ownsHost: true
	};
	const originalFetch = window.fetch.bind(window);
	globals.__DSH_FILE_UPLOAD__ = { fetch: originalFetch };
	function disconnected(message) {
		if (document.getElementById("dsh-rc-disconnected")) return;
		const notice = document.createElement("div");
		notice.id = "dsh-rc-disconnected";
		notice.setAttribute("role", "alert");
		const theme = document.documentElement.dataset.rcTheme;
		const dark = theme === "dark" || !theme && matchMedia("(prefers-color-scheme: dark)").matches;
		notice.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${dark ? "rgba(36,35,33,.97)" : "rgba(250,249,245,.97)"};display:flex;align-items:center;justify-content:center;padding:24px;font:16px/1.7 system-ui,sans-serif;text-align:center;color:${dark ? "#F0EEE8" : "#292724"}`;
		const box = document.createElement("div"), text = document.createElement("p"), retry = document.createElement("button");
		text.textContent = message;
		retry.textContent = "重新连接";
		retry.onclick = () => location.reload();
		let accent = "";
		try {
			accent = localStorage.getItem("dsrc-accent") ?? "";
		} catch {}
		const fill = accent === "blue" ? "#3D63E6" : accent === "black" ? dark ? "#F0EEE8" : "#1F1E1D" : "#D97757";
		retry.style.cssText = `padding:12px 20px;border:0;border-radius:999px;background:${fill};color:${accent === "black" && dark ? "#242321" : "#fff"};font:inherit`;
		box.append(text, retry);
		notice.append(box);
		(document.body ?? document.documentElement).append(notice);
	}
	/** The gateway's own refusal. A 403 from the Host (a path it will not read, say) is an ordinary error. */
	async function unpaired(response) {
		if (response.status !== 403 || !response.headers.get("content-type")?.includes("application/json")) return false;
		try {
			return (await response.clone().json())?.code === "unpaired";
		} catch {
			return false;
		}
	}
	window.fetch = async (...args) => {
		const response = await originalFetch(...args);
		if (new URL(String(args[0] instanceof Request ? args[0].url : args[0]), location.href).origin === location.origin && await unpaired(response)) disconnected("设备授权已失效或撤销，请重新扫码并在电脑上确认。");
		return response;
	};
	const OriginalSocket = window.WebSocket;
	globals.WebSocket = class extends OriginalSocket {
		constructor(url, protocols) {
			super(url, protocols);
			this.addEventListener("open", () => window.dispatchEvent(new Event("dsh-rc-online")));
			this.addEventListener("close", () => {
				originalFetch("/api/dsh-remote-control/manage", {
					method: "POST",
					headers: { "content-type": "application/json" },
					body: JSON.stringify({ action: "status" })
				}).then(async (response) => {
					if (await unpaired(response)) disconnected("设备授权已撤销，远程连接已断开。请重新扫码。");
				}).catch(() => window.dispatchEvent(new Event("dsh-rc-offline")));
			});
		}
	};
	if (!crypto.randomUUID) Object.defineProperty(crypto, "randomUUID", { value: () => "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(1))[0] & 15 >> Number(c) / 4).toString(16)) });
	const NativeSocket = window.WebSocket;
	class RemoteEventSource extends EventTarget {
		static CONNECTING = 0;
		static OPEN = 1;
		static CLOSED = 2;
		CONNECTING = 0;
		OPEN = 1;
		CLOSED = 2;
		readyState = 0;
		url;
		withCredentials;
		onopen = null;
		onmessage = null;
		onerror = null;
		socket;
		timer;
		buffer = "";
		lastId = "";
		retry = 3e3;
		constructor(url, init) {
			super();
			this.url = new URL(String(url), location.href).href;
			this.withCredentials = init?.withCredentials ?? false;
			if (new URL(this.url).origin !== location.origin) throw new Error("远程 EventSource 仅允许同源地址。");
			this.connect();
		}
		emit(type, event) {
			this.dispatchEvent(event);
			(type === "open" ? this.onopen : type === "error" ? this.onerror : type === "message" ? this.onmessage : void 0)?.call(this, event);
		}
		connect() {
			if (this.readyState === 2) return;
			const url = new URL("/rc/sse", location.href);
			url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
			const source = new URL(this.url);
			url.searchParams.set("path", source.pathname + source.search);
			if (this.lastId) url.searchParams.set("lastEventId", this.lastId);
			const socket = this.socket = new NativeSocket(url);
			socket.onmessage = (event) => {
				const frame = JSON.parse(event.data);
				if (frame.type === "ready") {
					this.readyState = 1;
					this.emit("open", new Event("open"));
					return;
				}
				if (frame.type === "error") {
					this.close();
					this.emit("error", new Event("error"));
					return;
				}
				if (frame.type !== "chunk") return;
				this.buffer += frame.data;
				let match;
				while (match = /\r\n\r\n|\n\n|\r\r/.exec(this.buffer)) {
					const text = this.buffer.slice(0, match.index);
					this.buffer = this.buffer.slice(match.index + match[0].length);
					let type = "message";
					const data = [];
					for (const line of text.split(/\r\n|\r|\n/)) {
						const colon = line.indexOf(":");
						const field = colon < 0 ? line : line.slice(0, colon);
						const value = colon < 0 ? "" : line.slice(colon + 1).replace(/^ /, "");
						if (field === "data") data.push(value);
						else if (field === "event") type = value || "message";
						else if (field === "id" && !value.includes("\0")) this.lastId = value;
						else if (field === "retry" && /^\d+$/.test(value)) this.retry = Math.min(3e4, Math.max(500, Number(value)));
					}
					if (data.length) this.emit(type, new MessageEvent(type, {
						data: data.join("\n"),
						lastEventId: this.lastId,
						origin: location.origin
					}));
				}
			};
			socket.onerror = () => this.emit("error", new Event("error"));
			socket.onclose = () => {
				if (this.readyState !== 2) {
					this.readyState = 0;
					this.buffer = "";
					this.timer = setTimeout(() => this.connect(), this.retry);
				}
			};
		}
		close() {
			this.readyState = 2;
			clearTimeout(this.timer);
			this.socket?.close();
		}
	}
	globals.EventSource = RemoteEventSource;
}
const BOOT_SCRIPT = `(${remoteBoot.toString()})();`;
function injectBoot(html) {
	return html.replace(/<head(?:\s[^>]*)?>/i, (match) => `${match}<script>${BOOT_SCRIPT.replace(/<\/script/gi, "<\\/script")}<\/script>`);
}
// lib/types/gateway.js
const MANAGE_PATH = "/api/dsh-remote-control/manage";
/** Owner-only logical channel for the in-app panel; remote devices keep using MANAGE_PATH through this gateway. */
const LOCAL_RPC_CHANNEL = "/dsh-remote-control";
/** Set by the gateway on every request it forwards; the Host's local-only handlers refuse it. */
const REMOTE_MARK = "x-dsh-rc-remote";
function safePath(path) {
	if (!path.startsWith("/") || path.startsWith("//") || /[\x00-\x1f\\]/.test(path)) return false;
	try {
		let decoded = path.split("?")[0];
		for (let i = 0; i < 3; i++) {
			const next = decodeURIComponent(decoded);
			if (next === decoded) break;
			decoded = next;
		}
		return !decoded.startsWith("//") && !decoded.includes("\\") && !/[\x00-\x1f]/.test(decoded) && !decoded.split("/").some((part) => part === ".." || part === ".");
	} catch {
		return false;
	}
}
/** `WebSocket.OPEN`, without needing the class at hand. */
const OPEN = 1;
/** Authenticates every remote request before the privileged loopback leg. */
var Gateway = class {
	options;
	server;
	sockets = /* @__PURE__ */ new Set();
	active = /* @__PURE__ */ new Map();
	ws;
	wss;
	rates = /* @__PURE__ */ new Map();
	authorities = /* @__PURE__ */ new Set();
	proof = randomBytes(24).toString("hex");
	port = 0;
	constructor(options) {
		this.options = options;
	}
	allowAuthority(authority) {
		this.authorities.add(authority.toLowerCase());
	}
	disallowAuthority(authority) {
		this.authorities.delete(authority.toLowerCase());
	}
	validHost(req) {
		const host = req.headers.host?.toLowerCase();
		if (!host) return false;
		return this.authorities.has(host) || (this.options.addresses?.().some((address) => host === `${address}:${this.port}`) ?? false);
	}
	async listen(host, port = 0) {
		if (this.server) throw new Error("远程网关已启动。");
		this.ws ??= await import("ws");
		this.wss ??= new this.ws.WebSocketServer({
			noServer: true,
			maxPayload: 33554432,
			perMessageDeflate: false
		});
		const server = this.server = createServer((req, res) => {
			this.handle(req, res).catch((error) => {
				try {
					this.options.onError?.(error, (req.url ?? "").split("?")[0]);
				} catch {}
				if (!res.headersSent) json(res, 500, { error: "请求处理失败，请在本机查看状态。" });
				else res.destroy();
			});
		});
		server.on("connection", (socket) => {
			this.sockets.add(socket);
			socket.on("error", () => {});
			socket.once("close", () => this.sockets.delete(socket));
		});
		server.on("upgrade", (req, socket, head) => {
			socket.on("error", () => {});
			this.upgrade(req, socket, head).catch(() => socket.destroy());
		});
		await new Promise((resolve, reject) => {
			server.once("error", reject);
			server.listen(port, host, () => {
				server.off("error", reject);
				resolve();
			});
		});
		const address = server.address();
		if (!address || typeof address === "string") throw new Error("无法读取网关端口。");
		this.port = address.port;
		this.allowAuthority(`127.0.0.1:${this.port}`);
		this.allowAuthority(`localhost:${this.port}`);
		return this.port;
	}
	healthURL(base) {
		return `${base}/rc/health?proof=${this.proof}`;
	}
	verifyHealth(value) {
		return !!value && typeof value === "object" && "proof" in value && value.proof === this.proof;
	}
	track(deviceId, cancel) {
		let set = this.active.get(deviceId);
		if (!set) this.active.set(deviceId, set = /* @__PURE__ */ new Set());
		set.add(cancel);
		return () => {
			set.delete(cancel);
			if (!set.size) this.active.delete(deviceId);
		};
	}
	onlineIds() {
		return [...this.active.keys()];
	}
	revoke(id) {
		for (const cancel of [...this.active.get(id) ?? []]) cancel();
		this.active.delete(id);
	}
	device(req) {
		return this.options.pairing.authenticate(cookie(req));
	}
	cookieHeader(req, credential) {
		return `dsh_rc=${credential}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`;
	}
	rate(req) {
		const claim = req.url?.startsWith("/rc/pair/claim") === true;
		const key = `${req.socket.remoteAddress ?? "unknown"}:${claim ? "claim" : "request"}`, now = Date.now();
		if (this.rates.size > 1024) {
			for (const [ip, row] of this.rates) if (row.until < now) this.rates.delete(ip);
		}
		let row = this.rates.get(key);
		if (!row || row.until < now) this.rates.set(key, row = {
			count: 0,
			until: now + 6e4
		});
		return ++row.count <= (claim ? 1e3 : 120);
	}
	async handle(req, res) {
		if (!safePath(req.url ?? "/") || !this.validHost(req)) {
			json(res, 403, { error: "不受信任的访问地址。" });
			return;
		}
		const url = new URL(req.url ?? "/", "http://gateway.invalid");
		if (url.pathname === "/rc/health") {
			if (url.searchParams.get("proof") !== this.proof) {
				json(res, 404, { error: "not found" });
				return;
			}
			json(res, 200, { proof: this.proof });
			return;
		}
		if (url.pathname === "/pair" && req.method === "GET") {
			res.writeHead(200, {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store",
				"referrer-policy": "no-referrer",
				"x-frame-options": "DENY"
			});
			res.end(pairingPage(this.options.accent?.()));
			return;
		}
		if (url.pathname === "/rc/pair/request" || url.pathname === "/rc/pair/claim") {
			if (req.method !== "POST" || !sameOrigin(req)) {
				json(res, 403, { error: "需要同源 POST 请求。" });
				return;
			}
			if (!this.rate(req)) {
				json(res, 429, { error: "请求过于频繁，请稍后再试。" });
				return;
			}
			try {
				const input = await body(req);
				if (url.pathname.endsWith("/request")) json(res, 200, this.options.pairing.request(String(input.token ?? ""), req.headers["user-agent"] ?? "", req.headers.host, typeof input.model === "string" ? input.model : void 0));
				else {
					const result = this.options.pairing.claim(String(input.id ?? ""), String(input.key ?? ""));
					if (result.credential) res.setHeader("set-cookie", this.cookieHeader(req, result.credential));
					json(res, 200, { state: result.state });
				}
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : "配对失败。" });
			}
			return;
		}
		const device = this.device(req);
		if (!device) {
			if (req.headers.accept?.includes("text/html") && req.method === "GET") {
				res.writeHead(403, {
					"content-type": "text/html; charset=utf-8",
					"cache-control": "no-store"
				});
				res.end(deniedPage(this.options.accent?.()));
			} else json(res, 403, {
				error: "设备尚未配对或授权已撤销。",
				code: "unpaired"
			});
			req.resume();
			return;
		}
		const opening = req.method === "GET" && req.headers["sec-fetch-mode"] === "navigate" && req.headers["sec-fetch-dest"] === "document" && (url.pathname === "/" || url.pathname === "/index.html");
		if (!sameOrigin(req) && !opening) {
			json(res, 403, { error: "拒绝跨站请求。" });
			return;
		}
		res.setHeader("set-cookie", this.cookieHeader(req, cookie(req)));
		const untrack = this.track(device.id, () => {
			req.destroy();
			res.destroy();
		});
		res.once("close", untrack);
		if (decodeURIComponent(url.pathname) === "/api/dsh-remote-control/manage") {
			if (req.method !== "POST") {
				json(res, 405, { error: "POST only" });
				return;
			}
			try {
				json(res, 200, await this.options.manage(await body(req), false));
			} catch (error) {
				json(res, 400, { error: error instanceof Error ? error.message : "操作失败。" });
			}
			return;
		}
		if (url.pathname === "/dsh-remote-control" || url.pathname.startsWith(`/dsh-remote-control/`)) {
			json(res, 403, { error: "该管理入口仅限本机界面使用。" });
			return;
		}
		if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html") && this.options.index) {
			const ui = url.searchParams.get("ui");
			const html = injectBoot(await this.options.index(ui === "custom" || ui === "native" ? ui : void 0));
			res.writeHead(200, {
				"content-type": "text/html; charset=utf-8",
				"cache-control": "no-store",
				"referrer-policy": "no-referrer"
			});
			res.end(html);
			return;
		}
		if ((req.method === "GET" || req.method === "HEAD") && this.options.asset && await this.options.asset(url.pathname, res, req)) return;
		this.proxy(req, res, device.id);
	}
	headers(req) {
		const headers = {};
		const blocked = /* @__PURE__ */ new Set([
			"host",
			"cookie",
			"authorization",
			"origin",
			"referer",
			"connection",
			"upgrade",
			"accept-encoding",
			"forwarded",
			"sec-fetch-site",
			"sec-websocket-key",
			"sec-websocket-version",
			"sec-websocket-extensions",
			"sec-websocket-protocol"
		]);
		for (const [name, value] of Object.entries(req.headers)) if (value !== void 0 && !blocked.has(name) && !name.startsWith("x-forwarded") && !name.startsWith("x-dsh")) headers[name] = value;
		const host = `127.0.0.1:${this.options.upstreamPort}`;
		return {
			...headers,
			host,
			cookie: this.options.upstreamCookie(),
			[REMOTE_MARK]: "1",
			origin: `http://${host}`,
			"sec-fetch-site": "same-origin",
			"accept-encoding": "identity"
		};
	}
	proxy(req, res, deviceId) {
		let upstream;
		upstream = request({
			hostname: "127.0.0.1",
			port: this.options.upstreamPort,
			path: req.url,
			method: req.method,
			headers: this.headers(req)
		}, (incoming) => {
			const headers = { ...incoming.headers };
			delete headers["set-cookie"];
			delete headers["connection"];
			delete headers["transfer-encoding"];
			if (headers.location) try {
				const target = new URL(headers.location, `http://127.0.0.1:${this.options.upstreamPort}`);
				if (target.host === `127.0.0.1:${this.options.upstreamPort}`) headers.location = target.pathname + target.search;
			} catch {
				delete headers.location;
			}
			res.once("close", () => incoming.destroy());
			if (!headers["content-encoding"] && req.method !== "HEAD" && gzipFor(req, String(headers["content-type"] ?? ""))) {
				delete headers["content-length"];
				res.writeHead(incoming.statusCode ?? 502, {
					...headers,
					"content-encoding": "gzip",
					vary: "accept-encoding"
				});
				const gzip = createGzip({ flush: constants.Z_SYNC_FLUSH });
				gzip.on("error", () => res.destroy());
				incoming.on("error", () => gzip.destroy());
				incoming.pipe(gzip).pipe(res);
				return;
			}
			res.writeHead(incoming.statusCode ?? 502, headers);
			incoming.pipe(res);
		});
		const untrack = this.track(deviceId, () => upstream.destroy());
		upstream.once("close", untrack);
		upstream.on("error", () => {
			if (!res.headersSent) json(res, 502, { error: "DSH 宿主连接失败。" });
			else res.destroy();
		});
		upstream.setTimeout(12e4, () => upstream.destroy());
		req.once("aborted", () => upstream.destroy());
		res.once("close", () => upstream.destroy());
		req.pipe(upstream);
	}
	async upgrade(req, socket, head) {
		const device = this.device(req);
		if (!device || !this.validHost(req) || !sameOrigin(req) || !safePath(req.url ?? "/")) {
			socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
			return;
		}
		const url = new URL(req.url ?? "/", "http://gateway.invalid");
		if (url.pathname === "/dsh-remote-control" || url.pathname.startsWith(`/dsh-remote-control/`)) {
			socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
			return;
		}
		if (url.pathname === "/rc/sse") {
			const target = url.searchParams.get("path") ?? "";
			if (!safePath(target) || target.startsWith("/rc/") || decodeURIComponent(target.split("?")[0]) === "/api/dsh-remote-control/manage") {
				socket.end("HTTP/1.1 403 Forbidden\r\n\r\n");
				return;
			}
			this.wss.handleUpgrade(req, socket, head, (ws) => this.sse(req, ws, target, url.searchParams.get("lastEventId") ?? "", device.id));
			return;
		}
		const headers = this.headers(req);
		delete headers["sec-websocket-protocol"];
		const protocols = req.headers["sec-websocket-protocol"]?.split(",").map((p) => p.trim()) ?? [];
		const upstream = new this.ws.WebSocket(`ws://127.0.0.1:${this.options.upstreamPort}${url.pathname}${url.search}`, protocols, {
			headers,
			maxPayload: 33554432,
			perMessageDeflate: false
		});
		const release = this.track(device.id, () => {
			upstream.terminate();
			socket.destroy();
		});
		socket.once("close", () => {
			upstream.terminate();
			release();
		});
		upstream.on("error", () => socket.destroy());
		upstream.once("open", () => {
			if (socket.destroyed) {
				upstream.terminate();
				return;
			}
			this.wss.handleUpgrade(req, socket, head, (ws) => {
				let alive = true;
				const heartbeat = setInterval(() => {
					if (!alive || !this.device(req)) {
						ws.terminate();
						upstream.terminate();
						return;
					}
					alive = false;
					ws.ping();
				}, 3e4);
				heartbeat.unref();
				ws.on("pong", () => {
					alive = true;
				});
				const send = (destination, data, binary) => {
					if (destination.readyState !== OPEN || destination.bufferedAmount > 8388608) {
						ws.terminate();
						upstream.terminate();
						return;
					}
					destination.send(data, { binary });
				};
				ws.on("message", (data, binary) => send(upstream, data, binary));
				upstream.on("message", (data, binary) => send(ws, data, binary));
				ws.on("error", () => upstream.terminate());
				ws.once("close", () => {
					clearInterval(heartbeat);
					upstream.terminate();
					release();
				});
				upstream.once("close", (code, reason) => {
					if (ws.readyState === OPEN) ws.close(code === 1006 ? 1011 : code, reason);
				});
			});
		});
	}
	sse(req, ws, path, lastId, deviceId) {
		const headers = this.headers(req);
		headers.accept = "text/event-stream";
		if (lastId && lastId.length < 4096 && !/[\r\n]/.test(lastId)) headers["last-event-id"] = lastId;
		const decoder = new StringDecoder("utf8");
		const upstream = request({
			hostname: "127.0.0.1",
			port: this.options.upstreamPort,
			path,
			headers
		}, (response) => {
			if (response.statusCode !== 200 || !response.headers["content-type"]?.includes("text/event-stream")) {
				ws.send(JSON.stringify({ type: "error" }));
				response.destroy();
				ws.close();
				return;
			}
			ws.send(JSON.stringify({ type: "ready" }));
			response.on("data", (chunk) => {
				if (ws.readyState !== OPEN || ws.bufferedAmount > 1048576) {
					upstream.destroy();
					ws.terminate();
					return;
				}
				ws.send(JSON.stringify({
					type: "chunk",
					data: decoder.write(chunk)
				}));
			});
			response.once("end", () => {
				const tail = decoder.end();
				if (tail && ws.readyState === OPEN) ws.send(JSON.stringify({
					type: "chunk",
					data: tail
				}));
				ws.close();
			});
			response.once("error", () => ws.terminate());
			ws.once("close", () => response.destroy());
		});
		const release = this.track(deviceId, () => {
			upstream.destroy();
			ws.terminate();
		});
		let alive = true;
		ws.on("pong", () => {
			alive = true;
		});
		const ping = setInterval(() => {
			if (!alive || !this.device(req)) {
				upstream.destroy();
				ws.terminate();
				return;
			}
			alive = false;
			if (ws.readyState === OPEN) ws.ping();
		}, 3e4);
		ping.unref();
		ws.once("close", () => {
			clearInterval(ping);
			upstream.destroy();
			release();
		});
		ws.on("error", () => upstream.destroy());
		upstream.on("error", () => ws.close(1011, "Host unavailable"));
		upstream.end();
	}
	async close() {
		for (const id of [...this.active.keys()]) this.revoke(id);
		for (const socket of this.sockets) socket.destroy();
		for (const socket of this.wss?.clients ?? []) socket.terminate();
		const server = this.server;
		this.server = void 0;
		if (server) await new Promise((resolve) => server.close(() => resolve()));
		this.port = 0;
		this.authorities.clear();
	}
};
// lib/types/tunnel.js
/** How long a new public address may take to answer before the start counts as failed. */
const VERIFY_MS = 6e4;
const ROUTES = {
	cloudflare: {
		name: "Cloudflare",
		suffix: ".trycloudflare.com"
	},
	ssh: {
		name: "localhost.run",
		suffix: ".lhr.life"
	}
};
const ROUTE_IDS = Object.keys(ROUTES);
/** A host under one of these names exists only while its tunnel is open. */
function isTemporaryHost(host) {
	const name = host?.toLowerCase().split(":")[0];
	return !!name && ROUTE_IDS.some((route) => name.endsWith(ROUTES[route].suffix));
}
var TunnelManager = class {
	gateway;
	onFailure;
	phase = "off";
	url;
	error;
	/** The service in use, or being tried. */
	route;
	/** The address stopped answering this computer's own check; phones may still reach it. */
	warning;
	/** Why the service in use is not the first choice. */
	note;
	verifyUntil = 0;
	child;
	generation = 0;
	timer;
	monitor;
	failures = 0;
	checking = false;
	probeSequence = 0;
	lastFailure = "";
	proxy;
	undici;
	proxyAddress;
	/** Services still to try if the current one does not come up. */
	remaining = [];
	everReady = false;
	knownHosts = "";
	constructor(gateway, onFailure) {
		this.gateway = gateway;
		this.onFailure = onFailure;
	}
	/** Open a public address, trying `routes` in order until one answers. */
	async start(proxy, routes = ["cloudflare"], knownHosts = "") {
		await this.stop();
		this.proxyAddress = proxy;
		this.undici = proxy ? await import("undici") : void 0;
		this.proxy = proxy && this.undici ? new this.undici.ProxyAgent(proxy) : void 0;
		this.knownHosts = knownHosts;
		this.remaining = [...routes];
		this.error = void 0;
		this.warning = void 0;
		this.note = void 0;
		this.everReady = false;
		this.launch(++this.generation);
	}
	launch(generation) {
		const route = this.route = this.remaining.shift() ?? "cloudflare";
		this.phase = "starting";
		this.failures = 0;
		this.timer = setTimeout(() => {
			if (generation === this.generation) this.fail("开启超过 120 秒仍未完成；请检查电脑的网络，或给电脑设置网络代理后重试。");
		}, 12e4);
		this.timer.unref();
		const child = this.child = route === "ssh" ? this.launchSsh(generation) : this.launchCloudflare(generation);
		child.on("error", (failure) => {
			if (generation !== this.generation) return;
			this.fail(route === "ssh" && failure.code === "ENOENT" ? "这台电脑没有 ssh 命令，无法使用 localhost.run 线路。Windows 可在“可选功能”里添加 OpenSSH 客户端。" : "无法启动连接组件。");
		});
		child.on("exit", () => {
			if (generation === this.generation && this.phase !== "off" && this.phase !== "error") this.fail("连接组件已退出，请重新开启。");
		});
	}
	launchCloudflare(generation) {
		const env = {
			...process.env,
			ELECTRON_RUN_AS_NODE: "1",
			NODE_USE_ENV_PROXY: "1",
			DSH_RC_TUNNEL_PORT: String(this.gateway.port)
		};
		if (this.proxyAddress) Object.assign(env, {
			HTTPS_PROXY: this.proxyAddress,
			HTTP_PROXY: this.proxyAddress
		});
		const child = fork(fileURLToPath(new URL("./tunnel-worker.js", import.meta.url)), [], {
			env,
			windowsHide: true,
			stdio: [
				"ignore",
				"pipe",
				"pipe",
				"ipc"
			],
			execArgv: []
		});
		child.stdout?.resume();
		child.stderr?.resume();
		child.on("message", (value) => {
			if (generation !== this.generation || !value || typeof value !== "object" || !("phase" in value)) return;
			const message = value;
			if (message.phase === "downloading" || message.phase === "starting") this.phase = message.phase;
			if (message.phase === "error") this.fail(message.error ?? "连接通道启动失败。");
			if (message.phase === "url" && message.url) this.accept(message.url, generation);
		});
		return child;
	}
	launchSsh(generation) {
		const options = [
			"StrictHostKeyChecking=accept-new",
			"ServerAliveInterval=30",
			"ServerAliveCountMax=3",
			"ExitOnForwardFailure=yes",
			"BatchMode=yes"
		];
		if (this.knownHosts) options.push(`UserKnownHostsFile="${this.knownHosts}"`);
		const child = spawn("ssh", [
			"-T",
			...options.flatMap((option) => ["-o", option]),
			"-R",
			`80:127.0.0.1:${this.gateway.port}`,
			"nokey@localhost.run"
		], {
			windowsHide: true,
			stdio: [
				"ignore",
				"pipe",
				"pipe"
			]
		});
		let text = "";
		const read = (chunk) => {
			if (generation !== this.generation) return;
			text += chunk.toString("utf8");
			const found = [...text.matchAll(/https:\/\/([a-z0-9-]+\.lhr\.life)\b/g)].at(-1);
			text = text.slice(-200);
			if (found && this.url !== `https://${found[1]}`) this.accept(`https://${found[1]}`, generation);
		};
		child.stdout?.on("data", read);
		child.stderr?.on("data", read);
		return child;
	}
	/** A service reported an address: check that it is one of its own, then that it reaches the gateway. */
	accept(address, generation) {
		const suffix = ROUTES[this.route ?? "cloudflare"].suffix;
		let url;
		try {
			url = new URL(address);
			if (url.protocol !== "https:" || !url.hostname.endsWith(suffix) || url.username || url.password || url.port || url.pathname !== "/") throw new Error();
		} catch {
			this.fail("连接服务返回的地址不符合预期，请重试。");
			return;
		}
		clearTimeout(this.timer);
		if (this.url) this.gateway.disallowAuthority(new URL(this.url).host);
		this.url = url.origin;
		this.gateway.allowAuthority(url.host);
		this.phase = "verifying";
		this.verifyUntil = Date.now() + VERIFY_MS;
		this.probe(generation);
	}
	async probe(generation) {
		if (!this.url) return;
		const sequence = ++this.probeSequence;
		this.checking = true;
		let healthy = false;
		try {
			const address = this.gateway.healthURL(this.url);
			const ask = async (viaProxy) => {
				const init = {
					signal: AbortSignal.timeout(1e4),
					redirect: "error"
				};
				const response = viaProxy && this.proxy && this.undici ? await this.undici.fetch(address, {
					...init,
					dispatcher: this.proxy
				}) : await fetch(address, init);
				const ok = response.ok && this.gateway.verifyHealth(await response.json());
				if (!ok) this.lastFailure = response.ok ? "网关验证信息不匹配" : `HTTP ${response.status}`;
				return ok;
			};
			healthy = this.proxy ? await ask(true).catch(() => false) || await ask(false) : await ask(false);
		} catch (failure) {
			const code = failure.cause?.code;
			this.lastFailure = code && /^[A-Z_0-9]+$/.test(code) ? code : failure.name === "TimeoutError" ? "请求超时" : "网络请求失败";
		} finally {
			if (sequence === this.probeSequence) this.checking = false;
		}
		if (generation !== this.generation || sequence !== this.probeSequence) return;
		if (healthy) {
			this.failures = 0;
			this.phase = "ready";
			this.everReady = true;
			this.warning = void 0;
			clearTimeout(this.timer);
			if (!this.monitor) {
				this.monitor = setInterval(() => {
					this.probe(generation);
				}, 3e4);
				this.monitor.unref();
			}
		} else if (this.phase === "ready") {
			if (++this.failures >= 3) this.warning = `这台电脑暂时访问不到自己的远程地址（${this.lastFailure}）。手机可能仍可使用；如果手机也连不上，请重新连接。`;
		} else if (Date.now() >= this.verifyUntil) this.fail(`远程地址没有连通（${this.lastFailure}）；请重试、给电脑设置网络代理，或改用“同一 Wi‑Fi”。`);
		else {
			this.timer = setTimeout(() => {
				this.probe(generation);
			}, 3e3);
			this.timer.unref();
		}
	}
	fail(message) {
		if (this.url) this.gateway.disallowAuthority(new URL(this.url).host);
		this.url = void 0;
		const generation = ++this.generation;
		clearTimeout(this.timer);
		clearInterval(this.monitor);
		this.monitor = void 0;
		const child = this.child;
		this.child = void 0;
		this.closeChild(child);
		if (!this.everReady && this.remaining.length) {
			this.note = `${ROUTES[this.route ?? "cloudflare"].name} 线路没有连通，已改用 ${ROUTES[this.remaining[0]].name}。`;
			this.launch(generation);
			return;
		}
		this.phase = "error";
		this.error = message;
		this.warning = void 0;
		this.proxy?.destroy();
		this.proxy = void 0;
		this.onFailure?.(message);
	}
	async closeChild(child) {
		if (!child || child.exitCode !== null || child.signalCode !== null) return;
		await new Promise((resolve) => {
			const timer = setTimeout(() => {
				if (process.platform === "win32" && child.pid) execFile("taskkill", [
					"/PID",
					String(child.pid),
					"/T",
					"/F"
				], { windowsHide: true }, () => resolve());
				else {
					child.kill("SIGKILL");
					resolve();
				}
			}, 3e3);
			child.once("exit", () => {
				clearTimeout(timer);
				resolve();
			});
			if (child.connected) child.send("stop", () => {});
			else child.kill();
		});
	}
	async stop() {
		++this.generation;
		clearTimeout(this.timer);
		clearInterval(this.monitor);
		this.monitor = void 0;
		if (this.url) this.gateway.disallowAuthority(new URL(this.url).host);
		const child = this.child;
		this.child = void 0;
		this.url = void 0;
		this.phase = "off";
		this.failures = 0;
		this.warning = void 0;
		this.remaining = [];
		this.route = void 0;
		const proxy = this.proxy;
		this.proxy = void 0;
		await Promise.all([this.closeChild(child), proxy?.destroy()]);
	}
};
// lib/types/system-proxy.js
/**
* The proxy this computer is set to use, found the same way dsh-proxy finds it:
* environment variables first, then Windows Internet Settings or macOS scutil.
*/
function runCommand(file, args) {
	return new Promise((resolve) => {
		execFile(file, args, {
			timeout: 3e3,
			windowsHide: true
		}, (error, stdout) => resolve(error ? "" : stdout));
	});
}
/** "host:port", or the per-protocol form "http=host:port;https=host:port". */
function pickWindowsProxy(server) {
	if (!server.includes("=")) return server.trim() || void 0;
	const parts = Object.fromEntries(server.split(";").map((part) => part.split("=").map((x) => x.trim())).filter((pair) => pair.length === 2 && pair[1]));
	return parts.https ?? parts.http;
}
/** An HTTP(S) proxy address without credentials, or undefined: the tunnel can use nothing else. */
function httpProxy(value) {
	try {
		const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`);
		if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !url.hostname) return void 0;
		return url.origin;
	} catch {
		return;
	}
}
async function detectSystemProxy(options = {}) {
	const env = options.env ?? process.env;
	const platform = options.platform ?? process.platform;
	const run = options.run ?? runCommand;
	const candidates = [];
	for (const name of [
		"HTTPS_PROXY",
		"https_proxy",
		"HTTP_PROXY",
		"http_proxy",
		"ALL_PROXY",
		"all_proxy"
	]) if (env[name]) candidates.push({
		url: env[name],
		source: `环境变量 ${name}`
	});
	if (platform === "win32") {
		const out = await run("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings"]);
		const server = out.match(/ProxyServer\s+REG_SZ\s+(.+)/i)?.[1];
		const picked = /ProxyEnable\s+REG_DWORD\s+0x0*1\b/i.test(out) && server ? pickWindowsProxy(server) : void 0;
		if (picked) candidates.push({
			url: picked,
			source: "Windows 系统代理"
		});
	} else if (platform === "darwin") {
		const out = await run("scutil", ["--proxy"]);
		const field = (key) => out.match(new RegExp(`\\b${key}\\s*:\\s*(\\S+)`))?.[1];
		for (const kind of ["HTTPS", "HTTP"]) {
			const host = field(`${kind}Proxy`);
			if (field(`${kind}Enable`) === "1" && host) candidates.push({
				url: `${host.includes(":") ? `[${host}]` : host}:${field(`${kind}Port`) ?? "80"}`,
				source: "macOS 系统代理"
			});
		}
	}
	for (const candidate of candidates) {
		const url = httpProxy(candidate.url);
		if (url) return {
			...candidate,
			url
		};
	}
	return null;
}
// lib/types/index.js
const name = "@copylee/dsh-remote-control";
const inject = ["connection"];
const Config = z.object({ gatewayPort: z.natural().max(65535).default(0).i18n({ "zh-CN": { $description: "局域网网关端口；0 表示自动选择空闲端口。" } }) });
const isRoute = (value) => ROUTE_IDS.includes(value);
const isProxyMode = (value) => value === "system" || value === "manual" || value === "off";
const mime = {
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".woff2": "font/woff2",
	".webmanifest": "application/manifest+json"
};
/** Adapters that are rarely the network a phone is on: virtual switches, VPN / proxy tunnels. */
const VIRTUAL_ADAPTER = /vethernet|wsl|hyper-v|vmware|virtualbox|vbox|docker|loopback|tailscale|zerotier|tap|tun|vpn|clash|meta|wintun|utun|bluetooth/i;
/** This computer's IPv4 addresses, the ones a phone on the same network can most likely reach first. */
function lanAddresses(interfaces = networkInterfaces()) {
	const rows = Object.entries(interfaces).flatMap(([name, list]) => (list ?? []).filter((row) => row.family === "IPv4" && !row.internal).map((row) => ({
		name,
		address: row.address
	})));
	const rank = (row) => {
		const [a = 0, b = 0] = row.address.split(".").map(Number);
		if (a === 169 && b === 254 || a === 198 && (b === 18 || b === 19)) return 3;
		if (VIRTUAL_ADAPTER.test(row.name)) return 2;
		return a === 192 && b === 168 || a === 10 || a === 172 && b >= 16 && b <= 31 ? 0 : 1;
	};
	const ranked = rows.map((row, index) => ({
		row,
		index,
		rank: rank(row)
	})).sort((x, y) => x.rank - y.rank || x.index - y.index);
	const usable = ranked.filter((item) => item.rank < 3);
	return (usable.length ? usable : ranked).map((item) => item.row.address);
}
/**
* Obtain a browser session for the gateway's privileged loopback leg.
*
* DSH 0.3 removed the old `connection.authenticatedUrl` / `authorizeIndex`
* helpers. The Token provider now publishes its process launch URL through
* `webserver/entry-url`; exchanging that one-use URL at the loopback listener
* mints the same signed browser Cookie a normal local browser receives.
*/
async function hostCookie(ctx, port, signal) {
	const base = `http://127.0.0.1:${port}/`;
	const entries = [];
	ctx.emit(ctx.webServer, "webserver/entry-url", base, entries);
	const root = new URL(base);
	const entry = entries.find((candidate) => {
		try {
			const url = new URL(candidate.url);
			return url.origin === root.origin && url.pathname === root.pathname && url.searchParams.getAll("token").length === 1 && Boolean(url.searchParams.get("token"));
		} catch {
			return false;
		}
	});
	if (!entry) throw new Error("DSH 宿主未提供启动令牌登录地址，无法建立内部会话。");
	const timeout = AbortSignal.timeout(3e3);
	let response;
	try {
		response = await fetch(entry.url, {
			method: "GET",
			redirect: "manual",
			headers: { accept: "text/html" },
			signal: signal ? AbortSignal.any([signal, timeout]) : timeout
		});
	} catch (failure) {
		if (signal?.aborted) throw new Error("启动已取消。");
		if (timeout.aborted) throw new Error("DSH 宿主认证接口响应超时。");
		throw failure;
	}
	const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [response.headers.get("set-cookie") ?? ""];
	await response.body?.cancel().catch(() => {});
	const cookie = cookies.map((value) => value.split(";")[0]?.trim() ?? "").find((value) => value.length > 0) ?? "";
	if (!cookie) throw new Error(`DSH 宿主认证接口无法建立内部会话（HTTP ${response.status}）。`);
	return cookie;
}
/**
* During a cold DSH start `webServer` can become injectable before the token
* provider that answers `webserver/entry-url` has registered its listener.
* Keep the plugin's own setup synchronous (so its RPC bridge is registered
* immediately), and wait for that listener only when a credential is needed.
*/
async function hostCookieWhenReady(ctx, port, attempts = 120, delayMs = 250, signal) {
	let lastFailure;
	const deadline = Date.now() + Math.max(delayMs, attempts * delayMs);
	for (let attempt = 0; attempt < attempts; attempt += 1) {
		if (signal?.aborted) throw new Error("启动已取消。");
		try {
			return await hostCookie(ctx, port, signal);
		} catch (failure) {
			lastFailure = failure;
			if (signal?.aborted) throw new Error("启动已取消。");
			const remaining = deadline - Date.now();
			if (attempt + 1 >= attempts || remaining <= 0) break;
			await new Promise((resolve, reject) => {
				const abort = () => {
					clearTimeout(timer);
					reject(/* @__PURE__ */ new Error("启动已取消。"));
				};
				const timer = setTimeout(() => {
					signal?.removeEventListener("abort", abort);
					resolve();
				}, Math.min(delayMs, remaining));
				signal?.addEventListener("abort", abort, { once: true });
			});
		}
	}
	throw lastFailure instanceof Error ? lastFailure : /* @__PURE__ */ new Error("DSH 宿主认证接口尚未就绪。");
}
async function apply(ctx, config = {}) {
	const profile = ctx.get("profileContext");
	const storage = join(process.env.DSH_HOME || join(homedir(), ".dsh"), "dsh-remote-control", String(profile?.name || process.env.DSH_PROFILE || "default").replace(/[^a-zA-Z0-9_-]/g, "_"));
	mkdirSync(storage, { recursive: true });
	const prefsFile = join(storage, "preferences.json");
	let preferences = {
		autoStart: false,
		mode: "public",
		proxyMode: "off",
		accent: "orange",
		route: "cloudflare",
		ui: "custom"
	};
	let error;
	if (existsSync(prefsFile)) try {
		const stored = JSON.parse(readFileSync(prefsFile, "utf8"));
		preferences = {
			ui: stored.ui === "native" ? "native" : "custom",
			autoStart: stored.autoStart === true,
			mode: [
				"public",
				"lan",
				"fixed"
			].includes(String(stored.mode)) ? stored.mode : "public",
			proxy: typeof stored.proxy === "string" ? stored.proxy : void 0,
			proxyMode: isProxyMode(stored.proxyMode) ? stored.proxyMode : stored.proxy ? "manual" : "off",
			port: Number.isInteger(stored.port) && stored.port > 0 && stored.port < 65536 ? stored.port : void 0,
			accent: isAccent(stored.accent) ? stored.accent : "orange",
			route: isRoute(stored.route) ? stored.route : "cloudflare"
		};
	} catch {
		error = "远程控制的偏好设置文件已损坏，已恢复默认设置（设备授权不受影响）。";
	}
	function savePreferences() {
		const temporary = `${prefsFile}.${randomUUID()}.tmp`;
		writeFileSync(temporary, JSON.stringify(preferences), { mode: 384 });
		renameSync(temporary, prefsFile);
	}
	let gateway;
	let tunnel;
	let enabled = false, busy = false, disposed = false;
	let activeMode;
	let generation = 0, startup;
	let qr;
	const pairing = new PairingService({
		file: join(storage, "devices.json"),
		onRevoke: (id) => gateway?.revoke(id),
		isOnline: (id) => gateway?.onlineIds().includes(id) ?? false
	});
	if (!ctx.get("webServer")) ctx.plugin(WebServer, {
		host: "127.0.0.1",
		port: 0
	});
	let shutdown = async () => {};
	ctx.effect(() => () => {
		disposed = true;
		return shutdown();
	}, "remote-control cleanup");
	ctx.inject(["webServer"], async (ready) => {
		try {
			const upstreamPort = ready.webServer.port;
			if (!upstreamPort) throw new Error("DSH WebServer 尚未就绪。");
			let credential = "";
			const require = createRequire(import.meta.url);
			const frontendPackage = (() => {
				try {
					return createRequire(realpathSync(process.argv[1])).resolve("@deepseek-ai/dsh-web-frontend/package.json");
				} catch {
					return require.resolve("@deepseek-ai/dsh-web-frontend/package.json");
				}
			})();
			const distRoot = join(dirname(frontendPackage), "dist");
			const renderIndex = async (ui = preferences.ui) => {
				let html = await readFile(join(distRoot, "index.html"), "utf8");
				if (ui === "custom") html = html.replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/, "<script type=\"module\" src=\"/rc-assets/remote.js\"><\/script><link rel=\"stylesheet\" href=\"/rc-assets/style.css\">").replace("<div id=\"root\"></div>", "<div id=\"root\"><p>正在加载远程界面…</p><a href=\"/?ui=native\">打开原生界面</a></div>");
				else html = html.replace("</head>", "<script>globalThis.__DSH_RC_REMOTE_NATIVE__=true<\/script></head>");
				return ready.webServer.renderIndex(html.replace("<title>DeepSeek Harness</title>", "<title>DSH · 远程</title>"), ready.connection.browserPeer);
			};
			const packed = /* @__PURE__ */ new Map();
			const send = (req, res, headers, key, data) => {
				if (data.length < 1024 || !gzipFor(req, headers["content-type"])) {
					res.writeHead(200, headers);
					res.end(data);
					return;
				}
				let small = packed.get(key);
				if (!small) {
					if (packed.size > 256) packed.clear();
					packed.set(key, small = gzipSync(data, { level: 9 }));
				}
				res.writeHead(200, {
					...headers,
					"content-encoding": "gzip",
					vary: "accept-encoding"
				});
				res.end(small);
			};
			const asset = async (pathname, res, req) => {
				if (pathname.startsWith("/rc-assets/")) {
					const path = resolve(dirname(fileURLToPath(import.meta.url)), "." + pathname.replace("/rc-assets/", "/"));
					if (!/^\/rc-assets\/[a-zA-Z0-9_.-]+\.(js|css|woff2?|ttf)$/.test(pathname)) {
						res.writeHead(404).end();
						return true;
					}
					try {
						const info = await stat(path), etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
						const hashed = /^\/rc-assets\/remote-.+-[A-Za-z0-9_-]{8}\.js$/.test(pathname);
						const headers = {
							"content-type": mime[extname(path)] ?? "application/octet-stream",
							"cache-control": hashed ? "private, max-age=31536000, immutable" : "private, no-cache",
							etag
						};
						if (req?.headers["if-none-match"] === etag) {
							res.writeHead(304, headers).end();
							return true;
						}
						send(req, res, headers, `${path}:${etag}`, await readFile(path));
					} catch {
						res.writeHead(404).end();
					}
					return true;
				}
				if (!pathname.startsWith("/assets/") && ![
					"/favicon.svg",
					"/favicon-dark.svg",
					"/manifest.webmanifest"
				].includes(pathname)) return false;
				const path = resolve(distRoot, `.${decodeURIComponent(pathname)}`);
				if (!path.startsWith(resolve(distRoot) + sep)) {
					res.writeHead(403).end();
					return true;
				}
				try {
					const info = await stat(path);
					send(req, res, {
						"content-type": mime[extname(path)] ?? "application/octet-stream",
						"cache-control": "private, max-age=3600"
					}, `${path}:${info.size}:${info.mtimeMs}`, await readFile(path));
				} catch {
					res.writeHead(404).end();
				}
				return true;
			};
			const baseURLs = () => !enabled || !gateway ? [] : activeMode === "public" ? tunnel?.phase === "ready" && tunnel.url ? [tunnel.url] : [] : lanAddresses().map((ip) => `http://${ip}:${gateway.port}`);
			let detected;
			const systemProxy = async (fresh = false) => {
				if (fresh || !detected || Date.now() - detected.at > 15e3) detected = {
					at: Date.now(),
					value: await detectSystemProxy().catch(() => null)
				};
				return detected.value;
			};
			let drawn;
			const qrImage = async (url) => {
				if (drawn?.url !== url) drawn = {
					url,
					image: await (await import("qrcode")).default.toDataURL(url, {
						width: 260,
						margin: 2,
						errorCorrectionLevel: "M"
					})
				};
				return drawn.image;
			};
			const status = async (local) => {
				const links = baseURLs().map((base) => ({
					base,
					url: qr ? `${base}/pair#pair=${qr.token}` : void 0
				}));
				const active = new Set(gateway?.onlineIds() ?? []);
				return {
					enabled,
					busy,
					mode: preferences.mode,
					activeMode,
					autoStart: preferences.autoStart,
					proxyConfigured: !!preferences.proxy,
					proxyMode: preferences.proxyMode,
					manualProxy: local ? preferences.proxy : void 0,
					systemProxy: preferences.proxyMode === "system" && preferences.mode === "public" ? await systemProxy() : void 0,
					accent: preferences.accent,
					ui: preferences.ui,
					route: preferences.route,
					activeRoute: enabled && activeMode === "public" && tunnel?.route ? ROUTES[tunnel.route].name : void 0,
					routeNote: enabled && activeMode === "public" ? tunnel?.note : void 0,
					phase: enabled ? activeMode === "public" ? tunnel?.phase ?? "starting" : "ready" : error ? "error" : "off",
					error: error ?? tunnel?.error,
					warning: enabled && activeMode === "public" ? tunnel?.warning : void 0,
					gatewayPort: gateway?.port ?? 0,
					local,
					expiresAt: qr?.expiresAt,
					links,
					qr: links[0]?.url ? await qrImage(links[0].url) : void 0,
					requests: local ? pairing.requests() : [],
					devices: pairing.list().map(({ host, ...device }) => ({
						...device,
						via: host === void 0 ? void 0 : isTemporaryHost(host) ? "public" : "lan",
						online: active.has(device.id)
					})),
					fixedAvailable: false,
					fixedReason: "尚未找到已验证、允许第三方使用的免费固定入口服务。",
					lanHint: "手机需与电脑处于同一局域网。若连接被防火墙阻断，请手动允许网关端口；插件不会修改防火墙。"
				};
			};
			const stop = async () => {
				++generation;
				startup?.abort();
				startup = void 0;
				enabled = false;
				activeMode = void 0;
				qr = void 0;
				pairing.invalidate();
				const current = gateway, currentTunnel = tunnel;
				gateway = void 0;
				tunnel = void 0;
				await Promise.allSettled([currentTunnel?.stop(), current?.close()]);
				pairing.prune((device) => isTemporaryHost(device.host));
			};
			shutdown = stop;
			const start = async () => {
				if (busy) throw new Error("连接操作正在进行，请稍后再试。");
				if (preferences.mode === "fixed") throw new Error("这种连接方式暂不可用，请选择“同一 Wi‑Fi”或“任意网络”。");
				busy = true;
				error = void 0;
				let ticket, controller;
				try {
					const mode = preferences.mode, route = preferences.route;
					const stopping = stop();
					controller = new AbortController();
					startup = controller;
					ticket = generation;
					await stopping;
					if (disposed || ticket !== generation || controller.signal.aborted) return;
					const proxy = preferences.proxyMode === "manual" ? preferences.proxy : preferences.proxyMode === "system" && mode === "public" ? (await systemProxy(true))?.url : void 0;
					if (disposed || ticket !== generation || controller.signal.aborted) return;
					credential = await hostCookieWhenReady(ready, upstreamPort, 120, 250, controller.signal);
					if (disposed || ticket !== generation || controller.signal.aborted) return;
					const create = () => new Gateway({
						pairing,
						upstreamPort,
						upstreamCookie: () => credential,
						manage,
						index: renderIndex,
						asset,
						addresses: mode === "lan" ? lanAddresses : void 0,
						accent: () => preferences.accent,
						onError: (error, path) => {
							ctx.logger.warn("远程请求 %s 处理失败：%s", path, error instanceof Error ? error.stack ?? error.message : String(error));
						}
					});
					const host = mode === "lan" ? "0.0.0.0" : "127.0.0.1";
					let next = gateway = create();
					const wanted = config.gatewayPort || preferences.port || 0;
					try {
						await next.listen(host, wanted);
					} catch (failure) {
						if (config.gatewayPort || !wanted || !["EADDRINUSE", "EACCES"].includes(failure.code ?? "")) throw failure;
						next = gateway = create();
						await next.listen(host, 0);
					}
					if (!config.gatewayPort && next.port !== preferences.port) {
						preferences = {
							...preferences,
							port: next.port
						};
						try {
							savePreferences();
						} catch {}
					}
					if (disposed || ticket !== generation || controller.signal.aborted) {
						await next.close();
						return;
					}
					enabled = true;
					activeMode = mode;
					qr = pairing.issue();
					if (mode === "public") {
						const currentTunnel = tunnel = new TunnelManager(next, (message) => {
							if (ticket === generation && tunnel === currentTunnel) {
								error = message;
								stop();
							}
						});
						await currentTunnel.start(proxy, [route], join(storage, "known_hosts"));
						if (disposed || ticket !== generation) await currentTunnel.stop();
					}
				} catch (failure) {
					if (ticket === generation && !controller?.signal.aborted) {
						error = failure instanceof Error ? failure.message : "启动失败。";
						await stop();
					}
					throw failure;
				} finally {
					if (startup === controller) startup = void 0;
					busy = false;
				}
			};
			async function manage(input, local) {
				switch (input.action) {
					case "status": return status(local);
					case "requests": return {
						enabled,
						accent: preferences.accent,
						requests: local ? pairing.requests() : []
					};
					case "scheduleCapabilities": return { available: !!ready.get("schedule") };
					case "scheduleCreate": {
						const service = ready.get("schedule");
						if (!service) throw new Error("此宿主尚未启用自动化服务。请在插件管理中启用实验性自动化插件。");
						if (typeof input.sessionId !== "string" || !input.request || typeof input.request !== "object") throw new Error("自动化请求格式不正确。");
						return service.create(input.request, input.sessionId);
					}
					case "start":
						if (!enabled) await start();
						return status(local);
					case "switch": {
						if (busy) throw new Error("连接操作正在进行，请稍后再试。");
						if (preferences.mode === activeMode && enabled && (activeMode === "lan" || tunnel?.phase === "ready")) return status(local);
						if (local) {
							await start();
							return status(local);
						}
						busy = true;
						const ticket = generation;
						setTimeout(() => {
							busy = false;
							if (!disposed && ticket === generation) start().catch(() => {});
						}, 75);
						return {
							switching: true,
							mode: preferences.mode
						};
					}
					case "stop":
						if (local) await stop();
						else {
							++generation;
							setTimeout(() => {
								stop();
							}, 75);
						}
						return { stopped: true };
					case "refresh":
						if (!enabled) throw new Error("请先开启远程连接。");
						qr = pairing.issue();
						return status(local);
					case "approve":
						if (!local) throw new Error("首次配对必须在本机确认。");
						pairing.approve(String(input.id));
						return status(local);
					case "reject":
						if (!local) throw new Error("配对请求由本机处理。");
						pairing.reject(String(input.id));
						return status(local);
					case "revoke": {
						const id = String(input.id);
						setTimeout(() => {
							try {
								pairing.revoke(id);
							} catch {
								error = "撤销失败，授权文件未能保存；请在本机重试。";
							}
						}, 75);
						return { revoked: true };
					}
					case "rename":
						pairing.rename(String(input.id), String(input.name ?? ""));
						return status(local);
					case "revokeAll":
						setTimeout(() => {
							try {
								pairing.revokeAll();
								qr = void 0;
							} catch {
								error = "撤销失败，请在本机重试。";
							}
						}, 75);
						return { revoked: true };
					case "preferences": {
						if (busy && Object.keys(input).some((key) => key !== "action" && key !== "accent")) throw new Error("请等待当前连接操作完成。");
						const next = { ...preferences };
						if (input.ui !== void 0) {
							if (input.ui !== "custom" && input.ui !== "native") throw new Error("界面选项不正确。");
							next.ui = input.ui;
						}
						if (typeof input.autoStart === "boolean") next.autoStart = input.autoStart;
						if (input.mode !== void 0) {
							if (![
								"public",
								"lan",
								"fixed"
							].includes(String(input.mode))) throw new Error("连接模式不正确。");
							next.mode = input.mode;
						}
						if (input.route !== void 0) {
							if (!isRoute(input.route)) throw new Error("线路不正确。");
							next.route = input.route;
						}
						if (input.accent !== void 0) {
							if (!isAccent(input.accent)) throw new Error("强调色不正确。");
							next.accent = input.accent;
						}
						if (input.proxyMode !== void 0) {
							if (!isProxyMode(input.proxyMode)) throw new Error("代理方式不正确。");
							next.proxyMode = input.proxyMode;
						}
						if (input.proxy !== void 0) {
							const value = String(input.proxy).trim();
							if (value) {
								const url = new URL(value);
								if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("代理需为不带用户名和密码的 HTTP(S) 地址。");
							}
							next.proxy = value || void 0;
						}
						const previous = preferences;
						preferences = next;
						try {
							savePreferences();
						} catch (failure) {
							preferences = previous;
							throw failure;
						}
						return status(local);
					}
					default: throw new Error("未知的远程控制操作。");
				}
			}
			const localHandler = async (req, res) => {
				const admission = ready.connection.admit({
					headers: req.headers,
					method: req.method,
					url: req.url,
					socket: req.socket
				});
				const rejection = "rejection" in admission ? admission.rejection : void 0;
				if (rejection || req.headers["x-dsh-rc-remote"] !== void 0 || !isLoopback(req.socket.remoteAddress) || !sameOrigin(req)) {
					json(res, rejection ?? 403, { error: "本机面板需要宿主认证和本机连接。" });
					return;
				}
				if (req.method !== "POST") {
					json(res, 405, { error: "POST only" });
					return;
				}
				try {
					json(res, 200, await manage(await body(req), true));
				} catch (failure) {
					json(res, 400, { error: failure instanceof Error ? failure.message : "操作失败。" });
				}
			};
			ready.effect(() => ready.webServer.register({
				kind: "exact",
				path: MANAGE_PATH,
				handler: localHandler
			}), "remote-control local management");
			ready.effect(() => ready.connection.rpc.handle(LOCAL_RPC_CHANNEL, async (endpoint, payload) => {
				if (endpoint !== "manage") return {
					ok: false,
					error: {
						code: "remote-control/unknown-endpoint",
						message: "未知的远程控制操作。",
						details: {}
					}
				};
				try {
					if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("请求格式不正确。");
					return {
						ok: true,
						value: await manage(payload, true)
					};
				} catch (failure) {
					return {
						ok: false,
						error: {
							code: "remote-control/refused",
							message: failure instanceof Error ? failure.message : "操作失败。",
							details: {}
						}
					};
				}
			}), "remote-control Desktop management");
			if (preferences.autoStart && !disposed) await start().catch(() => {});
		} catch (failure) {
			ctx.logger.warn("远程控制初始化失败：%s", failure instanceof Error ? failure.stack ?? failure.message : String(failure));
			throw failure;
		}
	});
}
export { Config, apply, hostCookie, hostCookieWhenReady, inject, lanAddresses, name };
