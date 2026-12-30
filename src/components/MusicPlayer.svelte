<script lang="ts">
	import { onMount, tick } from "svelte";
	import { fly } from "svelte/transition";
	import { musicTracks, type MusicTrack } from "../data/music-tracks";
	import { url } from "../utils/url-utils";
	import { prepareWallpaperSpectrum, releaseWallpaperSpectrum, isWallpaperSpectrumRequested } from "../scripts/wallpaper-spectrum";
	import { articleRoute, nextReadingId, rememberBall, restoreBall, containBall, placePanel, normalizedPoint, avoidPlayerControls, heroPlayerMode, type Point, type ViewportBounds, type Placement } from "../scripts/music-player-state";

	type Track = MusicTrack & { local?: boolean; digest?: string };
	type StoredTrack = { id: string; title: string; file: File; created: number; kind?: MusicTrack["kind"]; digest?: string };
	type QueueFilter = "all" | "instrumental" | "songs";
	type ImportKind = "auto" | MusicTrack["kind"];
	const DB_NAME = "oregairu-music-v1";
	const STORAGE_KEY = "oregairu:music:v1";
	const LIMIT = 20;
	const MAX_SIZE = 60 * 1024 * 1024;
	const ALLOWED_EXTENSION = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm)$/i;
	const KIND_LABELS = { instrumental: "纯音乐", op: "OP", ed: "ED", other: "音乐" } as const;
	const builtInTracks: Track[] = musicTracks.map(track => ({
		...track,
		src: track.src.startsWith("/") ? url(track.src) : track.src,
		cover: track.cover?.startsWith("/") ? url(track.cover) : track.cover,
	}));

	let tracks: Track[] = [...builtInTracks];
	let activeId = tracks[0]?.id ?? "";
	let selected: Track | undefined;
	let queueFilter: QueueFilter = "all";
	let importKind: ImportKind = "auto";
	let visibleTracks: Track[] = tracks;
	let audio: HTMLAudioElement;
	let launcher: HTMLButtonElement;
	let capsule: HTMLElement;
	let panel: HTMLElement;
	let safeArea: HTMLElement;
	let readingMode = false;
	let readingSuppressed = false;
	let readingPage = false;
	let autoplayBlocked = false;
	let playOrigin: "reading" | "manual" = "manual";
	let pageObserver: MutationObserver | undefined;
	let heroObserver: IntersectionObserver | undefined;
	let heroElement: HTMLElement | null = null;
	let heroMode = false;
	let pageJob: ReturnType<typeof setTimeout> | undefined;
	let ballRatio: Point = {x: 0, y: 1};
	let ball: Point | undefined;
	let panelPlacement: Placement | undefined;
	let panelStyle = "";
	let drag: {pointer: number; start: Point; initial: Point; moved: boolean} | undefined;
	let dragging = false;
	let suppressClick = false;
	let open = false;
	let playing = false;
	let loading = false;
	let importing = false;
	let mounted = false;
	let volume = 0.55;
	let muted = false;
	let currentTime = 0;
	let duration = 0;
	let progress = 0;
	let palette = "blue";
	let message = "";
	let loadedId = "";
	let resumeId = "";
	let resumeTime = 0;
	let generation = 0;
	let lastSaved = 0;
	let localDb: Promise<IDBDatabase> | undefined;
	const objectUrls = new Set<string>();

	$: selected = tracks.find(track => track.id === activeId);
	$: progress = duration > 0 ? Math.min(100, Math.max(0, currentTime / duration * 100)) : 0;
	$: palette = activeId === "yui-decision" ? "rose" : activeId === "harumodoki" ? "gold" : "blue";
	$: visibleTracks = tracks.filter(track => queueFilter === "all" || (queueFilter === "instrumental" ? track.kind === "instrumental" : track.kind === "op" || track.kind === "ed"));
	$: panelStyle = panelPlacement ? `left:${panelPlacement.left}px;width:${panelPlacement.width}px;max-height:${panelPlacement.maxHeight}px;${panelPlacement.top !== undefined ? `top:${panelPlacement.top}px;bottom:auto` : `bottom:${panelPlacement.bottom}px;top:auto`}` : "";
	$: if (mounted && audio) {
		audio.volume = volume;
		audio.muted = muted;
	}

	function getDB(): Promise<IDBDatabase> {
		if (localDb) return localDb;
		localDb = new Promise((resolve, reject) => {
			try {
				const request = indexedDB.open(DB_NAME, 1);
				request.onupgradeneeded = () => {
					if (!request.result.objectStoreNames.contains("tracks")) {
						request.result.createObjectStore("tracks", { keyPath: "id" });
					}
				};
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
				request.onblocked = () => reject(new Error("storage blocked"));
			} catch (error) { reject(error); }
		});
		return localDb;
	}

	async function readStoredTracks(): Promise<StoredTrack[]> {
		const db = await getDB();
		return new Promise((resolve, reject) => {
			const request = db.transaction("tracks").objectStore("tracks").getAll();
			request.onsuccess = () => resolve((request.result as StoredTrack[]).sort((a, b) => a.created - b.created));
			request.onerror = () => reject(request.error);
		});
	}
	async function storeTrack(item: StoredTrack) {
		const db = await getDB();
		return new Promise<void>((resolve, reject) => {
			const tx = db.transaction("tracks", "readwrite");
			tx.objectStore("tracks").put(item);
			tx.oncomplete = () => resolve();
			tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("storage failed"));
		});
	}
	async function deleteTrack(id: string) {
		const db = await getDB();
		return new Promise<void>((resolve, reject) => {
			const tx = db.transaction("tracks", "readwrite");
			tx.objectStore("tracks").delete(id);
			tx.oncomplete = () => resolve();
			tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("storage failed"));
		});
	}
	function asLocal(item: StoredTrack): Track {
		const src = URL.createObjectURL(item.file);
		objectUrls.add(src);
		return { id: item.id, title: item.title, artist: /3人でいる時間|結衣の決意/.test(item.title) ? "帆足圭吾" : /ユキトキ|春擬き/.test(item.title) ? "やなぎなぎ" : "本地音乐", kind: item.kind ?? "other", src, local: true, digest: item.digest };
	}

	function savePreferences() {
		if (!mounted) return;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify({
				id: activeId, volume, muted, filter: queueFilter, readingMode, readingSuppressed, ballRatio,
				time: loadedId === activeId ? currentTime : (resumeId === activeId ? resumeTime : 0),
			}));
		} catch { /* playback still works without storage */ }
	}

	async function loadPreferences() {
		try {
			const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
			if (saved && typeof saved === "object") {
				volume = Number.isFinite(saved.volume) ? Math.max(0, Math.min(1, saved.volume)) : volume;
				muted = saved.muted === true;
				readingMode = saved.readingMode === true;
				readingSuppressed = saved.readingSuppressed === true;
				if (saved.ballRatio && typeof saved.ballRatio === "object") ballRatio = normalizedPoint(saved.ballRatio);
				if (["all", "instrumental", "songs"].includes(saved.filter)) queueFilter = saved.filter;
				resumeId = typeof saved.id === "string" ? saved.id : "";
				resumeTime = Number.isFinite(saved.time) ? Math.max(0, saved.time) : 0;
			}
		} catch { /* defaults */ }
		updateBall();
		try {
			const savedTracks = await readStoredTracks();
			if (!mounted) return;
			const existing = new Set(tracks.map(track => track.id));
			tracks = [...tracks, ...savedTracks.filter(item => !existing.has(item.id) && item.file instanceof Blob).slice(0, LIMIT).map(asLocal)];
		} catch { /* private storage may be unavailable; import still works this session */ }
		if (!mounted || loadedId) return;
		if (tracks.some(track => track.id === resumeId)) {
			activeId = resumeId;
		} else if (!tracks.some(track => track.id === activeId)) {
			activeId = tracks[0]?.id ?? "";
		}
		schedulePageCheck();
	}

	async function chooseTrack(id: string, play = true, restore = false, origin: "reading" | "manual" = "manual") {
		const track = tracks.find(item => item.id === id);
		if (!track || !audio) return;
		const token = ++generation;
		playOrigin = origin;
		if (origin === "manual" && readingMode) readingSuppressed = true;
		if (origin === "reading") autoplayBlocked = false;
		message = "";
		if (loadedId !== id || audio.error) {
			audio.pause();
			activeId = id;
			loadedId = id;
			currentTime = 0;
			duration = 0;
			audio.src = track.src;
			audio.load();
			if (!restore) {
				resumeId = "";
				resumeTime = 0;
			}
		}
		if (!play) {
			savePreferences();
			return;
		}
		loading = true;
		savePreferences();
		try {
			prepareWallpaperSpectrum(audio,isWallpaperSpectrumRequested());
			await audio.play();
		} catch (error) {
			if (token !== generation) return;
			loading = false;
			playing = false;
			if (error instanceof DOMException && error.name === "AbortError") return;
			if (origin === "reading") {
				autoplayBlocked = true;
				message = "浏览器没有允许自动播放，点一下「开始阅读音乐」即可。";
			} else message = "无法播放这首歌，请确认浏览器支持此格式或音频仍可访问。";
		}
	}

	function togglePlayback() {
		if (!selected || !audio) { setOpen(true); return; }
		if (playing || loading) {
			++generation;
			if (readingMode) readingSuppressed = true;
			playOrigin = "manual";
			audio.pause();
			playing = false;
			loading = false;
			savePreferences();
			return;
		}
		void chooseTrack(selected.id, true, true);
	}
	function step(direction: number) {
		if (!visibleTracks.length) { playing = false; loading = false; return; }
		const index = visibleTracks.findIndex(track => track.id === activeId);
		const next = index === -1 ? (direction > 0 ? 0 : visibleTracks.length - 1) : (index + direction + visibleTracks.length) % visibleTracks.length;
		void chooseTrack(visibleTracks[next].id);
	}
	function stopAutomaticReading() {
		if (playOrigin !== "reading" || !audio) return;
		++generation;
		audio.pause();
		playing = loading = false;
	}
	function startReading(force = false) {
		if (!readingMode || !readingPage || (!force && (readingSuppressed || autoplayBlocked))) return;
		if (!force && audio && !audio.paused) return;
		const id = nextReadingId(builtInTracks, force ? "" : loadedId);
		if (!id) return;
		readingSuppressed = false;
		autoplayBlocked = false;
		void chooseTrack(id, true, false, "reading");
	}
	function toggleReadingMode() {
		readingMode = !readingMode;
		readingSuppressed = false;
		autoplayBlocked = false;
		if (readingMode && readingPage) startReading(true);
		else if (!readingMode) stopAutomaticReading();
		message = readingMode ? "已开启阅读模式：阅读文章时自动随机播放纯音乐。" : "已关闭阅读模式，手动选歌仍可播放。";
		savePreferences();
	}
	function resumeReading() {
		readingSuppressed = false;
		autoplayBlocked = false;
		startReading(true);
		savePreferences();
	}
	function endedTrack() {
		if (playOrigin === "reading") {
			if (!readingMode || !readingPage || readingSuppressed) { playing = loading = false; return; }
			const id = nextReadingId(builtInTracks, loadedId);
			if (id) void chooseTrack(id, true, false, "reading");
			return;
		}
		step(1);
	}
	function setHeroMode(value: boolean) {
		if (value === heroMode) return;
		heroMode = value;
		// Geometry changes only after Svelte applies the compact class. Keep saved
		// drag preferences, and recompute the visible position and panel anchoring.
		void tick().then(updateBall);
	}
	function syncHeroMode() {
		const next = document.querySelector<HTMLElement>("[data-wallpaper-gallery]");
		if (next === heroElement) return;
		heroObserver?.disconnect();
		heroObserver = undefined;
		heroElement = next;
		if (!next) { setHeroMode(false); return; }
		const rect = next.getBoundingClientRect();
		const height = Math.max(0, Math.min(rect.bottom, innerHeight) - Math.max(rect.top, 0));
		setHeroMode(heroPlayerMode(height / Math.max(1, rect.height)));
		if (typeof IntersectionObserver !== "undefined") {
			heroObserver = new IntersectionObserver(entries => {
				const entry = entries.find(item => item.target === heroElement);
				if (entry) setHeroMode(heroPlayerMode(entry.intersectionRatio, heroMode));
			}, { threshold: [0, .35, .55, 1] });
			heroObserver.observe(next);
		}
	}
	function updateReadingPage() {
		syncHeroMode();
		pageObserver?.disconnect();
		pageObserver = undefined;
		// The online article island hydrates after navigation: wait for an actual article.
		const route = articleRoute(location.pathname, location.search, import.meta.env.BASE_URL);
		const actual = route === "static" ? !!document.querySelector("main #post-container") : route === "online" ? !!document.querySelector("main article") : false;
		const was = readingPage;
		readingPage = actual;
		if (!actual && route === "online") {
			const main = document.querySelector("main");
			if (main) {
				pageObserver = new MutationObserver(() => { if (main.querySelector("article")) schedulePageCheck(); });
				pageObserver.observe(main,{childList:true,subtree:true});
			}
		}
		if (!actual && was) stopAutomaticReading();
		if (actual && !was) startReading();
	}
	function schedulePageCheck() {
		clearTimeout(pageJob);
		pageJob = setTimeout(updateReadingPage, 0);
	}
	function viewportBounds(): ViewportBounds {
		const safe = safeArea?.getBoundingClientRect();
		const vv = window.visualViewport;
		const left = vv?.offsetLeft ?? 0, top = vv?.offsetTop ?? 0;
		return {
			left: Math.max(safe?.left ?? 8, left + 8),
			top: Math.max(safe?.top ?? 8, top + 8),
			right: Math.min(safe?.right ?? innerWidth - 8, left + (vv?.width ?? innerWidth) - 8),
			bottom: Math.min(safe?.bottom ?? innerHeight - 8, top + (vv?.height ?? innerHeight) - 8),
		};
	}
	function heroControls(): ViewportBounds[] {
		if (!heroMode || !heroElement || document.documentElement.dataset.heroWallpaperFocus === "true") return [];
		return [...heroElement.querySelectorAll<HTMLElement>("[data-hero-scroll], [data-wallpaper-controls]")].filter(el => !el.hidden && getComputedStyle(el).visibility !== "hidden").map(el => el.getBoundingClientRect());
	}
	function safePlayerPoint(point: Point, bounds: ViewportBounds, size: {width:number;height:number}) {
		return heroMode ? avoidPlayerControls(point, bounds, size, heroControls()) : containBall(point, bounds, size);
	}
	function ballSize() { const rect = capsule?.getBoundingClientRect(); return {width: rect?.width || 208, height: rect?.height || 56}; }
	function updateBall() {
		if (!mounted) return;
		const bounds = viewportBounds(), size = ballSize();
		ball = safePlayerPoint(restoreBall(ballRatio, bounds, size),bounds,size);
		panelPlacement = placePanel(ball,bounds,size,document.documentElement.clientHeight);
	}
	function startDrag(event: PointerEvent) {
		if (!event.isPrimary || event.button !== 0) return;
		suppressClick = false;
		const rect = capsule.getBoundingClientRect();
		drag = {pointer:event.pointerId,start:{x:event.clientX,y:event.clientY},initial:{x:rect.left,y:rect.top},moved:false};
		launcher.setPointerCapture(event.pointerId);
	}
	function moveDrag(event: PointerEvent) {
		if (!drag || drag.pointer !== event.pointerId) return;
		const dx = event.clientX - drag.start.x, dy = event.clientY - drag.start.y;
		if (!drag.moved && Math.hypot(dx,dy)<6) return;
		drag.moved = dragging = true;
		open = false;
		const bounds=viewportBounds(),size=ballSize();
		ball=safePlayerPoint({x:drag.initial.x+dx,y:drag.initial.y+dy},bounds,size);
		ballRatio=rememberBall(ball,bounds,size);
		panelPlacement=placePanel(ball,bounds,size,document.documentElement.clientHeight);
		event.preventDefault();
	}
	function finishDrag(event: PointerEvent) {
		if (!drag || drag.pointer!==event.pointerId) return;
		suppressClick = drag.moved;
		drag = undefined;
		dragging = false;
		if (launcher.hasPointerCapture(event.pointerId)) launcher.releasePointerCapture(event.pointerId);
		savePreferences();
	}
	function ballClick(event: MouseEvent) {
		const ignore = suppressClick && event.detail !== 0;
		suppressClick = false;
		if (!ignore) void setOpen(!open);
	}
	function seek(event: Event) {
		if (!audio || !duration || !Number.isFinite(duration)) return;
		const time = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(time)) return;
		audio.currentTime = Math.max(0, Math.min(duration, time));
		currentTime = audio.currentTime;
		savePreferences();
	}
	function updateVolume(event: Event) {
		volume = Math.max(0, Math.min(1, Number((event.currentTarget as HTMLInputElement).value)));
		if (volume > 0 && muted) muted = false;
		savePreferences();
	}
	function toggleMute() {
		muted = !muted;
		savePreferences();
	}
	function metadata() {
		duration = Number.isFinite(audio.duration) ? audio.duration : 0;
		if (resumeId === loadedId && duration && resumeTime > 0) {
			audio.currentTime = Math.min(resumeTime, Math.max(0, duration - 0.1));
			resumeId = "";
			resumeTime = 0;
		}
		currentTime = audio.currentTime;
	}
	function timeChanged() {
		currentTime = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
		if (Date.now() - lastSaved > 5000) {
			lastSaved = Date.now();
			savePreferences();
		}
	}
	function onMediaError() {
		if (!loadedId) return;
		playing = false;
		loading = false;
		message = "此音频目前无法加载。你可以切换歌曲，或重新导入本地音频。";
	}

	function formatTime(time: number) {
		if (!Number.isFinite(time) || time < 0) return "0:00";
		const minutes = Math.floor(time / 60);
		return `${minutes}:${String(Math.floor(time % 60)).padStart(2, "0")}`;
	}

	function inferKind(name: string): MusicTrack["kind"] {
		if (/3人でいる時間|結衣の決意/i.test(name)) return "instrumental";
		if (/ユキトキ|春擬き/i.test(name)) return "op";
		if (/instrumental|off[ -]?vocal|piano|karaoke|纯音乐|純音樂|伴奏|ピアノ|オフボーカル/i.test(name)) return "instrumental";
		if (/\bop(?:[ _-]?\d+)?\b|opening|片头|片頭|オープニング/i.test(name)) return "op";
		if (/\bed(?:[ _-]?\d+)?\b|ending|片尾|エンディング/i.test(name)) return "ed";
		return "other";
	}
	function filterQueue(filter: QueueFilter) {
		queueFilter = filter;
		savePreferences();
	}
	async function digestFile(file: File): Promise<string> {
		try {
			const buffer = await globalThis.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
			return Array.from(new Uint8Array(buffer), n => n.toString(16).padStart(2, "0")).join("");
		} catch {
			// For older or restricted browsers, use stable local-file metadata.
			return `file:${file.name}:${file.size}:${file.lastModified}`;
		}
	}
	async function importFiles(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const files = Array.from(input.files || []);
		input.value = "";
		if (importing || !files.length) return;
		importing = true;
		let added = 0, skipped = 0, temporary = 0, duplicates = 0;
		try {
			for (const file of files) {
				if (tracks.filter(track => track.local).length >= LIMIT ||
					file.size > MAX_SIZE || !file.size ||
					(!file.type.startsWith("audio/") && !ALLOWED_EXTENSION.test(file.name))) {
					skipped++;
					continue;
				}
				const digest = await digestFile(file);
				if (tracks.some(track => track.local && track.digest === digest)) { duplicates++; continue; }
				const item: StoredTrack = {
					id: "local-" + (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`),
					title: file.name.replace(/\.[^.]+$/, "") || file.name,
					file,
					kind: importKind === "auto" ? inferKind(file.name) : importKind,
					digest,
					created: Date.now(),
				};
				try { await storeTrack(item); } catch { temporary++; }
				if (!mounted) return;
				const track = asLocal(item);
				tracks = [...tracks, track];
				if (!activeId) activeId = track.id;
				added++;
			}
			const parts: string[] = [];
			if (added) parts.push(`已导入 ${added} 首`);
			if (skipped) parts.push(`跳过 ${skipped} 个不支持或超限文件`);
			if (duplicates) parts.push(`已去重 ${duplicates} 首`);
			if (added && !tracks.some(track => queueFilter === "all" || (queueFilter === "instrumental" ? track.kind === "instrumental" : track.kind === "op" || track.kind === "ed"))) queueFilter = "all";
			if (temporary) parts.push(`${temporary} 首仅保留本次会话（浏览器存储受限）`);
			message = parts.join(" · ") || "没有添加音乐";
			savePreferences();
		} finally {
			importing = false;
		}
	}

	async function removeLocal(track: Track) {
		if (!track.local) return;
		try { await deleteTrack(track.id); } catch {
			// Storage may be blocked. A temporarily imported track can still be removed.
		}
		if (activeId === track.id) {
			++generation;
			audio.pause();
			audio.removeAttribute("src");
			audio.load();
			loadedId = "";
			playing = false;
			loading = false;
			currentTime = duration = 0;
			resumeId = "";
			resumeTime = 0;
		}
		tracks = tracks.filter(item => item.id !== track.id);
		if (activeId === track.id) activeId = tracks[0]?.id ?? "";
		URL.revokeObjectURL(track.src);
		objectUrls.delete(track.src);
		message = "已从本地歌单移除";
		savePreferences();
	}

	async function setOpen(value: boolean, focus = false) {
		open = value;
		if (value) updateBall();
		if (focus) {
			await tick();
			launcher?.focus();
		}
	}

	onMount(() => {
		mounted = true;
		syncHeroMode();
		updateBall();
		void loadPreferences();
		const handleKey = (event: KeyboardEvent) => {
			if (event.key === "Escape" && open && panel?.contains(document.activeElement)) void setOpen(false, true);
		};
		const handleHide = () => savePreferences();
		window.addEventListener("keydown", handleKey);
		window.addEventListener("pagehide", handleHide);
		window.addEventListener("resize", updateBall);
		const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(updateBall);
		if (capsule) resizeObserver?.observe(capsule);
		window.visualViewport?.addEventListener("resize",updateBall);
		window.visualViewport?.addEventListener("scroll",updateBall);
		document.addEventListener("swup:page:view",schedulePageCheck);
		document.addEventListener("swup:content:replace",schedulePageCheck);
		window.addEventListener("popstate",schedulePageCheck);
		return () => {
			savePreferences();
			mounted = false;
			++generation;
			audio?.pause();
			releaseWallpaperSpectrum(audio);
			window.removeEventListener("keydown", handleKey);
			window.removeEventListener("pagehide", handleHide);
			window.removeEventListener("resize",updateBall);
			resizeObserver?.disconnect();
			window.visualViewport?.removeEventListener("resize",updateBall);
			window.visualViewport?.removeEventListener("scroll",updateBall);
			document.removeEventListener("swup:page:view",schedulePageCheck);
			document.removeEventListener("swup:content:replace",schedulePageCheck);
			window.removeEventListener("popstate",schedulePageCheck);
			pageObserver?.disconnect();
			heroObserver?.disconnect();
			clearTimeout(pageJob);
			objectUrls.forEach(src => URL.revokeObjectURL(src));
			objectUrls.clear();
			localDb?.then(db => db.close()).catch(() => {});
		};
	});
</script>

{#snippet glyph(name: string)}
	<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
		{#if name === "note"}
			<path d="M9 18V5l11-2v12M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="15" rx="3" ry="2"/>
		{:else if name === "play"}
			<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>
		{:else if name === "pause"}
			<path d="M9 5v14M16 5v14" stroke-width="3" />
		{:else if name === "previous"}
			<path d="M6 5v14m13-14L7 12l12 7z" fill="currentColor"/>
		{:else if name === "next"}
			<path d="M18 5v14M5 5l12 7-12 7z" fill="currentColor"/>
		{:else if name === "down"}
			<path d="m6 9 6 6 6-6"/>
		{:else if name === "volume"}
			<path d="M11 5 6 9H3v6h3l5 4zm4.5 3.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/>
		{:else if name === "mute"}
			<path d="M11 5 6 9H3v6h3l5 4zm4 4 6 6m0-6-6 6"/>
		{:else if name === "queue"}
			<path d="M4 6h15M4 12h15M4 18h9"/><path d="m17 16 4 2-4 2z" fill="currentColor" stroke="none"/>
		{:else if name === "plus"}
			<path d="M12 5v14M5 12h14"/>
		{:else if name === "close"}
			<path d="m6 6 12 12M18 6 6 18"/>
		{/if}
	</svg>
{/snippet}
{#snippet vinyl()}
	<span class="record" aria-hidden="true"><span class="record-label"><span class="record-hole"></span><b>放課後</b></span></span>
{/snippet}

<div class="spring-music" data-palette={palette} class:expanded={open} class:hero-mode={heroMode} style={ball ? `left:${ball.x}px;top:${ball.y}px;bottom:auto` : ""}>
	<span class="viewport-safety" bind:this={safeArea} aria-hidden="true"></span>
	<!-- One media element outside Swup; auto starts only after explicit reading-mode opt-in. -->
	<audio bind:this={audio} preload="none"
		on:playing={() => { playing = true; loading = false; message = ""; }}
		on:pause={() => { if (audio.paused) { playing = false; loading = false; savePreferences(); } }}
		on:waiting={() => { if (audio && !audio.paused) loading = true; }}
		on:loadedmetadata={metadata}
		on:durationchange={metadata}
		on:timeupdate={timeChanged}
		on:ended={endedTrack}
		on:error={onMediaError}></audio>

	{#if open}
		<section class="music-panel" id="spring-music-panel" bind:this={panel} style={panelStyle} aria-label="音乐播放器" transition:fly={{y: panelPlacement?.top !== undefined ? -6 : 6, duration: typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 180 }}>
			<header class="panel-heading">
				<div class="heading-copy"><span>AFTER SCHOOL / RECORD ROOM</span><h2>放課後 <em>·</em> 唱片机</h2></div>
				<button type="button" class="icon-button" title="收起播放器" aria-label="收起播放器" on:click={() => setOpen(false, true)}>{@render glyph("down")}</button>
			</header>

			<div class="now-playing">
				<div class="album" class:spinning={playing && !loading}>
					{#if selected?.cover}<img src={selected.cover} alt="" />{:else}{@render vinyl()}{/if}
				</div>
				<div class="track-main">
					<span class="record-caption">NOW {playing ? "PLAYING" : "SELECTED"} <i></i></span>
					<p class="track-kicker">{selected ? (selected.local ? "私人歌单" : KIND_LABELS[selected.kind]) : "今日的部室 · 静候旋律"}</p>
					<h3 title={selected?.title || "等待一首歌"}>{selected?.title || "等待一首歌"}</h3>
					<p>{selected?.artist || "导入音乐，陪你慢慢阅读。"}</p>
				</div>
			</div>

			<div class="seek-row">
				<span>{formatTime(currentTime)}</span>
				<input type="range" min="0" max={duration || 1} step=".1" value={currentTime} disabled={!duration} on:input={seek} aria-label="播放进度"/>
				<span>{formatTime(duration)}</span>
			</div>
			<div class="transport">
				<button type="button" class="transport-button" disabled={!visibleTracks.length} title="上一首" aria-label="上一首" on:click={() => step(-1)}>{@render glyph("previous")}</button>
				<button type="button" class="big-play" disabled={!selected} aria-label={playing || loading ? "暂停" : "播放"} on:click={togglePlayback}>
					{#if loading}<span class="loader" aria-hidden="true"></span>{:else}{@render glyph(playing ? "pause" : "play")}{/if}
				</button>
				<button type="button" class="transport-button" disabled={!visibleTracks.length} title="下一首" aria-label="下一首" on:click={() => step(1)}>{@render glyph("next")}</button>
			</div>
			<div class="volume-row">
				<button type="button" class="icon-button volume-icon" title={muted ? "取消静音" : "静音"} aria-label={muted ? "取消静音" : "静音"} aria-pressed={muted} on:click={toggleMute}>
					{@render glyph(muted || volume === 0 ? "mute" : "volume")}
				</button>
				<input type="range" min="0" max="1" step=".01" value={volume} on:input={updateVolume} aria-label="音量"/>
				<span>{Math.round(volume * 100)}%</span>
			</div>
			<div class="reading-mode">
				<div><strong>阅读模式 · 自动纯音乐</strong><small>{readingMode ? readingPage ? readingSuppressed || autoplayBlocked ? "自动播放已暂停，点下方继续" : "只在文章中随机播放两首纯音乐" : "已开启，进入文章后播放" : "开启后进入文章自动播放，默认关闭"}</small></div>
				<button type="button" class="mode-switch" role="switch" aria-checked={readingMode} aria-label="阅读模式自动播放纯音乐" on:click={toggleReadingMode}><span></span></button>
			</div>
			{#if readingMode && readingPage && (readingSuppressed || autoplayBlocked)}<button type="button" class="resume-reading" on:click={resumeReading}>开始阅读音乐</button>{/if}
			<div class="queue-heading"><span>{@render glyph("queue")} 歌单 <b>{visibleTracks.length}/{tracks.length}</b></span>
				<div class="import-actions"><select bind:value={importKind} aria-label="导入音乐分类" title="本地音乐分类"><option value="auto">自动分类</option><option value="instrumental">纯音乐</option><option value="op">OP</option><option value="ed">ED</option><option value="other">其他</option></select>
				<label class="import-button" title="从本机导入音频">
					{@render glyph("plus")} {importing ? "导入中" : "导入"}
					<input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.webm" multiple disabled={importing} aria-label="导入本地音乐" on:change={importFiles}/>
				</label></div>
			</div>
			<div class="queue-filters" aria-label="音乐分类">
				<button type="button" aria-pressed={queueFilter === "all"} on:click={() => filterQueue("all")}>全部</button>
				<button type="button" aria-pressed={queueFilter === "instrumental"} on:click={() => filterQueue("instrumental")}>纯音乐</button>
				<button type="button" aria-pressed={queueFilter === "songs"} on:click={() => filterQueue("songs")}>OP / ED</button>
			</div>
			{#if visibleTracks.length}
				<ul class="playlist">
					{#each visibleTracks as track, index (track.id)}
						<li class:active={track.id === activeId}>
							<button type="button" class="track-choice" aria-current={track.id === activeId ? "true" : undefined} on:click={() => chooseTrack(track.id)}>
								<span class="track-index">{track.id === activeId && playing ? "♫" : String(index + 1).padStart(2, "0")}</span>
								<span class="track-details"><strong>{track.title}</strong><small>{KIND_LABELS[track.kind]} · {track.artist}</small></span>
								{@render glyph("play")}
							</button>
							{#if track.local}<button type="button" class="remove-track" aria-label={`移除 ${track.title}`} title="移除本地音乐" on:click={() => removeLocal(track)}>{@render glyph("close")}</button>{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<div class="empty"><span>♫</span><p>{tracks.length ? "这个分类暂无音乐" : "唱片架暂时是空的"}</p><small>{tracks.length ? "试试切换到全部歌单，或导入相应分类。" : "导入本机 MP3 等音频，开始你的私人部室歌单。"}</small></div>
			{/if}
			{#if message}<p class="status" role="status">{message}</p>{/if}
			<p class="privacy-note">本地导入仅保存在此浏览器。手动播放站内不中断，阅读模式仅在文章中自动播放。</p>
		</section>
	{/if}
	<div class="capsule" class:dragging class:active={playing || loading} bind:this={capsule}>
		<button type="button" class="launcher" bind:this={launcher}
			aria-expanded={open} aria-controls={open ? "spring-music-panel" : undefined} aria-label={`${open ? "收起" : "打开"}部室唱片机 · ${selected?.title || "没有音乐"}（可拖动）`}
			title={`${selected?.title || "放課後 · 唱片机"} · 点击${open ? "收起" : "展开"}，拖动移动`}
			on:pointerdown={startDrag} on:pointermove={moveDrag} on:pointerup={finishDrag} on:pointercancel={finishDrag} on:lostpointercapture={finishDrag} on:click={ballClick}>
			<span class="ball-record" class:spinning={playing && !loading}>{@render vinyl()}</span>
			<span class="capsule-copy">
				<strong title={selected?.title || "放課後 · 唱片机"}>{selected?.title || "放課後 · 唱片机"}</strong>
				<small><i class:live={playing && !loading}></i><span>{loading ? "加载中" : playing ? "播放中" : "待播放"} · {selected?.artist || "放課後"}</span></small>
			</span>
		</button>
		<button type="button" class="quick-play" disabled={!selected} aria-label={playing || loading ? "快捷暂停" : "快捷播放"} title={playing || loading ? "暂停" : "播放"} on:click={togglePlayback}>
			{#if loading}<span class="loader" aria-hidden="true"></span>{:else}{@render glyph(playing ? "pause" : "play")}{/if}
		</button>
		<div class="mini-progress" aria-hidden="true"><span style:width={`${progress}%`}></span></div>
	</div>
</div>

<style>
	.spring-music{position:fixed;z-index:45;left:.75rem;bottom:max(.8rem,env(safe-area-inset-bottom));font-size:.88rem;color:#28394b;--music-accent:#356b94;--music-hue:#a6c9e4;--music-label:#b8d8eb;--music-surface:color-mix(in srgb,#fff 94%,var(--music-hue));--music-border:color-mix(in srgb,var(--music-accent) 25%,#e1e7ee);--music-glow:color-mix(in srgb,var(--music-accent) 12%,transparent)}
	.spring-music[data-palette="rose"]{--music-hue:#e5b5c8;--music-label:#e9b8cd;--music-accent:#a14b70}
	.spring-music[data-palette="gold"]{--music-hue:#ecd5a4;--music-label:#edcd8a;--music-accent:#927022}
	:global(.dark) .spring-music{color:#e1e9f0;--music-accent:#a9d1ef;--music-surface:color-mix(in srgb,#14202b 95%,var(--music-hue));--music-border:color-mix(in srgb,var(--music-accent) 22%,#263543)}
	:global(.dark) .spring-music[data-palette="rose"]{--music-accent:#eeb8d0}
	:global(.dark) .spring-music[data-palette="gold"]{--music-accent:#f0d391}
	.spring-music svg{width:1.15rem;height:1.15rem;flex-shrink:0}
	.spring-music button:focus-visible,.import-button:focus-within{outline:2px solid var(--music-accent);outline-offset:2px}
	.spring-music button:disabled{opacity:.35;cursor:not-allowed}
	.viewport-safety{position:fixed;inset:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));visibility:hidden;pointer-events:none}
	.capsule,.music-panel{background:var(--music-surface);border:1px solid var(--music-border);box-shadow:0 8px 26px #122d451a,0 2px 6px #122d4514}
	.capsule{position:relative;display:flex;align-items:center;gap:.46rem;width:min(14.3rem,calc(100vw - 2rem));height:3.75rem;padding:.3rem .5rem .48rem .38rem;border-radius:1.18rem;box-sizing:border-box;transition:box-shadow .18s ease,border-color .18s ease;background:color-mix(in srgb,var(--music-surface) 91%,transparent);backdrop-filter:blur(12px)}
	.capsule.dragging{box-shadow:0 0 0 2px var(--music-accent),0 8px 32px #122d4533}
	.capsule.active,.expanded .capsule{border-color:var(--music-accent)}
	.launcher{display:flex;flex:1;min-width:0;align-items:center;gap:.48rem;align-self:stretch;touch-action:none;user-select:none;cursor:grab;text-align:left;border-radius:.8rem}
	.capsule.dragging .launcher{cursor:grabbing}
	.ball-record{height:2.6rem;width:2.6rem;flex:none;display:grid;place-items:center}
	.capsule-copy{display:grid;gap:.2rem;min-width:0;line-height:1.2}
	.capsule-copy strong{font-size:.79rem;font-weight:800;text-overflow:ellipsis;white-space:nowrap;overflow:hidden}
	.capsule-copy small{display:flex;align-items:center;gap:.24rem;font-size:.62rem;white-space:nowrap;min-width:0;color:var(--music-accent)}
	.capsule-copy small span{overflow:hidden;text-overflow:ellipsis}
	.capsule-copy i{height:.34rem;width:.34rem;background:currentColor;opacity:.5;border-radius:50%;flex:none}
	.capsule-copy i.live{opacity:1}
	.quick-play{width:2.55rem;height:2.55rem;flex:none;border-radius:.85rem;display:grid;place-items:center;background:var(--music-accent);color:#fff;box-shadow:0 2px 6px var(--music-glow)}
	:global(.dark) .quick-play{color:#172633}
	.quick-play:hover:not(:disabled){filter:brightness(1.08)}
	.quick-play svg{width:1.35rem;height:1.35rem}
	.mini-progress{position:absolute;left:.8rem;right:.8rem;bottom:.27rem;height:2px;border-radius:2px;background:color-mix(in srgb,var(--music-accent) 18%,transparent);pointer-events:none;overflow:hidden}
	.mini-progress span{display:block;height:100%;background:var(--music-accent);border-radius:2px;transition:width .22s linear}
	.music-panel{position:fixed;left:.75rem;bottom:4.4rem;width:min(21.25rem,calc(100vw - 1.5rem));max-height:calc(100dvh - 5rem);overflow:auto;overscroll-behavior:contain;border-radius:1.25rem;padding:.95rem;scrollbar-width:thin}
	.reading-mode{display:flex;align-items:center;justify-content:space-between;gap:.55rem;margin:.45rem 0 .35rem;padding:.55rem .6rem;background:color-mix(in srgb,var(--music-accent) 8%,var(--music-surface));border-radius:.65rem}
	.reading-mode strong{font-size:.77rem;font-weight:750;display:block}
	.reading-mode small{display:block;line-height:1.4;font-size:.64rem;opacity:.7;margin-top:.12rem}
	.mode-switch{width:2.55rem;height:1.48rem;flex:none;border-radius:1rem;display:flex;align-items:center;padding:.13rem;background:var(--line-divider)}
	.mode-switch[aria-checked="true"]{background:var(--music-accent);justify-content:flex-end}
	.mode-switch span{width:1.12rem;height:1.12rem;background:#fff;border-radius:50%;box-shadow:0 1px 3px #0002}
	.resume-reading{color:var(--music-accent);font-size:.75rem;padding:.4rem .5rem;margin-bottom:.6rem;width:100%;border:1px solid var(--music-border);border-radius:.5rem}
	.icon-button:hover,.transport-button:hover{background:var(--btn-plain-bg-hover)}
	.panel-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:.7rem;gap:.5rem}
	.heading-copy span{color:var(--music-accent);font-size:.62rem;font-weight:760;letter-spacing:.14em}
	.heading-copy h2{font-size:1.25rem;line-height:1.25;font-weight:800;letter-spacing:.04em}.heading-copy h2 em{font-style:normal;color:var(--music-accent)}
	.icon-button{height:2.15rem;width:2.15rem;flex:none;display:grid;place-items:center;border-radius:.65rem;color:var(--music-accent)}
	.now-playing{display:flex;align-items:center;gap:.8rem;padding:.7rem;background:linear-gradient(125deg,color-mix(in srgb,var(--music-hue) 22%,var(--music-surface)),var(--music-surface));border-radius:.85rem;border:1px solid var(--music-border)}
	.album{height:6rem;width:6rem;flex:none;display:grid;place-items:center;background:linear-gradient(145deg,color-mix(in srgb,var(--music-hue) 55%,var(--music-surface)),color-mix(in srgb,var(--music-hue) 25%,var(--music-surface)));border-radius:.65rem;overflow:hidden;position:relative}
	.album>img{width:100%;height:100%;object-fit:cover}
	.record{width:100%;height:100%;max-width:100%;aspect-ratio:1;border-radius:50%;background:repeating-radial-gradient(circle at center,transparent 0 7%,#b4ced41c 7.4% 8.2%,transparent 8.8% 10.8%),conic-gradient(from 45deg,#151d25,#46545e 12%,#141b22 27%,#202a31 47%,#52616a 62%,#141b22 77%,#151d25);display:grid;place-items:center;position:relative;box-shadow:0 2px 5px #17222e44,inset 0 0 0 1px #8ca5b52b;animation:record-turn 16s linear infinite;animation-play-state:paused}
	.album .record{width:5rem;height:5rem}
	.record-label{width:41%;height:41%;border-radius:50%;background:var(--music-label);color:#273c4d;display:grid;place-items:center;position:relative;box-shadow:inset 0 0 0 1px #2437472a}
	.record-hole{width:12%;height:12%;background:#1a2630;border-radius:50%;box-shadow:inset 0 0 1px #000}
	.record-label b{position:absolute;bottom:16%;font-size:.42rem;font-weight:800;line-height:1}
	.ball-record .record-label b{font-size:0;display:none}
	.spinning .record{animation-play-state:running}
	@keyframes record-turn{to{transform:rotate(360deg)}}
	.record-caption{display:flex;align-items:center;gap:.4rem;font-size:.55rem;font-weight:800;letter-spacing:.14em;color:var(--music-accent);margin-bottom:.22rem}
	.record-caption i{width:.85rem;height:1px;background:currentColor}
	.track-main{min-width:0}
	.track-kicker{color:var(--music-accent);font-size:.68rem;font-weight:740;letter-spacing:.08em}
	.track-main h3{margin:.22rem 0;font-size:1.07rem;font-weight:800;line-height:1.4;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
	.track-main p:last-child{font-size:.74rem;opacity:.67;line-height:1.35}
	.seek-row,.volume-row{display:flex;align-items:center;gap:.5rem;font-size:.68rem;font-variant-numeric:tabular-nums}
	.seek-row{margin:.65rem 0 .25rem}
	.seek-row span{min-width:2.1rem;text-align:center;opacity:.65}
	.spring-music input[type="range"]{accent-color:var(--music-accent);width:100%;cursor:pointer;min-width:0;height:1.2rem}
	.spring-music input[type="range"]:disabled{opacity:.4;cursor:default}
	.transport{display:flex;align-items:center;justify-content:center;gap:1.1rem;margin:.1rem 0 .25rem}
	.transport-button{display:grid;place-items:center;height:2.55rem;width:2.55rem;border-radius:50%;color:var(--music-accent)}
	.transport-button svg{height:1.35rem;width:1.35rem}
	.big-play{width:3rem;height:3rem;display:grid;place-items:center;background:var(--music-accent);color:#fff;border-radius:50%;box-shadow:0 5px 14px var(--music-glow)}
	:global(.dark) .big-play{color:#23384c}
	.big-play svg{width:1.6rem;height:1.6rem}
	.big-play:hover:not(:disabled){filter:brightness(1.06)}
	.loader{width:1.15rem;height:1.15rem;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:record-turn .75s linear infinite}
	.volume-row span{opacity:.65;min-width:2rem;text-align:right}
	.volume-icon{width:1.8rem;height:1.8rem}
	.queue-heading{display:flex;align-items:center;justify-content:space-between;margin-top:.75rem;padding-top:.75rem;border-top:1px solid var(--line-divider)}
	.queue-heading>span{display:flex;align-items:center;gap:.4rem;font-size:.85rem;font-weight:750}
	.import-actions{display:flex;gap:.35rem;align-items:center}
	.import-actions select{font-size:.68rem;color:var(--music-accent);background:var(--btn-regular-bg);max-width:5.5rem;border-radius:.45rem;padding:.3rem .15rem}
	.queue-filters{display:flex;gap:.35rem;margin-top:.6rem}
	.queue-filters button{font-size:.7rem;font-weight:700;padding:.35rem .65rem;border:1px solid var(--line-divider);border-radius:.55rem;white-space:nowrap;color:var(--music-accent)}
	.queue-filters button[aria-pressed="true"]{border-color:var(--music-accent);background:color-mix(in srgb,var(--music-accent) 10%,var(--music-surface))}
	.queue-heading b{font-size:.68rem;background:var(--btn-regular-bg);border-radius:1rem;padding:.12rem .45rem;color:var(--music-accent)}
	.import-button{position:relative;display:flex;align-items:center;gap:.2rem;padding:.4rem .55rem;color:var(--music-accent);font-weight:700;font-size:.75rem;border-radius:.5rem;background:var(--btn-regular-bg);cursor:pointer}
	.import-button input{position:absolute;opacity:0;inset:0;width:100%;cursor:pointer}
	.import-button svg{width:.95rem;height:.95rem}
	.playlist{margin:.6rem 0 0;display:grid;gap:.2rem;padding:0;list-style:none;max-height:10rem;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
	.playlist li{display:flex;align-items:center;border:1px solid transparent;border-radius:.65rem}
	.playlist li.active{background:color-mix(in srgb,var(--music-accent) 9%,var(--music-surface));border-color:var(--music-border)}
	.playlist li:hover{background:var(--btn-plain-bg-hover)}
	.track-choice{display:flex;align-items:center;flex:1;min-width:0;gap:.55rem;padding:.45rem .52rem;text-align:left}
	.track-index{font-size:.7rem;min-width:1.2rem;color:var(--music-accent);font-variant-numeric:tabular-nums;text-align:center}
	.track-details{flex:1;min-width:0;display:grid;gap:.15rem}
	.track-details strong,.track-details small{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
	.track-details strong{font-size:.79rem;font-weight:700}
	.track-details small{font-size:.64rem;opacity:.6}
	.track-choice svg{color:var(--music-accent);width:.9rem;height:.9rem}
	.remove-track{margin-right:.2rem;width:1.85rem;height:1.85rem;display:grid;place-items:center;border-radius:.5rem;opacity:.65}
	.remove-track:hover{background:var(--btn-regular-bg);opacity:1}
	.remove-track svg{width:.9rem;height:.9rem}
	.empty{text-align:center;padding:1.2rem .6rem .9rem;opacity:.75}
	.empty>span{font-size:1.5rem;color:var(--music-accent)}
	.empty p{font-size:.8rem;font-weight:700;margin:.25rem 0}
	.empty small,.privacy-note,.status{font-size:.68rem;line-height:1.55}
	.privacy-note{opacity:.6;margin:.65rem 0 0}
	.status{color:var(--music-accent);background:var(--btn-regular-bg);border-radius:.5rem;padding:.45rem .6rem;margin:.55rem 0 0}
	@media(max-width:700px){.music-panel{padding:.8rem}.capsule{width:min(13.3rem,calc(100vw - 2rem));height:3.5rem}.ball-record,.quick-play{width:2.55rem;height:2.55rem}}
 @media(max-width:640px){:global(body:has(.club-page)) .capsule{width:min(12rem,calc(100vw - 2rem));height:3.1rem;gap:.3rem;padding:.22rem .35rem .32rem .3rem}:global(body:has(.club-page)) .ball-record,:global(body:has(.club-page)) .quick-play{width:2.15rem;height:2.15rem}:global(body:has(.club-page)) .capsule-copy strong{font-size:.73rem}:global(body:has(.club-page)) .capsule-copy small{font-size:.56rem}}
	/* A single audio element, but the first screen reads like a quiet caption on
	   the poster rather than another foreground card. No hover-only controls. */
	.hero-mode .capsule{width:min(11.5rem,calc(100vw - 1rem));height:2.8rem;gap:.32rem;padding:0 .14rem 0 .35rem;border-radius:999px;background:rgba(9,20,32,.68);border:1px solid rgba(225,240,255,.30);box-shadow:none;color:#f0f5fa;backdrop-filter:blur(6px)}
	.hero-mode .launcher{gap:.38rem;border-radius:999px}
	.hero-mode .ball-record{width:1.72rem;height:1.72rem}
	.hero-mode .ball-record .record{box-shadow:inset 0 0 0 1px #c1d5e33d}
	.hero-mode .capsule-copy{display:block;flex:1}
	.hero-mode .capsule-copy strong{display:block;font-size:.72rem;font-weight:650;line-height:1.3;text-shadow:0 1px 2px #0008}
	.hero-mode .capsule-copy small{display:none}
	.hero-mode .quick-play{width:2.75rem;height:2.75rem;border-radius:50%;color:#edf6ff;background:transparent;box-shadow:none;border:0}
	.hero-mode .quick-play svg{width:1.05rem;height:1.05rem}
	.hero-mode .quick-play:hover:not(:disabled),.hero-mode .quick-play:focus-visible{background:#ffffff15}
	.hero-mode .capsule.active,.hero-mode.expanded .capsule{border-color:#d1e9fa8a}
	.hero-mode .mini-progress{left:.8rem;right:.8rem;bottom:.15rem;height:1px;background:transparent}
	.hero-mode .mini-progress span{background:#cae3f8a0}
	.hero-mode .capsule:not(.active) .mini-progress{display:none}
	.hero-mode .capsule.dragging{box-shadow:0 0 0 2px #c1e3ff9c}
	.hero-mode .capsule button:focus-visible{outline-color:#c7e7ff;outline-offset:-2px}
	@media(max-width:700px){.hero-mode .capsule{width:min(10.8rem,calc(100vw - 1rem))}}
	/* The pure-wallpaper mode must not leave a focusable/invisible hit target. */
	:global(html[data-hero-wallpaper-focus=true]) .spring-music{visibility:hidden;opacity:0;pointer-events:none}
	@media(prefers-reduced-motion:reduce){.record,.loader{animation:none}.mini-progress span{transition:none}}
</style>
