// Room tracking: works out where the phone is, not just which way it points.
//
// Uses the 8th Wall engine binary, Copyright (c) 2026 Niantic Spatial, Inc.
// It is provided "as is", without warranties, under the XR Engine License Agreement:
// https://github.com/8thwall/engine/blob/main/LICENSE

const ENGINE = 'https://cdn.jsdelivr.net/npm/@8thwall/engine-binary@1.0.0/dist/xr.js';
const MM = 1000;          // the app works in millimetres, the engine in metres
const EYE_HEIGHT = 1.5;

let engine;

export function preloadEngine() {
  engine ??= new Promise((resolve, reject) => {
    if (window.XR8) return resolve(window.XR8);
    window.addEventListener('xrloaded', () => resolve(window.XR8), {once: true});
    const tag = document.createElement('script');
    tag.src = ENGINE;
    tag.async = true;
    tag.crossOrigin = 'anonymous';
    tag.dataset.preloadChunks = 'slam';
    tag.onerror = () => reject(new Error('The tracking engine did not download'));
    document.head.append(tag);
  });
  engine.catch(() => {});
  return engine;
}

const within = (promise, ms, message) =>
  Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(message)), ms))]);

export class RoomTracker {
  constructor(canvas, onFrame) {
    this.canvas = canvas;
    this.onFrame = onFrame;
    this.pose = null;
    this.running = false;
    this.lastFrame = 0;
  }

  // Resolves with the camera's <video> once the first position arrives.
  async start() {
    const XR8 = await within(preloadEngine(), 20000, 'The tracking engine took too long to download');
    await within(XR8.loadChunk('slam'), 20000, 'The tracking engine took too long to start');
    this.XR8 = XR8;
    this.origin = null;
    this.pose = null;
    this.resize();

    const ready = new Promise((resolve, reject) => {
      let video = null;
      XR8.clearCameraPipelineModules();
      XR8.XrController.configure({disableWorldTracking: false, scale: 'responsive'});
      XR8.addCameraPipelineModules([
        XR8.GlTextureRenderer.pipelineModule(),
        XR8.XrController.pipelineModule(),
        {
          name: 'hand-space',
          onCameraStatusChange: e => {
            if (e.status === 'failed') reject(new Error('camera'));
            if (e.video) video = e.video;
          },
          onUpdate: ({processCpuResult}) => {
            const reality = processCpuResult.reality;
            if (!reality || !reality.rotation || !reality.position) return;
            this.read(reality);
            if (video) resolve(video);
            this.lastFrame = performance.now();
            try { this.onFrame(this.lastFrame); } catch (err) { console.error(err); }
          },
          onException: err => { console.error(err); reject(err); }
        }
      ]);
      XR8.run({canvas: this.canvas, allowedDevices: XR8.XrConfig.device().ANY});
      this.running = true;
    });

    try {
      return await within(ready, 12000, 'The tracking engine gave no position');
    } catch (err) {
      this.stop();
      throw err;
    }
  }

  read({position, rotation, intrinsics}) {
    this.origin ??= {...position};
    const focal = intrinsics && intrinsics[5];
    this.pose = {
      x: (position.x - this.origin.x) * MM,
      y: (position.y - this.origin.y) * MM,
      z: (position.z - this.origin.z) * MM,
      rotation,
      fov: focal > 0 ? 2 * Math.atan(1 / focal) * 180 / Math.PI : null
    };
  }

  resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = innerWidth * ratio;
    this.canvas.height = innerHeight * ratio;
    if (!this.XR8) return;
    this.XR8.XrController.updateCameraProjectionMatrix({
      cam: {pixelRectWidth: this.canvas.width, pixelRectHeight: this.canvas.height, nearClipPlane: 0.01, farClipPlane: 100},
      origin: {x: 0, y: EYE_HEIGHT, z: 0},
      facing: {w: 1, x: 0, y: 0, z: 0}
    });
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.pose = null;
    try { this.XR8.stop(); this.XR8.clearCameraPipelineModules(); } catch (err) { console.error(err); }
  }
}
