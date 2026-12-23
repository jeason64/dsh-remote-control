window.__ModuleLoader__.load({
	id: "@copylee/dsh-remote-control",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		// \0rolldown/runtime.js
		var __create = Object.create;
		var __defProp = Object.defineProperty;
		var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
		var __getOwnPropNames = Object.getOwnPropertyNames;
		var __getProtoOf = Object.getPrototypeOf;
		var __hasOwnProp = Object.prototype.hasOwnProperty;
		var __copyProps = (to, from, except, desc) => {
			if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
				key = keys[i];
				if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
					get: ((k) => from[k]).bind(null, key),
					enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
				});
			}
			return to;
		};
		var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule || !__hasOwnProp.call(mod, "default") ? __defProp(target, "default", {
			value: mod,
			enumerable: true
		}) : target, mod));
		let react = require("react");
		react = __toESM(react, 1);
		let react_dom = require("react-dom");
		// lib/types/client/style.js
		/**
		* The remote-control panel on the computer (settings page and sidebar dialog),
		* also shown inside the remote app. Compact desktop sizes per docs/ui-spec.md;
		* touch sizes below 560px.
		*/
		const CSS = `
.dsrc{--rc-ink:var(--dsw-alias-label-primary,#292724);--rc-muted:var(--dsw-alias-label-secondary,#77736c);--rc-line:var(--dsw-alias-border-l2,#e4e0d8);--rc-paper:var(--dsw-alias-background-primary,#fff);--rc-fill:color-mix(in srgb,var(--rc-ink) 6%,transparent);--rc-accent:#D97757;--rc-accent-ink:#fff;--rc-danger:#B34337;color:var(--rc-ink);font-family:inherit;font-size:13px;line-height:1.6;max-width:760px;margin:0 auto}
.dsrc *{box-sizing:border-box}
.dsrc h2,.dsrc h3,.dsrc p{margin:0}
.dsrc h2{font-size:18px;font-weight:650}
.dsrc h3{font-size:14px;font-weight:600}
.dsrc button,.dsrc input{font:inherit;color:inherit}
.dsrc button{cursor:pointer}
.dsrc button:disabled{cursor:default;opacity:.45}
.dsrc button:focus-visible,.dsrc input:focus-visible,.dsrc summary:focus-visible{outline:2px solid var(--rc-accent);outline-offset:2px}

.dsrc-head{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:14px}
.dsrc-sub{font-size:12px;color:var(--rc-muted);margin-top:2px!important}
.dsrc-badge{display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:var(--rc-fill);padding:3px 10px;font-size:12px;white-space:nowrap}
.dsrc-dot{width:6px;height:6px;background:var(--rc-muted);border-radius:50%}
.dsrc-badge[data-ready=true]{background:color-mix(in srgb,var(--rc-accent) 12%,transparent);color:var(--rc-accent)}
.dsrc-badge[data-ready=true] .dsrc-dot{background:var(--rc-accent)}

.dsrc-surface{border:1px solid var(--rc-line);border-radius:12px;padding:16px;margin-top:12px;background:var(--rc-paper)}
.dsrc-row{display:flex;align-items:center;justify-content:space-between;gap:12px}
.dsrc-muted{color:var(--rc-muted);font-size:12px}
.dsrc-note{color:var(--rc-muted);font-size:12px;margin-top:10px!important}
.dsrc-empty{color:var(--rc-muted);padding:14px 0 4px}
.dsrc-error{color:var(--rc-danger);background:color-mix(in srgb,var(--rc-danger) 8%,transparent);border-radius:8px;padding:8px 12px;margin-top:12px;overflow-wrap:anywhere}

.dsrc-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:12px}
.dsrc-row>.dsrc-actions{margin-top:0;flex-shrink:0}
.dsrc-button{display:inline-flex;align-items:center;justify-content:center;height:30px;padding:0 12px;border:1px solid var(--rc-line);border-radius:8px;background:transparent;font-size:13px;white-space:nowrap;transition:background .12s}
.dsrc-button:hover:not(:disabled){background:var(--rc-fill)}
.dsrc-primary{background:var(--rc-accent);border-color:var(--rc-accent);color:var(--rc-accent-ink)!important;font-weight:600}
.dsrc-primary:hover:not(:disabled){background:var(--rc-accent);filter:brightness(.93)}
.dsrc-danger{border-color:transparent;color:var(--rc-danger)!important;padding:0 8px}
.dsrc-danger:hover:not(:disabled){background:color-mix(in srgb,var(--rc-danger) 10%,transparent)}

.dsrc-ways{display:grid;gap:8px;margin-top:12px}
.dsrc .dsrc-way{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;border:1px solid var(--rc-line);border-radius:10px;background:transparent;padding:10px 12px;transition:border-color .12s,background .12s}
.dsrc .dsrc-way:hover:not(:disabled){background:var(--rc-fill)}
.dsrc .dsrc-way[aria-checked=true]{border-color:var(--rc-accent);background:color-mix(in srgb,var(--rc-accent) 6%,transparent)}
.dsrc-way-mark{flex-shrink:0;width:16px;height:16px;margin-top:2px;border-radius:50%;border:1.5px solid var(--rc-muted)}
.dsrc-way[aria-checked=true] .dsrc-way-mark{border:5px solid var(--rc-accent)}
.dsrc-way-name{display:flex;align-items:center;gap:6px;font-weight:600}
.dsrc-way-text{display:block;color:var(--rc-muted);font-size:12px;margin-top:2px}
.dsrc-confirm{margin-top:10px;padding:12px;border-radius:10px;background:var(--rc-fill)}
.dsrc-confirm .dsrc-actions{margin-top:10px}
.dsrc-mode{display:inline-flex;gap:2px;margin-top:12px;padding:3px;border-radius:10px;background:var(--rc-fill);max-width:100%}
.dsrc-mode button{border:0;background:transparent;color:var(--rc-muted);border-radius:7px;height:28px;padding:0 14px;font-size:13px;white-space:nowrap}
.dsrc-mode button[aria-pressed=true]{background:var(--rc-paper);color:var(--rc-ink);font-weight:600;box-shadow:0 1px 2px #0000001f}
.dsrc-routes{margin:0 4px;vertical-align:middle}
.dsrc-routes button{height:24px;padding:0 10px;font-size:12px}
.dsrc-toggle{display:flex;align-items:center;gap:8px;margin-top:12px;cursor:pointer}
.dsrc-toggle input{width:15px;height:15px;accent-color:var(--rc-accent);margin:0}
.dsrc-proxy{margin-top:12px;border-top:1px solid var(--rc-line);padding-top:10px}
.dsrc-proxy summary{cursor:pointer;color:var(--rc-muted);font-size:12px}
.dsrc-input{display:flex;gap:8px;margin-top:10px}
.dsrc-input input{flex:1;min-width:0;height:30px;border:1px solid var(--rc-line);border-radius:8px;background:transparent;padding:0 10px}
.dsrc-swatches{display:inline-flex;gap:8px;vertical-align:middle;margin:0 6px}
.dsrc .dsrc-swatch{width:18px;height:18px;padding:0;border-radius:50%;border:2px solid var(--rc-paper);background:var(--rc-swatch);box-shadow:0 0 0 1px var(--rc-line)}
.dsrc .dsrc-swatch[aria-checked=true]{box-shadow:0 0 0 2px var(--rc-ink)}

.dsrc-pair{display:grid;grid-template-columns:168px 1fr;gap:20px;align-items:center;margin-top:14px}
.dsrc-code{width:168px;aspect-ratio:1;border-radius:12px;background:#fff;display:grid;place-items:center;overflow:hidden;border:1px solid var(--rc-line)}
.dsrc .dsrc-code-button{position:relative;padding:0;cursor:pointer}
.dsrc-code-hint{position:absolute;inset:0;display:grid;place-items:center;background:#ffffffd9;color:#292724;font-size:13px;font-weight:600;opacity:0;transition:opacity .15s}
.dsrc-code-button:hover:not(:disabled) .dsrc-code-hint,.dsrc-code-button:focus-visible .dsrc-code-hint{opacity:1}
.dsrc .dsrc-link-button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;border:0;text-align:left;cursor:pointer;user-select:text}
.dsrc-link-button>span:first-child{min-width:0;overflow-wrap:anywhere}
.dsrc-link-hint{flex-shrink:0;font:12px/1.5 inherit;font-family:inherit;color:var(--rc-muted);opacity:0;transition:opacity .15s}
.dsrc-link-button:hover .dsrc-link-hint,.dsrc-link-button:focus-visible .dsrc-link-hint{opacity:1}
.dsrc-link-button:hover{background:color-mix(in srgb,var(--rc-ink) 10%,transparent)}
.dsrc-code img{width:100%;height:100%;display:block}
.dsrc-placeholder{width:100%;height:100%;display:grid;place-items:center;text-align:center;white-space:pre-line;padding:16px;font-size:12px;color:#77736c;background:repeating-linear-gradient(45deg,#f6f4ef 0 8px,#fbfaf7 8px 16px)}
.dsrc-steps{display:grid;gap:10px}
.dsrc-step{display:flex;align-items:center;gap:10px}
.dsrc-number{flex-shrink:0;width:22px;height:22px;display:grid;place-items:center;border-radius:50%;background:color-mix(in srgb,var(--rc-accent) 12%,transparent);color:var(--rc-accent);font-size:11px;font-weight:600}
.dsrc-link{margin-top:12px;padding:8px 10px;border-radius:8px;background:var(--rc-fill);font:12px/1.5 ui-monospace,Consolas,monospace;overflow-wrap:anywhere;user-select:all}

.dsrc-device{padding:10px 0;border-top:1px solid var(--rc-line)}
.dsrc-row:first-child+.dsrc-device{margin-top:12px}
.dsrc-device-main{min-width:0}
.dsrc-device-name{font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsrc-tag{font-size:11px;font-weight:400;line-height:18px;padding:0 7px;border-radius:999px;background:var(--rc-fill);color:var(--rc-muted)}
.dsrc-online{background:color-mix(in srgb,#2e9e5b 14%,transparent);color:#2e9e5b}
.dsrc-ghost{border-color:transparent;color:var(--rc-muted)!important;padding:0 8px}
.dsrc-rename{height:26px;width:220px;max-width:100%;border:1px solid var(--rc-accent);border-radius:6px;background:transparent;padding:0 8px;font-weight:600}

.dsrc-entry{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;color:inherit;background:transparent;border-radius:8px;padding:8px;min-width:36px;min-height:36px;font:inherit;cursor:pointer}
/* Both controls consume real width in the account row instead of sharing corner coordinates. */
.dsrc-entry-anchor{display:contents}
.dsrc-inline-action{display:inline-flex;align-items:center;flex:none}
.dsrc-entry{position:relative;flex:none}
.dsrc-entry:hover{background:#77736c15}
.dsrc-entry[data-return-custom=true]{color:var(--dsw-alias-state-business-primary,#3D63E6)}
/* A caption inside the open sidebar, never a fixed layer over the conversation. */
.dsrc-entry[data-return-custom=true]::before{content:'返回自定义界面';position:absolute;right:0;bottom:calc(100% + 8px);white-space:nowrap;pointer-events:none;padding:5px 9px;border-radius:8px;border:1px solid color-mix(in srgb,CanvasText 22%,transparent);background:Canvas;color:CanvasText;font:12px/1.35 var(--dsh-font-family,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif);box-shadow:0 2px 8px #0000001a}
.dsrc-entry-dot{position:absolute;top:6px;right:6px;width:8px;height:8px;border-radius:50%;background:#D97757;box-shadow:0 0 0 2px var(--dsw-alias-background-primary,#fff)}
.dsrc-dialog.dsrc-prompt{width:min(400px,calc(100vw - 32px))}
.dsrc-prompt-device{font-size:15px;font-weight:600;margin-top:12px!important}
.dsrc-prompt-actions{justify-content:flex-end;margin-top:18px}
.dsrc-entry svg{width:18px;height:18px}
.dsrc-dialog{box-sizing:border-box;border:1px solid var(--dsw-alias-border-l2,#e4e0d8);background:var(--dsw-alias-background-primary,#fff);color:inherit;border-radius:16px;padding:22px 24px 24px;width:min(720px,calc(100vw - 32px));max-height:calc(100dvh - 48px);overflow:auto;font:13px/1.6 var(--dsh-font-family,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif);box-shadow:0 24px 80px #00000040}
.dsrc-dialog::backdrop{background:#29272480;backdrop-filter:blur(2px)}
.dsrc-close{position:sticky;top:0;float:right;z-index:1;width:28px;height:28px;display:grid;place-items:center;border:0;border-radius:8px;background:transparent;color:inherit;font-size:18px;line-height:1;cursor:pointer;margin:-4px -6px 0 8px}
.dsrc-close:hover{background:#77736c22}

@media(max-width:560px){
.dsrc{font-size:16px}
.dsrc-pair{grid-template-columns:1fr;gap:16px}
.dsrc-code{width:200px;justify-self:center}
.dsrc-button,.dsrc-input input{height:44px;font-size:16px}
.dsrc-mode{display:flex}
.dsrc-mode button{flex:1;height:40px;padding:0 6px;font-size:14px}
.dsrc-toggle input{width:20px;height:20px}
.dsrc .dsrc-swatch{width:28px;height:28px}
.dsrc-muted,.dsrc-note,.dsrc-sub,.dsrc-proxy summary,.dsrc-way-text{font-size:14px}
.dsrc .dsrc-way{padding:14px}
.dsrc-row{flex-wrap:wrap}
.dsrc-dialog{padding:16px}
}
@media(prefers-color-scheme:dark){
.dsrc{--rc-ink:var(--dsw-alias-label-primary,#f0eee8);--rc-muted:var(--dsw-alias-label-secondary,#b5afa6);--rc-line:var(--dsw-alias-border-l2,#454039);--rc-paper:var(--dsw-alias-background-primary,#2d2b28);--rc-danger:#EF9181}
.dsrc-dialog{background:var(--dsw-alias-background-primary,#242321)}
}
.dsrc{--rc-accent:var(--cl-accent,#D97757);--rc-accent-hover:color-mix(in srgb,var(--rc-accent) 88%,#000);--rc-accent-ink:var(--cl-accent-ink,#fff)}

.dsrc-toast{position:fixed;left:50%;top:28px;transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;background:#1f2328;color:#fff;font-size:14px;font-weight:600;box-shadow:0 8px 28px rgba(0,0,0,.28);animation:dsrc-toast-in .18s ease-out}
.dsrc-toast svg{width:16px;height:16px;color:#7ee2a8}
@keyframes dsrc-toast-in{from{opacity:0;transform:translate(-50%,-8px)}to{opacity:1;transform:translate(-50%,0)}}
`;
		// lib/types/client/shared-accent.js
		/**
		* The accent colour shared by the copylee DSH plugins (docs/ui-spec.md).
		*
		* One choice — terracotta orange by default, blue or black — is kept in the
		* browser under a key every plugin reads, and painted as two CSS variables on
		* `<body>`, where the Host keeps its own theme variables. A plugin's styles
		* only ever write `var(--cl-accent)` / `var(--cl-accent-ink)`, so changing the
		* colour in any plugin's settings recolours all of them at once.
		*
		* This file is identical in every plugin; change it in all of them together.
		*/
		const ACCENTS = {
			orange: {
				name: "陶土橙",
				accent: "#D97757",
				ink: "#FFFFFF"
			},
			blue: {
				name: "蓝色",
				accent: "#3D63E6",
				ink: "#FFFFFF"
			},
			black: {
				name: "黑色",
				accent: "var(--dsw-alias-label-primary, #1F1E1D)",
				ink: "var(--dsw-alias-bg-base, #FFFFFF)"
			}
		};
		const ACCENT_IDS = Object.keys(ACCENTS);
		const DEFAULT_ACCENT = "orange";
		`${ACCENTS[DEFAULT_ACCENT].accent}`;
		`${ACCENTS[DEFAULT_ACCENT].ink}`;
		const KEY = "copylee.dsh.accent";
		const EVENT = "copylee-dsh-accent";
		function isAccent(value) {
			return typeof value === "string" && Object.hasOwn(ACCENTS, value);
		}
		/** The choice made in this browser, or null while none has been made. */
		function storedAccent() {
			try {
				const stored = localStorage.getItem(KEY);
				return isAccent(stored) ? stored : null;
			} catch {
				return null;
			}
		}
		function readAccent() {
			return storedAccent() ?? "orange";
		}
		function paint() {
			const colors = ACCENTS[readAccent()];
			document.body?.style.setProperty("--cl-accent", colors.accent);
			document.body?.style.setProperty("--cl-accent-ink", colors.ink);
		}
		/** Choose the accent for every plugin. */
		function writeAccent(accent) {
			try {
				localStorage.setItem(KEY, accent);
			} catch {}
			paint();
			window.dispatchEvent(new Event(EVENT));
		}
		/** Paint the current accent and keep it current. Returns the undo for plugin disposal. */
		function installAccent() {
			if (typeof document === "undefined") return () => {};
			paint();
			if (document.body === null) document.addEventListener("DOMContentLoaded", paint, { once: true });
			window.addEventListener(EVENT, paint);
			window.addEventListener("storage", paint);
			return () => {
				window.removeEventListener(EVENT, paint);
				window.removeEventListener("storage", paint);
			};
		}
		function useAccent() {
			const [accent, setAccent] = react.useState(readAccent);
			react.useEffect(() => {
				const sync = () => setAccent(readAccent());
				window.addEventListener(EVENT, sync);
				window.addEventListener("storage", sync);
				return () => {
					window.removeEventListener(EVENT, sync);
					window.removeEventListener("storage", sync);
				};
			}, []);
			return [accent, writeAccent];
		}
		// lib/types/client/accent-sync.js
		/**
		* Keeps two records of the accent colour in step. The browser-side choice
		* (shared-accent.ts) is what every copylee plugin's page follows; the Host-side
		* one is what the pairing page and the phones are served. Either can change:
		* the shared one from any plugin's settings on this computer, the Host's from a
		* phone. Remembering the Host value last seen here tells the two cases apart.
		*/
		const SEEN = "copylee.dsh.accent.remote-control";
		function seen() {
			try {
				return localStorage.getItem(SEEN);
			} catch {
				return null;
			}
		}
		function remember(accent) {
			try {
				localStorage.setItem(SEEN, accent);
			} catch {}
		}
		/** Record a choice made on this computer, so the next sync does not mistake it for a change from a phone. */
		function chooseAccent(accent) {
			remember(accent);
			writeAccent(accent);
		}
		/**
		* @param host - the accent the Host currently holds.
		* @param push - called with the accent the Host should take when this computer's choice is the newer one.
		*/
		function syncAccent(host, push) {
			if (!isAccent(host)) return;
			const shared = storedAccent(), last = seen();
			if (shared === null || last !== null && last !== host) {
				remember(host);
				if (readAccent() !== host || shared === null) writeAccent(host);
			} else if (shared !== host) {
				remember(shared);
				push(shared);
			} else if (last !== host) remember(host);
		}
		// lib/types/client/nav-icon.js
		/**
		* Give the "远程控制" row in the DSH settings navigation a phone icon
		* instead of the shell's fallback gear.
		*
		* `settings.section` registrations only carry `id`, `order` and `label`; the
		* shell picks icons for built-in ids only. So the row is marked by its label
		* and CSS swaps the glyph (drawn as a currentColor mask so hover / active
		* colors still apply).
		*/
		const MARKER = "data-dsrc-settings-nav";
		const ICON_SVG = "%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect width='14' height='20' x='5' y='2' rx='2' ry='2'/%3E%3Cpath d='M12 18h.01'/%3E%3C/svg%3E";
		const navIconCss = `
/* Older shells render the SVG directly; newer shells wrap it in a decorative span. */
[${MARKER}] > svg:first-child,
[${MARKER}] > span[aria-hidden="true"]:first-child { display: none; }
[${MARKER}]::before {
  content: '';
  flex: none;
  width: 16px;
  height: 16px;
  background: currentColor;
  -webkit-mask: url("data:image/svg+xml,${ICON_SVG}") center / contain no-repeat;
  mask: url("data:image/svg+xml,${ICON_SVG}") center / contain no-repeat;
}
`;
		/** Keep the marker on the settings-nav button that carries one of `labels`; returns a disposer. */
		function registerNavIcon(...labels) {
			const style = document.createElement("style");
			style.setAttribute("data-dsrc", "nav-icon");
			style.textContent = navIconCss;
			document.head.appendChild(style);
			let disposed = false;
			let frame = 0;
			const sync = () => {
				frame = 0;
				if (disposed) return;
				const dialogs = document.querySelectorAll("[role=\"dialog\"]");
				if (dialogs.length === 0) return;
				for (const dialog of dialogs) for (const button of dialog.querySelectorAll("nav button")) {
					const mine = labels.includes(button.textContent?.trim() ?? "");
					if (mine && !button.hasAttribute(MARKER)) button.setAttribute(MARKER, "");
					else if (!mine && button.hasAttribute(MARKER)) button.removeAttribute(MARKER);
				}
			};
			sync();
			const observer = new MutationObserver(() => {
				if (frame === 0) frame = requestAnimationFrame(sync);
			});
			observer.observe(document.body, {
				childList: true,
				subtree: true
			});
			return () => {
				disposed = true;
				if (frame !== 0) cancelAnimationFrame(frame);
				observer.disconnect();
				style.remove();
				document.querySelectorAll(`[${MARKER}]`).forEach((element) => element.removeAttribute(MARKER));
			};
		}
		// lib/types/client/sidebar-action.js
		/**
		* DSH 0.2.1's footer action seat is above the account row; the account row has
		* no public trailing-action seat. Mount only our own portal container beside
		* its launcher and native indicators, without positioning over Host controls.
		* If the known row shape changes, retain the ordinary footer-slot fallback.
		*/
		function mountInlineSidebarAction(anchor, changed) {
			const actions = anchor.closest("[class*=\"footerActions\"]");
			const footer = actions?.parentElement;
			if (!actions || !footer) return () => {};
			let container = null;
			const sync = () => {
				const row = actions.nextElementSibling?.querySelector("[class*=\"triggerRow\"]");
				const valid = row && getComputedStyle(row).display === "flex" && row.querySelector("button");
				if (valid && container?.parentElement === row) return;
				if (!valid && !container) return;
				container?.remove();
				container = null;
				if (valid) {
					container = document.createElement("span");
					container.className = "dsrc-inline-action";
					row.insertBefore(container, row.children[1] ?? null);
				}
				changed(container);
			};
			const observer = new MutationObserver(sync);
			observer.observe(footer, {
				childList: true,
				subtree: true
			});
			sync();
			return () => {
				observer.disconnect();
				container?.remove();
			};
		}
		// lib/types/client/index.js
		const h = react.createElement;
		const ROUTE = "/api/dsh-remote-control/manage";
		/** DSH 0.3 client Connection RPC; captured by apply so exported command helpers can reach the Host without misusing the Desktop RPC carrier as a raw fetch. */
		let hostRpc;
		async function command(input) {
			if (hostRpc) {
				const result = await hostRpc.call("/dsh-remote-control", "manage", input);
				if (!result.ok) throw new Error(result.error?.message ?? "操作失败。");
				return result.value;
			}
			const response = await (globalThis.__DSH_TRANSPORT__?.fetch ?? fetch)(ROUTE, {
				method: "POST",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(input)
			});
			const data = await response.json();
			if (!response.ok) throw new Error(data.error ?? `连接失败（HTTP ${response.status}）`);
			return data;
		}
		/** The two ways a phone reaches the computer, in words that need no networking knowledge. */
		const WAYS = [{
			mode: "lan",
			name: "同一 Wi‑Fi",
			text: "手机和电脑连着同一个 Wi‑Fi 或路由器时使用。速度最快，数据不经过外部服务器。"
		}, {
			mode: "public",
			name: "任意网络",
			text: "手机用流量或别处的 Wi‑Fi 也能连。通过免费的公共通道转发，每次开启都会换一个新地址，需要重新扫码。"
		}];
		const wayName = (mode) => WAYS.find((way) => way.mode === mode)?.name ?? "";
		const phaseLabels = {
			off: "未开启",
			downloading: "正在下载连接组件",
			starting: "正在建立连接",
			verifying: "正在检查能否访问",
			ready: "已开启",
			error: "连接失败"
		};
		function icon() {
			return h("svg", {
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.6,
				"aria-hidden": true
			}, h("rect", {
				x: 7,
				y: 2,
				width: 10,
				height: 20,
				rx: 3
			}), h("path", { d: "M10 5h4M11 19h2" }));
		}
		const when = (time) => new Date(time).toLocaleString("zh-CN", {
			month: "numeric",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit"
		});
		/** One authorized device: where it paired, when it was used, a name the user can change. */
		function DeviceRow({ device, disabled, act }) {
			const [name, setName] = react.useState(null);
			const save = () => {
				const next = name?.trim();
				setName(null);
				if (next && next !== device.name) act("rename", {
					id: device.id,
					name: next
				});
			};
			return h("div", { className: "dsrc-device dsrc-row" }, h("div", { className: "dsrc-device-main" }, name === null ? h("div", { className: "dsrc-device-name" }, device.name, device.via ? h("span", { className: "dsrc-tag" }, wayName(device.via)) : null, device.online ? h("span", { className: "dsrc-tag dsrc-online" }, "在线") : null) : h("input", {
				className: "dsrc-rename",
				"aria-label": "设备名称",
				autoFocus: true,
				maxLength: 40,
				value: name,
				onChange: (event) => setName(event.target.value),
				onBlur: save,
				onKeyDown: (event) => {
					if (event.key === "Enter") save();
					if (event.key === "Escape") setName(null);
				}
			}), h("div", { className: "dsrc-muted" }, `配对于 ${when(device.createdAt)} · 最近使用 ${when(device.lastSeenAt)}`)), h("div", { className: "dsrc-actions" }, h("button", {
				type: "button",
				className: "dsrc-button dsrc-ghost",
				disabled,
				onClick: () => setName(device.name)
			}, "重命名"), h("button", {
				type: "button",
				className: "dsrc-button dsrc-danger",
				disabled,
				onClick: () => {
					act("revoke", { id: device.id });
				}
			}, "撤销授权")));
		}
		function RemoteControlPanel() {
			const [state, setState] = react.useState(null);
			const [readError, setReadError] = react.useState("");
			const [actionError, setActionError] = react.useState("");
			const [working, setWorking] = react.useState(false);
			const [proxy, setProxy] = react.useState("");
			const [notice, setNotice] = react.useState("");
			const [toast, setToast] = react.useState(""), toastTimer = react.useRef(void 0);
			const say = (text) => {
				setToast(text);
				clearTimeout(toastTimer.current);
				toastTimer.current = setTimeout(() => setToast(""), 2200);
			};
			react.useEffect(() => () => clearTimeout(toastTimer.current), []);
			const mounted = react.useRef(true), pending = react.useRef(false), revision = react.useRef(0);
			const refreshTimer = react.useRef(void 0);
			const refresh = react.useCallback(async () => {
				if (pending.current) return;
				pending.current = true;
				const ticket = revision.current;
				try {
					const data = await command({ action: "status" });
					if (mounted.current && ticket === revision.current) {
						setState(data);
						setReadError("");
					}
				} catch (failure) {
					if (mounted.current && ticket === revision.current) setReadError(failure instanceof Error ? failure.message : "状态读取失败。");
				} finally {
					pending.current = false;
				}
			}, []);
			react.useEffect(() => {
				mounted.current = true;
				refresh();
				const timer = setInterval(() => {
					refresh();
				}, 2e3);
				return () => {
					mounted.current = false;
					clearInterval(timer);
					clearTimeout(refreshTimer.current);
				};
			}, [refresh]);
			const act = async (action, fields = {}) => {
				revision.current += 1;
				setWorking(true);
				setNotice("");
				setActionError("");
				try {
					const data = await command({
						action,
						...fields
					});
					if (!mounted.current) return true;
					revision.current += 1;
					if (data.links) setState(data);
					else if (action === "switch") setNotice("已提交切换，当前访问即将断开。请使用新入口重新连接。");
					else if (action === "stop") {
						setState((previous) => previous ? {
							...previous,
							enabled: false,
							phase: "off",
							links: [],
							qr: void 0
						} : previous);
						setNotice("远程连接已关闭，设备授权保留。");
					} else {
						setNotice("操作已提交。");
						clearTimeout(refreshTimer.current);
						refreshTimer.current = setTimeout(() => {
							refresh();
						}, 200);
					}
					setActionError("");
					return true;
				} catch (failure) {
					if (mounted.current) setActionError(failure instanceof Error ? failure.message : "操作失败。");
					return false;
				} finally {
					if (mounted.current) setWorking(false);
				}
			};
			const copy = async (url) => {
				try {
					await navigator.clipboard.writeText(url);
					setNotice("");
					say("已复制配对链接");
				} catch {
					setNotice("浏览器不允许自动复制，请选中下面的链接手动复制。");
				}
			};
			const expired = !!state?.expiresAt && Date.now() >= state.expiresAt;
			const proxyMode = state?.proxyMode ?? "off";
			const renewing = react.useRef(false);
			react.useEffect(() => {
				if (!state?.enabled || !expired || state.busy || renewing.current || state.local && state.requests.length) return;
				renewing.current = true;
				const ticket = revision.current;
				command({ action: "refresh" }).then((data) => {
					if (mounted.current && ticket === revision.current) setState(data);
				}, () => {}).finally(() => {
					renewing.current = false;
				});
			}, [state, expired]);
			/** The way the user asked to change to while connected, awaiting their confirmation. */
			const [asking, setAsking] = react.useState(null);
			const shown = state?.enabled ? state.activeMode : state?.mode;
			const choose = (mode) => {
				if (!state?.enabled) {
					act("preferences", { mode });
					return;
				}
				setAsking(mode === state.activeMode ? null : mode);
			};
			const change = async (mode) => {
				setAsking(null);
				if (await act("preferences", { mode })) await act("switch");
			};
			const disabled = working || !!state?.busy;
			const [accent] = useAccent();
			react.useEffect(() => {
				syncAccent(state?.accent, (next) => {
					act("preferences", { accent: next });
				});
			}, [state?.accent]);
			const firstURL = state?.links[0]?.url;
			const button = (label, action, fields, extra = "") => h("button", {
				type: "button",
				className: `dsrc-button ${extra}`,
				disabled,
				onClick: () => {
					act(action, fields);
				}
			}, label);
			return h("div", {
				className: "dsrc",
				"data-dsh-plugin": "dsh-remote-control"
			}, h("header", { className: "dsrc-head" }, h("div", null, h("h2", null, "远程控制"), h("p", { className: "dsrc-sub" }, "扫码后在本机确认连接，继续会话与审批。")), h("span", {
				className: "dsrc-badge",
				"data-ready": state?.phase === "ready"
			}, h("span", { className: "dsrc-dot" }), phaseLabels[state?.phase ?? "off"] ?? "读取状态")), h("section", { className: "dsrc-surface" }, h("h3", null, "连接方式"), h("div", { className: "dsrc-note" }, "手机连接后使用的界面", h("div", {
				className: "dsrc-mode",
				role: "group",
				"aria-label": "手机界面"
			}, ...[["custom", "自定义界面"], ["native", "原生界面"]].map(([id, title]) => h("button", {
				key: id,
				type: "button",
				"aria-pressed": (state?.ui ?? "custom") === id,
				disabled,
				onClick: () => {
					act("preferences", { ui: id });
				}
			}, title))), h("p", null, "下次打开或刷新手机页面时生效，无需重新配对。自定义界面异常时，也可直接打开原生界面。"), state?.local ? null : h("a", { href: "/?ui=native" }, "打开原生界面")), h("p", { className: "dsrc-note" }, "当前按 DSH 0.3 接口适配。若部分功能提示服务缺失，请检查相关插件是否启用，或改用原生界面。"), h("div", {
				className: "dsrc-ways",
				role: "radiogroup",
				"aria-label": "连接方式"
			}, ...WAYS.map((way) => h("button", {
				key: way.mode,
				type: "button",
				role: "radio",
				className: "dsrc-way",
				"aria-checked": shown === way.mode,
				disabled,
				onClick: () => choose(way.mode)
			}, h("span", { className: "dsrc-way-mark" }), h("span", null, h("span", { className: "dsrc-way-name" }, way.name, state?.enabled && state.activeMode === way.mode ? h("span", { className: "dsrc-tag" }, "正在使用") : null), h("span", { className: "dsrc-way-text" }, way.text))))), asking ? h("div", {
				className: "dsrc-confirm",
				role: "alertdialog",
				"aria-label": "更换连接方式"
			}, h("p", null, `改用“${wayName(asking)}”？已经连上的手机会断开，需要重新扫码。`), h("div", { className: "dsrc-actions" }, h("button", {
				type: "button",
				className: "dsrc-button",
				disabled,
				onClick: () => setAsking(null)
			}, "保持不变"), h("button", {
				type: "button",
				className: "dsrc-button dsrc-primary",
				disabled,
				onClick: () => {
					change(asking);
				}
			}, "更换并重新连接"))) : null, shown === "lan" && state?.enabled ? h("p", { className: "dsrc-note" }, "连不上时，检查手机和电脑是否在同一个 Wi‑Fi，以及电脑防火墙是否拦截了这个程序。") : null, h("div", { className: "dsrc-actions" }, state?.enabled ? button("关闭远程连接", "stop") : button("开启远程连接", "start", {}, "dsrc-primary")), h("label", { className: "dsrc-toggle" }, h("input", {
				type: "checkbox",
				checked: state?.autoStart ?? false,
				disabled,
				onChange: (event) => {
					act("preferences", { autoStart: event.target.checked });
				}
			}), "随 DSH 启动，自动开启所选连接方式"), h("div", { className: "dsrc-note" }, "强调色　", h("span", {
				className: "dsrc-swatches",
				role: "radiogroup",
				"aria-label": "强调色"
			}, ...ACCENT_IDS.map((id) => h("button", {
				key: id,
				type: "button",
				className: "dsrc-swatch",
				role: "radio",
				"aria-checked": accent === id,
				"aria-label": ACCENTS[id].name,
				title: ACCENTS[id].name,
				style: { "--rc-swatch": ACCENTS[id].accent },
				onClick: () => {
					chooseAccent(id);
					act("preferences", { accent: id });
				}
			}))), "　电脑面板、配对页和手机界面共用"), shown !== "lan" ? h("div", { className: "dsrc-note" }, "线路　", h("span", {
				className: "dsrc-mode dsrc-routes",
				role: "group",
				"aria-label": "线路"
			}, ...[["cloudflare", "Cloudflare"], ["ssh", "localhost.run（备用）"]].map(([id, name]) => h("button", {
				key: id,
				type: "button",
				"aria-pressed": (state?.route ?? "cloudflare") === id,
				disabled,
				onClick: () => {
					act("preferences", { route: id });
				}
			}, name))), state?.activeRoute ? `　正在使用 ${state.activeRoute}` : "") : null, shown !== "lan" ? h("p", { className: "dsrc-note" }, state?.routeNote ?? "Cloudflare 开不起来时可以换 localhost.run：它用电脑自带的 ssh，不用下载任何东西，但速度慢得多，手机第一次打开可能要等几分钟，地址每隔几小时还会换一次。改线路在下次开启时生效。") : null, shown !== "lan" ? h("details", { className: "dsrc-proxy" }, h("summary", null, `电脑访问外网的代理 · ${proxyMode === "system" ? state?.systemProxy ? "自动检测到系统代理" : "自动检测（当前没有）" : proxyMode === "manual" ? "手动填写" : "不使用"}`), h("div", {
				className: "dsrc-mode dsrc-routes",
				role: "group",
				"aria-label": "代理方式",
				style: { margin: "10px 0 0" }
			}, ...[
				["off", "不使用"],
				["system", "自动检测系统代理"],
				["manual", "手动填写"]
			].map(([id, name]) => h("button", {
				key: id,
				type: "button",
				"aria-pressed": proxyMode === id,
				disabled,
				onClick: () => {
					act("preferences", { proxyMode: id });
				}
			}, name))), proxyMode === "system" ? h("p", { className: "dsrc-note" }, state?.systemProxy ? `检测到 ${state.systemProxy.url}（${state.systemProxy.source}），开启时会用它。` : "没有检测到系统代理，开启时直接连接。开了代理软件却没检测到的话，请在代理软件里打开“系统代理”，或改用手动填写。") : null, proxyMode === "manual" ? h("div", { className: "dsrc-input" }, h("input", {
				"aria-label": "电脑端代理地址",
				placeholder: state?.manualProxy || "http://127.0.0.1:7890",
				value: proxy,
				onChange: (event) => setProxy(event.target.value)
			}), button("保存", "preferences", { proxy: proxy || state?.manualProxy || "" })) : null, h("p", { className: "dsrc-note" }, "默认不使用代理。只有直接连不上 Cloudflare 时才需要打开；走代理反而连不上的话（代理出口被 Cloudflare 拒绝），请改回“不使用”。手机不需要代理。改动在下次开启时生效。")) : null), h("section", { className: "dsrc-surface" }, h("div", { className: "dsrc-row" }, h("h3", null, "扫码配对"), h("span", { className: "dsrc-muted" }, expired ? "正在更新二维码" : firstURL ? "只用于添加新设备 · 自动更新" : "等待连接就绪")), h("div", { className: "dsrc-pair" }, state?.qr && !expired ? h("button", {
				type: "button",
				className: "dsrc-code dsrc-code-button",
				title: "点击换一个新的二维码",
				"aria-label": "配对二维码，点击刷新",
				disabled,
				onClick: () => {
					act("refresh");
				}
			}, h("img", {
				src: state.qr,
				alt: "远程控制配对二维码"
			}), h("span", { className: "dsrc-code-hint" }, "点击刷新")) : h("div", { className: "dsrc-code" }, h("div", { className: "dsrc-placeholder" }, expired ? "正在更新二维码…" : "连接就绪后\n二维码会显示在这里")), h("div", { className: "dsrc-steps" }, ...[
				"开启连接并用手机扫码",
				"在本机面板确认配对请求",
				"进入远程界面，继续会话和审批"
			].map((step, i) => h("div", {
				className: "dsrc-step",
				key: step
			}, h("span", { className: "dsrc-number" }, String(i + 1).padStart(2, "0")), h("span", null, step))), h("p", { className: "dsrc-muted" }, "配对后的设备与本机同权，可以管理设置、凭据和插件。二维码只在添加新设备时用一次，已连上的手机不受它影响。"))), firstURL && !expired ? h("button", {
				type: "button",
				className: "dsrc-link dsrc-link-button",
				title: "点击复制配对链接",
				onClick: () => {
					copy(firstURL);
				}
			}, h("span", null, firstURL), h("span", { className: "dsrc-link-hint" }, "点击复制")) : null, state?.links && state.links.length > 1 ? h("p", { className: "dsrc-note" }, "其他网卡地址：", ...state.links.slice(1).map((link) => h("span", { key: link.base }, " ", h("button", {
				type: "button",
				className: "dsrc-button",
				onClick: () => {
					if (link.url) copy(link.url);
				}
			}, link.base)))) : null), state?.local && state.requests.length ? h("section", { className: "dsrc-surface" }, h("h3", null, "等待你确认"), ...state.requests.map((request) => h("div", {
				className: "dsrc-device dsrc-row",
				key: request.id
			}, h("div", null, h("div", { className: "dsrc-device-name" }, request.name), h("div", { className: "dsrc-muted" }, "允许后授予与本机相同的权限")), h("div", { className: "dsrc-actions" }, button("拒绝", "reject", { id: request.id }), button("允许连接", "approve", { id: request.id }, "dsrc-primary"))))) : null, h("section", { className: "dsrc-surface" }, h("div", { className: "dsrc-row" }, h("h3", null, "已授权设备"), state?.devices.length ? button("撤销全部", "revokeAll", {}, "dsrc-danger") : null), state?.devices.length ? state.devices.map((device) => h(DeviceRow, {
				key: device.id,
				device,
				disabled,
				act
			})) : h("p", { className: "dsrc-empty" }, "还没有配对设备。扫码并确认后，设备会出现在这里。"), h("p", { className: "dsrc-note" }, "同一台手机用两种方式各连过一次，会有两条记录。“同一 Wi‑Fi”的授权 30 天不用后过期；“任意网络”的地址每次开启都会变，关闭连接后对应的记录自动清除。")), actionError || readError || state?.error ? h("div", {
				className: "dsrc-error",
				role: "alert"
			}, actionError || readError || state?.error) : null, state?.warning ? h("p", {
				className: "dsrc-note",
				role: "status"
			}, state.warning) : null, notice ? h("p", {
				className: "dsrc-note",
				role: "status"
			}, notice) : null, toast ? h("div", {
				className: "dsrc-toast",
				role: "status",
				"aria-live": "polite"
			}, h("svg", {
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 2.4,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": true
			}, h("path", { d: "m5 12 5 5 9-10" })), toast) : null);
		}
		/** Pairing requests pop up on the computer as they arrive, so they are not missed while the panel is closed. */
		function PairingPrompt({ waiting, onDone }) {
			const dialog = react.useRef(null);
			const [working, setWorking] = react.useState(false), [error, setError] = react.useState("");
			const request = waiting.requests[0];
			react.useEffect(() => {
				setError("");
				const element = dialog.current;
				if (!element) return;
				if (request && !element.open) element.showModal();
				if (!request && element.open) element.close();
			}, [request?.id]);
			const answer = async (action) => {
				if (!request) return;
				setWorking(true);
				setError("");
				try {
					await command({
						action,
						id: request.id
					});
				} catch (failure) {
					setError(failure instanceof Error ? failure.message : "操作失败。");
				} finally {
					setWorking(false);
					onDone();
				}
			};
			return h("dialog", {
				className: "dsrc-dialog dsrc-prompt",
				ref: dialog,
				onCancel: (event) => event.preventDefault()
			}, request ? h("div", { className: "dsrc" }, h("h2", null, "新的配对请求"), h("p", { className: "dsrc-prompt-device" }, request.name), h("p", { className: "dsrc-note" }, "这台设备扫描了远程控制二维码。允许后，它与本机拥有相同的权限，可以管理设置、凭据和插件。不是你本人操作请拒绝。"), waiting.requests.length > 1 ? h("p", { className: "dsrc-note" }, `还有 ${waiting.requests.length - 1} 个请求在等待。`) : null, error ? h("div", {
				className: "dsrc-error",
				role: "alert"
			}, error) : null, h("div", { className: "dsrc-actions dsrc-prompt-actions" }, h("button", {
				type: "button",
				className: "dsrc-button",
				disabled: working,
				onClick: () => {
					answer("reject");
				}
			}, "拒绝"), h("button", {
				type: "button",
				className: "dsrc-button dsrc-primary",
				disabled: working,
				autoFocus: true,
				onClick: () => {
					answer("approve");
				}
			}, "允许连接"))) : null);
		}
		function SidebarEntry({ wide }) {
			const quickReturn = typeof window !== "undefined" && window.__DSH_RC_REMOTE_NATIVE__ === true;
			const anchor = react.useRef(null);
			const [inlineTarget, setInlineTarget] = react.useState(null);
			react.useLayoutEffect(() => {
				setInlineTarget(null);
				if (wide && anchor.current) return mountInlineSidebarAction(anchor.current, setInlineTarget);
			}, [wide]);
			const [open, setOpen] = react.useState(false), dialog = react.useRef(null);
			const [waiting, setWaiting] = react.useState({
				enabled: false,
				requests: []
			});
			const alive = react.useRef(true), checking = react.useRef(false), sequence = react.useRef(0);
			react.useEffect(() => {
				if (open) dialog.current?.showModal();
				else dialog.current?.close();
			}, [open]);
			const check = react.useCallback(async () => {
				if (checking.current) return;
				checking.current = true;
				const ticket = ++sequence.current;
				try {
					const next = await command({ action: "requests" });
					if (!alive.current || ticket !== sequence.current) return;
					setWaiting(next);
					syncAccent(next.accent, (accent) => {
						if (alive.current) command({
							action: "preferences",
							accent
						}).catch(() => {});
					});
				} catch {} finally {
					checking.current = false;
				}
			}, []);
			react.useEffect(() => {
				if (quickReturn) return;
				alive.current = true;
				check();
				const timer = setInterval(() => {
					check();
				}, 2500);
				return () => {
					alive.current = false;
					sequence.current += 1;
					checking.current = false;
					clearInterval(timer);
				};
			}, [check, quickReturn]);
			const pending = waiting.requests.length > 0;
			const button = h("button", {
				type: "button",
				className: "dsrc-entry",
				title: quickReturn ? "切换到自定义界面" : pending ? "远程控制 · 有配对请求" : "远程控制",
				"aria-label": quickReturn ? "切换到自定义界面" : "远程控制",
				"data-return-custom": quickReturn ? "true" : void 0,
				onClick: () => {
					if (quickReturn) {
						window.location.href = "/?ui=custom";
						return;
					}
					setOpen(true);
				}
			}, icon(), pending && !quickReturn ? h("span", { className: "dsrc-entry-dot" }) : null);
			return h(react.Fragment, null, h("span", {
				className: "dsrc-entry-anchor",
				ref: anchor
			}, inlineTarget ? (0, react_dom.createPortal)(button, inlineTarget) : button), h("dialog", {
				className: "dsrc-dialog",
				ref: dialog,
				onCancel: () => setOpen(false),
				onClick: (event) => {
					if (event.target === event.currentTarget) {
						const r = event.currentTarget.getBoundingClientRect();
						if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) setOpen(false);
					}
				}
			}, h("button", {
				type: "button",
				className: "dsrc-close",
				"aria-label": "关闭远程控制面板",
				onClick: () => setOpen(false)
			}, "×"), open ? h(RemoteControlPanel) : null), h(PairingPrompt, {
				waiting,
				onDone: () => {
					check();
				}
			}));
		}
		const inject = ["slots", "connection"];
		function apply(ctx) {
			hostRpc = ctx.connection?.rpc;
			const nativePhone = typeof window !== "undefined" && window.__DSH_RC_REMOTE_NATIVE__ === true;
			ctx.effect(() => installAccent(), "remote-control accent colour");
			ctx.effect(() => {
				const style = document.createElement("style");
				style.dataset.dshRemoteControl = "true";
				style.textContent = CSS;
				document.head.append(style);
				return () => style.remove();
			}, "remote-control styles");
			if (!nativePhone) {
				ctx.effect(() => registerNavIcon("远程控制"), "remote-control: settings nav icon");
				ctx.slots.inject("settings.section", () => ctx.slots.register({
					name: "settings.section",
					id: "copylee-remote-control",
					order: 65,
					label: () => "远程控制"
				}, () => h(RemoteControlPanel)));
			}
			ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
				name: "sidebar.footer.action",
				id: "copylee-remote-control",
				order: 65
			}, (props) => h(SidebarEntry, { wide: props?.wide })));
		}
		exports.RemoteControlPanel = RemoteControlPanel;
		exports.apply = apply;
		exports.command = command;
		exports.inject = inject;
		return module.exports;
	}
});
