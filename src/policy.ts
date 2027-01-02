import type { Clip, Frame, Measurement, Credential, Decision, Mode, ModelID, PixelReport, Result } from './types.ts';

export const ruleVersion = '1.5';
export const modelIDs = (mode: Mode): ModelID[] => mode === 'lite' ? ['frontier'] : mode === 'extended'
  ? ['frontier', 'pe_small', 'smaug'] : ['frontier', 'pe_small'];

export const frameMode = (mode: Mode) => mode === 'lite' ? 'lite' : 'standard';

const floor = (m: Measurement) => Math.min(m.primary, m.resaved);
const stable = (m: Measurement) => Math.abs(m.primary - m.resaved) <= 0.35;

// Use the weaker pass at each location. One local peak cannot carry a photo.
// Crops overlap, so even six high readings still count as one model.
function spatialSignal(center: Measurement, sides: Measurement[], dissent: boolean) {
  if (sides.length !== 2 || sides.some(m=>m.id !== center.id || !stable(m) ||
      ![m.primary,m.resaved].every(v=>Number.isFinite(v) && v>=0 && v<=1))) return false;
  const values = [floor(center), ...sides.map(floor)];
  if (dissent) return values.every(v=>v>=0.9);
  return values.every(v=>v>=0.8) && values.filter(v=>v>=0.9).length>=2;
}

export function band(score: number, id: ModelID) {
  if (score >= (id === 'frontier' ? 0.85 : 0.8)) return 'high';
  if (score <= 0.2) return 'low';
  return 'middle';
}

// Both passes must agree. Report the evidence that was actually measured.
// No averaging across non-independent models, encodings or adjacent frames.
export function pixelDecision({ measurements, failed, limitations, views }: PixelReport, mode: Mode): Decision {
  if (limitations.length > 0) {
    return { kind: 'unknown', title: 'Too little reliable detail', detail: limitations.join(' ') };
  }
  const expected = modelIDs(mode);
  const valid = measurements.filter(m => [m.primary, m.resaved].every(n => Number.isFinite(n) && n >= 0 && n <= 1));
  if (failed.length || measurements.length !== expected.length || valid.length !== expected.length || !expected.every(id => valid.some(m => m.id === id))) {
    return { kind: 'unknown', title: 'Pixel check incomplete',
      detail: 'A model could not finish. Try again with the complete download and enough free memory.' };
  }
  if (valid.some(m => Math.abs(m.primary - m.resaved) > 0.35)) {
    return { kind: 'mixed', title: 'Sensitive to compression',
      detail: 'At least one score shifted by over 35 points on a JPEG copy. Ask for the original before drawing a conclusion.' };
  }
  const high = valid.filter(m => band(m.primary, m.id) === 'high' && band(m.resaved, m.id) === 'high');
  const low = valid.filter(m => band(m.primary, m.id) === 'low' && band(m.resaved, m.id) === 'low');
  const primary = valid.find(m => m.id === 'frontier')!;
  const sidesAgree = (test: (m: number) => boolean) => views.length === 2 &&
    views.every(m => m.id === 'frontier' && [m.primary,m.resaved].every(v=>Number.isFinite(v) && v>=0 && v<=1 && test(v)));
  if (high.includes(primary) && sidesAgree(v=>v<=0.2)) {
    return {kind:'mixed',title:'Sensitive to cropping',
      detail:'The central view showed an AI signal, but the same model scored both side views low. Check the original and the wider context.'};
  }
  if (mode === 'lite') {
    const frame = views.length === 0;
    if (frame ? floor(primary)>=0.95 : spatialSignal(primary,views,false)) {
      return {kind:'possible',title:'Possible AI signal',detail:frame
        ? 'One model scored this frame high before and after compression. Check nearby moments for context.'
        : 'One model found a pattern across the center and both sides before and after compression. Check with another source.'};
    }
    if (low.length && (frame || sidesAgree(v=>v<=0.2))) return {kind:'weak',title:'No clear AI signal',
      detail:'One model gave low readings. This cannot rule out AI generation or editing.'};
    return {kind:'mixed',title:'Inconclusive',detail:'A single model could not find a consistent signal. Try Standard for a second opinion.'};
  }
  if (high.length === expected.length) return {
    kind:'strong', title:'Strong AI signal',
    detail:'Every model found patterns associated with generated images, even after JPEG compression. Real photos can also trigger this result.'
  };
  // A single model cannot yield a strong label merely by repeating the
  // same response at different positions. Name any disagreement explicitly.
  if (mode === 'standard' && Math.min(primary.primary,primary.resaved) >= 0.9 && sidesAgree(v=>v>=0.8)) {
    return {kind:'possible',title:'Possible AI signal',
      detail:'Community Forensics detected a pattern across the center and both sides, including after compression. '+
        (low.length ? 'The other model scored low. These readings conflict.' : 'The other model did not consistently confirm it.')};
  }
  if (spatialSignal(primary,views,mode==='extended' && low.length>0)) {
    return {kind:'possible', title:'Possible AI signal',
      detail:'One model found a persistent signal across three areas before and after compression. '+
        (low.length ? 'Other readings conflict. Treat this as a lead only.' : 'The models did not all agree. Check the original source.')};
  }
  // For a partial signal, require a second stable view or support from
  // another detector. Never infer a location for an edit from these crops.
  if (views.length===2 && sidesAgree(()=>true) && views.every(stable)) {
    const secondary = valid.find(m=>m.id==='pe_small')!;
    const [larger,smaller] = views.map(floor).sort((a,b)=>b-a);
    const across = floor(primary)>=0.7 && larger! >= 0.8 && smaller! >= 0.5 && floor(secondary)>=0.2;
    const localized = floor(primary)>=0.95 && (larger! >= 0.9 || floor(secondary)>=0.25);
    const dissent = mode==='extended' && (valid.some(m=>floor(m)<=0.2) ||
      views.some(m=>Math.abs(m.primary-m.resaved)>0.25));
    if (!dissent && (across || localized)) {
      return {kind:'possible',title:'Possible AI signal',
        detail:(across ? 'A pattern persisted across three regions after compression.'
          : 'The center scored high twice, with partial support from another reading.')+
          ' The models did not agree on a strong signal. Verify the source before acting.'};
    }
  }
  // The two strongest *distinct* views need not include the center. Compare
  // each location with itself after compression before ranking the views.
  if (mode==='standard' && sidesAgree(()=>true)) {
    const regions = [primary,...views].filter(stable).filter((m,i,all)=>
      m.window && all.findIndex(other=>other.window && other.window.x===m.window.x &&
        other.window.y===m.window.y && other.window.width===m.window.width &&
        other.window.height===m.window.height)===i);
    const scores = regions.map(floor).sort((a,b)=>b-a);
    if (scores.length>=2 && scores[0]!>=0.85 && scores[1]!>=0.5) {
      return {kind:'possible',title:'Possible AI signal',
        detail:'One region scored high and another showed a weaker pattern. Both persisted after compression. '+
          'These are overlapping views from a single model. Check the source before drawing a conclusion.'};
    }
  }
  if (high.length && low.length) return {kind:'mixed',title:'Models disagree',
    detail:'One model consistently signaled AI while another found very little evidence. The origin is uncertain.'};
  // Two stable votes can support a tentative result only when the third
  // stays out of the low band and both off-centre views corroborate it.
  if (mode === 'extended' && high.length === 2 && high.includes(primary) &&
      valid.every(m => Math.min(m.primary, m.resaved) > 0.2) && sidesAgree(v => v >= 0.8)) {
    return {kind:'possible', title:'Possible AI signal',
      detail:'Two of three models scored high on both versions. The side views agree, but the third model did not consistently confirm the signal.'};
  }
  if (high.includes(primary) && valid.every(m => Math.min(m.primary, m.resaved) >= 0.4)) return {
    kind:'possible', title:'Possible AI signal',
    detail:'The first model flagged both versions. The other readings give limited support. Look for independent evidence.'
  };
  if (low.includes(primary) && sidesAgree(v=>v>=0.8)) {
    return {kind:'mixed',title:'Sensitive to cropping',detail:'Both side views scored high where the center scored low. This cannot locate or confirm an edit.'};
  }
  if (low.includes(primary) && valid.every(m => Math.max(m.primary, m.resaved) < 0.5)) return {
    kind:'weak', title:'No clear AI signal',
    detail:'The first model scored low and the others stayed below midpoint. This cannot establish camera origin or rule out an AI edit.'
  };
  return { kind:'mixed', title:'Inconclusive',
    detail:'The readings do not give a consistent answer. Try a higher-resolution original or check the file with its suspected provider.' };
}

// Rescue a recurring signal only when it spans time and compression.
// Count distinct frames once, including inconclusive frames in the denominator.
export function persistentFrames(clip: Clip): Frame[] {
  const frames = clip.frames.filter(f=>f.repeatOf===undefined);
  const n = frames.length;
  if (n<4 || !(clip.duration>0)) return [];
  const candidates=frames.filter(f=>{
    const verdict=pixelDecision(f,frameMode(clip.mode));
    return verdict.kind!=='unknown' && verdict.kind!=='weak' && f.measurements.every(stable);
  });
  const above=(threshold:number)=>candidates.filter(f=>floor(f.measurements.find(m=>m.id==='frontier')!)>=threshold);
  const spansBothHalves=(hits:Frame[])=>hits.some(f=>f.time<clip.duration/2) && hits.some(f=>f.time>=clip.duration/2);
  const hits=above(0.95);
  if (clip.mode==='lite') return hits.length>=Math.ceil(n*0.8) && spansBothHalves(hits) ? hits : [];

  // Allow a few lower readings between peaks only when the other model
  // also supports the sequence. Keep low and skipped frames in n.
  const supported=(samples:Frame[])=>samples.length>=Math.ceil(n*2/3) && spansBothHalves(samples) &&
    samples.filter(f=>f.measurements.some(m=>m.id==='pe_small' && floor(m)>0.2)).length>=Math.ceil(n/2);
  if (supported(hits)) return hits;
  // The six-frame fallback produced a false flag on a longer timeline.
  if (clip.mode!=='standard' || hits.length<Math.ceil(n/2)) return [];
  const sustained=above(0.85);
  return supported(sustained) ? sustained : [];
}

export function videoDecision(clip: Clip): Decision {
  const unique = clip.frames.filter(f => f.repeatOf === undefined);
  const labels = unique.map(f => pixelDecision(f, frameMode(clip.mode)).kind);
  const usable = labels.filter(k => k !== 'unknown').length;
  const strong = labels.filter(k => k === 'strong').length;
  const support = strong + labels.filter(k => k === 'possible').length;
  const low = labels.filter(k => k === 'weak').length;
  const n = unique.length;
  if (usable < 2 || usable < Math.ceil(n * 2 / 3)) return {
    kind:'unknown', title:'Too few usable frames',
    detail:'Repeated, low-detail or unreadable frames leave too little independent visual information. Try the original clip.'
  };
  if (strong >= Math.max(2, Math.ceil(0.6*n)) && !low) return {
    kind:'strong', title:'Repeated AI signals',
    detail:strong+' of '+n+' distinct samples gave a strong AI signal. The result covers those pictures, without testing motion, speech or the entire clip.'
  };
  if (clip.mode!=='lite' && support >= Math.max(2, Math.ceil(0.6*n)) && !low) return {
    kind:'possible', title:'Possible AI in the video',
    detail:support+' of '+n+' distinct samples showed possible or strong AI signals. Frame inspection alone cannot establish how the video was made.'
  };
  const recurring = low ? [] : persistentFrames(clip);
  if (recurring.length) return {
    kind:'possible', title:'Possible AI in the video',
    detail:'One model repeatedly scored high on '+recurring.length+' of '+n+' distinct frames across both halves, even after compression. '+
      (clip.mode==='lite' ? 'Only one model ran.' : 'The second model did not consistently confirm it.')+' Check the marked moments.'
  };
  if (!support && low >= Math.ceil(n * 0.8)) return {
    kind:'weak', title:'No clear AI signal',
    detail:low+' of '+n+' distinct samples had low readings. Generated frames, face edits and changes between samples can go undetected.'
  };
  return {kind:'mixed', title:support ? 'Mixed signals across frames' : 'Inconclusive',
    detail:support ? support+' of '+n+' distinct samples showed possible or strong AI signals. Inspect those moments before drawing conclusions about the clip.'
      :'The sampled frames do not give a consistent answer. Check more moments or look for the source recording.'};
}

export function decide(report: Result, region = report.kind === 'image' && !!report.region): Decision {
  const c = report.credential;
  if (!region && c.status === 'trusted') {
    if (c.action === 'generated') return {kind:'signed-ai', title:'Signed as AI-generated',
      detail:'A verified record attached to this file says it was created with generative AI.'};
    if (c.action === 'edited') return {kind:'signed-edit', title:'Signed record of AI editing',
      detail:'The trusted signer recorded an AI edit or a composite that includes AI material. This can be a partial change.'};
    if (c.action === 'camera') return {kind:'signed-camera', title:'Signed camera capture',
      detail:'The signed history records a camera capture. It cannot rule out every edit or establish that the scene is genuine.'};
  }
  return report.kind === 'video' ? videoDecision(report) : pixelDecision(report, report.mode);
}

type Dict = Record<string, unknown>;
const obj = (x: unknown): Dict => x && typeof x === 'object' && !Array.isArray(x) ? x as Dict : {};
const list = (x: unknown): unknown[] => Array.isArray(x) ? x : [];
const label = (x: unknown) => typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,120) || undefined : undefined;

// Interpret only the active manifest. A thumbnail, previous ingredient, or an
// assertion with an unsupported namespace must not attribute the whole image.
export function interpretCredential(store: unknown): Credential {
  if (store === null) return { status: 'missing', action: 'unspecified' };
  const data = obj(store);
  const active = data.active_manifest;
  const manifests = obj(data.manifests);
  if (typeof active !== 'string' || !Object.hasOwn(manifests, active)) {
    return { status:'unavailable', action:'unspecified' };
  }
  const manifest = obj(manifests[active]);
  const signature = obj(manifest.signature_info);
  const state = data.validation_state;
  const errors = list(obj(obj(data.validation_results).activeManifest).failure);
  const codes = [...new Set([...list(data.validation_status), ...errors].map(x => label(obj(x).code)).filter((x): x is string => !!x))].slice(0,8);
  const status: Credential['status'] = state === 'Trusted' && errors.length === 0 && Object.keys(signature).length > 0 ? 'trusted'
    : state === 'Valid' ? 'untrusted' : state === 'Invalid' ? 'invalid' : 'unavailable';
  if (status !== 'trusted') return {status, codes, action:'unspecified'};
  let generated = false, edited = false, camera = false;
  for (const raw of list(manifest.assertions)) {
    const a = obj(raw);
    if (typeof a.label !== 'string' || !/^c2pa\.actions(?:\.v[1-9]\d*)?$/.test(a.label)) continue;
    for (const entry of list(obj(a.data).actions)) {
      const event = obj(entry);
      const tag = event.digitalSourceType;
      if (typeof tag !== 'string') continue;
      const type = /^https?:\/\/cv\.iptc\.org\/newscodes\/digitalsourcetype\/([A-Za-z]+)$/.exec(tag)?.[1];
      if (!type) continue;
      if (event.action === 'c2pa.created' && type === 'trainedAlgorithmicMedia') generated = true;
      else if (type === 'compositeWithTrainedAlgorithmicMedia' || type === 'trainedAlgorithmicMedia') edited = true;
      else if (event.action === 'c2pa.created' && type === 'digitalCapture') camera = true;
    }
  }
  return { status, action: generated ? 'generated' : edited ? 'edited' : camera ? 'camera' : 'unspecified',
    signer: label(signature.issuer), software: label(obj(list(manifest.claim_generator_info)[0]).name) };
}
