import test from 'node:test';
import assert from 'node:assert/strict';
import { band, decide, interpretCredential, pixelDecision, videoDecision } from '../src/policy.ts';

const measurement = (id,primary,resaved=primary) => ({id,primary,resaved});
const pixels = (first,second,props={}) => ({
  measurements:[measurement('frontier',first),measurement('pe_small',second)],
  limitations:[],failed:[],views:[],sparkle:null,...props
});
const still = (first,second,props={})=>({...pixels(first,second),mode:'standard',kind:'image',
  credential:{status:'missing',action:'unspecified'},...props});
const check = (first,second,props)=>pixelDecision(pixels(first,second,props),'standard').kind;
const ai = pixels(.99,.92);
const low = pixels(.05,.1);
const clip = frames=>videoDecision({mode:'standard',frames}).kind;
const action = (type,event='c2pa.created')=>({
  action:event,digitalSourceType:'http://cv.iptc.org/newscodes/digitalsourcetype/'+type
});
function record(actions,validation_state='Trusted',label='c2pa.actions.v2') {
  return {active_manifest:'one',validation_state,validation_results:{activeManifest:{failure:[]}},
    manifests:{one:{signature_info:{issuer:'Example issuer'},assertions:[{label,data:{actions}}]}}};
}

test('model thresholds have defined endpoints',()=>{
  assert.equal(band(.85,'frontier'),'high');
  assert.equal(band(.8,'frontier'),'middle');
  assert.equal(band(.8,'pe_small'),'high');
  assert.equal(band(.2,'pe_small'),'low');
  assert.equal(check(.85,.8),'strong');
  assert.equal(check(.2,.49),'weak');
  assert.equal(check(.2,.5),'mixed');
  assert.equal(check(.9,.72),'possible');
  assert.equal(check(.99,.05),'mixed');
});
test('a large JPEG shift vetoes positive evidence',()=>{
  const p = pixels(.98,.96);
  p.measurements[0].resaved=.09;
  assert.equal(pixelDecision(p,'standard').kind,'mixed');
});
test('a partial inference cannot supply a verdict',()=>{
  assert.equal(pixelDecision(ai,'extended').kind,'unknown');
  assert.equal(check(.9,.99,{failed:['pe_small']}),'unknown');
  assert.equal(check(.9,.99,{limitations:['flat']}),'unknown');
  for(const bad of [NaN,Infinity,-1,1.1]) assert.equal(check(.9,bad),'unknown');
  assert.equal(check(.94,.92,{measurements:[ai.measurements[0],ai.measurements[0]]}),'unknown');
  assert.equal(pixelDecision({...ai,measurements:[...ai.measurements,measurement('smaug',.99)]},'extended').kind,'strong');
});
test('multiple crops of one model cannot count as multiple classifiers',()=>{
  const sides = v=>[measurement('frontier',v),measurement('frontier',v)];
  assert.equal(check(.98,.09,{views:sides(.99)}),'possible');
  assert.equal(check(.98,.99,{views:sides(.05)}),'mixed');
  assert.equal(check(.05,.11,{views:sides(.99)}),'mixed');
  assert.equal(check(.05,.11,{sparkle:{x:.6}}),'weak');
});
test('only a valid trusted active creation action can authenticate AI creation',()=>{
  const doc=record([action('trainedAlgorithmicMedia')]);
  const credential=interpretCredential(doc);
  assert.equal(credential.action,'generated');
  assert.equal(decide(still(.05,.05,{credential})).kind,'signed-ai');
  assert.equal(decide(still(.05,.05,{credential,region:{x:1}})).kind,'weak');
  delete doc.manifests.one.signature_info;
  assert.equal(interpretCredential(doc).action,'unspecified');
});
test('trusted edits and captures are materially different from full generation',()=>{
  for(const a of [action('compositeWithTrainedAlgorithmicMedia'),action('trainedAlgorithmicMedia','c2pa.edited')]){
    const credential=interpretCredential(record([action('digitalCapture'),a]));
    assert.equal(decide(still(.03,.06,{credential})).kind,'signed-edit');
  }
  const credential=interpretCredential(record([action('digitalCapture')]));
  assert.equal(decide(still(.98,.99,{credential})).kind,'signed-camera');
});
test('invalid and untrusted issuers are kept out of the conclusion',()=>{
  for(const state of ['Invalid','Valid','Unknown',null]){
    const cred=interpretCredential(record([action('trainedAlgorithmicMedia')],state));
    assert.equal(cred.action,'unspecified');
    assert.equal(cred.signer,undefined);
    assert.equal(decide(still(.09,.04,{credential:cred})).kind,'weak');
  }
  const doc=record([action('trainedAlgorithmicMedia')]);
  doc.validation_results.activeManifest.failure.push({code:'assertion.mismatch'});
  assert.equal(interpretCredential(doc).action,'unspecified');
});
test('inactive manifests, related strings and unsupported namespaces never count',()=>{
  const active = record([]);
  active.manifests.old=record([action('trainedAlgorithmicMedia')]).manifests.one;
  assert.equal(interpretCredential(active).action,'unspecified');
  const injection=action('trainedAlgorithmicMedia');
  injection.digitalSourceType='https://example.invalid/'+injection.digitalSourceType;
  assert.equal(interpretCredential(record([injection])).action,'unspecified');
  assert.equal(interpretCredential(record([action('trainedAlgorithmicMedia')],'Trusted','unverified')).action,'unspecified');
  assert.equal(interpretCredential(null).status,'missing');
  assert.equal(interpretCredential({active_manifest:'__proto__',manifests:{}}).status,'unavailable');
});
test('a repeated frame cannot dominate a clip and mixed timelines remain open',()=>{
  const repeat={...ai,repeatOf:0};
  assert.equal(clip([ai,repeat,repeat]),'unknown');
  assert.equal(clip([ai,ai,low]),'mixed');
  assert.equal(clip([ai,ai,ai,repeat]),'strong');
  assert.equal(clip([low,low,low,low,low]),'weak');
  assert.equal(clip([pixels(.92,.7),ai,ai,pixels(.5,.3)]),'possible');
  assert.equal(clip([ai,ai,ai,pixels(.2,.2,{limitations:['size']}),low]),'mixed');
  assert.equal(clip([ai,ai,...Array(4).fill(pixels(0,0,{limitations:['flat']}))]),'unknown');
});

test('an isolated high centre cannot override consistently low side views',()=>{
  const views=[measurement('frontier',.1),measurement('frontier',.2)];
  assert.equal(check(.93,.6,{views}),'mixed');
  assert.equal(check(.93,.6,{views:[]}),'possible');
  assert.equal(check(.93,.6,{measurements:[...ai.measurements,measurement('frontier',NaN)]}),'unknown');
});

test('a tentative two-of-three signal needs both views and a non-low third response',()=>{
  const votes=[measurement('frontier',.96),measurement('pe_small',.33),measurement('smaug',.97)];
  const views=[measurement('frontier',.95),measurement('frontier',.9)];
  const result=(measurements,views)=>pixelDecision({...ai,measurements,views},'extended').kind;
  assert.equal(result(votes,views),'possible');
  assert.equal(result(votes,views.slice(0,1)),'mixed');
  assert.equal(result(votes,[views[0],measurement('frontier',.93,.62)]),'mixed');
  // A borderline third response still prevents a two-model rescue.
  // Only the separate three-region test can retain a tentative warning.
  const borderline=[votes[0],measurement('pe_small',.4,.2),votes[2]];
  const moderate=[measurement('frontier',.84),measurement('frontier',.85)];
  assert.equal(result(votes,moderate),'possible');
  assert.equal(result(borderline,moderate),'mixed');
  assert.equal(result(borderline,views),'possible');
  assert.equal(result([votes[0],measurement('pe_small',.89,.32),votes[2]],views),'mixed');
  assert.equal(result([votes[0],measurement('pe_small',.9),votes[2]],views),'strong');
});

test('Lite never promotes multiple views of one model to strong',()=>{
  const photo=(a,b,c)=>pixelDecision(pixels(0,0,{
    measurements:[measurement('frontier',a)],
    views:[measurement('frontier',b),measurement('frontier',c)]
  }),'lite').kind;
  assert.equal(photo(.99,.99,.99),'possible');
  assert.equal(photo(.8,.9,.9),'possible');
  assert.equal(photo(.79,.99,.99),'mixed');
  assert.equal(photo(.98,.99,.05),'mixed');
  assert.equal(photo(.95,NaN,.95),'mixed');
  assert.equal(photo(.95,1.2,.95),'mixed');
  assert.equal(photo(.1,.12,.16),'weak');
  assert.equal(pixelDecision(ai,'lite').kind,'unknown');
});

test('compression and crop persistence can retain a disputed lead, never a strong verdict',()=>{
  const disputed=(side,third=.05)=>pixelDecision({
    ...ai,measurements:[measurement('frontier',.99),measurement('pe_small',.05),measurement('smaug',third)],
    views:[measurement('frontier',.95,side),measurement('frontier',.92)]
  },'extended').kind;
  assert.equal(disputed(.9),'possible');
  assert.equal(disputed(.89),'mixed');
  assert.equal(disputed(.1),'mixed');
  assert.equal(disputed(.96,NaN),'unknown');
});

test('recurrence requires distinct moments, time coverage and a second-model check',()=>{
  const moment=(time,other=.3)=>({...pixels(.98,other),time});
  const sequence=Array.from({length:6},(_,i)=>moment(i+.5));
  const timeline=frames=>videoDecision({duration:6,mode:'standard',frames}).kind;
  assert.equal(timeline(sequence),'possible');
  assert.equal(timeline(sequence.map(f=>({...f,time:f.time/2}))),'mixed');
  assert.equal(timeline(sequence.map(f=>moment(f.time,.03))),'mixed');
  assert.equal(timeline(sequence.map((f,i)=>i>1?{...f,repeatOf:0}:f)),'mixed');
  assert.equal(timeline(sequence.map((f,i)=>i===0?{...low,time:f.time}:f)),'mixed');
  assert.equal(timeline(sequence.map(f=>({...f,failed:['pe_small']}))),'unknown');
  const lite=sequence.map(f=>({...f,measurements:f.measurements.slice(0,1)}));
  const verdict=frames=>videoDecision({duration:6,mode:'lite',frames}).kind;
  assert.equal(verdict(lite),'possible');
  assert.equal(verdict(lite.slice(0,3)),'mixed');
  assert.equal(verdict(lite.map((f,i)=>i>3?{...f,measurements:[measurement('frontier',.55)]}:f)),'mixed');
});

test('stable central evidence needs another reading and cannot override a crop conflict',()=>{
  const evaluate=(second,left,right,center=.98)=>check(center,second,{
    views:[measurement('frontier',left),measurement('frontier',right)]
  });
  assert.equal(evaluate(.30,.05,.45),'possible');
  assert.equal(evaluate(.30,.05,.15),'mixed');
  assert.equal(evaluate(.24,.05,.45),'mixed');
  assert.equal(evaluate(.12,.91,.4),'possible');
  assert.equal(evaluate(.30,.85,.61,.75),'possible');
  assert.equal(evaluate(.30,.85,.49,.75),'mixed');
  assert.equal(evaluate(.30,.85,.61,.69),'mixed');
  assert.equal(evaluate(.30,.85,NaN,.75),'mixed');
});

test('six-frame support must span time, include peaks and survive both encodings',()=>{
  const clip=(values,mode='standard')=>videoDecision({
    mode,duration:6,frames:values.map((v,i)=>({...pixels(v,.3),time:i+.5}))
  }).kind;
  assert.equal(clip([.99,.97,.92,.99,.88,.9]),'possible');
  assert.equal(clip([.99,.97,.92,.99,.88,.9],'extended'),'mixed');
  assert.equal(clip([.99,.97,.92,.89,.88,.9]),'mixed');
  assert.equal(clip([.99,.97,.99,.84,.44,.43]),'mixed');
});

test('two locations must retain their signal separately, with no duplicate votes',()=>{
  const region=(x,primary,resaved=primary)=>({
    ...measurement('frontier',primary,resaved),window:{x,y:0,width:.6,height:.6}
  });
  const evaluate=(left,right,center=region(.2,.32))=>check(.32,.1,{
    measurements:[center,measurement('pe_small',.1)],views:[left,right]
  });
  assert.equal(evaluate(region(0,.90),region(.4,.55)),'possible');
  assert.notEqual(evaluate(region(0,.90),region(0,.90)),'possible');
  assert.notEqual(evaluate(region(0,.90,.40),region(.4,.55,.95)),'possible');
  assert.notEqual(evaluate(region(0,.90),region(.4,.49)),'possible');
  assert.notEqual(evaluate(region(0,.90),region(.4,.7),region(.2,.8,.1)),'possible');
});
