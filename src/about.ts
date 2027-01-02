import { escapeText, icon, node } from './ui.ts';
import { benchmark } from './guide.ts';
import { cacheName } from './weights.ts';
import models from '../models.lock.json';
import trust from '../public/trust.json';

const link = (url:string,label:string) => '<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';
const help = (name:string,label:string) => '<button data-info="'+name+'">'+label+' '+icon('right')+'</button>';
const about: Record<string,[string,string]> = {
  method:['How it works',`
    <p>Choose a file or try an example. You can inspect a result without creating an account. Select <strong>History only</strong> for a smaller check without pixel models. An original usually contains more evidence than a screenshot.</p>
    <h3>1. Read the signed history</h3>
    <p>Where available, a Content Credential can say who signed the file and whether they recorded AI creation, an AI edit or a camera capture.</p>
    <h3>2. Check the pixels</h3>
    <p><strong>Lite</strong> uses one model to save memory. If a trusted signature confirms AI creation or editing, Lite stops before downloading a pixel model. Otherwise it checks three parts of a photo or up to six video frames. It can flag a pattern for review, but cannot give a strong pixel verdict.</p>
    <p><strong>Standard</strong> checks up to six video frames with two models. <strong>Extended</strong> checks up to twelve, or adds a third model for photos. A third opinion can catch false alarms, but can also miss generated images.</p>
    <p>Each model examines the image and a temporary JPEG. You can see both scores, which part they saw, and whether their readings change. On a video, select a frame to inspect its readings.</p>
    <h3>3. Follow up on uncertainty</h3>
    <p>Look for a source file, inspect a different crop or run a third model on a photo. A detector cannot settle a dispute by itself.</p>
    ${help('pixels','Pixel checks')}${help('credentials','Signatures')}${help('frames','Video sampling')}
    <h3>Received a JSON report?</h3>
    <p>You can check whether a saved report refers to your copy of a file. In the main window, choose Match a report or drop the JSON and media together.</p>`],
  pixels:['Pixel analysis',`
    <p>The models look for visual patterns learned from photographs and generated images. A score is a model response on a 0–100 scale. A reading of 90 does <strong>not</strong> mean a 90% chance the file is AI.</p>
    <h3>Two views of the same file</h3>
    <p>We test each model on the original pixels and on a temporary JPEG at quality 75. On large images we also reduce the JPEG to 2,048 pixels on its longer side. A large change can mean the model is reacting to processing.</p>
    <h3>Look beyond the center</h3>
    <p>For still pictures we also move the first model’s view to two sides. Large differences may point to an unreliable result. The outlined areas are inputs to a classifier. They do not locate edits.</p>
    <h3>When to trust a signal</h3>
    <p>For a strong pixel signal, at least two models must run and all must stay high in both versions. A pattern across three regions can trigger a possible signal. So can a very high center reading with support from one other view or model. Both need to survive compression. A low result cannot guarantee a photograph came from a camera.</p>
    ${help('results','Test results')}${help('limits','Limits')}`],
  credentials:['Content Credentials',`
    <p>A Content Credential is a signed statement about a file. FrameAssay uses the C2PA SDK to check the active record against the media and two local trust lists. It shows the issuer and the recorded action when supported.</p>
    <h3>Missing or unverified</h3>
    <p>Many cameras never add a credential. Apps can also discard one when sharing. A failure may mean an expired certificate, a changed file, or an issuer outside our list. None of these proves AI use.</p>
    <h3>Who made this file?</h3>
    <p>A trusted signer can record the use of generated media. Even then, the exact model or prompt may be unknown. Pixel scores and visible marks cannot reliably tell Gemini, Flow, Nano Banana or ChatGPT apart.</p>
    <p>We use the ${link(trust.repository+'/tree/'+trust.revision+'/trust-list','C2PA issuer and timestamp lists')}. We do not fetch remote records or query live revocation services.</p>
    ${help('providers','Provider verification')}`],
  frames:['Video timeline',`
    <p>We check the video’s signed history and sample pictures across its duration. We don’t analyze voices or sound.</p>
    <h3>Which frames are checked?</h3>
    <p>Lite and Standard split a clip into up to six intervals. A wider scan uses up to twelve. Within each interval the app looks at up to three moments and prefers a detailed frame with a change in the scene.</p>
    <p>Each chosen frame is reduced to at most 1,280 pixels on its long side and checked again after compression. A recurring signal must appear in both halves of the clip. Select a marked moment to see the individual evidence. Similar frames count once. Select a thumbnail to see the exact requested time and scores.</p>
    <h3>What could be missed?</h3>
    <p>Short edits may fall between samples. A sequence of genuine photos can still have artificial motion or narration. These checks cannot authenticate a speaker or detect every face swap.</p>`],
  privacy:['Files stay on this device',`
    <p>Your browser decodes and checks the file. The two standard models and optional third model load from this copy of FrameAssay. No media is uploaded to an analysis service.</p>
    <h3>What is saved?</h3>
    <p>The app remembers your theme. The web version can also keep verified model files for faster repeat checks. A first full check needs up to 116 MB of downloads. The optional third model adds 181 MB. Your media and results are never added to this cache.</p>
    <div id="storage" hidden><button class="text-action" id="clearModels">Remove cached models</button><p id="cacheStatus" role="status"></p></div>
    <p>A downloaded report contains technical readings, a file fingerprint and any verified issuer. It omits the original filename, pictures, audio and GPS location. Share it carefully. A fingerprint can identify a matching file.</p>
    <h3>Outside links</h3>
    <p>Opening another provider is optional. Your selection is never attached to that link.</p>`],
  providers:['Provider verification',`
    <p>A visible sparkle is a clue anyone can add. Invisible marks such as Google SynthID require a compatible verifier. FrameAssay does not claim to decode those marks.</p>
    <h3>Google images and clips</h3>
    <p>${link('https://support.google.com/gemini/answer/16722517?hl=en','See Google’s verification instructions')} or ${link('https://gemini.google.com/','open Gemini')} for a separate check where available.</p>
    <h3>OpenAI images</h3>
    <p>${link('https://openai.com/verify/','Open OpenAI’s verifier')} for supported images. A missing result leaves the source unresolved.</p>
    <p><strong>These are external sites.</strong> You would have to share your file with the provider yourself. FrameAssay sends nothing.</p>`],
  limits:['What can go wrong?',`
    <p>Use FrameAssay for leads. Always check the original context before making a consequential decision about someone.</p>
    <h3>False alarms</h3>
    <p>Noise removal, strong filters, screenshots, animation, low detail, text, digital art and unusual textures can resemble generated imagery. A model can also fail on ordinary photographs.</p>
    <h3>Missed generations</h3>
    <p>New generators, small edits, cropped images and re-encoded media can evade detection. The video check only considers selected frames. It cannot detect all manipulation, verify audio or prove an event occurred.</p>
    <h3>Reading the report</h3>
    <p>“Inconclusive” is a result. “No clear AI signal” does not establish authenticity. Trusted provenance describes an assertion by the signer. Even a real camera may photograph a generated picture.</p>
    ${help('results','Test results')}${help('providers','Provider checks')}`],
  sources:['Models & licenses',`
    <p>FrameAssay pairs two image detectors with a C2PA verifier. You can also add Smaug to a photo check. Model weights are pinned by version and checked before use.</p>
    ${models.map(m=>'<h3>'+link('https://huggingface.co/'+m.source+'/tree/'+m.revision,m.name)+'</h3><p>'+m.source.split('/')[0]+' · '+ Math.round(m.bytes/1e6)+' MB · '+m.license+'</p>').join('')}
    <h3>Runtime</h3>
    <p>ONNX Runtime Web and the Content Authenticity Initiative’s C2PA Web SDK. IBM Plex Sans and IBM Plex Mono by IBM.</p>
    <h3>Examples</h3>
    <p>Red fox from Unsplash. Reading room and river eagle from ash12321’s Nano Banana Pro set. Snow leopard from Rapidata’s Veo 3.1 collection. Astronaut portrait from NASA via scikit-image.</p>
    <p><a href="./notices.txt" target="_blank" rel="noopener">Read the license notices</a></p>`],
  save:['Save report',`<p>The file includes the result, its limitations and a fingerprint of the media. It leaves out your filename, images, audio and location.</p>
    <button class="save-choice" data-save="html"><span><strong>Readable report</strong>Open offline in a browser, print or save as PDF.</span>${icon('down')}</button>
    <button class="save-choice" data-save="json"><span><strong>JSON data</strong>Inspect exact scores, model versions and the checks performed.</span>${icon('down')}</button>
    <p>Anyone with the original can match its fingerprint. The report itself is unsigned.</p>`],
  savePair:['Save comparison',`<p>Keep both findings together. The report includes file fingerprints, dimensions and the difference between the previews where available.</p>
    <button class="save-choice" data-pair-save="html"><span><strong>Readable report</strong>See the results side by side, print or save as PDF.</span>${icon('down')}</button>
    <button class="save-choice" data-pair-save="json"><span><strong>JSON data</strong>Get both sets of scores and the exact comparison measurement.</span>${icon('down')}</button>
    <p>The report leaves out images and filenames. Anyone who has a copy of a file can match its fingerprint. The report itself is unsigned.</p>`],
  results:['Test results',`
    <label class="run-choice">Test
      <select id="breakdownMethod">
        <option value="fresh">Standard · 1,195 files</option>
        <option value="previous">Previous · 1,195 files</option>
        <option value="gpt">GPT Image 2 · now</option>
        <option value="gptBefore">GPT Image 2 · previous</option>
        <option value="standard">Standard · 336 files</option>
        <option value="lite">Lite · 336 files</option>
        <option value="extended">Extended · 336 files</option>
        <option value="dev">Originals · earlier set</option>
        <option value="jpeg75">JPEG · earlier set</option>
      </select>
    </label>
    <div id="breakdown" aria-live="polite"></div>
    <h3>Which results count as flags?</h3>
    <p>Signed AI means a verified record declared AI generation or editing. We count signed AI and strong signals. The chart lets you include possible signals too.</p>
    <p>Inconclusive covers disagreement, sensitivity to processing and too little detail. A low signal cannot verify a camera capture.</p>
    <h3>What the sample can tell us</h3>
    <p>We used the 1,195 files to refine photo checks. The video rule was already fixed. We then tested the final photo rule on a separate 400 files. Chrome decoded the media and native ONNX Runtime scored it. We repeated 140 checks in the browser. The 336-file mode comparison and the older JPEG test use development data. Labels can be wrong and familiar collections can overstate performance.</p>
    <p>${link('./field.txt','New files by source')} · ${link('./validation.txt','Mode comparison')} · ${link('./trials.txt','Earlier test runs')} · ${link('./evaluation.txt','Standard results by source')}</p>
    ${help('limits','Limits')}`]
};

function metrics(method:string) {
  const run=benchmark(method);
  const labels=[
    ['signed','Signed AI'],['high','Strong'],['possible','Possible'],
    ['low','Low signal'],['uncertain','Inconclusive'],['n','Total']
  ] as const;
  function table(offset:number,caption:string,description:string) {
    const a=run.rows[offset],b=run.rows[offset+1];
    if (!a || !b) return '';
    return '<h3>'+caption+'</h3><p>'+escapeText(description)+'</p>'+
      '<table class="test-table" aria-label="'+caption+' by outcome"><thead><tr><th scope="col">Outcome</th>'+
      '<th scope="col" aria-label="'+escapeText(a.group)+'">AI</th>'+
      '<th scope="col" aria-label="'+escapeText(b.group)+'">Camera</th></tr></thead><tbody>'+
      labels.map(([key,label])=>'<tr><th scope="row">'+label+'</th><td>'+a[key]+'</td><td>'+b[key]+'</td></tr>').join('')+
      '</tbody></table>';
  }
  return table(0,'Images',run.images)+(run.video?table(2,'Video',run.video):'');
}

export function setupDialogs() {
  const dialog = node<HTMLDialogElement>('more');
  const article = node('article');
  let id = 0;
  document.addEventListener('click',async event => {
    const key = (event.target as Element).closest<HTMLElement>('[data-info]')?.dataset.info;
    if (!key || !Object.hasOwn(about,key)) return;
    const serial = ++id;
    const [title,text] = about[key]!;
    node('modalTitle').textContent = title;
    article.innerHTML = text;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    node('close').focus({preventScroll:true});
    if (key==='privacy' && location.protocol==='https:' && 'caches' in window) {
      const group=node('storage');
      const status=node('cacheStatus');
      const button=node<HTMLButtonElement>('clearModels');
      try {
        if (await caches.has(cacheName)) {
          const cached=await caches.open(cacheName);
          const keys=await cached.keys();
          if (keys.length===0 || id!==serial) return;
          group.hidden=false;
          status.textContent=keys.length+' model '+(keys.length===1?'file':'files')+' stored in the app cache.';
          button.onclick=async()=>{
            button.disabled=true;
            try {
              await caches.delete(cacheName);
              status.textContent='Model cache cleared. The next check may download these files again.';
              button.hidden=true;
            } catch {
              button.disabled=false;
              status.textContent='Your browser prevented access to storage.';
            }
          };
        }
      } catch { group.hidden=true; }
    }
    if (key === 'results') {
      const method=node<HTMLSelectElement>('breakdownMethod');
      method.value=node<HTMLSelectElement>('testMethod').value;
      const refresh=()=>{node('breakdown').innerHTML=metrics(method.value);};
      method.onchange=refresh;
      refresh();
    }
  });
  node('close').onclick = () => dialog.close();
  dialog.onclick = event => {
    if (event.target === dialog) {
      const b = dialog.getBoundingClientRect();
      if (event.clientX<b.left || event.clientX>b.right || event.clientY<b.top || event.clientY>b.bottom) dialog.close();
    }
  };
}
