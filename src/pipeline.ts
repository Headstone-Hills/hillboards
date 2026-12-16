import * as THREE from 'three';
import type { CameraRig } from './store.ts';
import { aspectRatio, frameSize, sensorById } from './lens.ts';
import { exposureGain, filterTint, type Look } from './look.ts';

const VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Final look pass. Works on linear HDR colour: blur first (depth of field), then
 * exposure and filter tint, then a filmic curve, then optional black and white.
 */
const FRAG = `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uSize;
uniform float uExposure;
uniform vec3 uTint;
uniform float uBW;
uniform float uDof;
uniform float uFocalMm;
uniform float uFNumber;
uniform float uFocusMm;
uniform float uPxPerMm;
uniform float uMaxR;
varying vec2 vUv;

float cocPx(float depthM) {
  float d = max(depthM, 0.05) * 1000.0;
  float c = (uFocalMm * uFocalMm / (uFNumber * (uFocusMm - uFocalMm))) * abs(d - uFocusMm) / d;
  return c * uPxPerMm;
}
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main() {
  vec3 col = texture2D(tScene, vUv).rgb;
  if (uDof > 0.5) {
    float r0 = min(cocPx(texture2D(tDepth, vUv).r) * 0.5, uMaxR);
    if (r0 > 0.6) {
      vec3 acc = col;
      float wsum = 1.0;
      const int TAPS = 40;
      for (int i = 0; i < TAPS; i++) {
        float fi = float(i) + 0.5;
        float rr = sqrt(fi / float(TAPS));
        float a = fi * 2.39996323;
        float dist = rr * r0;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * dist / uSize;
        float cs = min(cocPx(texture2D(tDepth, uv).r) * 0.5, uMaxR);
        // A tap only contributes if its own blur circle reaches this pixel: keeps sharp subjects from smearing into the background.
        float w = clamp(cs - dist + 1.0, 0.0, 1.0);
        acc += texture2D(tScene, uv).rgb * w;
        wsum += w;
      }
      col = acc / wsum;
    }
  }
  col *= uExposure;
  col *= uTint;
  col = aces(col);
  if (uBW > 0.5) col = vec3(dot(col, vec3(0.2126, 0.7152, 0.0722)));
  // Encoding to sRGB is left to the colorspace chunk (screen) or the sRGB render-target format (exports).
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

const DEPTH_VERT = `varying float vDist; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vDist = -mv.z; gl_Position = projectionMatrix * mv; }`;
const DEPTH_FRAG = `varying float vDist; void main() { gl_FragColor = vec4(vDist, 0.0, 0.0, 1.0); }`;

export interface LookParams { look: Look; rig: CameraRig; sensorWidthMm?: number }

/** Renders a scene through the virtual camera's look: exposure, filters, depth of field. */
export class LookPipeline {
  private sceneRT: THREE.WebGLRenderTarget | null = null;
  private depthRT: THREE.WebGLRenderTarget | null = null;
  private size = new THREE.Vector2();
  private quad: THREE.Mesh;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private mat: THREE.ShaderMaterial;
  private depthMat: THREE.ShaderMaterial;
  private renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tScene: { value: null }, tDepth: { value: null }, uSize: { value: new THREE.Vector2(1, 1) },
        uExposure: { value: 1 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uBW: { value: 0 },
        uDof: { value: 0 }, uFocalMm: { value: 50 }, uFNumber: { value: 4 }, uFocusMm: { value: 3000 }, uPxPerMm: { value: 50 }, uMaxR: { value: 20 },
      },
    });
    this.depthMat = new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
  }

  /** Is the depth-of-field blur on for these settings? (Fast preview switches it off.) */
  static dofActive(look: Look) { return look.dof && !look.fast; }

  private ensure(w: number, h: number, needDepth: boolean) {
    if (!this.sceneRT || this.size.x !== w || this.size.y !== h) {
      this.sceneRT?.dispose(); this.depthRT?.dispose();
      this.sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, colorSpace: THREE.LinearSRGBColorSpace });
      this.depthRT = null;
      this.size.set(w, h);
    }
    if (needDepth && !this.depthRT) {
      this.depthRT = new THREE.WebGLRenderTarget(this.size.x, this.size.y, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, colorSpace: THREE.LinearSRGBColorSpace });
    }
  }

  /**
   * Render `scene` through `camera` and write the finished image to `output`
   * (a render target, or the screen when null; for the screen the caller sets the viewport first
   * and the quad fills it).
   * `hideForDepth` lists objects (invisible pick meshes) that must not appear in the depth pass.
   */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number, p: LookParams, output: THREE.WebGLRenderTarget | null, hideForDepth: THREE.Object3D[]) {
    const r = this.renderer;
    const dof = LookPipeline.dofActive(p.look);
    this.ensure(w, h, dof);
    const prevTarget = r.getRenderTarget();
    const prevScissor = r.getScissorTest();

    r.setScissorTest(false);
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);

    if (dof && this.depthRT) {
      const bg = scene.background;
      const wasVisible = hideForDepth.map((o) => o.visible);
      hideForDepth.forEach((o) => { o.visible = false; });
      scene.background = null;
      scene.overrideMaterial = this.depthMat;
      const prevClear = r.getClearColor(new THREE.Color());
      const prevAlpha = r.getClearAlpha();
      r.setClearColor(new THREE.Color().setRGB(1000, 1000, 1000, THREE.LinearSRGBColorSpace), 1);
      r.setRenderTarget(this.depthRT);
      r.clear();
      r.render(scene, camera);
      scene.overrideMaterial = null;
      scene.background = bg;
      hideForDepth.forEach((o, i) => { o.visible = wasVisible[i]; });
      r.setClearColor(prevClear, prevAlpha);
    }

    const sensor = sensorById(p.rig.sensor);
    const frame = frameSize(sensor.width, aspectRatio(p.rig.aspect));
    const u = this.mat.uniforms;
    u.tScene.value = this.sceneRT!.texture;
    u.tDepth.value = this.depthRT?.texture ?? null;
    u.uSize.value.set(w, h);
    u.uExposure.value = exposureGain(p.look);
    const tint = filterTint(p.look.filter, p.look.filterStrength);
    u.uTint.value.set(tint[0], tint[1], tint[2]);
    u.uBW.value = p.look.bw ? 1 : 0;
    u.uDof.value = dof ? 1 : 0;
    u.uFocalMm.value = p.rig.focal;
    u.uFNumber.value = p.look.aperture;
    u.uFocusMm.value = Math.max(p.look.focus, 0.1) * 1000;
    u.uPxPerMm.value = w / frame.w;
    u.uMaxR.value = Math.max(6, 0.018 * w);

    r.setScissorTest(prevScissor); // back on first, or drawing to part of the screen clears all of it
    r.setRenderTarget(output);
    r.render(this.quadScene, this.quadCam);
    r.setRenderTarget(prevTarget);
    r.setScissorTest(prevScissor);
  }

  dispose() { this.sceneRT?.dispose(); this.depthRT?.dispose(); }
}
