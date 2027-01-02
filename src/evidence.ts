import type {Tags} from './metadata.ts';
import type {Credential} from './types.ts';
export type Visual = 'flag' | 'review' | 'unclear' | 'skipped';

export function explain(tags:Tags, pixels:Visual, credential?:Credential) {
  const action = credential?.status==='trusted' ? credential.action : undefined;
  if (action==='generated') return ['Signed as AI-generated','The verified record declares AI generation. A weak visual signal does not contradict a signed declaration.'];
  if (action==='edited') return ['Signed record of AI editing','The verified record declares an AI edit. It does not say the entire file was generated.'];
  if (action==='camera') return [pixels==='flag'||tags.claim!=='none'?'Conflicting evidence':'Signed camera capture',
    'The signed record identifies a camera capture. Inspect the editing history before drawing conclusions.'];
  if (tags.claim==='conflict') return ['Conflicting metadata','The file contains inconsistent creation details. Check the original source.'];
  if (tags.claim==='generated') return ['AI generation declared',pixels==='flag'
    ? 'The source tag declares AI generation and the visual model also flagged this file. The tag is editable.'
    : 'The source tag declares AI generation. The visual check did not corroborate it. The tag is editable.'];
  if (tags.claim==='edited') return ['AI editing declared','An editable source tag describes a composite that includes generated material. This does not establish that the whole file is synthetic.'];
  if (tags.tool && pixels==='flag') return ['Possible AI use','The creation tool and sampled patterns both suggest AI use. Neither verifies the origin.'];
  if (tags.tool) return ['AI tool named in metadata','The creation software tag is an editable clue. The visual check did not corroborate generation.'];
  if (pixels==='flag') return ['Possible AI signal','Sampled patterns resemble generated media. Compression or editing can produce a similar result.'];
  if (tags.credentials && !credential) return ['Check the signed history','This file may include a Content Credential. Verify it before relying on its claims.'];
  if (pixels==='review') return ['Worth a closer look','There is a weaker visual pattern. It falls below the detection threshold.'];
  return ['Inconclusive',pixels==='skipped'?'There was not enough usable evidence to assess the file.':'No clear pattern emerged. A generated file can still produce this result.'];
}
