/** Distinguish an unavailable index from a successful zero-hit search. The
 * query UI must recover even if a resource request never settles. */
export async function settleSearchTask<T>(task: Promise<T[]>, limit=12000): Promise<{items:T[];failed:boolean}> {
 let timer: ReturnType<typeof setTimeout>|undefined;
 try {
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Search index timed out')),limit)});
  const items=await Promise.race([task,deadline]);
  return {items,failed:false};
 } catch { return {items:[],failed:true}; }
 finally {clearTimeout(timer);}
}
