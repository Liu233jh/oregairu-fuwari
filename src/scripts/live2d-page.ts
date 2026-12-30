import { mobileStageFit } from "./live2d-stage-fit";
/**
 * One active renderer for either the clubroom or a legacy character page.
 * The current DOM root owns all listeners/timers; loading never commits stale intent.
 */
import {
	ACTION_GROUPS, ACTION_NAMES, EFFECT_HOLD, EFFECT_PARAMS, EXPRESSIONS,
	LIVE2D_CHARACTERS, MOUTH_PARAM, PARAM_OVERRIDES, POSE_GROUPS,
	RUNTIME_SCRIPTS, TRANSITIONS, type Live2DCharacter, type Live2DCharacterKey,
} from "./live2d-model-info";
import { LatestIntent } from "./live2d-lifecycle";

const FORCE = 3;
const POSE_ACTION_TO_POSE = new Map<number, number>(ACTION_GROUPS.pose.map((id, i) => [id, i]));
const EFFECTS = new Set<number>(ACTION_GROUPS.effect);
const TIMEOUT = 120_000;
const safe = (fn: () => void) => { try { fn(); } catch (_) {} };
const keys = Object.keys(LIVE2D_CHARACTERS) as Live2DCharacterKey[];
const validKey = (key?: string | null): key is Live2DCharacterKey => keys.includes(key as Live2DCharacterKey);

type Selection = { key: Live2DCharacterKey; outfit: string };
/** Cache only script promises, never treat an unfinished script tag as loaded. */
const scriptPromises = new Map<string, Promise<void>>();
function loadScript(src: string): Promise<void> {
	const old = scriptPromises.get(src);
	if (old) return old;
	const promise = new Promise<void>((resolve, reject) => {
		const script = document.createElement("script");
		script.src = src;
		const timer = window.setTimeout(() => fail(), 30_000);
		const fail = () => {
			window.clearTimeout(timer);
			script.remove();
			reject(new Error("无法加载 Live2D 运行时"));
		};
		script.onload = () => { window.clearTimeout(timer); resolve(); };
		script.onerror = fail;
		document.head.appendChild(script);
	});
	scriptPromises.set(src, promise);
	void promise.catch(() => { if (scriptPromises.get(src) === promise) scriptPromises.delete(src); });
	return promise;
}
// The selected model's bytes and the runtime can travel concurrently. Only warm the
// current outfit, and keep the HTTP browser cache as the owner of the binary data.
const modelWarming=new Map<string,Promise<void>>();
function warmModel(modelUrl:string) {
 const connection=(navigator as Navigator & {connection?:{saveData?:boolean;effectiveType?:string}}).connection;
 if(connection?.saveData||/(^|-)2g$/.test(connection?.effectiveType||""))return Promise.resolve();
 const old=modelWarming.get(modelUrl);if(old)return old;
 const warm=(async()=>{
  const response=await fetch(modelUrl);
  if(!response.ok)throw Error("model manifest unavailable");
  const data=await response.json();
  const dir=new URL(modelUrl,location.href);
  const files=[data?.FileReferences?.Moc,...(data?.FileReferences?.Textures||[])].filter(Boolean);
  await Promise.all(files.map(async(file:string)=>{
   const r=await fetch(new URL(file,dir).href);if(!r.ok)throw Error("model resource unavailable");await r.arrayBuffer();
  }));
 })().catch(()=>{modelWarming.delete(modelUrl)});
 modelWarming.set(modelUrl,warm);
 return warm;
}
let runtimePromise: Promise<void> | null = null;
function ensureRuntime() {
	const w = window as any;
	if (w.PIXI?.live2d?.Live2DModel) return Promise.resolve();
	if (!runtimePromise) {
		const promise = (async () => {
			if(!document.querySelector("link[data-l2d-bridge]")){const link=document.createElement("link");link.rel="preload";link.as="script";link.href=RUNTIME_SCRIPTS[2];link.dataset.l2dBridge="1";document.head.appendChild(link)}
			await Promise.all([w.PIXI ? Promise.resolve() : loadScript(RUNTIME_SCRIPTS[0]), w.Live2DCubismCore ? Promise.resolve() : loadScript(RUNTIME_SCRIPTS[1])]);
			await loadScript(RUNTIME_SCRIPTS[2]);
			if (!w.PIXI?.live2d?.Live2DModel) {
				scriptPromises.delete(RUNTIME_SCRIPTS[2]);
				throw new Error("Live2D 运行时未就绪");
			}
		})();
		runtimePromise = promise;
		void promise.catch(() => { if (runtimePromise === promise) runtimePromise = null; });
	}
	return runtimePromise;
}

class StageSession {
	root: HTMLElement;
	stage: HTMLElement;
	canvas: HTMLCanvasElement;
	events = new AbortController();
	renderEvents: AbortController | null = null;
	intents = new LatestIntent<Selection>();
	desired: Selection;
	committed: Selection | null = null;
	app: any = null;
	model: any = null;
	active = true;
	running = false;
	visible = true;
	selectable: boolean;
	failed = false;
	follow = true;
	speaking = false;
	pose = 0;
	effect: number | null = null;
	actionSeq = 0;
	expressionIndex = 0;
	expressionJob: { target: any; next: number | null } | null = null;
	lip: (() => void) | null = null;
	eye: (() => void) | null = null;
	hold: (() => void) | null = null;
	finish: (() => void) | null = null;
	finishEffect: (() => void) | null = null;
	observer: ResizeObserver | null = null;
	intersection: IntersectionObserver | null = null;
	arrivalObserver: IntersectionObserver | null = null;
	loadingNoticeTimer: number | null = null;
	outfitNoticeTimer: number | null = null;
	resizeFrame = 0;
	timers = new Set<number>();
	// Reject pending timeouts; the original from() still has a disposal continuation attached.
	cancelLoad: (() => void) | null = null;

	constructor(root: HTMLElement, stage: HTMLElement, canvas: HTMLCanvasElement) {
		this.root = root; this.stage = stage; this.canvas = canvas;
		this.selectable = root.dataset.selectable === "true";
		const requested = this.selectable ? new URLSearchParams(location.search).get("character") : null;
		const fallback = stage.dataset.character;
		const key = validKey(requested) ? requested : validKey(fallback) ? fallback : "yukino";
		this.desired = { key, outfit: LIVE2D_CHARACTERS[key].outfits[0].key };
		this.bind();
		this.applyIdentity(this.desired);
		if (this.selectable) {
			this.updateControls();
			// Start only when the club stage is within reach. Explicit role selection still
			// starts immediately, even before the observer fires; no second start is possible.
			if ("IntersectionObserver" in window) {
				this.arrivalObserver = new IntersectionObserver(([entry]) => {
					if (entry?.isIntersecting && this.ok() && this.arrivalObserver) this.request(this.desired);
				}, {rootMargin:"180px 0px", threshold:0});
				this.arrivalObserver.observe(this.stage);
			} else this.request(this.desired);
		} else {
			this.request(this.desired);
		}
	}

	q<T extends HTMLElement = HTMLElement>(id: string) { return this.root.querySelector<T>("#" + id); }
	ok() { return this.active && this.root.isConnected && this.canvas.isConnected; }
	current(id: number) { return this.ok() && this.intents.isCurrent(id); }
	get character() { return LIVE2D_CHARACTERS[(this.committed ?? this.desired).key]; }
	announce(value: string) {
		const el = this.q("l2d-status"); if (el) el.textContent = value;
	}
	setText(id: string, value: string) { const el = this.q(id); if (el) el.textContent = value; }
	progress(n: number) {
		const bar = this.q("l2d-bar");
		if (bar) bar.style.width = n + "%";
	}
	setBusy(busy: boolean) {
		this.root.dataset.busy = String(busy);
		this.stage.setAttribute("aria-busy", String(busy));
		this.updateControls();
	}
	mark(row: string, predicate: (el: HTMLButtonElement) => boolean) {
		this.q(row)?.querySelectorAll<HTMLButtonElement>("button").forEach(btn => {
			const active = predicate(btn);
			btn.classList.toggle("active", active);
			btn.setAttribute("aria-pressed", String(active));
		});
	}
	updateControls() {
		const field = this.q<HTMLFieldSetElement>("l2d-controls");
		if (field) field.disabled = !this.model || this.root.dataset.busy === "true";
		const selection = this.committed ?? this.desired;
		const ch = LIVE2D_CHARACTERS[selection.key];
		this.mark("outfit-row", b => b.dataset.outfit === selection.outfit);
		this.mark("pose-row", b => Number(b.dataset.actionidx) === ACTION_GROUPS.pose[this.pose]);
		this.mark("effect-row", b => Number(b.dataset.actionidx) === this.effect);
		this.q("transition-row")?.querySelectorAll<HTMLButtonElement>("button").forEach(b => {
			const t = TRANSITIONS[Number(b.dataset.actionidx)];
			const ok = !t || t.from === this.pose;
			b.disabled = !ok;
			b.title = ok ? "" : "请先切换到对应起始姿态";
		});
		this.q("character-tabs")?.querySelectorAll<HTMLButtonElement>("button").forEach(btn => {
			const active = btn.dataset.character === selection.key;
			btn.setAttribute("aria-pressed", String(active));
			btn.dataset.pending = String(this.root.dataset.busy === "true" && btn.dataset.character === this.desired.key);
		});
		this.q("expr-row")?.querySelectorAll<HTMLButtonElement>("button").forEach(b => {
			b.title = ch.key + "_em" + b.dataset.expr;
		});
	}
	applyIdentity(selection: Selection) {
		const ch = LIVE2D_CHARACTERS[selection.key], t = ch.theme;
		this.stage.dataset.character = ch.key;
		const vars: Record<string, string> = {
			"--c-char": t.accent, "--c-char-dark": t.accentDark, "--c-char-soft": t.accentSoft,
			"--stage-from": t.stageFrom, "--stage-mid": t.stageMid, "--stage-to": t.stageTo,
			"--stage-dark-from": t.stageDarkFrom, "--stage-dark-to": t.stageDarkTo,
		};
		for (const [k, v] of Object.entries(vars)) this.root.style.setProperty(k, v);
		this.setText("l2d-name", ch.name);
		this.setText("l2d-role", ch.key === "yukino" ? "奉仕部部长" : ch.key === "yui" ? "奉仕部成员" : "学生会长");
		this.setText("l2d-stage-index", "0" + (keys.indexOf(ch.key) + 1) + " / 03");
		const portraits = this.q("l2d-poster");
		portraits?.querySelectorAll<HTMLElement>("[data-portrait]").forEach(p => { p.hidden = p.dataset.portrait !== ch.key; });
		const archive = this.q<HTMLAnchorElement>("l2d-archive-link");
		if (archive && archive.dataset[ch.key]) archive.href = archive.dataset[ch.key]!;
		const quote = this.q<HTMLAnchorElement>("l2d-quotes-link");
		if (quote && quote.dataset.base) quote.href = quote.dataset.base + "?char=" + ch.key;
		if (this.selectable) {
			const url = new URL(location.href);
			if (url.searchParams.get("character") !== ch.key && (url.searchParams.has("character") || this.committed)) {
				url.searchParams.set("character", ch.key);
				safe(() => history.replaceState(history.state, "", url));
			}
		}
		this.updateControls();
	}

	isOutfitSwitch(selection: Selection) {
		return !!this.model && this.committed?.key === selection.key && this.committed.outfit !== selection.outfit;
	}
	outfitLabel(selection = this.committed ?? this.desired) {
		return LIVE2D_CHARACTERS[selection.key].outfits.find(o => o.key === selection.outfit)?.label ?? "服装";
	}
	clearOutfitNotice() {
		if (this.outfitNoticeTimer !== null) { this.clearTimer(this.outfitNoticeTimer); this.outfitNoticeTimer = null; }
	}
	outfitNotice(state: "current" | "loading" | "complete" | "error", message: string) {
		this.clearOutfitNotice();
		const el = this.q("l2d-outfit-notice");
		if (el) { el.dataset.state = state; el.textContent = message; }
		if (state === "complete") this.outfitNoticeTimer = this.timer(() => {
			this.clearOutfitNotice();
			if (this.ok()) this.outfitNotice("current", "当前 · " + this.outfitLabel());
		}, 1800);
	}
	clearLoadingNotice() {
		if (this.loadingNoticeTimer !== null) {
			this.clearTimer(this.loadingNoticeTimer);
			this.loadingNoticeTimer = null;
		}
	}
	showPoster(title: string, hint: string, buttonText: string) {
		this.stage.dataset.poster = "true";
		this.canvas.classList.add("l2d-canvas-hidden");
		const loading = this.q("l2d-loading");
		if (loading) loading.hidden = false;
		const action = this.q<HTMLButtonElement>("l2d-activate");
		if (action) { action.hidden = false; action.textContent = buttonText; }
		this.setText("l2d-loading-title", title);
		this.setText("l2d-hint", hint);
		this.progress(0);
		this.announce(title);
	}
	showLoading(selection: Selection) {
		this.clearLoadingNotice();
		this.stage.dataset.poster = String(!this.model);
		this.stage.dataset.error = "false";
		const loading = this.q("l2d-loading"); if (loading) loading.hidden = this.selectable;
		const action = this.q("l2d-activate"); if (action) action.hidden = true;
		const ch = LIVE2D_CHARACTERS[selection.key];
		this.setText("l2d-loading-title", "正在邀请" + ch.shortName + "入场…");
		this.setText("l2d-hint", "连接舞台与角色素材");
		this.progress(12);
		if (this.isOutfitSwitch(selection)) {
			if (loading) loading.hidden = true;
			const label = this.outfitLabel(selection);
			this.outfitNotice("loading", "正在换装 · " + label);
			this.announce("正在换装 · " + label + "，当前角色仍可见");
			return;
		}
		this.outfitNotice("current", "当前 · " + this.outfitLabel());
		if (!this.selectable) this.announce("正在加载 · " + ch.name);
		else this.loadingNoticeTimer = this.timer(() => {
			this.loadingNoticeTimer = null;
			if (!this.ok() || this.root.dataset.busy !== "true" || this.failed) return;
			// Keep the active model unobstructed while switching. The status below the stage
			// announces a slow switch; the lightweight stage notice only accompanies the poster.
			if (loading && !this.model) loading.hidden = false;
			this.announce("正在加载 · " + ch.name);
		}, 400);
	}
	showFailure() {
		this.clearLoadingNotice();
		this.failed = true;
		this.stage.dataset.error = "true";
		const outfitFailure = this.isOutfitSwitch(this.desired);
		if (outfitFailure) this.outfitNotice("error", "换装失败 · 保留" + this.outfitLabel());
		if (!this.model) {
			this.applyIdentity(this.desired);
			this.showPoster("互动暂时不可用", "当前浏览器或网络无法加载模型。仍可查看角色资料，稍后重试。", "重试互动");
		} else {
			const loading = this.q("l2d-loading"); if (loading) loading.hidden = false;
			const action = this.q<HTMLButtonElement>("l2d-activate");
			if (action) { action.hidden = false; action.textContent = "重试切换"; }
			this.setText("l2d-loading-title", outfitFailure ? "换装失败 · 保留当前服装" : "切换失败 · 保留当前角色");
			this.setText("l2d-hint", "网络或模型加载异常，可再次尝试。");
			this.progress(0);
			this.announce(outfitFailure ? "换装未完成，已保留当前服装。" : "加载未完成，当前角色保持不变。");
		}
	}
	timer(fn: () => void, ms: number, interval = false) {
		const id = interval ? window.setInterval(fn, ms) : window.setTimeout(fn, ms);
		this.timers.add(id);
		return id;
	}
	clearTimer(id: number) { window.clearInterval(id); window.clearTimeout(id); this.timers.delete(id); }

	request(selection: Selection) {
		if (!this.ok() || !validKey(selection.key) || !LIVE2D_CHARACTERS[selection.key].models[selection.outfit]) return;
		if (this.model && this.committed?.key === selection.key && this.committed.outfit === selection.outfit && !this.running) return;
		if (this.running && this.desired.key === selection.key && this.desired.outfit === selection.outfit && !this.failed) return;
		this.arrivalObserver?.disconnect();
		this.arrivalObserver = null;
		this.desired = selection;
		this.failed = false;
		this.intents.request(selection);
		if (!this.model) this.applyIdentity(selection);
		this.setBusy(true);
		this.showLoading(selection);
		void this.runQueue();
	}

	async runQueue() {
		if (this.running) return;
		this.running = true;
		try {
			while (this.ok()) {
				const intent = this.intents.take();
				if (!intent) break;
				const { id, value } = intent;
				if (this.model && this.committed?.key === value.key && this.committed.outfit === value.outfit) {
					if (this.current(id)) this.finishLoad();
					continue;
				}
				try { await this.load(id, value); }
				catch (err) {
					if (this.current(id)) { console.warn("[Live2D]", err); this.showFailure(); }
				}
			}
		} finally {
			this.running = false;
			if (this.ok()) {
				if (this.intents.hasPending) void this.runQueue();
				else this.setBusy(false);
			}
		}
	}

	async prepareRenderer() {
		if (this.app) return;
		await ensureRuntime();
		if (!this.ok()) throw new Error("页面已离开");
		const PIXI = (window as any).PIXI;
		if (PIXI.utils?.isWebGLSupported && !PIXI.utils.isWebGLSupported()) throw new Error("WebGL 不可用");
		const a = new PIXI.Application({
			view: this.canvas, backgroundAlpha: 0, autoDensity: true, autoStart: false,
			antialias: true, powerPreference: "low-power",
			resolution: Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 2),
			width: Math.max(1, this.stage.clientWidth), height: Math.max(1, this.stage.clientHeight),
		});
		this.app = a;
		a.ticker.maxFPS = 60;
		// One owned ticker; Live2DModel.from receives autoUpdate:false (no shared ticker).
		a.ticker.add(() => { if (this.app === a && this.model) this.model.update(a.ticker.deltaMS); }, undefined, PIXI.UPDATE_PRIORITY.HIGH);
		this.renderEvents = new AbortController();
		this.canvas.addEventListener("webglcontextlost", e => {
			e.preventDefault();
			if (!this.ok()) return;
			this.intents.invalidate();
			this.cancelLoad?.();
			this.disposeRenderer();
			const replacement = this.canvas.cloneNode(false) as HTMLCanvasElement;
			this.canvas.replaceWith(replacement);
			this.canvas = replacement;
			this.committed = null;
			this.setBusy(false);
			this.showFailure();
		}, { signal: this.renderEvents.signal });
		this.syncTicker();
	}
	async load(id: number, selection: Selection) {
		const ch = LIVE2D_CHARACTERS[selection.key];
		// Runtime and model assets start together; warm is opportunistic and the actual loader stays authoritative.
		void warmModel(ch.models[selection.outfit]);
		await this.prepareRenderer();
		if (!this.current(id)) return;
		const PIXI = (window as any).PIXI, a = this.app;
		const stillCurrent = () => this.current(id) && this.app === a;
		const start = Date.now();
		const ticker = this.timer(() => { if (stillCurrent()) this.setText("l2d-hint", "仍在加载 · " + Math.round((Date.now()-start)/1000) + " 秒"); }, 4000, true);
		this.progress(45);
		let obsolete = false, next: any = null;
		const loaded = Promise.resolve().then(() => PIXI.live2d.Live2DModel.from(ch.models[selection.outfit], { autoInteract: false, autoUpdate: false, motionPreload:"NONE" })).then(result => {
			if (obsolete || !stillCurrent()) {
				this.disposeModel(result);
				throw new Error("模型请求已过期");
			}
			return result;
		});
		let deadline = 0;
		const timeout = new Promise<never>((_, reject) => {
			this.cancelLoad = () => { obsolete = true; reject(new Error("模型加载已取消")); };
			deadline = this.timer(() => { obsolete = true; reject(new Error("模型加载超时")); }, TIMEOUT);
		});
		try {
			next = await Promise.race([loaded, timeout]);
			if (!stillCurrent()) return;
			this.progress(85);
			Object.assign(next.internalModel, PARAM_OVERRIDES);
			const outfitChanged = this.isOutfitSwitch(selection);
			const pose = this.committed?.key === selection.key ? this.pose : 0;
			const group = POSE_GROUPS[pose] ?? "Pose1";
			if (next.internalModel.motionManager?.groups) next.internalModel.motionManager.groups.idle = group;
			// Initial expression/idle are loaded before commit, but bounded by the same deadline.
			await Promise.race([Promise.resolve(next.expression(0)), timeout]);
			if (!stillCurrent()) return;
			await Promise.race([Promise.resolve(next.motion(group, 0, FORCE)), timeout]);
			if (!stillCurrent()) return;
			this.fit(next);

			// Stop all handlers on the OLD model before replacing the global pointer.
			this.actionSeq++;
			this.detachModelHandlers();
			const old = this.model;
			if (old) {
				safe(() => a.stage.removeChild(old));
				this.disposeModel(old);
			}
			a.stage.addChild(next);
			this.model = next; next = null;
			this.committed = selection;
			this.pose = pose; this.effect = null; this.expressionIndex = 0;
			this.applyIdentity(selection);
			this.mark("expr-row", btn => Number(btn.dataset.expr) === 0);
			if (this.speaking) this.startLip();
			this.syncTicker();
			this.finishLoad(outfitChanged);
			// Do not block the first frame on optional effect animations.
			void this.patchEffectMotions(this.model);
			(window as any).__live2d = this.model;
			(window as any).__yukino2d = this.model;
		} finally {
			obsolete = true;
			this.clearTimer(deadline);
			this.clearTimer(ticker);
			this.cancelLoad = null;
			if (next) this.disposeModel(next);
		}
	}
	finishLoad(outfitChanged = false) {
		this.clearLoadingNotice();
		this.stage.dataset.poster = "false";
		this.stage.dataset.error = "false";
		const loading = this.q("l2d-loading"); if (loading) loading.hidden = true;
		this.progress(100);
		// Browser paints a single active sprite. Fade the canvas itself, not a second renderer/model.
		this.canvas.classList.remove("l2d-canvas-hidden");
		this.canvas.classList.remove("l2d-arrive");
		if (!outfitChanged && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
			// Force animation restart without allocating another GPU layer.
			void this.canvas.offsetWidth;
			this.canvas.classList.add("l2d-arrive");
		}
		this.updateControls();
		if (outfitChanged) {
			this.outfitNotice("complete", "已换装 · " + this.outfitLabel());
			this.announce("换装完成 · " + this.outfitLabel());
		} else {
			this.outfitNotice("current", "当前 · " + this.outfitLabel());
			this.announce("当前姿态 · " + ACTION_NAMES[ACTION_GROUPS.pose[this.pose]]);
		}
	}
	/** Keep texture cache for fast revisit. The bundler uses Texture.fromURL (shared resources);
	 * destroying shared textures may invalidate a late concurrent request. Pixi renderer GC reclaims idle GPU texture storage. */
	disposeModel(target: any) { if (target) safe(() => target.destroy({ children: true, texture: false, baseTexture: false })); }
	fit(target = this.model) {
		if (!target || !this.app) return;
		const w = this.stage.clientWidth, h = this.stage.clientHeight;
		if (!w || !h) return;
		const mw = target.internalModel.width, mh = target.internalModel.height;
		if (!mw || !mh) return;
		if (this.selectable || matchMedia("(max-width:900px)").matches) {
            const fitted = mobileStageFit(w,h,mw,mh);
            if (fitted) {
                target.scale.set(fitted.scale); target.anchor.set(.5,.5);
                target.x=fitted.x; target.y=fitted.y;
                return;
            }
        }
        const refH = this.selectable ? Math.max(h, Math.min(640, w * 1.16)) : Math.max(h, 640);
		const scale = Math.min(w/mw, refH/mh) * .95;
		target.scale.set(scale); target.anchor.set(.5, .5);
		target.x = w / 2;
		target.y = h / 2 + Math.max(0, mh * scale-h) * .38;
	}
	resize() {
		if (!this.app || this.resizeFrame) return;
		this.resizeFrame = requestAnimationFrame(() => {
			this.resizeFrame = 0;
			if (!this.ok() || !this.app) return;
			const w = this.stage.clientWidth, h = this.stage.clientHeight;
			if (w && h) { this.app.renderer.resize(w, h); this.fit(); if (!this.app.ticker.started && this.model) this.app.render(); }
		});
	}
	syncTicker() {
		if (!this.app) return;
		if (this.visible && !document.hidden && this.model) this.app.start();
		else this.app.stop();
	}
	focus(x: number, y: number) {
		if (!this.model || !this.follow || !this.visible) return;
		const r = this.stage.getBoundingClientRect();
		if (r.width && r.height) safe(() => this.model.internalModel.focusController.focus(
			Math.max(-1, Math.min(1, (x-r.left)/r.width*2-1)),
			Math.max(-1, Math.min(1, 1-(y-r.top)/r.height*2)),
		));
	}
	resetFocus() { safe(() => this.model?.internalModel.focusController.focus(0, 0)); }
	async patchEffectMotions(target: any) {
		const mm = target?.internalModel?.motionManager;
		if (!mm?.loadMotion) return;
		for (const idx of ACTION_GROUPS.effect) {
			if (target !== this.model || !this.ok()) return;
			try {
				const m = await mm.loadMotion("Action", idx);
				if (target !== this.model || !this.ok()) return;
				m?.setFadeInTime?.(.1); m?.setFadeOutTime?.(0);
			} catch (_) {}
		}
	}
	startLip() {
		const im = this.model?.internalModel;
		if (!im || this.lip) return;
		const start = performance.now();
		this.lip = () => {
			const t = (performance.now() - start)/1000;
			const wave = Math.abs(Math.sin(t*8.8)*.7+Math.sin(t*13.7)*.3);
			const open = t%3.6>2.85 ? 0 : Math.min(1,.08+wave*(.72+Math.sin(t*2.15)*.18));
			safe(() => im.coreModel.setParameterValueById(MOUTH_PARAM, open));
		};
		im.on("beforeModelUpdate", this.lip);
	}
	stopLip() {
		const im = this.model?.internalModel;
		if (this.lip) safe(() => im?.off("beforeModelUpdate", this.lip));
		this.lip = null;
		safe(() => im?.coreModel.setParameterValueById(MOUTH_PARAM, 0));
	}
	startEye() {
		const im = this.model?.internalModel;
		if (!im || this.eye) return;
		this.eye = () => {
			for (const id of ["PARAM_EYE_L_OPEN", "PARAM_EYE_R_OPEN"]) safe(() => im.coreModel.setParameterValueById(id, 0));
		};
		im.on("beforeModelUpdate", this.eye);
	}
	stopEye() {
		if (this.eye) safe(() => this.model?.internalModel.off("beforeModelUpdate", this.eye));
		this.eye = null;
	}
	startHold(index: number) {
		this.stopHold();
		const im = this.model?.internalModel, hold = EFFECT_HOLD[index];
		if (!im || !hold || !Object.keys(hold).length) return;
		this.hold = () => { for (const [id, n] of Object.entries(hold)) safe(() => im.coreModel.setParameterValueById(id,n)); };
		im.on("beforeModelUpdate", this.hold);
	}
	stopHold() {
		if (this.hold) safe(() => this.model?.internalModel.off("beforeModelUpdate", this.hold));
		this.hold = null;
	}
	clearEffects() {
		const core = this.model?.internalModel?.coreModel;
		for (const id of EFFECT_PARAMS) safe(() => core?.setParameterValueById(id, 0));
		safe(() => core?.saveParameters());
	}
	clearMotionListeners() {
		const mm = this.model?.internalModel?.motionManager;
		if (this.finish) safe(() => mm?.off("motionFinish", this.finish));
		if (this.finishEffect) safe(() => mm?.off("motionFinish", this.finishEffect));
		this.finish = null; this.finishEffect = null;
	}
	detachModelHandlers() { this.expressionJob = null; this.stopLip(); this.stopEye(); this.stopHold(); this.clearMotionListeners(); }

	async expression(i: number) {
		const target = this.model;
		if (!target || !Number.isInteger(i) || i < 0 || i >= EXPRESSIONS.length) return;
		// ExpressionManager returns false when asked for the already-active
		// expression, which otherwise can leave an older reserved request live.
		// Queue only the user's latest intent per target model.
		if (this.expressionJob && this.expressionJob.target === target) { this.expressionJob.next = i; return; }
		const job: { target:any; next:number|null } = { target, next:i };
		this.expressionJob = job;
		try {
			while (this.ok() && this.model === target && this.expressionJob === job && job.next !== null) {
				const wanted = job.next;
				job.next = null;
				let ok = wanted === this.expressionIndex;
				if (!ok) try { ok = Boolean(await target.expression(wanted)); } catch (_) {}
				if (!this.ok() || this.model !== target || this.expressionJob !== job) return;
				if (ok) this.expressionIndex = wanted;
				if (job.next !== null) continue; // only final selection updates UI
				const selected = this.expressionIndex;
				if (this.character.eyeLockExpressions.includes(selected)) this.startEye(); else this.stopEye();
				this.mark("expr-row", b => Number(b.dataset.expr) === selected);
				this.announce(ok ? "当前表情 · " + EXPRESSIONS[selected] : "表情暂未加载，请重试");
			}
		} finally { if (this.expressionJob === job) this.expressionJob = null; }
	}

	poseGroup() { return POSE_GROUPS[this.pose] ?? "Pose1"; }
	idle() { const mm = this.model?.internalModel?.motionManager; if (mm?.groups) mm.groups.idle = this.poseGroup(); }
	async motion(target: any, group: string, i: number) {
		try { return Boolean(await target.motion(group, i, FORCE)); } catch (_) { return false; }
	}
	async action(i: number) {
		const target = this.model;
		if (!target || !Number.isInteger(i) || i<0 || i>=ACTION_NAMES.length) return;
		const trans = TRANSITIONS[i];
		if (trans && trans.from !== this.pose) return;
		const seq = ++this.actionSeq, current = () => this.ok() && this.model === target && this.actionSeq === seq;
		this.clearMotionListeners();
		const mm = target.internalModel.motionManager;
		const pose = POSE_ACTION_TO_POSE.get(i);
		if (pose !== undefined) {
			this.pose = pose; this.idle(); this.updateControls();
			this.announce("当前姿态 · " + ACTION_NAMES[i]);
			await this.motion(target,this.poseGroup(),0);
			if (current() && this.effect !== null) this.startHold(this.effect);
			return;
		}
		if (EFFECTS.has(i)) {
			if (this.effect === i) {
				this.effect = null; this.stopHold(); this.updateControls();
				await this.motion(target,this.poseGroup(),0);
				if (!current()) return;
				this.clearEffects(); this.announce("已关闭 · " + ACTION_NAMES[i]); return;
			}
			if (this.effect !== null) {
				this.stopHold();
				await this.motion(target,this.poseGroup(),0);
				if (!current()) return;
				this.clearEffects();
			}
			this.effect = i; this.updateControls();
			this.announce("已开启 · " + ACTION_NAMES[i] + "（再点一次关闭）");
			this.finishEffect = () => { if (current() && this.effect === i) this.startHold(i); };
			safe(() => mm?.once("motionFinish", this.finishEffect));
			const ok = await this.motion(target,"Action",i);
			if (current() && !ok) { this.clearMotionListeners(); this.effect = null; this.updateControls(); this.announce("动作暂未加载，请重试"); }
			return;
		}
		if (trans) { this.pose = trans.to; this.idle(); this.updateControls(); }
		this.announce("正在播放 · " + ACTION_NAMES[i]);
		this.finish = () => { if (current()) { if (this.effect !== null) this.startHold(this.effect); this.announce("当前姿态 · " + ACTION_NAMES[ACTION_GROUPS.pose[this.pose]]); this.updateControls(); } };
		safe(() => mm?.once("motionFinish", this.finish));
		const ok = await this.motion(target,"Action",i);
		if (current() && !ok) this.announce("动作暂未加载，请重试");
	}
	/** Keep the active figure in view if a phone user reached a control while
	 * the outer page (rather than the control pane) was partially scrolled. */
	revealMobileStage() {
		if(!matchMedia("(max-width:900px)").matches || this.stage.dataset.poster!=="false")return;
		const stage=this.stage.getBoundingClientRect();
		const nav=document.getElementById("navbar-wrapper")?.getBoundingClientRect();
		const top=Math.max(0,Math.min(nav?.bottom||0, Math.max(0,nav?.height||0)));
		const bottom=(window.visualViewport?.offsetTop||0)+(window.visualViewport?.height||window.innerHeight);
		if(stage.top<top-12||stage.bottom>bottom+12)this.stage.scrollIntoView({block:"start",behavior:"instant"});
	}
	bind() {
		const signal = this.events.signal;
		this.root.addEventListener("click", e => {
			const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
			if (!b || b.disabled || b.closest("fieldset:disabled")) return;
			if(b.closest("#l2d-controls"))this.revealMobileStage();
			if (b.id === "l2d-activate") { this.request(this.desired); return; }
			if (b.dataset.character && b.closest("#character-tabs") && validKey(b.dataset.character)) {
				const key = b.dataset.character;
				this.request({key, outfit: key === this.desired.key ? this.desired.outfit : LIVE2D_CHARACTERS[key].outfits[0].key});
				return;
			}
			if (b.dataset.outfit) {
				if (!this.committed) return;
				this.request({key: this.committed.key, outfit: b.dataset.outfit});
				return;
			}
			if (b.dataset.expr !== undefined) void this.expression(Number(b.dataset.expr));
			if (b.dataset.actionidx !== undefined) void this.action(Number(b.dataset.actionidx));
		}, { signal });
		this.root.addEventListener("change", e => {
			const b = e.target as HTMLInputElement;
			if(b.closest("#l2d-controls"))this.revealMobileStage();
			if (b.id === "opt-follow") { this.follow = b.checked; if (!this.follow) this.resetFocus(); this.announce(this.follow ? "目光跟随已开启" : "目光跟随已关闭"); }
			if (b.id === "opt-speak") { this.speaking = b.checked; if (this.speaking) this.startLip(); else this.stopLip(); this.announce(this.speaking ? "正在演示说话口型…" : "口型演示已停止"); }
		}, { signal });
		// Static character cards can select the same stage rather than mount another renderer.
		if (this.selectable) document.addEventListener("click", e => {
			const b = (e.target as HTMLElement).closest<HTMLElement>("[data-club-select]");
			if (!b || !validKey(b.dataset.clubSelect)) return;
			e.preventDefault();
			this.request({key: b.dataset.clubSelect, outfit: LIVE2D_CHARACTERS[b.dataset.clubSelect].outfits[0].key});
			this.root.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth", block:"start"});
		}, { signal });
		this.stage.addEventListener("pointermove", e => this.focus(e.clientX,e.clientY), { signal, passive:true });
		this.stage.addEventListener("pointerleave", () => this.resetFocus(), { signal });
		this.stage.addEventListener("pointerdown", e => this.focus(e.clientX,e.clientY), { signal, passive:true });
		window.addEventListener("resize", () => this.resize(), { signal, passive:true });
		document.addEventListener("visibilitychange", () => this.syncTicker(), { signal });
		const rect = this.stage.getBoundingClientRect();
		this.visible = rect.bottom > 0 && rect.top < window.innerHeight;
		if ("ResizeObserver" in window) { this.observer = new ResizeObserver(() => this.resize()); this.observer.observe(this.stage); }
		if ("IntersectionObserver" in window) {
			this.intersection = new IntersectionObserver(([entry]) => { if (!entry || !this.ok()) return; this.visible = entry.isIntersecting; this.syncTicker(); }, {threshold:.02});
			this.intersection.observe(this.stage);
		} else this.visible = true;
	}
	disposeRenderer() {
		this.actionSeq++;
		this.detachModelHandlers();
		this.renderEvents?.abort(); this.renderEvents = null;
		if (this.model) { const old = this.model; this.model = null; safe(() => this.app?.stage.removeChild(old)); this.disposeModel(old); }
		const a = this.app; this.app = null;
		if (a) safe(() => a.destroy(false, { children:true, texture:false, baseTexture:false }));
		(window as any).__live2d = null;
		(window as any).__yukino2d = null;
	}
	destroy() {
		if (!this.active) return;
		this.active = false;
		this.intents.invalidate();
		this.cancelLoad?.(); this.cancelLoad = null;
		this.events.abort(); this.observer?.disconnect(); this.intersection?.disconnect(); this.arrivalObserver?.disconnect(); this.arrivalObserver = null;
		this.clearLoadingNotice();
		this.clearOutfitNotice();
		cancelAnimationFrame(this.resizeFrame);
		for (const timer of this.timers) this.clearTimer(timer);
		this.disposeRenderer();
	}
}
let session: StageSession | null = null;
export function destroyLive2D() { session?.destroy(); session = null; }
export function initLive2D() {
	const root = document.querySelector<HTMLElement>(".l2d-console");
	if (session && session.root === root && session.ok()) return; // duplicate Swup event is harmless
	destroyLive2D();
	if (!root || root.dataset.layoutPreview === "true") return;
	const stage = root.querySelector<HTMLElement>("#l2d-stage");
	const canvas = root.querySelector<HTMLCanvasElement>("#l2d-canvas");
	if (stage && canvas) session = new StageSession(root,stage,canvas);
}
