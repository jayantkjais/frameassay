export type ModelID = 'frontier' | 'pe_small' | 'smaug';
export type Mode = 'lite' | 'standard' | 'extended';
export type Rect = { x: number; y: number; width: number; height: number };
export type InputKind = 'image/jpeg' | 'image/png' | 'image/webp';
export type VideoKind = 'video/mp4' | 'video/webm' | 'video/quicktime';
export type Format = InputKind | VideoKind;

export interface Measurement {
  id: ModelID;
  primary: number;
  resaved: number;
  // Normalized rectangle within the pixels passed to the model.
  window: Rect;
}
export interface PixelReport {
  measurements: Measurement[];
  views: (Measurement & {label:string})[];
  failed: ModelID[];
  limitations: string[];
  sparkle: Rect | null;
}
export type ContentAction = 'generated' | 'edited' | 'camera' | 'unspecified';
export interface Credential {
  status: 'missing' | 'invalid' | 'untrusted' | 'trusted' | 'unavailable';
  action: ContentAction;
  signer?: string;
  software?: string;
  codes?: string[];
}
export interface Media {
  credential: Credential;
  width: number;
  height: number;
  digest: string;
  format: Format;
  mode: Mode;
}
export interface Still extends Media, PixelReport {
  kind: 'image';
  format: InputKind;
  region?: Rect;
}
export interface Frame extends PixelReport {
  time: number;
  width: number;
  height: number;
  repeatOf?: number;
}
export interface Clip extends Media {
  kind: 'video';
  format: VideoKind;
  duration: number;
  probes: number;
  frames: Frame[];
}
export type Result = Still | Clip;
export interface Capture {
  image: ImageBitmap;
  time: number;
  repeatOf?: number;
}
export interface Sampling {
  frames: Capture[];
  duration: number;
  probes: number;
  width: number;
  height: number;
  format: VideoKind;
}
export type WorkerRequest = {
  source: File;
  mode: Mode;
  region?: Rect;
  clip?: Sampling;
  history?: {digest:string; credential:Credential; format:Format};
};
export type WorkerMessage =
  | { type: 'progress'; text: string; done: number; steps: number }
  | { type: 'ready'; result: Result }
  | { type: 'error'; message: string };

export type DecisionKind = 'signed-ai' | 'signed-edit' | 'signed-camera' | 'strong' | 'possible' | 'weak' | 'mixed' | 'unknown';
export type Decision = { kind: DecisionKind; title: string; detail: string };
