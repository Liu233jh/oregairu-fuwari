/** Sharing uses only a public archive identifier, never the current filter,
 * favorite scope, login state, user data, or the contents of local storage. */
export type PublicQuoteShare = {
 id: string;
 text: string;
 charName: string;
 provenanceLabel: string;
 attributionPending?: boolean;
};
type Resolver = (canonicalId: string) => PublicQuoteShare | undefined;
const validId = (id: string) => /^[fq]\d{4}$/.test(id);

export function quoteShareUrl(canonicalId: string, origin: string, quotePath = "/quotes/"): string {
 if (!validId(canonicalId)) throw new Error("无效语录编号");
 const base = new URL(origin);
 if (!["http:","https:"].includes(base.protocol) || base.username || base.password) throw new Error("无效站点地址");
 const link = new URL(quotePath, base.origin);
 if (link.origin !== base.origin) throw new Error("无效站内路径");
 // Never reuse location.search or the user's current archive filters.
 link.search = "";
 link.hash = "";
 link.searchParams.set("quote", canonicalId);
 return link.href;
}

export function quoteShareMarkup(id: string): string {
 if (!validId(id)) return "";
 return `<button type="button" class="q-share-btn" data-qshare="${id}" title="复制该条语录的分享链接" aria-label="复制该条语录的分享链接"><svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M10 13a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-6-5.3L11 7m2 4a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 6 5.3L12 17"/></svg><span>复制链接</span></button>`;
}

let resolveQuote: Resolver | undefined;
let archivePath = "/quotes/";
let bound = false;
let activeDialog: HTMLDialogElement | null = null;

function restoreFocus(id: string) {
 const fallback = document.getElementById("q-list-title");
 const next = [...document.querySelectorAll<HTMLButtonElement>(".archive-quotes [data-qshare]")].find(el=>el.dataset.qshare===id);
 if (next?.isConnected) next.focus({preventScroll:true});
 else if (fallback?.isConnected) { fallback.tabIndex = -1; fallback.focus({preventScroll:true}); }
}

function disposeDialog(dialog: HTMLDialogElement, id: string, focus = true) {
 if (activeDialog !== dialog) return;
 activeDialog = null;
 if (dialog.open && typeof dialog.close === "function") dialog.close();
 dialog.remove();
 if (focus) restoreFocus(id);
}

/** Try the clipboard only after the user's explicit button click. The readonly
 * field remains usable when permissions, browser, or iframe deny clipboard. */
export async function copyShareLink(value: string, clipboard: Pick<Clipboard,"writeText"> | undefined, legacyCopy: ()=>boolean): Promise<boolean> {
 if (clipboard) {
  try { await clipboard.writeText(value); return true; } catch { /* secure/permission fallback */ }
 }
 try { return legacyCopy(); } catch { return false; }
}

function showShareCard(item: PublicQuoteShare) {
 if (activeDialog?.isConnected) return;
 const host = document.querySelector<HTMLElement>(".archive-quotes");
 if (!host) return;
 const link = quoteShareUrl(item.id, location.origin, archivePath);
 const dialog=document.createElement("dialog");
 dialog.className="q-share-dialog";
 dialog.setAttribute("aria-labelledby","q-share-title");
 dialog.setAttribute("aria-modal","true");
 // This template is constant. All public quote strings are assigned as text.
 dialog.innerHTML=`<div class="q-share-shell">
   <header><div><span class="q-share-kicker">OREGAIRU / QUOTE ARCHIVE</span><h2 id="q-share-title">分享这一刻</h2></div><button class="q-share-close" type="button" data-qshare-close aria-label="关闭分享卡">×</button></header>
   <figure class="q-share-card">
    <div class="q-share-card-index"><span>春物语录</span><span data-qshare-index></span></div>
    <div class="q-share-rule" aria-hidden="true"></div>
    <blockquote data-qshare-text></blockquote>
    <figcaption><strong data-qshare-person></strong><small data-qshare-proof></small></figcaption>
   </figure>
   <label for="q-share-link">这条语录的永久链接</label>
   <div class="q-share-link-row"><input id="q-share-link" type="url" readonly aria-label="语录分享链接"/><button type="button" data-qshare-copy>复制链接</button></div>
   <p class="q-share-result" role="status" aria-live="polite">正在复制…</p>
   <p class="q-share-note">分享卡仅包含公开语录与出处标记，不包含收藏或账户信息。</p>
  </div>`;
 const input=dialog.querySelector<HTMLInputElement>("#q-share-link")!;
 const status=dialog.querySelector<HTMLElement>(".q-share-result")!;
 dialog.querySelector<HTMLElement>("[data-qshare-index]")!.textContent="档案编号 "+item.id;
 dialog.querySelector<HTMLElement>("[data-qshare-text]")!.textContent="「"+item.text+"」";
 dialog.querySelector<HTMLElement>("[data-qshare-person]")!.textContent=item.charName+(item.attributionPending?"（归属待核）":"");
 dialog.querySelector<HTMLElement>("[data-qshare-proof]")!.textContent=item.provenanceLabel;
 input.value=link;
 host.append(dialog);
 activeDialog=dialog;
 const finish=()=>disposeDialog(dialog,item.id);
 dialog.addEventListener("close",finish,{once:true});
 dialog.querySelector("[data-qshare-close]")?.addEventListener("click",finish);
 dialog.addEventListener("click",event=>{
  if(event.target!==dialog)return;
  const box=dialog.getBoundingClientRect(),click=event as MouseEvent;
  if(click.clientX<box.left||click.clientX>box.right||click.clientY<box.top||click.clientY>box.bottom)finish();
 });
 let fallback=false;
 try { dialog.showModal(); } catch {
  // Old browsers and constrained embedded contexts still get a visible card.
  fallback=true;dialog.classList.add("q-share-fallback");dialog.setAttribute("open","");
 }
 if(fallback) dialog.addEventListener("keydown",event=>{
  if(event.key==="Escape"){event.preventDefault();finish();return;}
  if(event.key!=="Tab")return;
  const controls=[...dialog.querySelectorAll<HTMLElement>("button,input")];
  const first=controls[0],last=controls.at(-1);
  if(event.shiftKey&&document.activeElement===first&&last){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last&&first){event.preventDefault();first.focus();}
 });
 function selectLink() {
  input.focus({preventScroll:true});input.select();
  input.setSelectionRange?.(0,input.value.length);
 }
 const copy = async () => {
  status.textContent="正在复制…";
  const legacy=()=>{if(activeDialog!==dialog||!dialog.isConnected)return false;selectLink();return typeof document.execCommand==="function"&&document.execCommand("copy");};
  let clipboard: Pick<Clipboard,"writeText"> | undefined;
  try { clipboard=navigator.clipboard; } catch { /* restricted embedded browser */ }
  const copied=await copyShareLink(link,clipboard,legacy);
  if(activeDialog!==dialog||!dialog.isConnected)return;
  status.textContent=copied?"链接已复制，发送给朋友即可打开这条语录。":"浏览器未允许自动复制，链接已选中，请长按或使用系统复制。";
  if(!copied)selectLink();
 };
 dialog.querySelector("[data-qshare-copy]")?.addEventListener("click",()=>void copy());
 input.addEventListener("click",selectLink);
 dialog.querySelector<HTMLButtonElement>("[data-qshare-close]")?.focus({preventScroll:true});
 // The first click is the copy action. The preview and manual field are simply
 // confirmation/fallback and are never account-gated.
 void copy();
}

/** Called after the archive's public data has been resolved; the one delegated
 * listener survives card rerenders and Swup, but its lookup is replaced. */
export function bindQuoteSharing(resolver: Resolver, quotePath = "/quotes/") {
 resolveQuote=resolver;
 archivePath=quotePath;
 if(bound)return;
 bound=true;
 document.addEventListener("click",event=>{
  const target=event.target;
  const button=target instanceof Element?target.closest<HTMLButtonElement>(".archive-quotes [data-qshare]"):null;
  if(!button||button.disabled)return;
  const item=resolveQuote?.(button.dataset.qshare||"");
  if(!item||!validId(item.id))return;
  if(activeDialog&&!activeDialog.isConnected)activeDialog=null;
  showShareCard(item);
 });
 document.addEventListener("swup:content:replace",()=>{
  // The dialog lives inside main, not in the persistent global layout.
  if(activeDialog&&!activeDialog.isConnected)activeDialog=null;
 });
}
