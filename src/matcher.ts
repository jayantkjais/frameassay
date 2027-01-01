import { matchingFiles, mediaDigest, readReferences } from './match.ts';
import { node } from './ui.ts';

type References=Awaited<ReturnType<typeof readReferences>>;
type Slot='report'|'media';

export function setupMatcher() {
  const dialog=node<HTMLDialogElement>('match');
  const result=node('matchResult');
  const entries=node('matchPrints');
  const details=node<HTMLDetailsElement>('matchDetails');
  const jobs={report:0,media:0};
  let report:References|undefined;
  let media:string|undefined;

  function show() {
    details.open=false;
    entries.replaceChildren();
    details.hidden=!report && !media;
    const fingerprints=report?.slice()??[];
    if (media) fingerprints.push({label:'Selected file',digest:media});
    for (const {label,digest} of fingerprints) {
      const dt=document.createElement('dt');
      const dd=document.createElement('dd');
      dt.textContent=label;
      dd.textContent=digest;
      entries.append(dt,dd);
    }
    result.replaceChildren();
    if (!report || !media) return;
    const matches=matchingFiles(report,media);
    const title=document.createElement('strong');
    title.textContent=matches.length?'Fingerprint matches':'Different fingerprints';
    result.append(title,matches.length
      ? matches.join(' and ')+' · The selected file has the SHA-256 fingerprint listed here. Anyone can edit a report. Check the file yourself before relying on its findings.'
      : 'This file matches none of the listed fingerprints. Resizing, editing metadata or saving a new copy can change the bytes.');
  }

  function prepare(slot:Slot) {
    const input=node<HTMLInputElement>('pick-'+slot);
    const button=node<HTMLButtonElement>('choose-'+slot);
    const line=node('file-'+slot);
    const initial=line.textContent;
    const reset=()=>{
      jobs[slot]++;
      input.value='';
      line.textContent=initial;
      if (slot==='report') report=undefined;
      else media=undefined;
    };
    const choose=async(file:File)=>{
      reset();
      show();
      const id=jobs[slot];
      line.textContent=slot==='report'?'Reading fingerprints…':'Computing fingerprint…';
      try {
        if (slot==='report') {
          const data=await readReferences(file);
          if (jobs[slot]!==id) return;
          report=data;
        } else {
          const digest=await mediaDigest(file);
          if (jobs[slot]!==id) return;
          media=digest;
        }
        const name=document.createElement('bdi');
        name.textContent=file.name;
        line.replaceChildren(name);
        show();
      } catch (error) {
        if (jobs[slot]!==id) return;
        line.textContent=error instanceof Error && !(error instanceof DOMException)
          ?error.message:'Could not read this file. Select it again.';
      }
    };
    input.onchange=()=>{
      const file=input.files?.[0];
      if(file) void choose(file);
    };
    button.onclick=()=>input.click();
    return {choose,reset};
  }

  const reportPicker=prepare('report');
  const mediaPicker=prepare('media');
  function open() {
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    node('matchDismiss').focus({preventScroll:true});
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-match]')) {
    button.onclick=open;
  }
  node('matchDismiss').onclick=()=>dialog.close();
  dialog.onclose=()=>{
    if (dialog.open) return;
    reportPicker.reset();
    mediaPicker.reset();
    show();
  };
  return (json:File,other?:File)=>{
    open();
    void reportPicker.choose(json);
    if (other) void mediaPicker.choose(other);
  };
}
