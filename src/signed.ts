import { credentialText } from './report.ts';
import { icon, node, escapeText } from './ui.ts';
import type { Credential, Format } from './types.ts';
import trust from '../public/trust.json';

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

function title(credential:Credential) {
  switch(credential.status) {
    case 'missing':return 'No signed history found';
    case 'invalid':return 'The record failed validation';
    case 'unavailable':return 'History unavailable';
    case 'untrusted':return 'The issuer is unverified';
    case 'trusted':return {
      generated:'Signed as AI-generated',
      edited:'Signed record of AI editing',
      camera:'Signed camera capture',
      unspecified:'Verified signed record'
    }[credential.action];
  }
}

export function renderHistory(result:HistoryCheck) {
  const c=result.credential;
  const heading=title(c);
  const body=credentialText(c)[1];
  const panel=node('analysis');
  const trusted=c.status==='trusted';
  panel.innerHTML='<div class="outcome '+(trusted?'cool':'neutral')+'">'+
    '<div class="row"><p>Signed history only</p><button class="text-action" data-reset>'+icon('close')+' Clear</button></div>'+
    '<h1 id="outcome" tabindex="-1">'+heading+'</h1>'+
    (trusted&&c.signer ? '<p class="source">'+escapeText(c.signer)+'</p>':'')+
    '<p class="finding">'+body+'</p><button class="text-action fresh" data-info="credentials">How signatures work '+icon('right')+'</button></div>'+
    '<p class="finding">No pixel models ran. You can also check the visible content for AI signals.'+
    (location.protocol==='https:'?' The first full check needs about 106 MB more.':'')+'</p>'+
    '<div class="actions"><button class="button primary" id="fullCheck">Full check '+icon('arrow')+'</button>'+
    '<button class="button secondary" data-choose>'+icon('up')+' New file</button></div>'+
    '<button class="text-action fresh" id="saveHistory">'+icon('down')+' Save history as JSON</button>'+
    '<p class="caution">The unsigned report includes a file fingerprint. Anyone with the file can match it.</p>';
  node('saveHistory').onclick=()=>{
    const text=JSON.stringify({schema:'frameassay/signed-history/v1',...result,trustLists:trust,
      remoteLookups:false,pixelModelsRun:false},null,2)+'\n';
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    link.download='frameassay-'+result.digest.slice(0,12)+'-history.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),15000);
  };
  node('outcome').focus({preventScroll:true});
  return heading;
}
