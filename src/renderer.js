import { PI, TWO_PI, clamp, lerp, mat4Perspective, mat4Ortho, mat4LookAt, mat4Mul, writeInstance } from "./math.js";
import { TEX, createTextureArray } from "./textures.js";

// =========================================================================
// 4. NEXT-GEN WEBGL2 ENGINE (2048x2048 PCF Shadow Map + Sky Reflections + Filmic)
// =========================================================================
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance', alpha: false });
    if (!gl) throw new Error('WebGL2 is required');
    this.gl = gl;

    this.texArray = createTextureArray(gl);
    this.initShadowMap();
    this.initShaders();
    this.initMeshes();

    this.view = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.viewProj = new Float32Array(16);
    this.lightView = new Float32Array(16);
    this.lightProj = new Float32Array(16);
    this.lightVP = new Float32Array(16);
    this.camPos = [0, 10, 20];

    // Up to 16 dynamic point lights (headlights, brake lights, streetlamps, sirens!)
    this.lightPosRad = new Float32Array(16 * 4);
    this.lightColInt = new Float32Array(16 * 4);
    this.lightCount = 0;

    // Continuous 24-Hour Manhattan Solar & Atmospheric Daylight Curve!
    this.todKeyframes = [
      // h: hour [0..24], sunCol, skyTop, skyHor, groundCol, fogCol, fogDensity, nightFactor, shadowStrength
      { h:  0.00, sunCol: [0.22, 0.30, 0.54], skyTop: [0.012, 0.024, 0.068], skyHor: [0.045, 0.072, 0.145], groundCol: [0.035, 0.042, 0.070], fogCol: [0.032, 0.050, 0.095], fogDensity: 0.0029, nightFactor: 1.00, shadowStrength: 0.35 },
      { h:  4.75, sunCol: [0.28, 0.32, 0.56], skyTop: [0.022, 0.036, 0.105], skyHor: [0.140, 0.120, 0.210], groundCol: [0.045, 0.050, 0.085], fogCol: [0.075, 0.075, 0.135], fogDensity: 0.0027, nightFactor: 0.92, shadowStrength: 0.40 },
      { h:  6.20, sunCol: [1.68, 0.92, 0.54], skyTop: [0.100, 0.220, 0.480], skyHor: [0.960, 0.540, 0.380], groundCol: [0.110, 0.115, 0.165], fogCol: [0.480, 0.340, 0.330], fogDensity: 0.0022, nightFactor: 0.50, shadowStrength: 0.66 },
      { h:  8.25, sunCol: [1.74, 1.50, 1.24], skyTop: [0.110, 0.340, 0.720], skyHor: [0.680, 0.780, 0.920], groundCol: [0.150, 0.175, 0.230], fogCol: [0.520, 0.630, 0.770], fogDensity: 0.0018, nightFactor: 0.08, shadowStrength: 0.68 },
      { h: 12.50, sunCol: [1.76, 1.68, 1.54], skyTop: [0.090, 0.360, 0.800], skyHor: [0.560, 0.760, 0.950], groundCol: [0.165, 0.195, 0.255], fogCol: [0.470, 0.640, 0.820], fogDensity: 0.0016, nightFactor: 0.02, shadowStrength: 0.70 },
      { h: 16.00, sunCol: [1.78, 1.48, 1.12], skyTop: [0.110, 0.310, 0.680], skyHor: [0.740, 0.700, 0.740], groundCol: [0.145, 0.160, 0.215], fogCol: [0.500, 0.540, 0.640], fogDensity: 0.0019, nightFactor: 0.08, shadowStrength: 0.70 },
      { h: 17.58, sunCol: [1.85, 1.08, 0.56], skyTop: [0.090, 0.220, 0.480], skyHor: [0.950, 0.520, 0.280], groundCol: [0.100, 0.110, 0.160], fogCol: [0.460, 0.320, 0.290], fogDensity: 0.0022, nightFactor: 0.45, shadowStrength: 0.72 },
      { h: 18.65, sunCol: [1.56, 0.74, 0.40], skyTop: [0.068, 0.130, 0.330], skyHor: [0.840, 0.360, 0.240], groundCol: [0.080, 0.088, 0.140], fogCol: [0.300, 0.210, 0.240], fogDensity: 0.0024, nightFactor: 0.68, shadowStrength: 0.64 },
      { h: 19.55, sunCol: [1.18, 0.58, 0.42], skyTop: [0.042, 0.080, 0.220], skyHor: [0.440, 0.240, 0.300], groundCol: [0.065, 0.074, 0.122], fogCol: [0.160, 0.145, 0.225], fogDensity: 0.0026, nightFactor: 0.85, shadowStrength: 0.54 },
      { h: 21.15, sunCol: [0.24, 0.32, 0.56], skyTop: [0.014, 0.026, 0.074], skyHor: [0.052, 0.080, 0.155], groundCol: [0.036, 0.044, 0.074], fogCol: [0.036, 0.054, 0.102], fogDensity: 0.0029, nightFactor: 0.99, shadowStrength: 0.36 },
      { h: 24.00, sunCol: [0.22, 0.30, 0.54], skyTop: [0.012, 0.024, 0.068], skyHor: [0.045, 0.072, 0.145], groundCol: [0.035, 0.042, 0.070], fogCol: [0.032, 0.050, 0.095], fogDensity: 0.0029, nightFactor: 1.00, shadowStrength: 0.35 },
    ];
    this.todStops = [6.00, 8.25, 12.50, 17.58, 19.50, 23.00];
    this.timeOfDay = 17.58; // Start at 5:35 PM (PM Rush • Golden Hour) and advance smoothly!
    this.timeSpeedMode = 1; // 0: Pause, 1: 1x Scenic (40x real), 2: Fast (240x real), 3: Live NYC
    this.currentTod = this.computeLighting(this.timeOfDay);

    // High-capacity dynamic instance pools for sculpted vehicles, pedestrians, trees & landmarks!
    this.staticGroundCount = 0;
    this.staticCastBoxCount = 0;
    this.staticCastCylCount = 0;
    this.staticSphCount = 0;
    this.staticConeCount = 0;
    this.staticRBoxCount = 0;
    this.dynBoxMax = 12000;
    this.dynCylMax = 7000;
    this.dynRBoxMax = 10000;
    this.dynCabinMax = 4000;
    this.dynSphMax = 8000;
    this.alphaMax = 4000;
    this.dynBoxBuf = new Float32Array(this.dynBoxMax * 24);
    this.dynBoxCount = 0;
    this.dynCylBuf = new Float32Array(this.dynCylMax * 24);
    this.dynCylCount = 0;
    this.dynRBoxBuf = new Float32Array(this.dynRBoxMax * 24);
    this.dynRBoxCount = 0;
    this.dynCabinBuf = new Float32Array(this.dynCabinMax * 24);
    this.dynCabinCount = 0;
    this.dynSphBuf = new Float32Array(this.dynSphMax * 24);
    this.dynSphCount = 0;
    this.alphaBoxBuf = new Float32Array(this.alphaMax * 24);
    this.alphaBoxCount = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  initShadowMap() {
    const gl = this.gl;
    this.shadowSize = 2048;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    this.shadowFBO = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  compileProgram(vsSrc, fsSrc) {
    const gl = this.gl;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, vsSrc); gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) throw new Error('VS: ' + gl.getShaderInfoLog(vs));
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, fsSrc); gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) throw new Error('FS: ' + gl.getShaderInfoLog(fs));
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('LINK: ' + gl.getProgramInfoLog(prog));
    return prog;
  }

  initShaders() {
    const gl = this.gl;

    // 1. Depth-only Instanced Shadow Pass Shader
    const shadVS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 a_pos;
    layout(location = 3) in vec4 a_m0;
    layout(location = 4) in vec4 a_m1;
    layout(location = 5) in vec4 a_m2;
    layout(location = 6) in vec4 a_m3;
    uniform mat4 u_lightVP;
    void main() {
      mat4 model = mat4(a_m0, a_m1, a_m2, a_m3);
      gl_Position = u_lightVP * (model * vec4(a_pos, 1.0));
    }`;
    const shadFS = `#version 300 es
    precision highp float;
    void main() {}`;
    this.shadProg = this.compileProgram(shadVS, shadFS);
    this.shadLightVP = gl.getUniformLocation(this.shadProg, 'u_lightVP');

    // 2. Atmospheric Sky Dome Shader (Rayleigh/Mie horizon + layered clouds + stars at night)
    const skyVS = `#version 300 es
    out vec2 v_uv;
    void main() {
      vec2 p = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
      v_uv = p * 0.5 + 0.5;
      gl_Position = vec4(p, 0.9999, 1.0);
    }`;
    const skyFS = `#version 300 es
    precision highp float;
    in vec2 v_uv;
    out vec4 fragColor;
    uniform vec3 u_camForward;
    uniform vec3 u_camRight;
    uniform vec3 u_camUp;
    uniform float u_tanHalfFov;
    uniform float u_aspect;
    uniform vec3 u_sunDir;
    uniform vec3 u_skyTop;
    uniform vec3 u_skyHor;
    uniform vec3 u_sunCol;
    uniform float u_nightFactor;
    uniform float u_time;
    void main() {
      vec2 ndc = v_uv * 2.0 - 1.0;
      vec3 dir = normalize(u_camForward + u_camRight * (ndc.x * u_aspect * u_tanHalfFov) + u_camUp * (ndc.y * u_tanHalfFov));
      float h = clamp(dir.y, 0.0, 1.0);
      vec3 col = mix(u_skyHor, u_skyTop, pow(h, 0.48));
      float sunDot = max(dot(dir, normalize(u_sunDir)), 0.0);
      float mie = pow(sunDot, 7.0) * 0.48 * (1.0 - u_nightFactor * 0.72);
      float disc = smoothstep(0.9980, 0.9994, sunDot) * 2.8 * (1.0 - u_nightFactor * 0.85);
      col += u_sunCol * (mie + disc);

      // Drifting layered NYC skyline clouds
      if (dir.y > 0.025) {
        vec2 cUv = dir.xz / (dir.y + 0.16) + vec2(u_time * 0.008, u_time * 0.003);
        float cl = sin(cUv.x * 1.3 + 0.6) * cos(cUv.y * 1.05 - 0.3) * 0.5 + 0.5;
        cl *= sin(cUv.x * 2.8 - cUv.y * 2.2 + 1.1) * 0.5 + 0.5;
        float cMask = smoothstep(0.36, 0.78, cl) * smoothstep(0.025, 0.22, dir.y) * (1.0 - u_nightFactor * 0.72);
        vec3 cloudLit = mix(u_skyHor * 1.15, u_sunCol * 1.05, 0.42 + 0.4 * pow(sunDot, 3.0));
        col = mix(col, cloudLit, cMask * 0.38);
      }

      // Filmic tone mapping + rich contrast
      col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
      col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
      fragColor = vec4(col, 1.0);
    }`;
    this.skyProg = this.compileProgram(skyVS, skyFS);
    this.skyLoc = {
      camForward: gl.getUniformLocation(this.skyProg, 'u_camForward'),
      camRight: gl.getUniformLocation(this.skyProg, 'u_camRight'),
      camUp: gl.getUniformLocation(this.skyProg, 'u_camUp'),
      tanHalfFov: gl.getUniformLocation(this.skyProg, 'u_tanHalfFov'),
      aspect: gl.getUniformLocation(this.skyProg, 'u_aspect'),
      sunDir: gl.getUniformLocation(this.skyProg, 'u_sunDir'),
      skyTop: gl.getUniformLocation(this.skyProg, 'u_skyTop'),
      skyHor: gl.getUniformLocation(this.skyProg, 'u_skyHor'),
      sunCol: gl.getUniformLocation(this.skyProg, 'u_sunCol'),
      nightFactor: gl.getUniformLocation(this.skyProg, 'u_nightFactor'),
      time: gl.getUniformLocation(this.skyProg, 'u_time'),
    };

    // 3. Next-Gen PBR-Inspired Lit Shader with 3x3 PCF Shadows + Env Reflections + Water Ripples + Filmic Grade
    const mainVS = `#version 300 es
    precision highp float;
    layout(location = 0) in vec3 a_pos;
    layout(location = 1) in vec3 a_norm;
    layout(location = 2) in vec2 a_uv;
    layout(location = 3) in vec4 a_m0;
    layout(location = 4) in vec4 a_m1;
    layout(location = 5) in vec4 a_m2;
    layout(location = 6) in vec4 a_m3;
    layout(location = 7) in vec4 a_color;
    layout(location = 8) in vec4 a_mat;

    uniform mat4 u_viewProj;
    uniform mat4 u_lightVP;
    out vec3 v_worldPos;
    out vec3 v_norm;
    out vec2 v_uv;
    out vec4 v_color;
    out float v_texLayer;
    out float v_rough;
    out vec4 v_shadowCoord;

    void main() {
      mat4 model = mat4(a_m0, a_m1, a_m2, a_m3);
      vec4 wp = model * vec4(a_pos, 1.0);
      v_worldPos = wp.xyz;
      vec3 sx = vec3(length(a_m0.xyz), length(a_m1.xyz), length(a_m2.xyz));
      mat3 rot = mat3(a_m0.xyz / max(sx.x, 1e-4), a_m1.xyz / max(sx.y, 1e-4), a_m2.xyz / max(sx.z, 1e-4));
      v_norm = normalize(rot * a_norm);
      v_uv = a_uv * a_mat.yz;
      v_color = a_color;
      v_texLayer = a_mat.x;
      v_rough = a_mat.w;
      // Normal-offset shadow coordinate to eliminate acne cleanly
      vec4 sc = u_lightVP * vec4(wp.xyz + v_norm * 0.14, 1.0);
      v_shadowCoord = sc * 0.5 + 0.5;
      gl_Position = u_viewProj * wp;
    }`;

    const mainFS = `#version 300 es
    precision highp float;
    precision highp sampler2DArray;
    precision highp sampler2DShadow;

    in vec3 v_worldPos;
    in vec3 v_norm;
    in vec2 v_uv;
    in vec4 v_color;
    in float v_texLayer;
    in float v_rough;
    in vec4 v_shadowCoord;

    uniform sampler2DArray u_tex;
    uniform sampler2DShadow u_shadowMap;
    uniform vec3 u_camPos;
    uniform vec3 u_sunDir;
    uniform vec3 u_sunCol;
    uniform vec3 u_skyTop;
    uniform vec3 u_skyHor;
    uniform vec3 u_groundCol;
    uniform vec3 u_fogCol;
    uniform float u_fogDensity;
    uniform float u_nightFactor;
    uniform float u_shadowStrength;
    uniform float u_time;
    uniform int u_alphaMode;
    uniform int u_lightCount;
    uniform vec4 u_lightPosRad[16];
    uniform vec4 u_lightColInt[16];

    out vec4 fragColor;

    float sampleShadow(vec4 sc) {
      if (sc.x <= 0.01 || sc.x >= 0.99 || sc.y <= 0.01 || sc.y >= 0.99 || sc.z > 0.999) return 1.0;
      float texel = 1.0 / 2048.0;
      float sum = 0.0;
      float z = sc.z - 0.00055;
      // 3x3 PCF soft shadows
      for (int dx = -1; dx <= 1; dx++) {
        for (int dy = -1; dy <= 1; dy++) {
          sum += texture(u_shadowMap, vec3(sc.xy + vec2(dx, dy) * texel * 1.45, z));
        }
      }
      float edge = smoothstep(0.01, 0.08, min(min(sc.x, 1.0 - sc.x), min(sc.y, 1.0 - sc.y)));
      return mix(1.0, sum / 9.0, edge);
    }

    void main() {
      if (u_alphaMode == 1) {
        vec3 col = v_color.rgb;
        float a = v_color.a;
        if (v_rough > 0.5) {
          vec2 d = v_uv * 2.0 - 1.0;
          a *= clamp(1.0 - dot(d, d), 0.0, 1.0);
        }
        float dist = length(v_worldPos - u_camPos);
        float fog = 1.0 - exp(-pow(dist * u_fogDensity, 1.4));
        col = mix(col, u_fogCol, clamp(fog, 0.0, 0.85));
        fragColor = vec4(col, a);
        return;
      }

      float layer = floor(v_texLayer + 0.01);
      vec2 uv = v_uv;
      vec3 N = normalize(v_norm);
      if (layer >= 40.0) {
        float halfSlot = floor((v_texLayer - layer) * 2.0 + 0.1);
        uv.x = clamp(fract(uv.x), 0.006, 0.994) * 0.5 + halfSlot * 0.5;
        uv.y = clamp(fract(uv.y), 0.004, 0.996);
      } else if (layer >= 27.0) {
        float slot = floor((v_texLayer - layer) * 4.0 + 0.1);
        uv.y = clamp(fract(uv.y), 0.02, 0.98) * 0.25 + slot * 0.25;
      }

      // Animated shimmering water ripples ONLY on the East River (TEX.WATER = 16)
      if (abs(layer - 16.0) < 0.5) {
        uv += vec2(u_time * 0.018, sin(u_time * 0.6 + v_worldPos.z * 0.05) * 0.015);
        float r1 = sin(v_worldPos.x * 0.45 + u_time * 1.8) * cos(v_worldPos.z * 0.35 - u_time * 1.3);
        N = normalize(vec3(r1 * 0.08, 1.0, r1 * 0.06));
      }

      vec4 texSample = texture(u_tex, vec3(uv, layer));
      // Convert texture albedo to linear space for deeper, richer physically accurate colors!
      vec3 albedo = pow(max(texSample.rgb * v_color.rgb, vec3(0.001)), vec3(1.45));
      float emMask = texSample.a;

      vec3 V = normalize(u_camPos - v_worldPos);
      vec3 L = normalize(u_sunDir);
      vec3 H = normalize(L + V);
      vec3 R = reflect(-V, N);

      float ndl = max(dot(N, L), 0.0);
      float ndh = max(dot(N, H), 0.0);
      float ndv = max(dot(N, V), 0.0);

      // Real-time PCF directional shadow
      float sh = sampleShadow(v_shadowCoord);
      float sunVis = mix(1.0 - u_shadowStrength, 1.0, sh);

      // Deep Hemisphere Ambient + Manhattan Urban Canyon Height AO
      float hemi = N.y * 0.5 + 0.5;
      vec3 amb = mix(u_groundCol, mix(u_skyHor * 0.65, u_skyTop * 1.15, 0.58), hemi);
      float canyonAO = mix(0.62, 1.0, clamp(v_worldPos.y / 16.0, 0.0, 1.0));
      if (N.y > 0.85) canyonAO = 0.94;

      // Glossy Environment Sky Reflection (makes glass towers, wet asphalt, cars & East River gleam!)
      float gloss = clamp(1.0 - v_rough, 0.0, 1.0);
      float fresnel = pow(1.0 - ndv, 3.6) * (0.08 + gloss * 0.68);
      vec3 envSky = mix(u_skyHor * 0.85, u_skyTop * 1.25, clamp(R.y * 0.5 + 0.5, 0.0, 1.0));
      // Subtle architectural skyline bounce band in vertical glass reflections
      float cityRef = smoothstep(-0.2, 0.25, R.y) * (1.0 - smoothstep(0.25, 0.6, R.y));
      envSky = mix(envSky, u_sunCol * 0.55 + u_skyHor * 0.45, cityRef * 0.35 * (1.0 - u_nightFactor * 0.6));

      float shininess = mix(12.0, 140.0, gloss * gloss);
      float spec = pow(ndh, shininess) * (0.12 + gloss * 0.95) * sunVis;

      vec3 lit = albedo * (amb * canyonAO * 0.72 + u_sunCol * ndl * sunVis * 1.05)
               + u_sunCol * spec * ndl
               + envSky * fresnel * (0.35 + 0.65 * sunVis);

      // Dynamic point lights (bus headlights, brake lights, streetlamps, FDNY emergency lights)
      for (int i = 0; i < 16; i++) {
        if (i >= u_lightCount) break;
        vec3 lPos = u_lightPosRad[i].xyz;
        float rad = u_lightPosRad[i].w;
        vec3 toL = lPos - v_worldPos;
        float d = length(toL);
        if (d < rad) {
          float att = 1.0 - d / rad;
          att = att * att;
          vec3 lDir = toL / max(d, 0.001);
          float pndl = max(dot(N, lDir), 0.22);
          lit += albedo * u_lightColInt[i].rgb * (u_lightColInt[i].a * att * pndl);
        }
      }

      // Rich Self-Emission (warm glowing NYC windows, storefronts, billboards, traffic lights, LED signs)
      float winGlow = emMask * (0.16 + u_nightFactor * 1.85);
      lit += texSample.rgb * v_color.rgb * winGlow + v_color.rgb * v_color.a;

      // Aerial Perspective Atmospheric Fog
      float dist = length(v_worldPos - u_camPos);
      float fogAmt = 1.0 - exp(-pow(dist * u_fogDensity, 1.35));
      lit = mix(lit, u_fogCol, clamp(fogAmt, 0.0, 0.92));

      // ACES Filmic Tone Mapping + Deep Cinematic Saturation Boost
      lit = (lit * (2.51 * lit + 0.03)) / (lit * (2.43 * lit + 0.59) + 0.14);
      lit = pow(clamp(lit, 0.0, 1.0), vec3(1.0 / 2.2));
      // Gentle saturation lift for rich, non-washed-out colors
      float luma = dot(lit, vec3(0.2126, 0.7152, 0.0722));
      lit = clamp(mix(vec3(luma), lit, 1.16), 0.0, 1.0);
      fragColor = vec4(lit, 1.0);
    }`;

    this.mainProg = this.compileProgram(mainVS, mainFS);
    this.mainLoc = {
      viewProj: gl.getUniformLocation(this.mainProg, 'u_viewProj'),
      lightVP: gl.getUniformLocation(this.mainProg, 'u_lightVP'),
      tex: gl.getUniformLocation(this.mainProg, 'u_tex'),
      shadowMap: gl.getUniformLocation(this.mainProg, 'u_shadowMap'),
      camPos: gl.getUniformLocation(this.mainProg, 'u_camPos'),
      sunDir: gl.getUniformLocation(this.mainProg, 'u_sunDir'),
      sunCol: gl.getUniformLocation(this.mainProg, 'u_sunCol'),
      skyTop: gl.getUniformLocation(this.mainProg, 'u_skyTop'),
      skyHor: gl.getUniformLocation(this.mainProg, 'u_skyHor'),
      groundCol: gl.getUniformLocation(this.mainProg, 'u_groundCol'),
      fogCol: gl.getUniformLocation(this.mainProg, 'u_fogCol'),
      fogDensity: gl.getUniformLocation(this.mainProg, 'u_fogDensity'),
      nightFactor: gl.getUniformLocation(this.mainProg, 'u_nightFactor'),
      shadowStrength: gl.getUniformLocation(this.mainProg, 'u_shadowStrength'),
      time: gl.getUniformLocation(this.mainProg, 'u_time'),
      alphaMode: gl.getUniformLocation(this.mainProg, 'u_alphaMode'),
      lightCount: gl.getUniformLocation(this.mainProg, 'u_lightCount'),
      lightPosRad: gl.getUniformLocation(this.mainProg, 'u_lightPosRad'),
      lightColInt: gl.getUniformLocation(this.mainProg, 'u_lightColInt'),
    };
  }

  buildMeshVAO(verts, instBuf) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const stride = 8 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 24);
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    const istride = 24 * 4;
    for (let i = 0; i < 6; i++) {
      gl.enableVertexAttribArray(3 + i);
      gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, istride, i * 16);
      gl.vertexAttribDivisor(3 + i, 1);
    }
    gl.bindVertexArray(null);
    return { vao, vertCount: verts.length / 8 };
  }

  initMeshes() {
    const gl = this.gl;
    const boxVerts = [
      -0.5,-0.5, 0.5, 0,0,1, 0,1,   0.5,-0.5, 0.5, 0,0,1, 1,1,   0.5, 0.5, 0.5, 0,0,1, 1,0,
      -0.5,-0.5, 0.5, 0,0,1, 0,1,   0.5, 0.5, 0.5, 0,0,1, 1,0,  -0.5, 0.5, 0.5, 0,0,1, 0,0,
       0.5,-0.5,-0.5, 0,0,-1, 0,1, -0.5,-0.5,-0.5, 0,0,-1, 1,1, -0.5, 0.5,-0.5, 0,0,-1, 1,0,
       0.5,-0.5,-0.5, 0,0,-1, 0,1, -0.5, 0.5,-0.5, 0,0,-1, 1,0,  0.5, 0.5,-0.5, 0,0,-1, 0,0,
       0.5,-0.5, 0.5, 1,0,0, 0,1,   0.5,-0.5,-0.5, 1,0,0, 1,1,   0.5, 0.5,-0.5, 1,0,0, 1,0,
       0.5,-0.5, 0.5, 1,0,0, 0,1,   0.5, 0.5,-0.5, 1,0,0, 1,0,   0.5, 0.5, 0.5, 1,0,0, 0,0,
      -0.5,-0.5,-0.5,-1,0,0, 0,1,  -0.5,-0.5, 0.5,-1,0,0, 1,1,  -0.5, 0.5, 0.5,-1,0,0, 1,0,
      -0.5,-0.5,-0.5,-1,0,0, 0,1,  -0.5, 0.5, 0.5,-1,0,0, 1,0,  -0.5, 0.5,-0.5,-1,0,0, 0,0,
      -0.5, 0.5, 0.5, 0,1,0, 0,1,   0.5, 0.5, 0.5, 0,1,0, 1,1,   0.5, 0.5,-0.5, 0,1,0, 1,0,
      -0.5, 0.5, 0.5, 0,1,0, 0,1,   0.5, 0.5,-0.5, 0,1,0, 1,0,  -0.5, 0.5,-0.5, 0,1,0, 0,0,
      -0.5,-0.5,-0.5, 0,-1,0, 0,1,  0.5,-0.5,-0.5, 0,-1,0, 1,1,  0.5,-0.5, 0.5, 0,-1,0, 1,0,
      -0.5,-0.5,-0.5, 0,-1,0, 0,1,  0.5,-0.5, 0.5, 0,-1,0, 1,0, -0.5,-0.5, 0.5, 0,-1,0, 0,0,
    ];
    const cylVerts = [];
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TWO_PI, a1 = ((i + 1) / segs) * TWO_PI;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const x0 = c0 * 0.5, z0 = s0 * 0.5, x1 = c1 * 0.5, z1 = s1 * 0.5;
      cylVerts.push(x0,-0.5,z0, c0,0,s0, i/segs,1,  x1,-0.5,z1, c1,0,s1, (i+1)/segs,1,  x1,0.5,z1, c1,0,s1, (i+1)/segs,0);
      cylVerts.push(x0,-0.5,z0, c0,0,s0, i/segs,1,  x1,0.5,z1, c1,0,s1, (i+1)/segs,0,   x0,0.5,z0, c0,0,s0, i/segs,0);
      cylVerts.push(0,0.5,0, 0,1,0, 0.5,0.5,  x1,0.5,z1, 0,1,0, 0.5+x1,0.5+z1,  x0,0.5,z0, 0,1,0, 0.5+x0,0.5+z0);
      cylVerts.push(0,-0.5,0, 0,-1,0, 0.5,0.5, x0,-0.5,z0, 0,-1,0, 0.5+x0,0.5+z0, x1,-0.5,z1, 0,-1,0, 0.5+x1,0.5+z1);
    }

    // Sculpted 3D Mesh Builders (guaranteed CCW outward normals for sleek curved lighting!)
    const pushTri = (out, p0, p1, p2, n0, n1, n2, u0, u1, u2) => {
      const ux = p1[0]-p0[0], uy = p1[1]-p0[1], uz = p1[2]-p0[2];
      const vx = p2[0]-p0[0], vy = p2[1]-p0[1], vz = p2[2]-p0[2];
      const cx = uy*vz - uz*vy, cy = uz*vx - ux*vz, cz = ux*vy - uy*vx;
      if (cx*(n0[0]+n1[0]+n2[0]) + cy*(n0[1]+n1[1]+n2[1]) + cz*(n0[2]+n1[2]+n2[2]) < 0) {
        out.push(...p0,...n0,...u0, ...p2,...n2,...u2, ...p1,...n1,...u1);
      } else {
        out.push(...p0,...n0,...u0, ...p1,...n1,...u1, ...p2,...n2,...u2);
      }
    };
    const pushQuad = (out, p0, p1, p2, p3, n0, n1, n2, n3, u0=[0,1], u1=[1,1], u2=[1,0], u3=[0,0]) => {
      pushTri(out, p0, p1, p2, n0, n1, n2, u0, u1, u2);
      pushTri(out, p0, p2, p3, n0, n2, n3, u0, u2, u3);
    };

    // 1. Smooth UV Sphere (trees, pedestrian heads/shoulders, domes, globes!)
    const sphVerts = [];
    {
      const lat = 10, lon = 16;
      const pt = (i, j) => {
        const phi = (i / lat) * PI, th = (j / lon) * TWO_PI;
        const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
        return [[nx * 0.5, ny * 0.5, nz * 0.5], [nx, ny, nz], [j / lon, i / lat]];
      };
      for (let i = 0; i < lat; i++) {
        for (let j = 0; j < lon; j++) {
          const [p0,n0,u0] = pt(i,j), [p1,n1,u1] = pt(i+1,j), [p2,n2,u2] = pt(i+1,j+1), [p3,n3,u3] = pt(i,j+1);
          if (i > 0) pushTri(sphVerts, p0, p1, p3, n0, n1, n3, u0, u1, u3);
          if (i < lat - 1) pushTri(sphVerts, p1, p2, p3, n1, n2, n3, u1, u2, u3);
        }
      }
    }

    // 2. Smooth Peaked Cone (water-tower roofs, cart umbrellas, Art Deco spires!)
    const coneVerts = [];
    {
      const cs = 18, inv = 1 / Math.hypot(2, 1);
      for (let i = 0; i < cs; i++) {
        const a0 = (i / cs) * TWO_PI, a1 = ((i + 1) / cs) * TWO_PI;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        const cm = Math.cos((a0 + a1) * 0.5), sm = Math.sin((a0 + a1) * 0.5);
        pushTri(coneVerts,
          [c0*0.5,-0.5,s0*0.5], [c1*0.5,-0.5,s1*0.5], [0,0.5,0],
          [c0*2*inv,inv,s0*2*inv], [c1*2*inv,inv,s1*2*inv], [cm*2*inv,inv,sm*2*inv],
          [i/cs,1], [(i+1)/cs,1], [(i+0.5)/cs,0]);
        pushTri(coneVerts, [0,-0.5,0], [c0*0.5,-0.5,s0*0.5], [c1*0.5,-0.5,s1*0.5],
          [0,-1,0],[0,-1,0],[0,-1,0], [0.5,0.5],[0.5+c0*0.5,0.5+s0*0.5],[0.5+c1*0.5,0.5+s1*0.5]);
      }
    }

    // 3. Sculpted Aerodynamic Car Cabin (raked windshield -Z, sloped rear glass +Z, tapered roof!)
    const cabinVerts = [];
    {
      const b = [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5]];
      const t = [[-0.38,0.5,0.28],[0.38,0.5,0.28],[0.38,0.5,-0.20],[-0.38,0.5,-0.20]];
      const addF = (p0,p1,p2,p3, hint) => {
        const ux=p1[0]-p0[0], uy=p1[1]-p0[1], uz=p1[2]-p0[2];
        const vx=p2[0]-p0[0], vy=p2[1]-p0[1], vz=p2[2]-p0[2];
        let nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, l=Math.hypot(nx,ny,nz)||1;
        nx/=l; ny/=l; nz/=l;
        if (nx*hint[0]+ny*hint[1]+nz*hint[2] < 0) { nx=-nx; ny=-ny; nz=-nz; }
        pushQuad(cabinVerts, p0,p1,p2,p3, [nx,ny,nz],[nx,ny,nz],[nx,ny,nz],[nx,ny,nz]);
      };
      addF(b[0],b[1],t[1],t[0], [0,0.4,1]);
      addF(b[2],b[3],t[3],t[2], [0,0.5,-1]);
      addF(b[1],b[2],t[2],t[1], [1,0.2,0]);
      addF(b[3],b[0],t[0],t[3], [-1,0.2,0]);
      addF(t[0],t[1],t[2],t[3], [0,1,0]);
      addF(b[3],b[2],b[1],b[0], [0,-1,0]);
    }

    // 4. Smooth Beveled Prism (sleek rounded edges & specular rim highlights on bus, cars, towers & kiosks!)
    const rboxVerts = [];
    {
      const b = 0.085, h = 0.5, i = h - b;
      pushQuad(rboxVerts, [-i,-i,h],[i,-i,h],[i,i,h],[-i,i,h], [0,0,1],[0,0,1],[0,0,1],[0,0,1]);
      pushQuad(rboxVerts, [i,-i,-h],[-i,-i,-h],[-i,i,-h],[i,i,-h], [0,0,-1],[0,0,-1],[0,0,-1],[0,0,-1]);
      pushQuad(rboxVerts, [h,-i,i],[h,-i,-i],[h,i,-i],[h,i,i], [1,0,0],[1,0,0],[1,0,0],[1,0,0]);
      pushQuad(rboxVerts, [-h,-i,-i],[-h,-i,i],[-h,i,i],[-h,i,-i], [-1,0,0],[-1,0,0],[-1,0,0],[-1,0,0]);
      pushQuad(rboxVerts, [-i,h,i],[i,h,i],[i,h,-i],[-i,h,-i], [0,1,0],[0,1,0],[0,1,0],[0,1,0]);
      pushQuad(rboxVerts, [-i,-h,-i],[i,-h,-i],[i,-h,i],[-i,-h,i], [0,-1,0],[0,-1,0],[0,-1,0],[0,-1,0]);
      for (const sy of [-1,1]) for (const sz of [-1,1]) {
        pushQuad(rboxVerts, [-i,sy*h,sz*i],[i,sy*h,sz*i],[i,sy*i,sz*h],[-i,sy*i,sz*h], [0,sy,0],[0,sy,0],[0,0,sz],[0,0,sz], [0.5,0.5],[0.5,0.5],[0.5,0.5],[0.5,0.5]);
      }
      for (const sx of [-1,1]) for (const sz of [-1,1]) {
        pushQuad(rboxVerts, [sx*h,-i,sz*i],[sx*h,i,sz*i],[sx*i,i,sz*h],[sx*i,-i,sz*h], [sx,0,0],[sx,0,0],[0,0,sz],[0,0,sz], [0.5,0.5],[0.5,0.5],[0.5,0.5],[0.5,0.5]);
      }
      for (const sx of [-1,1]) for (const sy of [-1,1]) {
        pushQuad(rboxVerts, [sx*h,sy*i,-i],[sx*h,sy*i,i],[sx*i,sy*h,i],[sx*i,sy*h,-i], [sx,0,0],[sx,0,0],[0,sy,0],[0,sy,0], [0.5,0.5],[0.5,0.5],[0.5,0.5],[0.5,0.5]);
      }
      for (const sx of [-1,1]) for (const sy of [-1,1]) for (const sz of [-1,1]) {
        pushTri(rboxVerts, [sx*h,sy*i,sz*i],[sx*i,sy*h,sz*i],[sx*i,sy*i,sz*h], [sx,0,0],[0,sy,0],[0,0,sz], [0.5,0.5],[0.5,0.5],[0.5,0.5]);
      }
    }

    this.staticGroundBuf = gl.createBuffer();
    this.staticCastBoxBuf = gl.createBuffer();
    this.staticCastCylBuf = gl.createBuffer();
    this.staticSphBuf = gl.createBuffer();
    this.staticConeBuf = gl.createBuffer();
    this.staticRBoxBuf = gl.createBuffer();
    this.shadCastBoxBuf = gl.createBuffer();
    this.shadCastCylBuf = gl.createBuffer();
    this.shadSphBuf = gl.createBuffer();
    this.shadConeBuf = gl.createBuffer();
    this.shadRBoxBuf = gl.createBuffer();
    this.pipGroundBuf = gl.createBuffer();
    this.pipBoxBuf = gl.createBuffer();
    this.pipCylBuf = gl.createBuffer();
    this.pipSphBuf = gl.createBuffer();
    this.pipRBoxBuf = gl.createBuffer();
    this.dynBoxInstBuf = gl.createBuffer();
    this.dynCylInstBuf = gl.createBuffer();
    this.dynRBoxInstBuf = gl.createBuffer();
    this.dynCabinInstBuf = gl.createBuffer();
    this.dynSphInstBuf = gl.createBuffer();
    this.alphaBoxInstBuf = gl.createBuffer();

    this.staticGroundMesh = this.buildMeshVAO(boxVerts, this.staticGroundBuf);
    this.staticCastBoxMesh = this.buildMeshVAO(boxVerts, this.staticCastBoxBuf);
    this.staticCastCylMesh = this.buildMeshVAO(cylVerts, this.staticCastCylBuf);
    this.staticSphMesh = this.buildMeshVAO(sphVerts, this.staticSphBuf);
    this.staticConeMesh = this.buildMeshVAO(coneVerts, this.staticConeBuf);
    this.staticRBoxMesh = this.buildMeshVAO(rboxVerts, this.staticRBoxBuf);
    this.shadCastBoxMesh = this.buildMeshVAO(boxVerts, this.shadCastBoxBuf);
    this.shadCastCylMesh = this.buildMeshVAO(cylVerts, this.shadCastCylBuf);
    this.shadSphMesh = this.buildMeshVAO(sphVerts, this.shadSphBuf);
    this.shadConeMesh = this.buildMeshVAO(coneVerts, this.shadConeBuf);
    this.shadRBoxMesh = this.buildMeshVAO(rboxVerts, this.shadRBoxBuf);
    this.pipGroundMesh = this.buildMeshVAO(boxVerts, this.pipGroundBuf);
    this.pipBoxMesh = this.buildMeshVAO(boxVerts, this.pipBoxBuf);
    this.pipCylMesh = this.buildMeshVAO(cylVerts, this.pipCylBuf);
    this.pipSphMesh = this.buildMeshVAO(sphVerts, this.pipSphBuf);
    this.pipRBoxMesh = this.buildMeshVAO(rboxVerts, this.pipRBoxBuf);
    this.dynBoxMesh = this.buildMeshVAO(boxVerts, this.dynBoxInstBuf);
    this.dynCylMesh = this.buildMeshVAO(cylVerts, this.dynCylInstBuf);
    this.dynRBoxMesh = this.buildMeshVAO(rboxVerts, this.dynRBoxInstBuf);
    this.dynCabinMesh = this.buildMeshVAO(cabinVerts, this.dynCabinInstBuf);
    this.dynSphMesh = this.buildMeshVAO(sphVerts, this.dynSphInstBuf);
    this.alphaBoxMesh = this.buildMeshVAO(boxVerts, this.alphaBoxInstBuf);
    this.skyVao = gl.createVertexArray();
    this.shadCastBoxCount = 0;
    this.shadCastCylCount = 0;
    this.shadSphCount = 0;
    this.shadConeCount = 0;
    this.shadRBoxCount = 0;
    this.pipGroundCount = 0;
    this.pipBoxCount = 0;
    this.pipCylCount = 0;
    this.pipSphCount = 0;
    this.pipRBoxCount = 0;
    this.lastMainSliceZ = 1e9;
    this.lastShadSliceZ = 1e9;
    this.lastPipSliceZ = 1e9;
    this._frameIdx = 0;
  }

  _prepareZSorted(arr, count) {
    const globalIdx = [], localIdx = [];
    for (let i = 0; i < count; i++) {
      const o = i * 24;
      const sz = Math.hypot(arr[o + 8], arr[o + 9], arr[o + 10]);
      if (sz > 350) globalIdx.push(i);
      else localIdx.push(i);
    }
    localIdx.sort((a, b) => arr[a * 24 + 14] - arr[b * 24 + 14]);
    const gData = new Float32Array(globalIdx.length * 24);
    for (let i = 0; i < globalIdx.length; i++) gData.set(arr.subarray(globalIdx[i] * 24, globalIdx[i] * 24 + 24), i * 24);
    const lData = new Float32Array(localIdx.length * 24);
    const lZ = new Float32Array(localIdx.length);
    for (let i = 0; i < localIdx.length; i++) {
      const src = localIdx[i] * 24;
      lData.set(arr.subarray(src, src + 24), i * 24);
      lZ[i] = arr[src + 14];
    }
    return { gData, gCount: globalIdx.length, lData, lZ, lCount: localIdx.length, scratch: new Float32Array(Math.max(1, Math.min(count, 16000)) * 24) };
  }

  _sliceZRange(bucket, zMin, zMax, glBuf, includeGlobal = true) {
    if (!bucket || (bucket.lCount === 0 && bucket.gCount === 0)) return 0;
    const zArr = bucket.lZ, n = bucket.lCount;
    let lo = 0, hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (zArr[m] < zMin) lo = m + 1; else hi = m; }
    const start = lo;
    lo = start; hi = n;
    while (lo < hi) { const m = (lo + hi) >> 1; if (zArr[m] <= zMax) lo = m + 1; else hi = m; }
    const end = lo;
    const localN = end - start;
    const gN = includeGlobal ? bucket.gCount : 0;
    const total = gN + localN;
    if (total * 24 > bucket.scratch.length) bucket.scratch = new Float32Array(total * 24);
    if (gN > 0) bucket.scratch.set(bucket.gData, 0);
    if (localN > 0) bucket.scratch.set(bucket.lData.subarray(start * 24, end * 24), gN * 24);
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, glBuf);
    gl.bufferData(gl.ARRAY_BUFFER, bucket.scratch.subarray(0, total * 24), gl.DYNAMIC_DRAW);
    return total;
  }

  uploadStaticGeometry(groundArr, groundCount, boxArr, boxCount, cylArr, cylCount, sphArr = null, sphCount = 0, coneArr = null, coneCount = 0, rboxArr = null, rboxCount = 0) {
    this._zGnd = this._prepareZSorted(groundArr, groundCount);
    this._zBox = this._prepareZSorted(boxArr, boxCount);
    this._zCyl = this._prepareZSorted(cylArr, cylCount);
    this._zSph = sphArr ? this._prepareZSorted(sphArr, sphCount) : null;
    this._zCone = coneArr ? this._prepareZSorted(coneArr, coneCount) : null;
    this._zRBox = rboxArr ? this._prepareZSorted(rboxArr, rboxCount) : null;
    this.lastMainSliceZ = 1e9;
    this.lastShadSliceZ = 1e9;
    this.lastPipSliceZ = 1e9;
    this._syncStaticWindows(1677, false);
  }

  _syncStaticWindows(focusZ, needPip = false) {
    if (!this._zGnd) return;
    if (Math.abs(focusZ - this.lastMainSliceZ) > 36) {
      this.lastMainSliceZ = focusZ;
      this.staticGroundCount = this._sliceZRange(this._zGnd, focusZ - 660, focusZ + 660, this.staticGroundBuf, true);
      this.staticCastBoxCount = this._sliceZRange(this._zBox, focusZ - 660, focusZ + 660, this.staticCastBoxBuf, true);
      this.staticCastCylCount = this._sliceZRange(this._zCyl, focusZ - 660, focusZ + 660, this.staticCastCylBuf, true);
      this.staticSphCount = this._sliceZRange(this._zSph, focusZ - 540, focusZ + 540, this.staticSphBuf, false);
      this.staticConeCount = this._sliceZRange(this._zCone, focusZ - 560, focusZ + 560, this.staticConeBuf, false);
      this.staticRBoxCount = this._sliceZRange(this._zRBox, focusZ - 660, focusZ + 660, this.staticRBoxBuf, false);
    }
    if (Math.abs(focusZ - this.lastShadSliceZ) > 18) {
      this.lastShadSliceZ = focusZ;
      this.shadCastBoxCount = this._sliceZRange(this._zBox, focusZ - 185, focusZ + 185, this.shadCastBoxBuf, false);
      this.shadCastCylCount = this._sliceZRange(this._zCyl, focusZ - 185, focusZ + 185, this.shadCastCylBuf, false);
      this.shadSphCount = this._sliceZRange(this._zSph, focusZ - 165, focusZ + 165, this.shadSphBuf, false);
      this.shadConeCount = this._sliceZRange(this._zCone, focusZ - 165, focusZ + 165, this.shadConeBuf, false);
      this.shadRBoxCount = this._sliceZRange(this._zRBox, focusZ - 185, focusZ + 185, this.shadRBoxBuf, false);
    }
    if (needPip && Math.abs(focusZ - this.lastPipSliceZ) > 20) {
      this.lastPipSliceZ = focusZ;
      this.pipGroundCount = this._sliceZRange(this._zGnd, focusZ - 68, focusZ + 68, this.pipGroundBuf, true);
      this.pipBoxCount = this._sliceZRange(this._zBox, focusZ - 68, focusZ + 68, this.pipBoxBuf, false);
      this.pipCylCount = this._sliceZRange(this._zCyl, focusZ - 68, focusZ + 68, this.pipCylBuf, false);
      this.pipSphCount = this._sliceZRange(this._zSph, focusZ - 60, focusZ + 60, this.pipSphBuf, false);
      this.pipRBoxCount = this._sliceZRange(this._zRBox, focusZ - 68, focusZ + 68, this.pipRBoxBuf, false);
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.aspect = w / h;
  }

  beginFrame() {
    this.dynBoxCount = 0; this.dynCylCount = 0;
    this.dynRBoxCount = 0; this.dynCabinCount = 0; this.dynSphCount = 0;
    this.alphaBoxCount = 0; this.lightCount = 0;
  }
  addBox(px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.5) {
    if (this.dynBoxCount >= this.dynBoxMax) return;
    writeInstance(this.dynBoxBuf, this.dynBoxCount++, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  }
  addCyl(px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.65) {
    if (this.dynCylCount >= this.dynCylMax) return;
    writeInstance(this.dynCylBuf, this.dynCylCount++, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  }
  addRBox(px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.35) {
    if (this.dynRBoxCount >= this.dynRBoxMax) return;
    writeInstance(this.dynRBoxBuf, this.dynRBoxCount++, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  }
  addCabin(px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.10) {
    if (this.dynCabinCount >= this.dynCabinMax) return;
    writeInstance(this.dynCabinBuf, this.dynCabinCount++, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  }
  addSphere(px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em = 0, tex = TEX.SOLID, uvX = 1, uvY = 1, rough = 0.65) {
    if (this.dynSphCount >= this.dynSphMax) return;
    writeInstance(this.dynSphBuf, this.dynSphCount++, px, py, pz, yaw, pitch, roll, sx, sy, sz, r, g, b, em, tex, uvX, uvY, rough);
  }
  addAlphaQuad(px, py, pz, yaw, sx, sz, r, g, b, alpha, radialSoft = 1) {
    if (this.alphaBoxCount >= this.alphaMax) return;
    writeInstance(this.alphaBoxBuf, this.alphaBoxCount++, px, py, pz, yaw, 0, 0, sx, 0.012, sz, r, g, b, alpha, TEX.SOLID, 1, 1, radialSoft);
  }
  addLight(x, y, z, radius, r, g, b, intensity) {
    if (this.lightCount >= 16) return;
    const i = this.lightCount++;
    this.lightPosRad[i * 4 + 0] = x; this.lightPosRad[i * 4 + 1] = y;
    this.lightPosRad[i * 4 + 2] = z; this.lightPosRad[i * 4 + 3] = radius;
    this.lightColInt[i * 4 + 0] = r; this.lightColInt[i * 4 + 1] = g;
    this.lightColInt[i * 4 + 2] = b; this.lightColInt[i * 4 + 3] = intensity;
  }

  computeLighting(hours) {
    const h = ((hours % 24) + 24) % 24;
    const kfs = this.todKeyframes;
    let a = kfs[0], b = kfs[kfs.length - 1];
    for (let i = 0; i < kfs.length - 1; i++) {
      if (h >= kfs[i].h && h <= kfs[i + 1].h) { a = kfs[i]; b = kfs[i + 1]; break; }
    }
    const span = Math.max(0.001, b.h - a.h);
    const rawT = clamp((h - a.h) / span, 0, 1);
    const t = rawT * rawT * (3 - 2 * rawT); // smoothstep easing
    const mix3 = (u, v) => [lerp(u[0], v[0], t), lerp(u[1], v[1], t), lerp(u[2], v[2], t)];

    // True Manhattan East-to-West Solar Arc (rises over East River +X at 6am, zenith 12:30pm, sets West -X at 7pm)
    const dayAng = clamp((h - 5.75) / 13.5, 0, 1) * PI;
    const sunX = Math.cos(dayAng) * 0.90;
    const sunY = Math.max(0.18, Math.sin(dayAng) * 0.86);
    const sunZ = 0.34 + 0.28 * Math.sin(dayAng);
    const moonDir = [-0.35, 0.76, -0.54];
    // Smoothly hand off light direction between sun & moon during deep twilight (so shadows never snap!)
    let moonBlend = 0;
    if (h < 5.0 || h > 20.5) moonBlend = 1;
    else if (h < 6.0) moonBlend = 1 - (h - 5.0);
    else if (h > 19.2) moonBlend = (h - 19.2) / 1.3;
    moonBlend = moonBlend * moonBlend * (3 - 2 * moonBlend);
    const sunDir = [
      lerp(sunX, moonDir[0], moonBlend),
      lerp(sunY, moonDir[1], moonBlend),
      lerp(sunZ, moonDir[2], moonBlend)
    ];

    let name = 'NYC Night', icon = '🌙';
    if (h >= 5.2 && h < 7.2)       { name = 'Dawn';         icon = '🌅'; }
    else if (h >= 7.2 && h < 11.2) { name = 'Morning';      icon = '🌤️'; }
    else if (h >= 11.2 && h < 15.5){ name = 'Midday';       icon = '☀️'; }
    else if (h >= 15.5 && h < 17.0){ name = 'Afternoon';    icon = '☀️'; }
    else if (h >= 17.0 && h < 18.8){ name = 'Golden Hour';  icon = '🌇'; }
    else if (h >= 18.8 && h < 20.4){ name = 'Blue Dusk';    icon = '🌆'; }

    const totalMin = Math.floor(h * 60) % 1440;
    const hh24 = Math.floor(totalMin / 60), mm = totalMin % 60;
    const hh12 = (hh24 % 12) || 12;
    const ampm = hh24 < 12 ? 'AM' : 'PM';
    const clockStr = `${hh12}:${String(mm).padStart(2, '0')} ${ampm}`;

    // Realistic NYC Transit Ridership & Rush Hour Demand Curve (AM Rush 7:00-9:45, PM Rush 4:15-7:15)
    const amRush = Math.exp(-Math.pow((h - 8.25) / 1.15, 2));
    const pmRush = Math.exp(-Math.pow((h - 17.6) / 1.35, 2));
    const baseDemand = (h >= 10.0 && h <= 16.0) ? 0.42 : (h >= 19.25 && h <= 22.25) ? 0.28 : 0.12;
    const rushFactor = clamp(Math.max(baseDemand, amRush, pmRush), 0.10, 1.0);
    let rushLabel = 'LATE NIGHT', isRush = false;
    if (h >= 7.0 && h < 9.75) { rushLabel = 'AM RUSH'; isRush = true; }
    else if (h >= 16.25 && h < 19.25) { rushLabel = 'PM RUSH'; isRush = true; }
    else if (h >= 9.75 && h < 16.25) { rushLabel = 'MIDDAY'; }
    else if (h >= 19.25 && h < 22.5) { rushLabel = 'EVENING'; }

    const wx = this.weather || 'clear';
    const skyDark = wx === 'rain' ? 0.58 : (wx === 'fog' ? 0.78 : 1.0);
    const fogMult = wx === 'rain' ? 1.55 : (wx === 'fog' ? 2.45 : 1.0);
    const sunMult = wx === 'rain' ? 0.50 : (wx === 'fog' ? 0.68 : 1.0);
    const shMult  = wx === 'rain' ? 0.35 : (wx === 'fog' ? 0.55 : 1.0);
    const sc3 = (c, m) => [c[0] * m, c[1] * m, c[2] * m];
    const baseFog = mix3(a.fogCol, b.fogCol);
    const fogCol = wx === 'fog'
      ? [lerp(baseFog[0], 0.62, 0.45), lerp(baseFog[1], 0.68, 0.45), lerp(baseFog[2], 0.74, 0.45)]
      : (wx === 'rain' ? [baseFog[0] * 0.68, baseFog[1] * 0.74, baseFog[2] * 0.84] : baseFog);

    return {
      name, icon, clockStr, hours: h,
      rushFactor, rushLabel, isRush, weather: wx,
      sunDir,
      sunCol: sc3(mix3(a.sunCol, b.sunCol), sunMult),
      skyTop: sc3(mix3(a.skyTop, b.skyTop), skyDark),
      skyHor: sc3(mix3(a.skyHor, b.skyHor), wx === 'rain' ? 0.70 : skyDark),
      groundCol: sc3(mix3(a.groundCol, b.groundCol), wx === 'rain' ? 0.78 : 1.0),
      fogCol,
      fogDensity: lerp(a.fogDensity, b.fogDensity, t) * fogMult,
      nightFactor: clamp(lerp(a.nightFactor, b.nightFactor, t) + (wx === 'rain' ? 0.22 : 0), 0, 1),
      shadowStrength: lerp(a.shadowStrength, b.shadowStrength, t) * shMult,
    };
  }

  setWeather(weatherId) {
    this.weather = weatherId || 'clear';
    this.currentTod = this.computeLighting(this.timeOfDay);
  }

  setTimeOfDay(hours) {
    this.timeOfDay = ((hours % 24) + 24) % 24;
    this.currentTod = this.computeLighting(this.timeOfDay);
  }

  updateTimeOfDay(dt) {
    if (this.timeSpeedMode === 1) {
      this.timeOfDay = (this.timeOfDay + dt * (40 / 3600)) % 24;
    } else if (this.timeSpeedMode === 2) {
      this.timeOfDay = (this.timeOfDay + dt * (360 / 3600)) % 24;
    } else if (this.timeSpeedMode === 3) {
      try {
        const parts = new Intl.DateTimeFormat('en-US', {
          timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false
        }).formatToParts(new Date());
        const getP = (t) => Number(parts.find(p => p.type === t)?.value || 0);
        this.timeOfDay = (getP('hour') % 24) + getP('minute') / 60 + getP('second') / 3600;
      } catch (e) {
        const d = new Date();
        this.timeOfDay = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
      }
    }
    this.currentTod = this.computeLighting(this.timeOfDay);
  }

  render(ex, ey, ez, cx, cy, cz, fovy, focusX, focusZ, time, pip = null) {
    const gl = this.gl;
    const tod = this.currentTod;
    const hasPip = !!(pip && pip.vw > 8 && pip.vh > 8);
    this.camPos[0] = ex; this.camPos[1] = ey; this.camPos[2] = ez;
    this._syncStaticWindows(focusZ, hasPip);
    this._frameIdx++;

    // Upload dynamic GPU buffers once for shadow, main & live Door-Cam PiP passes!
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBoxInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.dynBoxBuf.subarray(0, this.dynBoxCount * 24), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynCylInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.dynCylBuf.subarray(0, this.dynCylCount * 24), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynRBoxInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.dynRBoxBuf.subarray(0, this.dynRBoxCount * 24), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynCabinInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.dynCabinBuf.subarray(0, this.dynCabinCount * 24), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynSphInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.dynSphBuf.subarray(0, this.dynSphCount * 24), gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.alphaBoxInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.alphaBoxBuf.subarray(0, this.alphaBoxCount * 24), gl.DYNAMIC_DRAW);

    const drawInst = (mesh, count) => {
      if (count <= 0) return;
      gl.bindVertexArray(mesh.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, mesh.vertCount, count);
    };

    // ---- PASS 1: 2048x2048 DIRECTIONAL SHADOW MAP (throttled when parked with Door-Cam open!) ----
    if (!hasPip || (this._frameIdx % 3 === 1)) {
      const sLen = Math.hypot(tod.sunDir[0], tod.sunDir[1], tod.sunDir[2]) || 1;
      const sdx = tod.sunDir[0] / sLen, sdy = tod.sunDir[1] / sLen, sdz = tod.sunDir[2] / sLen;
      const snap = 2.0;
      const sx = Math.round(focusX / snap) * snap;
      const sz = Math.round(focusZ / snap) * snap;
      mat4LookAt(this.lightView, sx + sdx * 150, sdy * 150, sz + sdz * 150, sx, 0, sz, 0, 1, 0);
      mat4Ortho(this.lightProj, -112, 112, -112, 112, 10, 340);
      mat4Mul(this.lightVP, this.lightProj, this.lightView);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO);
      gl.viewport(0, 0, this.shadowSize, this.shadowSize);
      gl.enable(gl.DEPTH_TEST);
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.shadProg);
      gl.uniformMatrix4fv(this.shadLightVP, false, this.lightVP);

      drawInst(this.shadCastBoxMesh, this.shadCastBoxCount);
      drawInst(this.shadCastCylMesh, this.shadCastCylCount);
      drawInst(this.shadSphMesh, this.shadSphCount);
      drawInst(this.shadConeMesh, this.shadConeCount);
      drawInst(this.shadRBoxMesh, this.shadRBoxCount);
      drawInst(this.dynBoxMesh, this.dynBoxCount);
      drawInst(this.dynRBoxMesh, this.dynRBoxCount);
      drawInst(this.dynCabinMesh, this.dynCabinCount);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    const renderViewport = (vx, vy, vw, vh, camEx, camEy, camEz, camCx, camCy, camCz, camFov, isPipPass) => {
      const aspect = vw / Math.max(1, vh);
      this.camPos[0] = camEx; this.camPos[1] = camEy; this.camPos[2] = camEz;

      if (isPipPass) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(vx, vy, vw, vh);
      } else {
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.viewport(vx, vy, vw, vh);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      mat4Perspective(this.proj, camFov, aspect, 0.25, isPipPass ? 160 : 640);
      mat4LookAt(this.view, camEx, camEy, camEz, camCx, camCy, camCz, 0, 1, 0);
      mat4Mul(this.viewProj, this.proj, this.view);

      // ---- SKY DOME ----
      gl.depthMask(false);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this.skyProg);
      let fx = camCx - camEx, fy = camCy - camEy, fz = camCz - camEz;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      let rx = -fz, ry = 0, rz = fx;
      const rl = Math.hypot(rx, rz) || 1;
      rx /= rl; rz /= rl;
      const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;

      gl.uniform3f(this.skyLoc.camForward, fx, fy, fz);
      gl.uniform3f(this.skyLoc.camRight, rx, ry, rz);
      gl.uniform3f(this.skyLoc.camUp, ux, uy, uz);
      gl.uniform1f(this.skyLoc.tanHalfFov, Math.tan(camFov * 0.5));
      gl.uniform1f(this.skyLoc.aspect, aspect);
      gl.uniform3fv(this.skyLoc.sunDir, tod.sunDir);
      gl.uniform3fv(this.skyLoc.skyTop, tod.skyTop);
      gl.uniform3fv(this.skyLoc.skyHor, tod.skyHor);
      gl.uniform3fv(this.skyLoc.sunCol, tod.sunCol);
      gl.uniform1f(this.skyLoc.nightFactor, tod.nightFactor);
      gl.uniform1f(this.skyLoc.time, time);
      gl.bindVertexArray(this.skyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // ---- LIT & SHADOWED SCENE ----
      gl.depthMask(true);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.disable(gl.BLEND);
      gl.useProgram(this.mainProg);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArray);
      gl.uniform1i(this.mainLoc.tex, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
      gl.uniform1i(this.mainLoc.shadowMap, 1);

      gl.uniformMatrix4fv(this.mainLoc.viewProj, false, this.viewProj);
      gl.uniformMatrix4fv(this.mainLoc.lightVP, false, this.lightVP);
      gl.uniform3fv(this.mainLoc.camPos, this.camPos);
      gl.uniform3fv(this.mainLoc.sunDir, tod.sunDir);
      gl.uniform3fv(this.mainLoc.sunCol, tod.sunCol);
      gl.uniform3fv(this.mainLoc.skyTop, tod.skyTop);
      gl.uniform3fv(this.mainLoc.skyHor, tod.skyHor);
      gl.uniform3fv(this.mainLoc.groundCol, tod.groundCol);
      gl.uniform3fv(this.mainLoc.fogCol, tod.fogCol);
      gl.uniform1f(this.mainLoc.fogDensity, tod.fogDensity);
      gl.uniform1f(this.mainLoc.nightFactor, tod.nightFactor);
      gl.uniform1f(this.mainLoc.shadowStrength, tod.shadowStrength);
      gl.uniform1f(this.mainLoc.time, time);
      gl.uniform1i(this.mainLoc.alphaMode, 0);
      gl.uniform1i(this.mainLoc.lightCount, this.lightCount);
      gl.uniform4fv(this.mainLoc.lightPosRad, this.lightPosRad);
      gl.uniform4fv(this.mainLoc.lightColInt, this.lightColInt);

      if (isPipPass) {
        drawInst(this.pipGroundMesh, this.pipGroundCount);
        drawInst(this.pipBoxMesh, this.pipBoxCount);
        drawInst(this.pipCylMesh, this.pipCylCount);
        drawInst(this.pipSphMesh, this.pipSphCount);
        drawInst(this.pipRBoxMesh, this.pipRBoxCount);
      } else {
        drawInst(this.staticGroundMesh, this.staticGroundCount);
        drawInst(this.staticCastBoxMesh, this.staticCastBoxCount);
        drawInst(this.staticCastCylMesh, this.staticCastCylCount);
        drawInst(this.staticSphMesh, this.staticSphCount);
        drawInst(this.staticConeMesh, this.staticConeCount);
        drawInst(this.staticRBoxMesh, this.staticRBoxCount);
      }
      drawInst(this.dynBoxMesh, this.dynBoxCount);
      drawInst(this.dynCylMesh, this.dynCylCount);
      drawInst(this.dynRBoxMesh, this.dynRBoxCount);
      drawInst(this.dynCabinMesh, this.dynCabinCount);
      drawInst(this.dynSphMesh, this.dynSphCount);

      // ---- TRANSLUCENT CONTACT SHADOWS, HEADLIGHT CONES & STOP GLOW ----
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1i(this.mainLoc.alphaMode, 1);
      gl.bindVertexArray(this.alphaBoxMesh.vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, this.alphaBoxMesh.vertCount, this.alphaBoxCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    };

    // ---- PASS 2-4: MAIN VIEWPORT ----
    renderViewport(0, 0, this.canvas.width, this.canvas.height, ex, ey, ez, cx, cy, cz, fovy, false);

    // ---- PASS 5: LIVE 3D PICTURE-IN-PICTURE MTA DOOR-CAM VIDEO FEED ----
    if (hasPip) {
      renderViewport(pip.vx, pip.vy, pip.vw, pip.vh, pip.ex, pip.ey, pip.ez, pip.cx, pip.cy, pip.cz, pip.fov, true);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}
