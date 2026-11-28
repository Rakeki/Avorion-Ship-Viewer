import * as THREE from 'three';

// --- Pass 1: G-buffer. Writes toon-shaded colour + light level, and normal + block id.
const gbufferVert = /* glsl */ `
precision highp float;
in vec3 position;
in vec3 normal;
in vec3 color;
in float aId;
in float aKind;
in vec4 aPlane;            // face plane in model space: n.xyz, d (n·p = d)
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;
out vec3 vNormal;
out vec3 vColor;
flat out float vId;
flat out float vKind;
flat out vec4 vPlane;      // same plane in view space
void main() {
  vec3 nv = mat3(modelViewMatrix) * aPlane.xyz;
  vec3 pv = (modelViewMatrix * vec4(aPlane.xyz * aPlane.w, 1.0)).xyz;
  vPlane = vec4(nv, dot(nv, pv));
  vNormal = normalize(normalMatrix * normal);
  vColor = color;
  vId = aId;
  vKind = aKind;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const gbufferFrag = /* glsl */ `
precision highp float;
in vec3 vNormal;
in vec3 vColor;
flat in float vId;
flat in float vKind;
flat in vec4 vPlane;
uniform mat4 projectionMatrix;
uniform vec2 viewport;
uniform vec3 lightDir;
uniform vec3 shadowTint;
uniform float saturation;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outNormal;

vec3 saturate3(vec3 c, float s) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  return clamp(mix(vec3(l), c, s), 0.0, 1.0);
}

// Depth computed exactly from the face's plane rather than interpolated per triangle: coplanar faces of
// different blocks get bit-identical depth, so the depth test picks the same winner every frame.
float planeDepth() {
  vec2 ndc = gl_FragCoord.xy / viewport * 2.0 - 1.0;
  mat4 P = projectionMatrix;
  vec3 dir = vec3((ndc.x + P[2][0]) / P[0][0], (ndc.y + P[2][1]) / P[1][1], -1.0);
  float denom = dot(vPlane.xyz, dir);
  if (abs(denom) < 1e-5) return gl_FragCoord.z;
  float t = vPlane.w / denom;
  if (t <= 0.0) return gl_FragCoord.z;
  float z = -t;
  float ndcZ = (P[2][2] * z + P[3][2]) / (-z);
  return clamp(ndcZ * 0.5 + 0.5, 0.0, 1.0);
}

void main() {
  gl_FragDepth = planeDepth();
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  float d = dot(n, normalize(lightDir));
  vec3 base = saturate3(vColor, saturation);

  // Hard toon bands
  float band = d > 0.55 ? 1.0 : (d > 0.0 ? 0.62 : 0.30);
  vec3 c = base * mix(shadowTint, vec3(1.0), band);
  if (d > 0.9) c = mix(c, vec3(1.0, 0.98, 0.9), 0.18);   // hot highlight band
  float light = d * 0.5 + 0.5;

  if (vKind > 0.5 && vKind < 1.5) {          // glow: flat emissive, no shadow
    c = min(base * 1.25 + 0.12, vec3(1.0));
    light = 2.0; // emissive marker for the glow pass
  } else if (vKind > 1.5 && vKind < 2.5) {   // glass: cool tint, lighter
    c = mix(c, vec3(0.62, 0.86, 1.0) * (band * 0.4 + 0.6), 0.55);
    light = max(light, 0.6);
  } else if (vKind > 2.5) {                  // hologram
    c = mix(base, vec3(0.5, 0.95, 1.0), 0.4);
    light = 2.0;
  }
  outColor = vec4(c, light);
  outNormal = vec4(n * 0.5 + 0.5, vId);
}`;

// --- Pass 2: composite. Ink outlines, panel lines, hatching, grain, background.
const quadVert = /* glsl */ `
precision highp float;
in vec3 position;
out vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const compositeFrag = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tNormal;
uniform sampler2D tDepth;
uniform vec2 res;
uniform float scale;        // pixel scale (supersampling)
uniform float thickness;    // outline half-width in output px
uniform float panelLines;   // 0..1
uniform float hatching;     // 0..1
uniform float grain;        // 0..1
uniform float near;
uniform float far;
uniform vec3 inkColor;
uniform vec3 bgColor;
uniform float bgAlpha;
uniform float bgVignette;
uniform float premult;
uniform sampler2D tGlow;
uniform float glow;         // 0..2 halo strength
out vec4 fragColor;

// Cel-shaded halo: the blurred emissive light is cut into hard rings (inner hot core, colour, faint outer ring).
vec4 glowHalo() {
  if (glow <= 0.0) return vec4(0.0);
  vec3 g = texture(tGlow, vUv).rgb;
  float raw = max(max(g.r, g.g), g.b);
  if (raw <= 0.0) return vec4(0.0);
  vec3 hue = g / raw;
  // Saturating curve: thin light strips still get visible rings, big glowing areas don't blow out
  float I = 1.0 - exp(-raw * glow * 14.0);
  if (I < 0.12) return vec4(0.0);
  if (I > 0.72) return vec4(mix(hue, vec3(1.0), 0.6), 1.0);
  if (I > 0.38) return vec4(hue, 0.9);
  return vec4(hue * 0.85, 0.55);
}

float linDepth(vec2 uv) {
  float z = texture(tDepth, uv).r * 2.0 - 1.0;
  return 2.0 * near * far / (far + near - z * (far - near));
}
float rand(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float stripe(float v, float spacing, float width) {
  float f = abs(fract(v / spacing) - 0.5) * spacing;
  return 1.0 - smoothstep(width * 0.5, width * 0.5 + 1.0, f);
}

void main() {
  vec2 px = 1.0 / res;
  float rawC = texture(tDepth, vUv).r;
  bool isBg = rawC >= 0.999999;
  float dc = linDepth(vUv);
  vec4 nC = texture(tNormal, vUv);
  vec3 nc = nC.rgb * 2.0 - 1.0;

  // Outline: depth Laplacian + normal crease, sampled at outline width
  float edge = 0.0;
  float t = max(thickness * scale, 0.5);
  vec2 dirs[4] = vec2[4](vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(0.7071, 0.7071), vec2(0.7071, -0.7071));
  for (int i = 0; i < 4; i++) {
    vec2 o = dirs[i] * px * t;
    float da = linDepth(vUv + o);
    float db = linDepth(vUv - o);
    float lap = abs(da + db - 2.0 * dc) / min(min(da, db), dc);
    edge = max(edge, smoothstep(0.04, 0.08, lap));
    vec4 na = texture(tNormal, vUv + o);
    vec4 nb = texture(tNormal, vUv - o);
    if (!isBg) {
      float crease = max(1.0 - dot(nc, na.rgb * 2.0 - 1.0), 1.0 - dot(nc, nb.rgb * 2.0 - 1.0));
      edge = max(edge, smoothstep(0.18, 0.3, crease));
    }
  }

  // Panel lines between individual blocks (thinner)
  float panel = 0.0;
  if (!isBg && panelLines > 0.0) {
    float tp = max(scale * 0.75, 0.75);
    vec2 pd[4] = vec2[4](vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0));
    for (int i = 0; i < 4; i++) {
      float idn = texture(tNormal, vUv + pd[i] * px * tp).a;
      if (idn > 0.0 && abs(idn - nC.a) > 0.0003) panel = 1.0;
    }
  }

  vec4 col = texture(tColor, vUv);
  vec2 fc = gl_FragCoord.xy / scale;

  if (isBg) {
    vec2 q = vUv - 0.5;
    // Stepped (posterised) vignette: reads as comic print and survives GIF palettes without banding rings
    float vig = 1.0 - bgVignette * 0.45 * floor(min(dot(q, q) * 2.0, 1.0) * 4.0) / 4.0;
    vec3 bg = bgColor * vig;
    float a = bgAlpha;
    if (edge > 0.0) { bg = mix(bg, inkColor, edge); a = max(a, edge); }
    vec4 halo = glowHalo();
    if (halo.a > 0.0) { bg = a > 0.0 ? mix(bg, halo.rgb, halo.a) : halo.rgb; a = max(a, halo.a); }
    fragColor = vec4(premult > 0.5 ? bg * a : bg, a);
    return;
  }

  vec3 c = col.rgb;
  float light = col.a;

  // Comic cross-hatching in shadowed areas
  if (hatching > 0.0) {
    float h1 = stripe(fc.x + fc.y, 7.0, 1.3);
    float h2 = stripe(fc.x - fc.y, 7.0, 1.3);
    float hat = 0.0;
    hat = max(hat, h1 * (1.0 - smoothstep(0.40, 0.46, light)));
    hat = max(hat, h2 * (1.0 - smoothstep(0.18, 0.24, light)));
    c = mix(c, inkColor, hat * 0.5 * hatching);
  }

  c = mix(c, inkColor, panel * 0.65 * panelLines);
  // Paper / print grain
  float g = rand(floor(fc)) - 0.5;
  c *= 1.0 + g * 0.12 * grain;
  c = mix(c, inkColor, edge);
  if (light > 1.5 && glow > 0.0) c = mix(c, vec3(1.0), min(0.45 * glow, 0.7));  // hot core
  vec4 halo = glowHalo();
  c = 1.0 - (1.0 - c) * (1.0 - halo.rgb * halo.a * 0.75);                       // screen-blend light spill
  fragColor = vec4(c, 1.0);
}`;

// --- Glow pass: pull out emissive pixels, then blur them into a halo.
const glowExtractFrag = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tColor;
uniform vec2 srcPx;
out vec4 fragColor;
void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o = (vec2(i & 1, i >> 1) - 0.5) * srcPx;
    vec4 c = texture(tColor, vUv + o);
    sum += c.a > 1.5 ? c.rgb : vec3(0.0);
  }
  fragColor = vec4(sum * 0.25, 1.0);
}`;

const glowBlurFrag = /* glsl */ `
precision highp float;
in vec2 vUv;
uniform sampler2D tSrc;
uniform vec2 dir;      // texel step * direction
uniform float sigma;   // in taps
out vec4 fragColor;
void main() {
  vec3 sum = vec3(0.0);
  float wsum = 0.0;
  for (int i = -12; i <= 12; i++) {
    float w = exp(-float(i * i) / (2.0 * sigma * sigma));
    sum += texture(tSrc, vUv + dir * float(i)).rgb * w;
    wsum += w;
  }
  fragColor = vec4(sum / wsum, 1.0);
}`;

export class StyledRenderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = true;

    this.gbufferMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: gbufferVert,
      fragmentShader: gbufferFrag,
      side: THREE.DoubleSide,
      uniforms: {
        lightDir: { value: new THREE.Vector3(-0.45, 0.75, 0.5).normalize() },
        shadowTint: { value: new THREE.Vector3(0.30, 0.24, 0.42) },
        saturation: { value: 1.35 },
        viewport: { value: new THREE.Vector2(1, 1) },
      },
    });
    // Strict less: on exactly equal depth the first-drawn (smaller) block wins, consistently.
    this.gbufferMaterial.depthFunc = THREE.LessDepth;

    this.compositeMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: quadVert,
      fragmentShader: compositeFrag,
      depthTest: false,
      depthWrite: false,
      transparent: false,
      uniforms: {
        tColor: { value: null }, tNormal: { value: null }, tDepth: { value: null },
        res: { value: new THREE.Vector2(1, 1) },
        scale: { value: 1 },
        thickness: { value: 1.6 },
        panelLines: { value: 1 },
        hatching: { value: 1 },
        grain: { value: 1 },
        near: { value: 0.1 }, far: { value: 1000 },
        inkColor: { value: new THREE.Vector3(0.07, 0.05, 0.05) },
        bgColor: { value: new THREE.Vector3(0.96, 0.78, 0.36) },
        bgAlpha: { value: 1 },
        bgVignette: { value: 1 },
        premult: { value: 0 },
        tGlow: { value: null },
        glow: { value: 0.05 },
      },
    });

    const quadGeo = new THREE.BufferGeometry();
    quadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new THREE.Mesh(quadGeo, this.compositeMaterial);
    this.quad.frustumCulled = false;
    this.quadScene = new THREE.Scene();
    this.quadScene.add(this.quad);
    this.quadCamera = new THREE.Camera();

    this.gbuffer = null;
    this.glowA = null;
    this.glowB = null;
    this.glowSize = 4; // halo radius in output px
    this.glowExtract = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: quadVert, fragmentShader: glowExtractFrag,
      depthTest: false, depthWrite: false, uniforms: { tColor: { value: null }, srcPx: { value: new THREE.Vector2() } } });
    this.glowBlur = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: quadVert, fragmentShader: glowBlurFrag,
      depthTest: false, depthWrite: false, uniforms: { tSrc: { value: null }, dir: { value: new THREE.Vector2() }, sigma: { value: 4 } } });
  }

  ensureGlow(w, h) {
    const gw = Math.max(1, w >> 1), gh = Math.max(1, h >> 1);
    if (this.glowA && this.glowA.width === gw && this.glowA.height === gh) return;
    this.glowA?.dispose(); this.glowB?.dispose();
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.glowA = new THREE.WebGLRenderTarget(gw, gh, opts);
    this.glowB = new THREE.WebGLRenderTarget(gw, gh, opts);
  }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCamera);
    this.quad.material = this.compositeMaterial;
  }

  renderGlow(w, h, scale) {
    this.ensureGlow(w, h);
    const ex = this.glowExtract.uniforms;
    ex.tColor.value = this.gbuffer.textures[0];
    ex.srcPx.value.set(1 / w, 1 / h);
    this.pass(this.glowExtract, this.glowA);
    // radius in half-res texels, spread over 12 taps each side
    const radius = (this.glowSize * scale) / 2;
    const step = Math.max(radius / 12, 1);
    const bu = this.glowBlur.uniforms;
    bu.sigma.value = (radius / step) / 2.2;
    for (let i = 0; i < 2; i++) {
      bu.tSrc.value = this.glowA.texture; bu.dir.value.set(step / this.glowA.width, 0); this.pass(this.glowBlur, this.glowB);
      bu.tSrc.value = this.glowB.texture; bu.dir.value.set(0, step / this.glowA.height); this.pass(this.glowBlur, this.glowA);
    }
    return this.glowA.texture;
  }

  ensureGBuffer(w, h) {
    if (this.gbuffer && this.gbuffer.width === w && this.gbuffer.height === h) return;
    this.gbuffer?.dispose();
    const depth = new THREE.DepthTexture(w, h);
    depth.type = THREE.FloatType;
    this.gbuffer = new THREE.WebGLRenderTarget(w, h, {
      count: 2,
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      depthTexture: depth,
    });
  }

  // Render the styled image of `scene` into `target` (null = canvas) at w x h pixels.
  render(scene, camera, w, h, target = null, scale = 1) {
    this.ensureGBuffer(w, h);
    const r = this.renderer;
    const prevOverride = scene.overrideMaterial;
    scene.overrideMaterial = this.gbufferMaterial;
    this.gbufferMaterial.uniforms.viewport.value.set(w, h);
    r.setRenderTarget(this.gbuffer);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, true);
    r.render(scene, camera);
    scene.overrideMaterial = prevOverride;

    const u = this.compositeMaterial.uniforms;
    u.tGlow.value = u.glow.value > 0 ? this.renderGlow(w, h, scale) : null;
    u.tColor.value = this.gbuffer.textures[0];
    u.tNormal.value = this.gbuffer.textures[1];
    u.tDepth.value = this.gbuffer.depthTexture;
    u.res.value.set(w, h);
    u.scale.value = scale;
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.premult.value = target === null ? 1 : 0;
    r.setRenderTarget(target);
    r.render(this.quadScene, this.quadCamera);
  }
}
