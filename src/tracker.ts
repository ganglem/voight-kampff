// Camera frames never leave this page. Only the two relative motion signals
// reach the display. They are independent of the test answers and vital signs.
export type CameraMode = 'off' | 'starting' | 'searching' | 'tracking' | 'denied' | 'error';
type Point = [number, number];
type Face = { landmarks: [Point, Point, Point, Point, Point, Point] };
type Detector = { estimateFaces(canvas: HTMLCanvasElement): Promise<Face[]> };
type GazeCallback = (x: number, y: number) => void;
type StatusCallback = (state: CameraMode) => void;

// Both libraries are local classic scripts loaded by index.html.
declare global {
  interface Window {
    tf: { ready(): Promise<void> };
    blazeface: {
      load(config: { modelUrl: string; maxFaces: number; scoreThreshold: number }): Promise<Detector>;
    };
  }
}

interface Session {
  video: HTMLVideoElement;
  onGaze: GazeCallback;
  onStatus: StatusCallback;
  state: CameraMode;
  neutral: Point;
  samples: number;
  lastSeen: number;
  gaze: Point;
  stream?: MediaStream;
  timer?: number;
  input?: {
    track: MediaStreamTrack;
    ctx: CanvasRenderingContext2D;
    model: Detector;
  };
}

const SIZE = 128;
let active: Session | null = null;
let detector: Promise<Detector> | null = null;

async function loadDetector(): Promise<Detector> {
  await window.tf.ready();
  return window.blazeface.load({ modelUrl: 'tracking/model.json', maxFaces: 1, scoreThreshold: 0.83 });
}

function pose(face: Face | undefined): Point | null {
  if (!face) return null;
  const [left, right, nose, mouth] = face.landmarks;
  const dx = right[0] - left[0], dy = right[1] - left[1];
  const span = Math.hypot(dx, dy);
  if (span < 6) return null;
  const cx = (left[0] + right[0]) / 2, cy = (left[1] + right[1]) / 2;

  // Project the nose onto the eye line and its perpendicular so rolling
  // the head doesn't also look like looking down. Mirror the camera's x.
  const yaw = ((nose[0] - cx) * dx + (nose[1] - cy) * dy) / (span * span);
  const depth = (point: Point) => (point[1] - cy) * dx - (point[0] - cx) * dy;
  const pitch = depth(nose) / Math.max(depth(mouth), 0.45 * span * span);
  const roll = dy / span;
  return [
    -3.2 * cx / SIZE - 1.4 * yaw - 0.45 * roll,
     3.2 * cy / SIZE + 1.6 * pitch
  ];
}

function status(s: Session, value: CameraMode) {
  if (s.state === value) return;
  s.state = value;
  s.onStatus(value);
}

function center() {
  const s = active;
  if (!s) return;
  s.neutral = [0, 0];
  s.samples = 0;
  s.gaze = [0, 0];
  s.onGaze(0, 0);
  if (s.input) status(s, 'searching');
}

function follow(s: Session, point: Point | null) {
  const now = performance.now();
  if (!point) {
    // Ride through brief detection gaps, then re-center when a face returns.
    if (s.samples && now - s.lastSeen > 500) center();
    return;
  }
  s.lastSeen = now;
  const axes = [0, 1] as const;
  if (s.samples < 5) {
    s.samples++;
    for (const i of axes) s.neutral[i] += (point[i] - s.neutral[i]) / s.samples;
    if (s.samples === 5) status(s, 'tracking');
    return;
  }
  // Smooth small motions, suppress residual jitter and ease into the limits.
  for (const i of axes) s.gaze[i] += 0.36 * (point[i] - s.neutral[i] - s.gaze[i]);
  const output = (v: number) => Math.sign(v) * Math.tanh(Math.max(0, Math.abs(v) - 0.025));
  s.onGaze(output(s.gaze[0]), output(s.gaze[1]));
}

async function sample(s: Session) {
  if (active !== s || !s.input) return;
  const { track, ctx, model } = s.input;
  const start = performance.now();
  const video = s.video;
  const side = Math.min(video.videoWidth, video.videoHeight);
  try {
    let point: Point | null = null;
    if (video.readyState >= 2 && side && !track.muted) {
      ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2,
        side, side, 0, 0, SIZE, SIZE);
      const [face] = await model.estimateFaces(ctx.canvas);
      if (active !== s) return;
      point = pose(face);
    }
    follow(s, point);
    // At most one inference at a time, capped at 12 Hz to leave room for the CRT.
    s.timer = window.setTimeout(() => sample(s), Math.max(12, 83 - (performance.now() - start)));
  } catch {
    if (active === s) finish('error');
  }
}

function finish(state: 'off' | 'denied' | 'error') {
  const s = active;
  if (!s) return;
  active = null;
  clearTimeout(s.timer);
  s.stream?.getTracks().forEach(track => track.stop());
  s.video.pause();
  s.video.srcObject = null;
  s.input?.ctx.clearRect(0, 0, SIZE, SIZE);
  s.onGaze(0, 0);
  status(s, state);
}

async function start(onGaze: GazeCallback, onStatus: StatusCallback) {
  finish('off');
  const video = document.createElement('video');
  video.muted = video.playsInline = true;
  const s: Session = {
    video, onGaze, onStatus, state: 'off',
    neutral: [0, 0], gaze: [0, 0], samples: 0, lastSeen: 0
  };
  active = s;
  status(s, 'starting');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 },
        frameRate: { ideal: 15 } }
    });
    // The user can switch off tracking before answering the permission prompt.
    if (active !== s) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    s.stream = stream;
    const [track] = stream.getVideoTracks();
    if (!track) return finish('error');
    track.onended = () => { if (active === s) finish('off'); };
    video.srcObject = stream;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return finish('error');
    if (!detector) detector = loadDetector().catch(err => { detector = null; throw err; });
    const [model] = await Promise.all([detector, video.play()]);
    if (active !== s) return;
    s.input = { track, ctx, model };
    center();
    void sample(s);
  } catch (error) {
    if (active === s) {
      const denied = typeof error === 'object' && error && 'name' in error &&
        (error.name === 'NotAllowedError' || error.name === 'SecurityError');
      finish(denied ? 'denied' : 'error');
    }
  }
}

const stop = () => finish('off');
window.addEventListener('pagehide', stop);
document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
export const tracker = { start, stop, center };
