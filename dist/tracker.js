// Camera frames never leave this page. Only the two relative motion signals
// reach the display. They are independent of the test answers and vital signs.
window.tracker = (() => {
  'use strict';
  const SIZE = 128;
  let active = null;
  let detector;

  async function loadDetector() {
    await window.tf.ready();
    let modelUrl = 'tracking/model.json';
    const data = window.embeddedModel;
    if (data) {
      // The single-file edition can be opened from file:// without fetch.
      const bytes = Uint8Array.from(atob(data.bin), c => c.charCodeAt(0));
      modelUrl = window.tf.io.fromMemory({
        modelTopology: data.json.modelTopology,
        weightSpecs: data.json.weightsManifest.flatMap(g => g.weights),
        weightData: bytes.buffer
      });
    }
    return window.blazeface.load({ modelUrl, maxFaces: 1, scoreThreshold: 0.83 });
  }

  function pose(face) {
    if (!face) return null;
    const [left, right, nose, mouth] = face.landmarks;
    const dx = right[0] - left[0], dy = right[1] - left[1];
    const span = Math.hypot(dx, dy);
    if (span < 6) return null;
    const cx = (left[0] + right[0]) / 2, cy = (left[1] + right[1]) / 2;

    // Project the nose onto the eye line and its perpendicular so rolling
    // the head doesn't also look like looking down. Mirror the camera's x.
    const yaw = ((nose[0] - cx) * dx + (nose[1] - cy) * dy) / (span * span);
    const depth = point => (point[1] - cy) * dx - (point[0] - cx) * dy;
    const pitch = depth(nose) / Math.max(depth(mouth), 0.45 * span * span);
    const roll = dy / span;
    return [
      -3.2 * cx / SIZE - 1.4 * yaw - 0.45 * roll,
       3.2 * cy / SIZE + 1.6 * pitch
    ];
  }

  function status(s, value) {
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
    if (s.model) status(s, 'searching');
  }

  function follow(s, point) {
    const now = performance.now();
    if (!point) {
      // Ride through brief detection gaps, then re-center when a face returns.
      if (s.samples && now - s.lastSeen > 500) center();
      return;
    }
    s.lastSeen = now;
    if (s.samples < 5) {
      s.samples++;
      point.forEach((v, i) => s.neutral[i] += (v - s.neutral[i]) / s.samples);
      if (s.samples === 5) status(s, 'tracking');
      return;
    }
    point.forEach((v, i) => {
      // Smooth small motions, suppress residual jitter and ease into the limits.
      s.gaze[i] += 0.36 * (v - s.neutral[i] - s.gaze[i]);
    });
    const output = v => Math.sign(v) * Math.tanh(Math.max(0, Math.abs(v) - 0.025));
    s.onGaze(output(s.gaze[0]), output(s.gaze[1]));
  }

  async function sample(s) {
    if (active !== s) return;
    const start = performance.now();
    const video = s.video;
    const side = Math.min(video.videoWidth, video.videoHeight);
    try {
      let point = null;
      if (video.readyState >= 2 && side && !s.track.muted) {
        s.ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2,
          side, side, 0, 0, SIZE, SIZE);
        const [face] = await s.model.estimateFaces(s.ctx.canvas);
        if (active !== s) return;
        point = pose(face);
      }
      follow(s, point);
      // At most one inference at a time, capped at 12 Hz to leave room for the CRT.
      s.timer = setTimeout(() => sample(s), Math.max(12, 83 - (performance.now() - start)));
    } catch {
      if (active === s) finish('error');
    }
  }

  function finish(state) {
    const s = active;
    if (!s) return;
    active = null;
    clearTimeout(s.timer);
    s.stream?.getTracks().forEach(track => track.stop());
    s.video.pause();
    s.video.srcObject = null;
    s.ctx?.clearRect(0, 0, SIZE, SIZE);
    s.onGaze(0, 0);
    status(s, state);
  }

  async function start(onGaze, onStatus) {
    finish('off');
    const video = document.createElement('video');
    video.muted = video.playsInline = true;
    const s = active = { video, onGaze, onStatus };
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
      [s.track] = stream.getVideoTracks();
      s.track.onended = () => { if (active === s) finish('off'); };
      video.srcObject = stream;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      s.ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!detector) detector = loadDetector().catch(err => { detector = null; throw err; });
      const [model] = await Promise.all([detector, video.play()]);
      if (active !== s) return;
      s.model = model;
      center();
      sample(s);
    } catch (error) {
      if (active === s) {
        finish(['NotAllowedError', 'SecurityError'].includes(error.name) ? 'denied' : 'error');
      }
    }
  }

  const stop = () => finish('off');
  window.addEventListener('pagehide', stop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  return { start, stop, center };
})();
