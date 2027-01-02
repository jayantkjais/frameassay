import type { Credential, Format } from './types.ts';

export interface HistoryCheck {
  digest: string;
  credential: Credential;
  format: Format;
}

export async function signedHistory(file:File,signal:AbortSignal):Promise<HistoryCheck> {
  signal.throwIfAborted();
  const worker=new Worker(new URL('./signed-worker.js',import.meta.url),{type:'module'});
  let stop=()=>{};
  try {
    return await new Promise<HistoryCheck>((resolve,reject)=>{
      const abort=()=>reject(signal.reason);
      const failed=()=>reject(new Error('Could not read the signed history. Check your connection or try the offline app.'));
      const timer=setTimeout(failed,90000);
      stop=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);};
      signal.addEventListener('abort',abort,{once:true});
      worker.onerror=worker.onmessageerror=failed;
      worker.onmessage=({data}:MessageEvent<{result?:HistoryCheck}>)=>{
        if (data.result) resolve(data.result);
        else failed();
      };
      worker.postMessage(file);
    });
  } finally { stop();worker.terminate(); }
}
