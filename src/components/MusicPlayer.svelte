<script lang="ts">
	import { onMount, tick } from "svelte";
	import { musicTracks, type MusicTrack } from "../data/music-tracks";
	import { url } from "../utils/url-utils";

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
	let panel: HTMLElement;
	let open = false;
	let playing = false;
	let loading = false;
	let importing = false;
	let mounted = false;
	let volume = 0.55;
	let muted = false;
	let currentTime = 0;
	let duration = 0;
	let message = "";
	let loadedId = "";
	let resumeId = "";
	let resumeTime = 0;
	let generation = 0;
	let lastSaved = 0;
	let localDb: Promise<IDBDatabase> | undefined;
	const objectUrls = new Set<string>();

	$: selected = tracks.find(track => track.id === activeId);
	$: visibleTracks = tracks.filter(track => queueFilter === "all" || (queueFilter === "instrumental" ? track.kind === "instrumental" : track.kind === "op" || track.kind === "ed"));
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
				id: activeId, volume, muted, filter: queueFilter,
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
				if (["all", "instrumental", "songs"].includes(saved.filter)) queueFilter = saved.filter;
				resumeId = typeof saved.id === "string" ? saved.id : "";
				resumeTime = Number.isFinite(saved.time) ? Math.max(0, saved.time) : 0;
			}
		} catch { /* defaults */ }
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
	}

	async function chooseTrack(id: string, play = true, restore = false) {
		const track = tracks.find(item => item.id === id);
		if (!track || !audio) return;
		const token = ++generation;
		message = "";
		if (loadedId !== id) {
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
		try {
			await audio.play();
		} catch (error) {
			if (token !== generation) return;
			loading = false;
			playing = false;
			if (error instanceof DOMException && error.name === "AbortError") return;
			message = "无法播放这首歌，请确认浏览器支持此格式或音频仍可访问。";
		}
	}

	function togglePlayback() {
		if (!selected || !audio) { setOpen(true); return; }
		if (playing || loading) {
			++generation;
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
		if (focus) {
			await tick();
			launcher?.focus();
		}
	}

	onMount(() => {
		mounted = true;
		void loadPreferences();
		const handleKey = (event: KeyboardEvent) => {
			if (event.key === "Escape" && open && panel?.contains(document.activeElement)) void setOpen(false, true);
		};
		const handleHide = () => savePreferences();
		window.addEventListener("keydown", handleKey);
		window.addEventListener("pagehide", handleHide);
		return () => {
			savePreferences();
			mounted = false;
			++generation;
			audio?.pause();
			window.removeEventListener("keydown", handleKey);
			window.removeEventListener("pagehide", handleHide);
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

<div class="spring-music" class:expanded={open}>
	<!-- One media element outside Swup's replaced content; never starts automatically. -->
	<audio bind:this={audio} preload="none"
		on:playing={() => { playing = true; loading = false; message = ""; }}
		on:pause={() => { playing = false; loading = false; savePreferences(); }}
		on:waiting={() => { if (audio && !audio.paused) loading = true; }}
		on:loadedmetadata={metadata}
		on:durationchange={metadata}
		on:timeupdate={timeChanged}
		on:ended={() => step(1)}
		on:error={onMediaError}></audio>

	{#if open}
		<section class="music-panel" id="spring-music-panel" bind:this={panel} aria-label="音乐播放器">
			<header class="panel-heading">
				<div class="heading-copy"><span>AFTER SCHOOL · MUSIC</span><h2>部室唱片机</h2></div>
				<button type="button" class="icon-button" title="收起播放器" aria-label="收起播放器" on:click={() => setOpen(false, true)}>{@render glyph("down")}</button>
			</header>
			<div class="now-playing">
				<div class="album" class:spinning={playing && !loading}>
					{#if selected?.cover}<img src={selected.cover} alt="" />{:else}<div class="record"><i></i><i></i><i></i><b>{@render glyph("note")}</b></div>{/if}
				</div>
				<div class="track-main">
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
			<p class="privacy-note">本地导入仅保存在此浏览器，不会上传。音乐由你主动开启，站内浏览不打断。</p>
		</section>
	{/if}
	<div class="dock">
		<button type="button" class="launcher" bind:this={launcher} aria-expanded={open} aria-controls={open ? "spring-music-panel" : undefined} on:click={() => setOpen(!open)}>
			<span class="launcher-art" class:spinning={playing && !loading}>{@render glyph("note")}</span>
			<span class="launcher-copy"><strong>{selected?.title || "部室唱片机"}</strong><small>{playing ? "播放中" : loading ? "加载中" : selected ? "音乐 · 已暂停" : "打开音乐歌单"}</small></span>
			{#if open}<span class="launcher-chevron">{@render glyph("down")}</span>{/if}
		</button>
		<button type="button" class="dock-play" title={playing || loading ? "暂停音乐" : selected ? "播放音乐" : "打开音乐歌单"} aria-label={playing || loading ? "暂停音乐" : selected ? "播放音乐" : "打开音乐歌单"} on:click={togglePlayback}>
			{#if loading}<span class="loader" aria-hidden="true"></span>{:else}{@render glyph(playing ? "pause" : selected ? "play" : "queue")}{/if}
		</button>
	</div>
</div>

<style>
	.spring-music{position:fixed;z-index:45;left:clamp(.75rem,2vw,1.5rem);bottom:max(.8rem,env(safe-area-inset-bottom));font-size: .88rem;color:inherit;--music-accent:#4e8cba;--music-border:color-mix(in srgb,var(--primary) 19%,var(--line-divider));--music-glow:color-mix(in srgb,var(--primary) 14%,transparent)}
	:global(.dark) .spring-music{--music-accent:#9ac7ec}
	.spring-music svg{width:1.15rem;height:1.15rem;flex-shrink:0}
	.spring-music button:focus-visible,.import-button:focus-within{outline:2px solid var(--primary);outline-offset:2px}
	.spring-music button:disabled{opacity:.35;cursor:not-allowed}
	.dock,.music-panel{background:var(--card-bg);border:1px solid var(--music-border);box-shadow:0 6px 32px var(--music-glow),0 3px 12px #122d4520}
	.dock{display:flex;align-items:center;gap:.35rem;border-radius:1.15rem;padding:.35rem .4rem .35rem .35rem;width:max-content;max-width:min(19rem,calc(100vw - 1.5rem))}
	.launcher{display:flex;align-items:center;gap:.55rem;min-width:0;text-align:left;border-radius:.9rem}
	.launcher-art{height:2.65rem;width:2.65rem;flex:none;display:grid;place-items:center;border-radius:.9rem;background:linear-gradient(145deg,#83b5da,#c2d9e7 48%,#eabed1);color:#244b66}
	.launcher-art svg{width:1.35rem;height:1.35rem}
	.launcher-copy{min-width:0;display:grid;gap:.1rem}
	.launcher-copy strong{font-size:.85rem;font-weight:780;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;max-width:10rem}
	.launcher-copy small{font-size:.65rem;opacity:.65;white-space:nowrap}
	.launcher-chevron{display:grid;place-items:center;width:1.2rem}
	.dock-play{height:2.5rem;width:2.5rem;flex:none;display:grid;place-items:center;border-radius:.8rem;color:var(--music-accent);background:color-mix(in srgb,var(--music-accent) 10%,transparent)}
	.dock-play:hover,.icon-button:hover,.transport-button:hover{background:var(--btn-plain-bg-hover)}
	.music-panel{position:absolute;bottom:calc(100% + .65rem);left:0;width:min(21.75rem,calc(100vw - 1.5rem));max-height:min(39rem,calc(100dvh - 6rem - env(safe-area-inset-bottom)));overflow:auto;overscroll-behavior:contain;border-radius:1.35rem;padding:1.05rem;animation:music-in .2s ease-out;scrollbar-width:thin}
	@keyframes music-in{from{opacity:0;transform:translateY(.35rem) scale(.985)}}
	.panel-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;gap:.5rem}
	.heading-copy span{color:var(--music-accent);font-size:.62rem;font-weight:760;letter-spacing:.14em}
	.heading-copy h2{font-size:1.25rem;line-height:1.25;font-weight:800;letter-spacing:.03em}
	.icon-button{height:2.15rem;width:2.15rem;flex:none;display:grid;place-items:center;border-radius:.65rem;color:var(--music-accent)}
	.now-playing{display:flex;align-items:center;gap:.85rem;padding:.75rem;background:linear-gradient(130deg,color-mix(in srgb,#8bb9d5 16%,var(--card-bg)),color-mix(in srgb,#e9bace 13%,var(--card-bg)));border-radius:.95rem;border:1px solid var(--music-border)}
	.album{height:5rem;width:5rem;flex:none;display:grid;place-items:center;background:linear-gradient(150deg,#c2dae8,#ebcfdd 78%,#f4d7b1);border-radius:.8rem;overflow:hidden;position:relative}
	.album>img{width:100%;height:100%;object-fit:cover}
	.record{width:3.9rem;height:3.9rem;border-radius:50%;background:conic-gradient(from 40deg,#243747,#56758b 17%,#222f3e 35%,#243747 68%,#5b7581 81%,#243747);display:grid;place-items:center;position:relative;box-shadow:2px 4px 6px #18354b44}
	.record i{position:absolute;width:81%;aspect-ratio:1;border-radius:50%;border:1px solid #bed3df26}
	.record i:nth-child(2){width:69%}.record i:nth-child(3){width:57%}
	.record b{display:grid;place-items:center;background:#e7c5d4;color:#36536b;border-radius:50%;width:1.6rem;height:1.6rem}
	.record b svg{width:.8rem;height:.8rem}
	.spinning .record{animation:record-turn 12s linear infinite}
	@keyframes record-turn{to{transform:rotate(360deg)}}
	.track-main{min-width:0}
	.track-kicker{color:var(--music-accent);font-size:.68rem;font-weight:740;letter-spacing:.08em}
	.track-main h3{margin:.3rem 0;font-size:1.05rem;font-weight:800;line-height:1.4;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
	.track-main p:last-child{font-size:.74rem;opacity:.67;line-height:1.35}
	.seek-row,.volume-row{display:flex;align-items:center;gap:.5rem;font-size:.68rem;font-variant-numeric:tabular-nums}
	.seek-row{margin:.85rem 0 .35rem}
	.seek-row span{min-width:2.1rem;text-align:center;opacity:.65}
	.spring-music input[type="range"]{accent-color:var(--music-accent);width:100%;cursor:pointer;min-width:0;height:1.2rem}
	.spring-music input[type="range"]:disabled{opacity:.4;cursor:default}
	.transport{display:flex;align-items:center;justify-content:center;gap:1.1rem;margin:.2rem 0 .5rem}
	.transport-button{display:grid;place-items:center;height:2.55rem;width:2.55rem;border-radius:50%;color:var(--music-accent)}
	.transport-button svg{height:1.35rem;width:1.35rem}
	.big-play{width:3.2rem;height:3.2rem;display:grid;place-items:center;background:var(--music-accent);color:#fff;border-radius:50%;box-shadow:0 5px 14px var(--music-glow)}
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
	.queue-filters button[aria-pressed="true"]{border-color:var(--music-accent);background:color-mix(in srgb,var(--music-accent) 10%,var(--card-bg))}
	.queue-heading b{font-size:.68rem;background:var(--btn-regular-bg);border-radius:1rem;padding:.12rem .45rem;color:var(--music-accent)}
	.import-button{position:relative;display:flex;align-items:center;gap:.2rem;padding:.4rem .55rem;color:var(--music-accent);font-weight:700;font-size:.75rem;border-radius:.5rem;background:var(--btn-regular-bg);cursor:pointer}
	.import-button input{position:absolute;opacity:0;inset:0;width:100%;cursor:pointer}
	.import-button svg{width:.95rem;height:.95rem}
	.playlist{margin:.6rem 0 0;display:grid;gap:.2rem;padding:0;list-style:none;max-height:10rem;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
	.playlist li{display:flex;align-items:center;border:1px solid transparent;border-radius:.65rem}
	.playlist li.active{background:color-mix(in srgb,var(--music-accent) 9%,var(--card-bg));border-color:var(--music-border)}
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
	@media(max-width:700px){
		.spring-music{left:.65rem;bottom:max(.65rem,env(safe-area-inset-bottom));}
		.dock{max-width:calc(100vw - 1.3rem);padding:.25rem;gap:.2rem;border-radius:.95rem}
		.launcher-art{width:2.3rem;height:2.3rem;border-radius:.75rem}
		.launcher-copy strong{max-width:9rem;font-size:.8rem}
		.launcher-copy small{font-size:.62rem}
		.dock-play{width:2.3rem;height:2.3rem;border-radius:.72rem}
		.music-panel{width:min(21rem,calc(100vw - 1.3rem));max-height:calc(100dvh - 5.1rem - env(safe-area-inset-bottom));padding:.9rem}
	}
	@media(prefers-reduced-motion:reduce){.music-panel,.spinning .record{animation:none}}
</style>
