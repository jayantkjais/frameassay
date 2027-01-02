import type { Clip, Credential, Decision, Mode, ModelID, PixelReport, Result } from './types.ts';

export const ruleVersion = '1.2';
export const modelIDs = (mode: Mode): ModelID[] => mode === 'extended'
  ? ['frontier', 'pe_small', 'smaug'] : ['frontier', 'pe_small'];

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

export function videoDecision(clip: Clip): Decision {
  const unique = clip.frames.filter(f => f.repeatOf === undefined);
  const labels = unique.map(f => pixelDecision(f, 'standard').kind);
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
  if (support >= Math.max(2, Math.ceil(0.6*n)) && !low) return {
    kind:'possible', title:'Possible AI in the video',
    detail:support+' of '+n+' distinct samples showed possible or strong AI signals. Frame inspection alone cannot establish how the video was made.'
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
