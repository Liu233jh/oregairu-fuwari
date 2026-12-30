/** A single opt-in analyser for the existing player. Never plays/loads audio itself. */
type Spectrum = { context: AudioContext; analyser?: AnalyserNode; data?: Uint8Array<ArrayBuffer>; connecting?: Promise<void> };
const graph = new WeakMap<HTMLAudioElement, Spectrum>();

export function spectrumBins(data: Uint8Array): number[] {
 return Array.from({length:64},(_,i)=>{
  // Same 64 equal frequency-band readings as the source display; average actual bins only.
  const start=Math.floor(i/64*data.length),end=Math.max(start+1,Math.floor((i+1)/64*data.length));
  let sum=0,count=0;for(let j=start;j<Math.min(end,data.length);j++){sum+=data[j];count++;}
  return count?sum/(255*count):0;
 });
}

export function prepareWallpaperSpectrum(audio: HTMLAudioElement | null | undefined, requested: boolean): void {
 if(!audio)return;
 let item=graph.get(audio);
 if(!item && !requested)return;
 try{
  if(!item){
   const Context=window.AudioContext || (window as Window & {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
   if(!Context)return;
   item={context:new Context()};graph.set(audio,item);
  }
  const state=item;
  // Resume in the caller's explicit interaction, including subsequent ordinary music playback.
  const resumed=state.context.state==="running"?Promise.resolve():state.context.resume();
  if(state.analyser){void resumed.catch(()=>{});return;}
  if(state.connecting){void resumed.catch(()=>{});return;}
  state.connecting=resumed.then(()=>{
   if(state.context.state!=="running" || state.analyser)return;
   const analyser=state.context.createAnalyser();analyser.fftSize=128;analyser.smoothingTimeConstant=.78;
   // Build the destination route before attaching the media source, and do so only after resume.
   analyser.connect(state.context.destination);
   const source=state.context.createMediaElementSource(audio);source.connect(analyser);
   state.analyser=analyser;state.data=new Uint8Array(analyser.frequencyBinCount);
  }).catch(()=>{}).finally(()=>{state.connecting=undefined;});
 }catch{/* unsupported browser: let native music playback continue */}
}
export function releaseWallpaperSpectrum(audio:HTMLAudioElement|undefined):void{
 if(!audio)return;
 const state=graph.get(audio);if(state){graph.delete(audio);void state.context.close().catch(()=>{});}
}
export function readWallpaperSpectrum(audio: HTMLAudioElement | null): number[] | null {
 if(!audio || audio.paused || audio.ended || audio.muted || audio.volume===0)return null;
 const state=graph.get(audio);
 if(!state?.analyser || !state.data || state.context.state!=="running")return null;
 state.analyser.getByteFrequencyData(state.data);
 return spectrumBins(state.data);
}
export function isWallpaperSpectrumRequested():boolean {
 return Boolean(document.querySelector('[data-wallpaper-scene="ensemble"][data-wallpaper-motion-enabled="true"]'));
}
