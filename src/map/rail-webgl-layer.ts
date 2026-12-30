import type maplibregl from 'maplibre-gl';
import {
  isAllRouteFilter,
  matchesRouteFilter,
  ROUTE_ORDER,
  ROUTE_RGB,
  routeFilterKey,
  SPINE_POINT_STRIDE,
  TRAIN_POSE_STRIDE,
  TRAIN_SPINE_HALF_SPAN_M,
  TRAIN_SPINE_SAMPLES,
  type BoardsAsset,
  type CorridorsAsset,
  type RouteFilterSpec,
  type RouteId,
  type SimulationFrame,
} from '../data/types.js';
import { DeepTrackGraph } from './deep-track-graph.js';

const WORLD_PX_AT_Z1735 = 512 * Math.pow(2, 17.35);
const RIBBON_SAMPLES = 25;
// Relative-To-Center (RTC) Jakarta origin in Mercator [0..1] for razor-sharp Float32 deep zoom
const RTC_MX = 0.7968;
const RTC_MY = 0.5172;

// ─── WebGL1-safe Shaders with Sub-Pixel SDF Anti-Aliasing ───────────────────

const TRACK_VERT = `
precision highp float;
attribute vec2 a_pos;
attribute vec2 a_normal;
attribute float a_distPx;
attribute vec3 a_color;
attribute vec2 a_meta; // x = halfWidthPxAt1735 (or screen px if < 0), y = styleFlag
attribute float a_side; // -1.0 (left edge) .. +1.0 (right edge)

uniform mat4 u_matrix;
uniform float u_mercPerPx;
uniform float u_scaleK;

varying float v_distPx;
varying vec3 v_color;
varying float v_style;
varying float v_side;
varying float v_pxHalfW;

void main() {
  float halfW = a_meta.x;
  float pxWidth = halfW < 0.0 ? abs(halfW) : max(1.4, halfW * clamp(u_scaleK, 0.35, 1.15));
  // Expand quad slightly by +0.65px so fragment shader SDF can anti-alias smoothly without clipping
  float aaPad = 0.65;
  float drawHalfW = pxWidth + aaPad;
  vec2 offsetMerc = a_normal * (drawHalfW * u_mercPerPx);
  vec2 pos = a_pos + offsetMerc;
  gl_Position = u_matrix * vec4(pos, 0.0, 1.0);
  v_distPx = a_distPx * clamp(u_scaleK, 0.35, 1.25);
  v_color = a_color;
  v_style = a_meta.y;
  v_side = a_side * (drawHalfW / max(0.5, pxWidth));
  v_pxHalfW = pxWidth;
}
`;

const TRACK_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float u_timeSec;
uniform float u_reducedMotion;
uniform float u_opacity;

varying float v_distPx;
varying vec3 v_color;
varying float v_style;
varying float v_side;
varying float v_pxHalfW;

void main() {
  // Smooth SDF edge feathering across all tracks & zooms (eliminates jagged diagonal edges)
  float edgePx = (abs(v_side) - 1.0) * v_pxHalfW;
  float edgeAlpha = 1.0 - smoothstep(-0.65, 0.65, edgePx);
  if (edgeAlpha < 0.01) discard;

  // v_style:
  //   0 = solid rail / casing / bridge deck
  //   1 = dashed/striped fallback or candidate lane
  //   2 = 28px/s directional blue selection stripe (forward, 16px blue / 12px gap)
  //   3 = green dashed selected-trip candidate trail (#0C7A64)
  //   4 = 28px/s directional blue selection stripe (reverse, 16px blue / 12px gap)
  //   5 = deep-zoom railway sleepers / crossties + crisp white rail halo (Google Maps style)
  //   6 = subtle underground tunnel track (soft translucent core + delicate dashed tunnel walls)
  if (v_style > 5.5) {
    float absSide = abs(v_side);
    // Translucent inner tunnel rail + crisp longer dashed outer tunnel bore walls
    float p = mod(v_distPx, 24.0);
    float wallDash = (1.0 - smoothstep(0.0, 0.85, p) * (1.0 - smoothstep(13.2, 14.05, p)));
    float isWall = smoothstep(0.58, 0.76, absSide);
    float innerAlpha = 0.50;
    float wallAlpha = 0.90 * (1.0 - wallDash);
    float a = mix(innerAlpha, wallAlpha, isWall) * edgeAlpha;
    if (a < 0.02) discard;
    vec3 col = mix(v_color * 0.82, v_color * 0.56, isWall);
    gl_FragColor = vec4(col, u_opacity * a);
    return;
  }
  if (v_style > 4.5) {
    float absSide = abs(v_side);
    // Inner white rail casing halo (within 74% of expanded sleeper width)
    float haloAlpha = 1.0 - smoothstep(0.68, 0.78, absSide);
    // Crisp perpendicular railway sleeper ticks every 10px along the track
    float p = mod(v_distPx, 10.0);
    float tieMask = (1.0 - smoothstep(1.3, 2.0, abs(p - 5.0))) * edgeAlpha;
    if (haloAlpha > 0.02) {
      vec3 c = mix(vec3(0.55, 0.61, 0.69), vec3(1.0), haloAlpha);
      float a = max(haloAlpha * 0.92, tieMask * 0.55);
      gl_FragColor = vec4(c, u_opacity * a);
      return;
    }
    if (tieMask < 0.02) discard;
    gl_FragColor = vec4(0.47, 0.53, 0.62, u_opacity * 0.58 * tieMask);
    return;
  }
  if (v_style > 3.5) {
    float speed = u_reducedMotion > 0.5 ? 0.0 : -32.0;
    float p = mod(v_distPx - u_timeSec * speed, 36.0);
    float dStart = smoothstep(0.0, 0.9, p);
    float dEnd = 1.0 - smoothstep(21.2, 22.1, p);
    float mask = dStart * dEnd;
    if (mask < 0.02) discard;
    gl_FragColor = vec4(0.145, 0.388, 0.922, u_opacity * edgeAlpha * mask);
    return;
  }
  if (v_style > 2.5) {
    float p = mod(v_distPx, 32.0);
    float dStart = smoothstep(0.0, 0.9, p);
    float dEnd = 1.0 - smoothstep(19.2, 20.1, p);
    float mask = dStart * dEnd;
    if (mask < 0.02) discard;
    gl_FragColor = vec4(0.047, 0.478, 0.392, u_opacity * 0.88 * edgeAlpha * mask);
    return;
  }
  if (v_style > 1.5 && v_style < 2.5) {
    float speed = u_reducedMotion > 0.5 ? 0.0 : 32.0;
    float p = mod(v_distPx - u_timeSec * speed, 36.0);
    float dStart = smoothstep(0.0, 0.9, p);
    float dEnd = 1.0 - smoothstep(21.2, 22.1, p);
    float mask = dStart * dEnd;
    if (mask < 0.02) discard;
    gl_FragColor = vec4(0.145, 0.388, 0.922, u_opacity * edgeAlpha * mask);
    return;
  }
  if (v_style > 0.5 && v_style < 1.5) {
    float p = mod(v_distPx, 30.0);
    float dStart = smoothstep(0.0, 0.9, p);
    float dEnd = 1.0 - smoothstep(17.2, 18.1, p);
    float mask = dStart * dEnd;
    if (mask < 0.02) discard;
    gl_FragColor = vec4(v_color, u_opacity * 0.78 * edgeAlpha * mask);
    return;
  }
  gl_FragColor = vec4(v_color, u_opacity * edgeAlpha);
}
`;

const TRAIN_VERT = `
precision highp float;
attribute vec2 a_pos;      // RTC Mercator vertex position (already extruded along smooth curved spine)
attribute vec2 a_uv;       // Overview dot: local px [-r..r]; Ribbon: x = alongPx, y = lateralPx
attribute vec3 a_color;    // Route RGB
attribute vec4 a_params;   // x = totalLenPx, y = halfWidPx, z = phasePx, w = carCountMode (0=dot, 1=singular, 8/10=deep cars)

uniform mat4 u_matrix;

varying vec2 v_uv;
varying vec3 v_color;
varying vec4 v_params;

void main() {
  gl_Position = u_matrix * vec4(a_pos, 0.0, 1.0);
  v_uv = a_uv;
  v_color = a_color;
  v_params = a_params;
}
`;

const TRAIN_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float u_timeSec;
uniform float u_reducedMotion;
uniform float u_hasFocus;

varying vec2 v_uv;
varying vec3 v_color;
varying vec4 v_params; // x = totalLenPx, y = halfWidPx, z = phasePx, w = carCountMode (+100 if selected)

float sdRoundedBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

float sdUnevenCapsule(vec2 p, float r1, float r2, float h) {
  p.x = abs(p.x);
  float b = (r1 - r2) / h;
  float a = sqrt(max(0.0, 1.0 - b * b));
  float k = dot(p, vec2(-b, a));
  if (k < 0.0) return length(p) - r1;
  if (k > a * h) return length(p - vec2(0.0, h)) - r2;
  return dot(p, vec2(a, b)) - r1;
}

void main() {
  float totalLen = v_params.x;
  float halfWid = v_params.y;
  float phasePx = v_params.z;
  float rawMode = v_params.w;
  float isLrt = step(350.0, rawMode);
  float afterLrt = rawMode - isLrt * 400.0;
  float isMrt = step(150.0, afterLrt);
  float remMode = afterLrt - isMrt * 200.0;
  float isSelected = step(50.0, remMode);
  float mode = remMode - isSelected * 100.0;
  float isTapered = max(isMrt, isLrt);
  // Unified focus style: selected train stays 100% full color; everything else recedes evenly (18% in journey mode, 38% normally)
  float dimAlpha = u_hasFocus > 1.5 ? 0.18 : 0.38;
  float focusAlpha = (u_hasFocus > 0.5 && isSelected < 0.5) ? dimAlpha : 1.0;

  float d;
  float outlineW;
  float chevX;
  float noseMask = 0.0;

  if (mode < 0.5) {
    // Far-zoom mode-coded train markers:
    //   KRL = Rounded Square, MRT = Sleek rounded bullet pointing in operating direction (+X), LRT = Circle
    if (isMrt > 0.5) {
      float rRear = halfWid * 0.96;
      float rNose = halfWid * 0.38;
      float hLen = halfWid * 1.28;
      d = sdUnevenCapsule(vec2(v_uv.y, v_uv.x + hLen * 0.36), rRear, rNose, hLen);
      outlineW = 1.95;
    } else if (isLrt > 0.5) {
      d = length(v_uv) - halfWid;
      outlineW = 1.85;
    } else {
      float sqHalf = halfWid * 0.86;
      d = sdRoundedBox(v_uv, vec2(sqHalf, sqHalf), sqHalf * 0.34);
      outlineW = 1.7;
    }
    chevX = v_uv.x;
  } else if (mode < 1.5) {
    // Non-deep zoom: 1:1 physical-length singular smooth curved capsule
    float halfL = max(halfWid, totalLen * 0.5);
    float localX = v_uv.x - totalLen * 0.5;
    if (isTapered > 0.5) {
      // Aerodynamic tapered nose profile for MRT (sharper) & LRT (sleek light-rail cab)
      float noseLen = min(totalLen * 0.24, halfWid * (isMrt > 0.5 ? 2.5 : 2.0));
      float distFromTip = min(v_uv.x, totalLen - v_uv.x);
      float tNose = clamp(distFromTip / max(1.0, noseLen), 0.0, 1.0);
      float minFrac = isMrt > 0.5 ? 0.28 : 0.40;
      float effHalfW = halfWid * (minFrac + (1.0 - minFrac) * sqrt(tNose));
      float tipR = max(1.1, effHalfW * 0.65);
      d = sdRoundedBox(vec2(localX, v_uv.y), vec2(halfL, effHalfW), tipR);
      noseMask = (1.0 - smoothstep(0.18, 0.78, tNose)) * step(totalLen * 0.5, v_uv.x);
    } else {
      d = sdRoundedBox(vec2(localX, v_uv.y), vec2(halfL, halfWid), halfWid);
    }
    outlineW = clamp(halfWid * 0.24, 1.2, 1.65);
    chevX = v_uv.x;
  } else {
    // Deep zoom ONLY (z >= 15.6): 1:1 physical-length unified curved ribbon sliced into individual cars
    float nCars = mode;
    float gapPx = clamp(totalLen / (nCars * 12.0), 1.1, 3.2);
    float carLen = (totalLen - (nCars - 1.0) * gapPx) / nCars;
    float pitch = carLen + gapPx;
    float idx = clamp(floor(v_uv.x / pitch), 0.0, nCars - 1.0);
    float carCenter = idx * pitch + carLen * 0.5;
    float localX = v_uv.x - carCenter;
    if (isTapered > 0.5) {
      // Aerodynamic tapered nose on head (idx == nCars - 1) and tail (idx == 0) MRT/LRT cars
      float isHead = step(nCars - 1.5, idx);
      float isTail = step(idx, 0.5);
      float outerCoord = isHead > 0.5 ? (carLen * 0.5 - localX) : (isTail > 0.5 ? (carLen * 0.5 + localX) : carLen);
      float noseLen = min(carLen * 0.42, halfWid * (isMrt > 0.5 ? 2.4 : 1.9));
      float tNose = clamp(outerCoord / max(1.0, noseLen), 0.0, 1.0);
      float minFrac = isMrt > 0.5 ? 0.30 : 0.42;
      float effHalfW = (isHead + isTail) > 0.5 ? halfWid * (minFrac + (1.0 - minFrac) * sqrt(tNose)) : halfWid;
      float radius = min(effHalfW * 0.46, carLen * 0.28);
      d = sdRoundedBox(vec2(localX, v_uv.y), vec2(carLen * 0.5, effHalfW), radius);
      noseMask = isHead * (1.0 - smoothstep(0.15, 0.72, tNose));
    } else {
      float radius = min(halfWid * 0.42, carLen * 0.28);
      d = sdRoundedBox(vec2(localX, v_uv.y), vec2(carLen * 0.5, halfWid), radius);
    }
    outlineW = clamp(halfWid * 0.22, 1.15, 1.55);
    chevX = v_uv.x;
  }

  // Smooth sub-pixel anti-aliased edge
  if (d > 0.75) discard;
  float edgeAlpha = clamp(0.75 - d, 0.0, 1.0) * focusAlpha;

  vec3 col = v_color;
  if (isMrt > 0.5) {
    // Black + brushed metallic silver Ratangga styling
    vec3 obsidian = vec3(0.08, 0.09, 0.11);
    vec3 steelMid = vec3(0.46, 0.50, 0.56);
    vec3 silverBright = vec3(0.84, 0.87, 0.92);
    vec3 silverRim = vec3(0.88, 0.91, 0.95);
    if (d > -outlineW) {
      float rimT = clamp((d + outlineW) / 0.9, 0.0, 1.0);
      col = mix(steelMid, silverRim, rimT);
    } else if (mode < 0.5) {
      // Overview dot: obsidian core with brushed silver specular gleam
      float rNorm = clamp(length(v_uv) / max(1.0, halfWid), 0.0, 1.0);
      float sheen = exp(-pow((rNorm - 0.18) * 3.0, 2.0));
      col = mix(obsidian, silverBright, sheen * 0.42);
    } else {
      // Curved brushed-metallic silver roof ridge + dark obsidian side skirts + cockpit visor
      float latNorm = clamp(abs(v_uv.y) / max(1.0, halfWid), 0.0, 1.0);
      float roofSheen = exp(-pow(latNorm * 1.95, 2.0));
      float sidePinStripe = exp(-pow((latNorm - 0.68) * 9.0, 2.0));
      col = mix(obsidian, steelMid, roofSheen * 0.68);
      col = mix(col, silverBright, pow(roofSheen, 2.6) * 0.55 + sidePinStripe * 0.32);
      // Dark tinted aerodynamic cockpit windshield at the tapered front nose
      col = mix(col, vec3(0.04, 0.05, 0.07), noseMask * 0.72);
      // Crisp scrolling silver directional chevrons
      float bodyW = max(3.5, halfWid * 2.0);
      float spacing = bodyW * 0.7241;
      float arm = bodyW * 0.52;
      float strokeHalf = max(0.55, bodyW * 0.24) * 0.5;
      float shiftedX = chevX - phasePx;
      float cellX = mod(shiftedX + spacing * 0.5, spacing) - spacing * 0.5;
      float chevronDist = abs(cellX + abs(v_uv.y) * 0.75);
      float insideArm = step(abs(v_uv.y), arm * 0.85);
      float chevMask = (1.0 - smoothstep(strokeHalf - 0.5, strokeHalf + 0.6, chevronDist)) * insideArm * (1.0 - noseMask);
      col = mix(col, vec3(0.95, 0.97, 1.0), chevMask * 0.34);
    }
  } else if (isLrt > 0.5) {
    // Sleek modern LRT livery: crisp silver-white roof ridge + vibrant route-colored body + dark cab visor
    if (d > -outlineW) {
      float rimT = clamp((d + outlineW) / 0.9, 0.0, 1.0);
      col = mix(v_color, vec3(0.96, 0.98, 1.0), rimT);
    } else if (mode < 0.5) {
      float rNorm = clamp(length(v_uv) / max(1.0, halfWid), 0.0, 1.0);
      col = mix(v_color, vec3(0.96, 0.98, 1.0), (1.0 - smoothstep(0.0, 0.55, rNorm)) * 0.38);
    } else {
      float latNorm = clamp(abs(v_uv.y) / max(1.0, halfWid), 0.0, 1.0);
      float roofStripe = 1.0 - smoothstep(0.28, 0.62, latNorm);
      col = mix(v_color, vec3(0.92, 0.95, 0.98), roofStripe * 0.55);
      col = mix(col, vec3(0.07, 0.09, 0.13), noseMask * 0.78);
      float bodyW = max(3.5, halfWid * 2.0);
      float spacing = bodyW * 0.7241;
      float arm = bodyW * 0.52;
      float strokeHalf = max(0.55, bodyW * 0.24) * 0.5;
      float shiftedX = chevX - phasePx;
      float cellX = mod(shiftedX + spacing * 0.5, spacing) - spacing * 0.5;
      float chevronDist = abs(cellX + abs(v_uv.y) * 0.75);
      float insideArm = step(abs(v_uv.y), arm * 0.85);
      float chevMask = (1.0 - smoothstep(strokeHalf - 0.5, strokeHalf + 0.6, chevronDist)) * insideArm * (1.0 - noseMask);
      col = mix(col, vec3(1.0), chevMask * 0.32);
    }
  } else if (d > -outlineW) {
    float rimT = clamp((d + outlineW) / 0.9, 0.0, 1.0);
    col = mix(col, vec3(1.0), rimT);
  } else {
    // Clipped 2x scrolling directional white chevrons flowing seamlessly along curved train spine
    float bodyW = max(3.5, halfWid * 2.0);
    float spacing = bodyW * 0.7241;
    float arm = bodyW * 0.52;
    float strokeHalf = max(0.55, bodyW * 0.24) * 0.5;

    float shiftedX = chevX - phasePx;
    float cellX = mod(shiftedX + spacing * 0.5, spacing) - spacing * 0.5;
    float chevronDist = abs(cellX + abs(v_uv.y) * 0.75);
    float insideArm = step(abs(v_uv.y), arm * 0.85);
    float chevMask = (1.0 - smoothstep(strokeHalf - 0.5, strokeHalf + 0.6, chevronDist)) * insideArm;
    col = mix(col, vec3(1.0), chevMask * 0.24);
  }

  // Upgraded Hero Train detailing when a train is focused/selected in close or deep zoom:
  // crisp dark cab windshield + twin warm headlights at the leading nose + subtle metallic roof sheen
  if (isSelected > 0.5 && mode >= 0.5 && d <= -outlineW) {
    float distFromFront = totalLen - v_uv.x;
    float latNorm = clamp(abs(v_uv.y) / max(1.0, halfWid), 0.0, 1.0);
    float cabGlass =
      (1.0 - smoothstep(halfWid * 0.38, halfWid * 1.15, distFromFront)) *
      smoothstep(halfWid * 0.14, halfWid * 0.34, distFromFront) *
      (1.0 - smoothstep(0.62, 0.76, latNorm));
    col = mix(col, vec3(0.06, 0.09, 0.14), cabGlass * 0.78);

    float headLightX = 1.0 - smoothstep(0.0, halfWid * 0.36, distFromFront);
    float headLightY = exp(-pow((latNorm - 0.44) * 6.5, 2.0));
    float headLight = headLightX * headLightY;
    col = mix(col, vec3(1.0, 0.96, 0.72), clamp(headLight * 0.95, 0.0, 1.0));

    float roofRidge = (1.0 - smoothstep(0.0, 0.38, latNorm)) * step(halfWid * 1.2, distFromFront);
    col = mix(col, vec3(1.0), roofRidge * 0.12);
  }

  gl_FragColor = vec4(col, edgeAlpha);
}
`;

// ─── Geometry helpers ───────────────────────────────────────────────────────

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('WebGL createShader failed');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'unknown';
    gl.deleteShader(sh);
    throw new Error(`Shader compile error: ${log}`);
  }
  return sh;
}

function linkProgram(gl: WebGLRenderingContext, vertSrc: string, fragSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('WebGL createProgram failed');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'unknown';
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const TRACK_FLOAT_STRIDE = 11; // mx,my, nx,ny, distPx, r,g,b, halfW,style, side
const TRAIN_FLOAT_STRIDE = 11; // posX,posY, uvX,uvY, r,g,b, totalLen,halfWid,phasePx,mode

/**
 * Extrude a Mercator polyline into continuous miter-joined SDF triangle vertices
 * (11 floats per vertex including signed edge `side` for fragment anti-aliasing).
 */
function pushRibbon(
  out: number[],
  merc: number[],
  rgb: [number, number, number],
  halfWidth: number,
  styleFlag: number,
  lateralOffsetMerc = 0,
  colors?: number[],
): void {
  const ptCount = merc.length >> 1;
  if (ptCount < 2) return;

  const segNx = new Float64Array(ptCount - 1);
  const segNy = new Float64Array(ptCount - 1);
  const segLen = new Float64Array(ptCount - 1);
  for (let i = 0; i < ptCount - 1; i++) {
    const dx = merc[(i + 1) * 2] - merc[i * 2];
    const dy = merc[(i + 1) * 2 + 1] - merc[i * 2 + 1];
    const l = Math.hypot(dx, dy);
    segLen[i] = l;
    if (l > 1e-11) {
      segNx[i] = -dy / l;
      segNy[i] = dx / l;
    } else if (i > 0) {
      segNx[i] = segNx[i - 1];
      segNy[i] = segNy[i - 1];
    }
  }

  const vx = new Float64Array(ptCount);
  const vy = new Float64Array(ptCount);
  const vnx = new Float64Array(ptCount);
  const vny = new Float64Array(ptCount);
  const vdist = new Float64Array(ptCount);

  let distPx = 0;
  for (let i = 0; i < ptCount; i++) {
    if (i > 0) distPx += segLen[i - 1] * WORLD_PX_AT_Z1735;
    vdist[i] = distPx;

    let nx: number;
    let ny: number;
    if (i === 0) {
      nx = segNx[0];
      ny = segNy[0];
    } else if (i === ptCount - 1) {
      nx = segNx[ptCount - 2];
      ny = segNy[ptCount - 2];
    } else {
      const mx = segNx[i - 1] + segNx[i];
      const my = segNy[i - 1] + segNy[i];
      const ml = Math.hypot(mx, my);
      if (ml < 1e-6) {
        nx = segNx[i];
        ny = segNy[i];
      } else {
        const ux = mx / ml;
        const uy = my / ml;
        const dot = Math.max(0.6, ux * segNx[i] + uy * segNy[i]);
        const miterScale = Math.min(1.55, 1 / dot);
        nx = ux * miterScale;
        ny = uy * miterScale;
      }
    }

    vnx[i] = nx;
    vny[i] = ny;
    vx[i] = merc[i * 2] + nx * lateralOffsetMerc - RTC_MX;
    vy[i] = merc[i * 2 + 1] + ny * lateralOffsetMerc - RTC_MY;
  }

  const hasVertexColors = Boolean(colors && colors.length >= ptCount * 3);
  for (let i = 0; i < ptCount - 1; i++) {
    if (segLen[i] < 1e-11) continue;
    const ax = vx[i], ay = vy[i], anx = vnx[i], any = vny[i], ad = vdist[i];
    const bx = vx[i + 1], by = vy[i + 1], bnx = vnx[i + 1], bny = vny[i + 1], bd = vdist[i + 1];
    const ar = hasVertexColors ? colors![i * 3] : rgb[0];
    const ag = hasVertexColors ? colors![i * 3 + 1] : rgb[1];
    const ab = hasVertexColors ? colors![i * 3 + 2] : rgb[2];
    const br = hasVertexColors ? colors![(i + 1) * 3] : rgb[0];
    const bg = hasVertexColors ? colors![(i + 1) * 3 + 1] : rgb[1];
    const bb = hasVertexColors ? colors![(i + 1) * 3 + 2] : rgb[2];

    out.push(
      ax, ay, -anx, -any, ad, ar, ag, ab, halfWidth, styleFlag, -1.0,
      ax, ay,  anx,  any, ad, ar, ag, ab, halfWidth, styleFlag,  1.0,
      bx, by, -bnx, -bny, bd, br, bg, bb, halfWidth, styleFlag, -1.0,

      bx, by, -bnx, -bny, bd, br, bg, bb, halfWidth, styleFlag, -1.0,
      ax, ay,  anx,  any, ad, ar, ag, ab, halfWidth, styleFlag,  1.0,
      bx, by,  bnx,  bny, bd, br, bg, bb, halfWidth, styleFlag,  1.0,
    );
  }
}

interface BoardSnapIndex {
  code: string;
  anchorMx: number;
  anchorMy: number;
  cosT: number;
  sinT: number;
  isTerminalLeft: boolean;
  lanesByRoute: Map<RouteId, { A: BoardsAsset['boards'][number]['lanes']; B: BoardsAsset['boards'][number]['lanes']; all: BoardsAsset['boards'][number]['lanes'] }>;
}

function buildBoardSnapIndex(boards: BoardsAsset): BoardSnapIndex[] {
  const out: BoardSnapIndex[] = [];
  for (const b of boards.boards) {
    if (b.isKpbCrossing || !b.lanes.length) continue;
    const rad = (b.thetaDeg * Math.PI) / 180;
    const lanesByRoute: BoardSnapIndex['lanesByRoute'] = new Map();
    for (const l of b.lanes) {
      if (!lanesByRoute.has(l.routeId)) {
        lanesByRoute.set(l.routeId, { A: [], B: [], all: [] });
      }
      const bucket = lanesByRoute.get(l.routeId)!;
      // Prefer sourced/primary lanes over candidate overflow when routing trains
      if (!l.candidate) {
        bucket[l.pairDir].push(l);
        bucket.all.push(l);
      }
    }
    // Fallback to candidate lanes if a route has no non-candidate lane on this board
    for (const l of b.lanes) {
      const bucket = lanesByRoute.get(l.routeId)!;
      if (bucket.all.length === 0) {
        bucket[l.pairDir].push(l);
        bucket.all.push(l);
      }
    }
    out.push({
      code: b.code,
      anchorMx: b.anchorMx,
      anchorMy: b.anchorMy,
      cosT: Math.cos(rad),
      sinT: Math.sin(rad),
      isTerminalLeft: Boolean(b.isTerminalLeft),
      lanesByRoute,
    });
  }
  return out;
}

function hashString(str: string): number {
  let h = 0;
  for (let k = 0; k < str.length; k++) h = (h * 31 + str.charCodeAt(k)) & 0x7fff;
  return h;
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Snap a deep-zoom car pose cleanly onto its assigned schematic station platform lane
 * (bank -> cubic throat -> C1 Hermite blend to corridor outside |lx| = 392..540).
 */
export function snapCarToBoardLane(
  rawMx: number,
  rawMy: number,
  dx: number,
  dy: number,
  routeId: RouteId,
  laneSign: number,
  tripKey: number,
  pairOffsetMerc: number,
  snapBoards: BoardSnapIndex[],
): { cx: number; cy: number; dx: number; dy: number } {
  const corrMx = rawMx + -dy * laneSign * pairOffsetMerc;
  const corrMy = rawMy + dx * laneSign * pairOffsetMerc;
  let bestBoard: BoardSnapIndex | null = null;
  let bestLx = 0;
  let bestLy = 0;
  let bestAbsLx = Infinity;

  for (const b of snapBoards) {
    const bucket = b.lanesByRoute.get(routeId);
    if (!bucket || !bucket.all.length) continue;
    const dpx = (rawMx - b.anchorMx) * WORLD_PX_AT_Z1735;
    const dpy = (rawMy - b.anchorMy) * WORLD_PX_AT_Z1735;
    const lx = dpx * b.cosT + dpy * b.sinT;
    const ly = -dpx * b.sinT + dpy * b.cosT;
    if (Math.abs(lx) < 540 && Math.abs(ly) < 280 && Math.abs(lx) < bestAbsLx) {
      bestAbsLx = Math.abs(lx);
      bestBoard = b;
      bestLx = lx;
      bestLy = ly;
    }
  }

  if (!bestBoard) return { cx: corrMx, cy: corrMy, dx, dy };
  const bucket = bestBoard.lanesByRoute.get(routeId)!;
  const wantDir: 'A' | 'B' = laneSign >= 0 ? 'A' : 'B';
  const pool = bucket[wantDir].length ? bucket[wantDir] : bucket.all;
  const lane = pool[Math.abs(Math.round(tripKey)) % pool.length];

  const lx = bestBoard.isTerminalLeft ? Math.max(-216, bestLx) : bestLx;
  const absLx = Math.abs(lx);
  let yTarget = lane.y;
  let slope = 0;

  if (absLx > 242 && absLx <= 392) {
    const u = (absLx - 242) / 150;
    const s = u * u * (3 - 2 * u);
    const ds = ((6 * u * (1 - u)) / 150) * Math.sign(lx);
    const throatY = (lx < 0 ? lane.leftTargetY : lane.rightTargetY) ?? lane.y;
    yTarget = lane.y + (throatY - lane.y) * s;
    slope = (throatY - lane.y) * ds;
  } else if (absLx > 392) {
    yTarget = (lx < 0 ? lane.leftTargetY : lane.rightTargetY) ?? lane.y;
    slope = 0;
  }

  const rx = lx * bestBoard.cosT - yTarget * bestBoard.sinT;
  const ry = lx * bestBoard.sinT + yTarget * bestBoard.cosT;
  const boardMx = bestBoard.anchorMx + rx / WORLD_PX_AT_Z1735;
  const boardMy = bestBoard.anchorMy + ry / WORLD_PX_AT_Z1735;

  const fwdLocal = dx * bestBoard.cosT + dy * bestBoard.sinT >= 0 ? 1 : -1;
  const tLen = Math.hypot(1, slope) || 1;
  const tlx = fwdLocal / tLen;
  const tly = (fwdLocal * slope) / tLen;
  const bdx = tlx * bestBoard.cosT - tly * bestBoard.sinT;
  const bdy = tlx * bestBoard.sinT + tly * bestBoard.cosT;

  void bestLy;
  if (absLx <= 392) {
    return { cx: boardMx, cy: boardMy, dx: bdx, dy: bdy };
  }
  const w = 1 - smoothstep01(392, 540, absLx);
  const mx = corrMx + (boardMx - corrMx) * w;
  const my = corrMy + (boardMy - corrMy) * w;
  const ndx = dx + (bdx - dx) * w;
  const ndy = dy + (bdy - dy) * w;
  const nl = Math.hypot(ndx, ndy) || 1;
  return { cx: mx, cy: my, dx: ndx / nl, dy: ndy / nl };
}

export interface RailLayerOptions {
  corridors: CorridorsAsset;
  boards: BoardsAsset;
  reducedMotion: boolean;
}

export class RailWebGLLayer implements maplibregl.CustomLayerInterface {
  public readonly id = 'trakarta-webgl-rails';
  public readonly type = 'custom' as const;
  public readonly renderingMode = '2d' as const;

  private map: maplibregl.Map | null = null;
  private gl: WebGLRenderingContext | null = null;
  private trackProg: WebGLProgram | null = null;
  private trainProg: WebGLProgram | null = null;

  private overviewVbo: WebGLBuffer | null = null;
  private overviewVertCount = 0;
  private overviewDimVbo: WebGLBuffer | null = null;
  private overviewDimVertCount = 0;
  private deepTrackVbo: WebGLBuffer | null = null;
  private deepTrackVertCount = 0;
  private deepTrackDimVbo: WebGLBuffer | null = null;
  private deepTrackDimVertCount = 0;
  private kpbOverVbo: WebGLBuffer | null = null;
  private kpbOverVertCount = 0;
  private selectedLaneVbo: WebGLBuffer | null = null;
  private selectedLaneVertCount = 0;
  private trailVbo: WebGLBuffer | null = null;
  private trailVertCount = 0;
  private trainVbo: WebGLBuffer | null = null;
  private trainVertCount = 0;

  private corridorsAsset: CorridorsAsset;
  private boardsAsset: BoardsAsset;
  private reducedMotion: boolean;
  private routeFilter: RouteFilterSpec = 'ALL';
  private selectedBoardCode: string | null = null;
  private selectedLaneId: string | null = null;
  private focusedTripKey: number | null = null;
  private focusedRouteId: RouteId | null = null;
  private journeyTripKeys: Set<number> | null = null;
  private selectedTrailMerc: number[] | null = null;
  private journeyDimMode = false;
  private activeStationRoutes: Record<string, boolean> = {};
  private basoettaOperational = false;
  private activeStatusSignature = '';
  private latestFrame: SimulationFrame | null = null;
  private startTimeMs = performance.now();
  private deepDirty = true;
  private selectedDirty = true;
  private trailDirty = false;
  private trainsDirty = false;
  private trainScratch = new Float32Array(0);
  private trainVboCapacity = 0;
  private lastZoom = 11;
  private lastTrailDeep = false;
  private lastTrailLaneSign = 1;
  private deepTrackGraph: DeepTrackGraph;
  /** Exact rendered train polylines in world Mercator for full-body click/tap picking */
  private hitPolylines: Array<{ tripId: string; halfWidPx: number; pts: Float64Array }> = [];
  // Reusable per-train ribbon scratch arrays (allocated ONCE, zero per-frame GC during zoom!)
  private readonly sx = new Float64Array(RIBBON_SAMPLES);
  private readonly sy = new Float64Array(RIBBON_SAMPLES);
  private readonly alongArr = new Float64Array(RIBBON_SAMPLES);
  private readonly segNx = new Float64Array(RIBBON_SAMPLES - 1);
  private readonly segNy = new Float64Array(RIBBON_SAMPLES - 1);
  private readonly vnx = new Float64Array(RIBBON_SAMPLES);
  private readonly vny = new Float64Array(RIBBON_SAMPLES);
  private readonly rtcMatrix = new Float32Array(16);

  // Cached WebGL1 attribute & uniform locations (eliminates ~68 synchronous GL driver queries/frame)
  private trackLocs: {
    pos: number;
    norm: number;
    dist: number;
    col: number;
    meta: number;
    side: number;
    uMatrix: WebGLUniformLocation | null;
    uMercPerPx: WebGLUniformLocation | null;
    uScaleK: WebGLUniformLocation | null;
    uTimeSec: WebGLUniformLocation | null;
    uReducedMotion: WebGLUniformLocation | null;
    uOpacity: WebGLUniformLocation | null;
  } | null = null;
  private trainLocs: {
    pos: number;
    uv: number;
    col: number;
    params: number;
    uMatrix: WebGLUniformLocation | null;
    uTimeSec: WebGLUniformLocation | null;
    uReducedMotion: WebGLUniformLocation | null;
    uHasFocus: WebGLUniformLocation | null;
  } | null = null;

  public renderCount = 0;

  constructor(options: RailLayerOptions) {
    this.corridorsAsset = options.corridors;
    this.boardsAsset = options.boards;
    this.reducedMotion = options.reducedMotion;
    this.deepTrackGraph = new DeepTrackGraph(options.corridors, options.boards);
  }

  public setRouteFilter(filter: RouteFilterSpec): void {
    if (routeFilterKey(this.routeFilter) === routeFilterKey(filter)) return;
    this.routeFilter = filter;
    this.deepDirty = true;
    this.rebuildOverviewBuffer();
    this.map?.triggerRepaint();
  }

  private isBasoettaExplicitlyFocused(): boolean {
    if (this.routeFilter === 'BASOETTA') return true;
    if (
      Array.isArray(this.routeFilter) &&
      this.routeFilter.length === 1 &&
      this.routeFilter[0] === 'BASOETTA'
    ) {
      return true;
    }
    if (this.focusedRouteId === 'BASOETTA') return true;
    if (this.selectedBoardCode && this.selectedLaneId) {
      const board = this.boardsAsset.boards.find((b) => b.code === this.selectedBoardCode);
      const lane = board?.lanes.find((l) => l.id === this.selectedLaneId);
      if (lane?.routeId === 'BASOETTA') return true;
    }
    return false;
  }

  public setSelectedLane(boardCode: string | null, laneId: string | null): void {
    if (this.selectedBoardCode === boardCode && this.selectedLaneId === laneId) return;
    this.selectedBoardCode = boardCode;
    this.selectedLaneId = laneId;
    this.selectedDirty = true;
    this.deepDirty = true; // switch gradients off/on cleanly for focus mode
    this.trainsDirty = true;
    this.rebuildOverviewBuffer();
    this.map?.triggerRepaint();
  }

  public setFocusedTrain(tripId: string | null, routeId: RouteId | null): void {
    const nextKey = tripId ? hashString(tripId) : null;
    if (this.focusedTripKey === nextKey && this.focusedRouteId === routeId) return;
    this.focusedTripKey = nextKey;
    this.focusedRouteId = routeId;
    this.deepDirty = true;
    this.trainsDirty = true;
    this.rebuildOverviewBuffer();
    this.map?.triggerRepaint();
  }

  public setSelectedTripTrail(merc: number[] | null): void {
    this.selectedTrailMerc = merc && merc.length >= 4 ? merc : null;
    this.trailDirty = true;
    this.map?.triggerRepaint();
  }

  public setJourneyDimMode(active: boolean): void {
    if (this.journeyDimMode === active) return;
    this.journeyDimMode = active;
    this.map?.triggerRepaint();
  }

  public setJourneyTripIds(tripIds: string[] | null): void {
    if (!tripIds || tripIds.length === 0) {
      if (this.journeyTripKeys === null) return;
      this.journeyTripKeys = null;
      this.trainsDirty = true;
      this.map?.triggerRepaint();
      return;
    }
    const next = new Set(tripIds.map((id) => hashString(id)));
    if (
      this.journeyTripKeys &&
      this.journeyTripKeys.size === next.size &&
      [...next].every((k) => this.journeyTripKeys!.has(k))
    ) {
      return;
    }
    this.journeyTripKeys = next;
    this.trainsDirty = true;
    this.map?.triggerRepaint();
  }

  public updateFrame(frame: SimulationFrame): void {
    this.latestFrame = frame;
    const anyActiveBasoetta =
      Boolean(frame.activeStationRoutes['BST|BASOETTA']) ||
      Boolean(frame.activeStationRoutes['BPR|BASOETTA']) ||
      Boolean(frame.activeStationRoutes['DU|BASOETTA']) ||
      Boolean(frame.activeStationRoutes['MRI|BASOETTA']);
    const nextBasoettaOp = (frame.routeCounts.BASOETTA ?? 0) > 0 || anyActiveBasoetta;
    const nextSig = `${Object.keys(frame.activeStationRoutes).length}:${nextBasoettaOp ? 1 : 0}:${frame.activeStationRoutes['BST|BASOETTA'] ? 1 : 0}${frame.activeStationRoutes['BPR|BASOETTA'] ? 1 : 0}${frame.activeStationRoutes['DU|BASOETTA'] ? 1 : 0}${frame.activeStationRoutes['MRI|BASOETTA'] ? 1 : 0}`;
    if (nextSig !== this.activeStatusSignature) {
      this.activeStatusSignature = nextSig;
      this.activeStationRoutes = frame.activeStationRoutes;
      this.basoettaOperational = nextBasoettaOp;
      this.deepDirty = true;
      this.rebuildOverviewBuffer();
    }
    this.trainsDirty = true;
    this.map?.triggerRepaint();
  }

  /**
   * Hit-test a map click/tap against the ENTIRE rendered body of every active train
   * (overview dot, mid-zoom capsule, or full 8/10-car deep-zoom ribbon).
   */
  public pickTrainAt(clickMx: number, clickMy: number, mercPerPx: number): string | null {
    let bestTripId: string | null = null;
    let bestDistPx = Infinity;

    for (let i = 0; i < this.hitPolylines.length; i++) {
      const entry = this.hitPolylines[i];
      const pts = entry.pts;
      const count = pts.length >> 1;
      const hitTolPx = entry.halfWidPx + 9;

      if (count === 1) {
        const dPx = Math.hypot(clickMx - pts[0], clickMy - pts[1]) / mercPerPx;
        if (dPx <= hitTolPx && dPx < bestDistPx) {
          bestDistPx = dPx;
          bestTripId = entry.tripId;
        }
        continue;
      }

      for (let k = 0; k < count - 1; k++) {
        const ax = pts[k * 2];
        const ay = pts[k * 2 + 1];
        const bx = pts[(k + 1) * 2];
        const by = pts[(k + 1) * 2 + 1];
        const dx = bx - ax;
        const dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const t = len2 > 1e-22 ? Math.max(0, Math.min(1, ((clickMx - ax) * dx + (clickMy - ay) * dy) / len2)) : 0;
        const dPx = Math.hypot(clickMx - (ax + dx * t), clickMy - (ay + dy * t)) / mercPerPx;
        if (dPx <= hitTolPx && dPx < bestDistPx) {
          bestDistPx = dPx;
          bestTripId = entry.tripId;
        }
      }
    }

    return bestTripId;
  }

  /**
   * Return the exact world Mercator coordinates of a train's HEAD (front nose)
   * so locked train-follow tracks the leading car rather than the center or tail.
   */
  public getTrainHeadMerc(tripId: string): { mx: number; my: number } | null {
    for (let i = 0; i < this.hitPolylines.length; i++) {
      const entry = this.hitPolylines[i];
      if (entry.tripId !== tripId) continue;
      const pts = entry.pts;
      if (pts.length >= 2) {
        return { mx: pts[pts.length - 2], my: pts[pts.length - 1] };
      }
    }
    return null;
  }

  public onAdd(map: maplibregl.Map, gl: WebGLRenderingContext): void {
    this.map = map;
    this.gl = gl;
    this.trackProg = linkProgram(gl, TRACK_VERT, TRACK_FRAG);
    this.trainProg = linkProgram(gl, TRAIN_VERT, TRAIN_FRAG);

    this.trackLocs = {
      pos: gl.getAttribLocation(this.trackProg, 'a_pos'),
      norm: gl.getAttribLocation(this.trackProg, 'a_normal'),
      dist: gl.getAttribLocation(this.trackProg, 'a_distPx'),
      col: gl.getAttribLocation(this.trackProg, 'a_color'),
      meta: gl.getAttribLocation(this.trackProg, 'a_meta'),
      side: gl.getAttribLocation(this.trackProg, 'a_side'),
      uMatrix: gl.getUniformLocation(this.trackProg, 'u_matrix'),
      uMercPerPx: gl.getUniformLocation(this.trackProg, 'u_mercPerPx'),
      uScaleK: gl.getUniformLocation(this.trackProg, 'u_scaleK'),
      uTimeSec: gl.getUniformLocation(this.trackProg, 'u_timeSec'),
      uReducedMotion: gl.getUniformLocation(this.trackProg, 'u_reducedMotion'),
      uOpacity: gl.getUniformLocation(this.trackProg, 'u_opacity'),
    };
    this.trainLocs = {
      pos: gl.getAttribLocation(this.trainProg, 'a_pos'),
      uv: gl.getAttribLocation(this.trainProg, 'a_uv'),
      col: gl.getAttribLocation(this.trainProg, 'a_color'),
      params: gl.getAttribLocation(this.trainProg, 'a_params'),
      uMatrix: gl.getUniformLocation(this.trainProg, 'u_matrix'),
      uTimeSec: gl.getUniformLocation(this.trainProg, 'u_timeSec'),
      uReducedMotion: gl.getUniformLocation(this.trainProg, 'u_reducedMotion'),
      uHasFocus: gl.getUniformLocation(this.trainProg, 'u_hasFocus'),
    };

    this.overviewVbo = gl.createBuffer();
    this.overviewDimVbo = gl.createBuffer();
    this.deepTrackVbo = gl.createBuffer();
    this.deepTrackDimVbo = gl.createBuffer();
    this.kpbOverVbo = gl.createBuffer();
    this.selectedLaneVbo = gl.createBuffer();
    this.trailVbo = gl.createBuffer();
    this.trainVbo = gl.createBuffer();

    this.rebuildOverviewBuffer();
    this.rebuildDeepBuffers();
  }

  public onRemove(_map: maplibregl.Map, gl: WebGLRenderingContext): void {
    if (this.overviewVbo) gl.deleteBuffer(this.overviewVbo);
    if (this.overviewDimVbo) gl.deleteBuffer(this.overviewDimVbo);
    if (this.deepTrackVbo) gl.deleteBuffer(this.deepTrackVbo);
    if (this.deepTrackDimVbo) gl.deleteBuffer(this.deepTrackDimVbo);
    if (this.kpbOverVbo) gl.deleteBuffer(this.kpbOverVbo);
    if (this.selectedLaneVbo) gl.deleteBuffer(this.selectedLaneVbo);
    if (this.trailVbo) gl.deleteBuffer(this.trailVbo);
    if (this.trainVbo) gl.deleteBuffer(this.trainVbo);
    if (this.trackProg) gl.deleteProgram(this.trackProg);
    if (this.trainProg) gl.deleteProgram(this.trainProg);
    this.trackLocs = null;
    this.trainLocs = null;
    this.map = null;
    this.gl = null;
  }

  private rebuildOverviewBuffer(): void {
    const gl = this.gl;
    if (!gl || !this.overviewVbo || !this.overviewDimVbo) return;
    const activeVerts: number[] = [];
    const dimVerts: number[] = [];
    const basoettaFocused = this.isBasoettaExplicitlyFocused();
    const basoettaEnabled = matchesRouteFilter('BASOETTA', this.routeFilter);
    const basoettaActiveNow = basoettaEnabled && this.basoettaOperational;
    const basoettaSpurNear = Boolean(
      this.activeStationRoutes['BST|BASOETTA'] || this.activeStationRoutes['BPR|BASOETTA'],
    );

    const pushCorridors = (target: number[], wantActive: boolean) => {
      for (const c of this.corridorsAsset.corridors) {
        let isAct = matchesRouteFilter(c.routeId, this.routeFilter);
        if (c.routeId === 'BASOETTA') {
          if (c.corridorKind === 'shared-krl') {
            // Never paint over KRL shared tracks unless Basoetta is specifically selected/focused
            if (!basoettaFocused) continue;
            isAct = true;
          } else {
            // Dedicated airport spur: barely visible when OFF or nothing operational
            isAct = basoettaFocused || basoettaActiveNow;
          }
        }
        if (isAct !== wantActive) continue;
        if (c.corridorKind === 'underground') continue; // underground tunnel renders with subtle hollow/dashed walls instead of solid white viaduct casing
        const casingRgb: [number, number, number] = c.routeId === 'MRT_NS' ? [0.94, 0.96, 0.98] : [1, 1, 1];
        pushRibbon(target, c.merc, casingRgb, -3.9, 0);
      }
      for (const c of this.corridorsAsset.corridors) {
        let isAct = matchesRouteFilter(c.routeId, this.routeFilter);
        let style = c.corridorKind === 'underground' ? 6 : c.singleTrack ? 1 : 0;
        if (c.routeId === 'BASOETTA') {
          if (c.corridorKind === 'shared-krl') {
            if (!basoettaFocused) continue;
            isAct = true;
            style = this.basoettaOperational ? 0 : 1;
          } else {
            isAct = basoettaFocused || basoettaActiveNow;
            // Dedicated spur: solid if <=30m away, dashed if >30m away
            style = isAct ? (basoettaSpurNear ? 0 : 1) : 0;
          }
        }
        if (isAct !== wantActive) continue;
        const isUnderground = c.corridorKind === 'underground';
        const baseRgb = ROUTE_RGB[c.routeId];
        const isLrt = c.routeId === 'LRT_CB' || c.routeId === 'LRT_BK' || c.routeId === 'LRT_JKT';
        const isBasoetta = c.routeId === 'BASOETTA';
        const softRgb: [number, number, number] =
          c.routeId === 'MRT_NS'
            ? (isUnderground ? [0.44, 0.48, 0.56] : [0.62, 0.65, 0.70])
            : isBasoetta
              ? isAct
                ? [
                    baseRgb[0] * 0.78 + 0.22,
                    baseRgb[1] * 0.78 + 0.22,
                    baseRgb[2] * 0.78 + 0.22,
                  ]
                : [0.68, 0.70, 0.84]
              : isLrt
                ? [
                    baseRgb[0] * 0.40 + 0.60,
                    baseRgb[1] * 0.40 + 0.60,
                    baseRgb[2] * 0.40 + 0.60,
                  ]
                : [
                    baseRgb[0] * 0.6 + 0.4,
                    baseRgb[1] * 0.6 + 0.4,
                    baseRgb[2] * 0.6 + 0.4,
                  ];
        pushRibbon(target, c.merc, softRgb, isUnderground ? -2.9 : -2.35, style);
      }
    };

    pushCorridors(activeVerts, true);
    // Always populate dimVerts so default-off routes (like Basoetta) remain very light & visible
    pushCorridors(dimVerts, false);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.overviewVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(activeVerts), gl.STATIC_DRAW);
    this.overviewVertCount = activeVerts.length / TRACK_FLOAT_STRIDE;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.overviewDimVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dimVerts), gl.STATIC_DRAW);
    this.overviewDimVertCount = dimVerts.length / TRACK_FLOAT_STRIDE;
  }

  private rebuildDeepBuffers(): void {
    const gl = this.gl;
    if (!gl || !this.deepTrackVbo || !this.deepTrackDimVbo || !this.kpbOverVbo) return;
    const underCasing: number[] = [];
    const underColor: number[] = [];
    const dimCasing: number[] = [];
    const dimColor: number[] = [];
    const overDeck: number[] = [];
    const overCasing: number[] = [];
    const overColor: number[] = [];

    // 1. Exact pre-offset, pre-cut, Chaikin-smoothed corridor lane runs (softer tint so trains pop!)
    const soften = (rgb: [number, number, number]): [number, number, number] => [
      rgb[0] * 0.65 + 0.35,
      rgb[1] * 0.65 + 0.35,
      rgb[2] * 0.65 + 0.35,
    ];
    const hasFocus = Boolean(this.selectedLaneId || this.focusedRouteId);
    const basoettaFocused = this.isBasoettaExplicitlyFocused();
    const basoettaEnabled = matchesRouteFilter('BASOETTA', this.routeFilter);
    const basoettaActiveNow = basoettaEnabled && this.basoettaOperational;
    const basoettaSpurNear = Boolean(
      this.activeStationRoutes['BST|BASOETTA'] || this.activeStationRoutes['BPR|BASOETTA'],
    );
    for (const c of this.corridorsAsset.corridors) {
      let isDim = !matchesRouteFilter(c.routeId, this.routeFilter);
      const isUnderground = c.corridorKind === 'underground';
      const isLrt = c.routeId === 'LRT_CB' || c.routeId === 'LRT_BK' || c.routeId === 'LRT_JKT';
      const isBasoetta = c.routeId === 'BASOETTA';
      let forceDash = false;
      if (isBasoetta) {
        if (c.corridorKind === 'shared-krl') {
          if (!basoettaFocused) continue;
          isDim = false;
          forceDash = !this.basoettaOperational;
        } else {
          isDim = !(basoettaFocused || basoettaActiveNow);
          forceDash = !isDim && !basoettaSpurNear;
        }
      }
      const baseRgb = ROUTE_RGB[c.routeId];
      const rgb: [number, number, number] =
        c.routeId === 'MRT_NS'
          ? (isUnderground ? [0.52, 0.56, 0.63] : [0.68, 0.71, 0.76])
          : isBasoetta
            ? isDim
              ? [0.74, 0.76, 0.88]
              : [
                  baseRgb[0] * 0.78 + 0.22,
                  baseRgb[1] * 0.78 + 0.22,
                  baseRgb[2] * 0.78 + 0.22,
                ]
            : isLrt
              ? [
                  baseRgb[0] * 0.44 + 0.56,
                  baseRgb[1] * 0.44 + 0.56,
                  baseRgb[2] * 0.44 + 0.56,
                ]
              : soften(baseRgb);
      const casing = isDim ? dimCasing : c.routeId === 'TANJUNGPRIUK' ? overCasing : underCasing;
      const color = isDim ? dimColor : c.routeId === 'TANJUNGPRIUK' ? overColor : underColor;
      const laneRuns = c.deepLaneRuns || [];
      for (const lr of laneRuns) {
        if (!lr.merc || lr.merc.length < 4) continue;
        if (!isUnderground) {
          pushRibbon(casing, lr.merc, [1, 1, 1], 5.6, 5, 0);
        }
        const softColors =
          !hasFocus && !isDim && lr.colors
            ? lr.colors.map((v) => v * 0.65 + 0.35)
            : undefined;
        pushRibbon(
          color,
          lr.merc,
          rgb,
          isUnderground ? 3.2 : 2.4,
          isUnderground ? 6 : forceDash || lr.candidate || c.singleTrack ? 1 : 0,
          0,
          softColors,
        );
      }
    }

    // 2. All schematic station boards (bank lines + G1 cubic throats + exact OG connectors + merges)
    for (const board of this.boardsAsset.boards) {
      for (const conn of board.connectors || []) {
        let isDim = !matchesRouteFilter(conn.routeId, this.routeFilter);
        let styleFlag = conn.candidate ? 1 : 0;
        if (conn.routeId === 'BASOETTA') {
          isDim = !(basoettaFocused || basoettaActiveNow);
          const near30Min = Boolean(this.activeStationRoutes[`${board.code}|BASOETTA`]);
          styleFlag = !isDim && !near30Min ? 1 : 0;
        }
        const rgb =
          conn.routeId === 'BASOETTA' && !isDim
            ? [
                ROUTE_RGB.BASOETTA[0] * 0.78 + 0.22,
                ROUTE_RGB.BASOETTA[1] * 0.78 + 0.22,
                ROUTE_RGB.BASOETTA[2] * 0.78 + 0.22,
              ] as [number, number, number]
            : soften(hexToRgb(conn.color));
        const isOver = !isDim && (Boolean(conn.overDeck) || conn.routeId === 'TANJUNGPRIUK');
        pushRibbon(isDim ? dimCasing : isOver ? overCasing : underCasing, conn.merc, [1, 1, 1], 5.6, 5);
        pushRibbon(isDim ? dimColor : isOver ? overColor : underColor, conn.merc, rgb, 2.4, styleFlag);
      }
      for (const lane of board.lanes) {
        let isDim = !matchesRouteFilter(lane.routeId, this.routeFilter);
        const isActive = Boolean(this.activeStationRoutes[`${board.code}|${lane.routeId}`]);
        let styleFlag = lane.candidate || !isActive ? 1 : 0;
        if (lane.routeId === 'BASOETTA') {
          isDim = !(basoettaFocused || basoettaActiveNow);
          styleFlag = !isDim && !isActive ? 1 : 0;
        }
        const rgb =
          lane.routeId === 'BASOETTA' && !isDim
            ? [
                ROUTE_RGB.BASOETTA[0] * 0.78 + 0.22,
                ROUTE_RGB.BASOETTA[1] * 0.78 + 0.22,
                ROUTE_RGB.BASOETTA[2] * 0.78 + 0.22,
              ] as [number, number, number]
            : soften(hexToRgb(lane.color));
        const isOver = !isDim && board.isKpbCrossing && lane.routeId === 'TANJUNGPRIUK';
        const casing = isDim ? dimCasing : isOver ? overCasing : underCasing;
        const color = isDim ? dimColor : isOver ? overColor : underColor;

        for (const seg of lane.segments) {
          pushRibbon(casing, seg.merc, [1, 1, 1], 5.6, 5);
          pushRibbon(color, seg.merc, rgb, 2.45, styleFlag);
        }
      }
    }

    // 3. KPB white bridge deck mask aligned strictly to exact TJP tangent angle (116 x 36 px at z=17.35)
    const kpb = this.boardsAsset.kpbCrossing;
    const deckHalfLen = 58 / WORLD_PX_AT_Z1735;
    let ux = 0.927;
    let uy = -0.375;
    if (kpb.tangentMerc && kpb.tangentMerc.length === 4) {
      const tx = kpb.tangentMerc[2] - kpb.tangentMerc[0];
      const ty = kpb.tangentMerc[3] - kpb.tangentMerc[1];
      const tl = Math.hypot(tx, ty);
      if (tl > 1e-10) {
        ux = tx / tl;
        uy = ty / tl;
      }
    }
    const deckLine = [
      kpb.mx - ux * deckHalfLen,
      kpb.my - uy * deckHalfLen,
      kpb.mx + ux * deckHalfLen,
      kpb.my + uy * deckHalfLen,
    ];
    pushRibbon(overDeck, deckLine, [0.81, 0.85, 0.89], 19.5, 0);
    pushRibbon(overDeck, deckLine, [1, 1, 1], 18.0, 0);

    const underVerts = underCasing.concat(underColor);
    const dimVerts = dimCasing.concat(dimColor);
    const overVerts = overDeck.concat(overCasing, overColor);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.deepTrackDimVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(dimVerts), gl.STATIC_DRAW);
    this.deepTrackDimVertCount = dimVerts.length / TRACK_FLOAT_STRIDE;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.deepTrackVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(underVerts), gl.STATIC_DRAW);
    this.deepTrackVertCount = underVerts.length / TRACK_FLOAT_STRIDE;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.kpbOverVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(overVerts), gl.STATIC_DRAW);
    this.kpbOverVertCount = overVerts.length / TRACK_FLOAT_STRIDE;

    this.deepDirty = false;
  }

  private rebuildSelectedLaneBuffer(): void {
    const gl = this.gl;
    if (!gl || !this.selectedLaneVbo) return;
    const verts: number[] = [];

    if (this.selectedBoardCode && this.selectedLaneId) {
      const board = this.boardsAsset.boards.find((b) => b.code === this.selectedBoardCode);
      const lane = board?.lanes.find((l) => l.id === this.selectedLaneId);
      if (lane) {
        // Slimmer, sleeker directional blue selection stripes flanking the selected rail
        const stripeOffMerc = 5.2 / WORLD_PX_AT_Z1735;
        const stripeStyle = lane.pairDir === 'B' ? 4 : 2;
        const laneRgb = hexToRgb(lane.color);
        const isActive = Boolean(this.activeStationRoutes[`${board!.code}|${lane.routeId}`]);
        const railStyle = lane.candidate || !isActive ? 1 : 0;
        for (const seg of lane.segments) {
          pushRibbon(verts, seg.merc, [0.145, 0.388, 0.922], 1.45, stripeStyle, -stripeOffMerc);
          pushRibbon(verts, seg.merc, [0.145, 0.388, 0.922], 1.45, stripeStyle, stripeOffMerc);
          // Re-paint the selected lane's crisp full-opacity route line on top of 30% dimmed background
          pushRibbon(verts, seg.merc, laneRgb, 2.75, railStyle, 0);
        }
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.selectedLaneVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    this.selectedLaneVertCount = verts.length / TRACK_FLOAT_STRIDE;
    this.selectedDirty = false;
  }

  private getFocusedTrainLaneSign(): number {
    if (this.focusedTripKey === null || !this.latestFrame) return 1;
    const frame = this.latestFrame;
    for (let i = 0; i < frame.count; i++) {
      if (hashString(frame.trains[i].tripId) === this.focusedTripKey) {
        const s = frame.poses[i * TRAIN_POSE_STRIDE + 4];
        return s < 0 ? -1 : 1;
      }
    }
    return this.lastTrailLaneSign;
  }

  private rebuildTrailBuffer(deep: boolean): void {
    const gl = this.gl;
    if (!gl || !this.trailVbo) return;
    const verts: number[] = [];
    if (this.selectedTrailMerc && this.selectedTrailMerc.length >= 4) {
      let trailMerc = this.selectedTrailMerc;
      const laneSign = this.getFocusedTrainLaneSign();
      this.lastTrailLaneSign = laneSign;

      // In deep zoom, densify near schematic boards & snap every vertex onto the exact directional DeepTrackGraph rail!
      if (deep && this.focusedRouteId) {
        const boardStepMerc = 16 / WORLD_PX_AT_Z1735;
        const corrStepMerc = 70 / WORLD_PX_AT_Z1735;
        const boardPadMerc = 680 / WORLD_PX_AT_Z1735;
        const boards = this.boardsAsset.boards;

        const isNearBoard = (mx: number, my: number): boolean => {
          for (let b = 0; b < boards.length; b++) {
            const bd = boards[b];
            if (Math.abs(mx - bd.anchorMx) < boardPadMerc && Math.abs(my - bd.anchorMy) < boardPadMerc) {
              return true;
            }
          }
          return false;
        };

        // 1. Densify polyline so curved station throats never get skipped by coarse corridor chords
        const dense: number[] = [];
        const rawCount = trailMerc.length >> 1;
        for (let i = 0; i < rawCount - 1; i++) {
          const ax = trailMerc[i * 2];
          const ay = trailMerc[i * 2 + 1];
          const bx = trailMerc[(i + 1) * 2];
          const by = trailMerc[(i + 1) * 2 + 1];
          const segLen = Math.hypot(bx - ax, by - ay);
          const near = isNearBoard(ax, ay) || isNearBoard(bx, by) || isNearBoard((ax + bx) * 0.5, (ay + by) * 0.5);
          const maxStep = near ? boardStepMerc : corrStepMerc;
          const steps = Math.max(1, Math.min(80, Math.ceil(segLen / maxStep)));
          for (let s = 0; s < steps; s++) {
            const t = s / steps;
            dense.push(ax + (bx - ax) * t, ay + (by - ay) * t);
          }
        }
        dense.push(trailMerc[(rawCount - 1) * 2], trailMerc[(rawCount - 1) * 2 + 1]);

        // 2. Snap each densified point onto the exact rendered directional rail
        const ptCount = dense.length >> 1;
        const snapped: number[] = [];
        for (let i = 0; i < ptCount; i++) {
          const mx = dense[i * 2];
          const my = dense[i * 2 + 1];
          const prevI = Math.max(0, i - 1);
          const nextI = Math.min(ptCount - 1, i + 1);
          const rdx = dense[nextI * 2] - dense[prevI * 2];
          const rdy = dense[nextI * 2 + 1] - dense[prevI * 2 + 1];
          const rl = Math.hypot(rdx, rdy) || 1;
          const anchor = this.deepTrackGraph.snapCenter(mx, my, rdx / rl, rdy / rl, this.focusedRouteId, laneSign);
          if (anchor) {
            snapped.push(anchor.mx, anchor.my);
          } else {
            snapped.push(mx, my);
          }
        }
        trailMerc = snapped;
      }
      pushRibbon(verts, trailMerc, [0.047, 0.478, 0.392], deep ? 1.85 : -2.05, 3);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    this.trailVertCount = verts.length / TRACK_FLOAT_STRIDE;
    this.trailDirty = false;
    this.lastTrailDeep = deep;
  }

  private rebuildTrainBuffer(zoom: number, mercPerPx: number): void {
    const gl = this.gl;
    const frame = this.latestFrame;
    if (!gl || !this.trainVbo || !frame || frame.count === 0) {
      this.trainVertCount = 0;
      this.hitPolylines.length = 0;
      return;
    }
    this.hitPolylines.length = 0;

    const deep = zoom >= 15.6;
    const scaleK = Math.pow(2, zoom - 17.35);
    // Exact MapLibre GL 512px-tile meters-per-pixel at Jakarta latitude (-6.2 deg)
    // (40075016.686 / 512 = 78271.51696484375) so 1:1 physical length matches engine.ts identically across z=15.5 <-> 15.6!
    const mpp = (78271.51696484375 * Math.cos((-6.2 * Math.PI) / 180)) / Math.pow(2, zoom);
    const aaPad = 4.0; // extra margin for selected-train outer pulse glow

    // Always allocate worst-case ribbon verts so trains can transition smoothly from circle -> capsule -> cars
    const vertsPerTrain = (RIBBON_SAMPLES - 1) * 6;
    const neededFloats = frame.count * vertsPerTrain * TRAIN_FLOAT_STRIDE;
    if (this.trainScratch.length < neededFloats) {
      this.trainScratch = new Float32Array(Math.ceil(neededFloats * 1.25));
    }

    const out = this.trainScratch;
    let ptr = 0;

    const pushVert = (
      px: number,
      py: number,
      ux: number,
      uy: number,
      rgb: [number, number, number],
      totalLen: number,
      halfWid: number,
      phasePx: number,
      mode: number,
    ) => {
      out[ptr++] = px;
      out[ptr++] = py;
      out[ptr++] = ux;
      out[ptr++] = uy;
      out[ptr++] = rgb[0];
      out[ptr++] = rgb[1];
      out[ptr++] = rgb[2];
      out[ptr++] = totalLen;
      out[ptr++] = halfWid;
      out[ptr++] = phasePx;
      out[ptr++] = mode;
    };

    const selBoard =
      this.selectedBoardCode && this.selectedLaneId
        ? this.boardsAsset.boards.find((b) => b.code === this.selectedBoardCode)
        : null;
    const selLane = selBoard?.lanes.find((l) => l.id === this.selectedLaneId) ?? null;

    const poses = frame.poses;
    const spines = frame.spinePoses;
    const trainSpanFloats = TRAIN_SPINE_SAMPLES * SPINE_POINT_STRIDE;
    const sampleStepM = (TRAIN_SPINE_HALF_SPAN_M * 2) / (TRAIN_SPINE_SAMPLES - 1);

    // Viewport Mercator AABB culling (huge CPU/GPU win when zoomed in on low-end devices!)
    let cullMinX = -Infinity;
    let cullMaxX = Infinity;
    let cullMinY = -Infinity;
    let cullMaxY = Infinity;
    if (this.map && zoom >= 13.0) {
      const b = this.map.getBounds();
      const padMerc = 420 * mercPerPx;
      const toMercX = (lon: number) => (lon + 180) / 360;
      const toMercY = (lat: number) => {
        const rad = (lat * Math.PI) / 180;
        return (1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2;
      };
      cullMinX = toMercX(b.getWest()) - padMerc;
      cullMaxX = toMercX(b.getEast()) + padMerc;
      cullMinY = toMercY(b.getNorth()) - padMerc;
      cullMaxY = toMercY(b.getSouth()) + padMerc;
    }

    const sx = this.sx;
    const sy = this.sy;
    const alongArr = this.alongArr;
    const segNx = this.segNx;
    const segNy = this.segNy;
    const vnx = this.vnx;
    const vny = this.vny;

    const sampleTrainSpineAt = (
      spineBase: number,
      offsetM: number,
    ): { mx: number; my: number; dx: number; dy: number } => {
      const clamped = Math.max(-TRAIN_SPINE_HALF_SPAN_M, Math.min(TRAIN_SPINE_HALF_SPAN_M, offsetM));
      const fIdx = (clamped + TRAIN_SPINE_HALF_SPAN_M) / sampleStepM;
      const i0 = Math.max(0, Math.min(TRAIN_SPINE_SAMPLES - 2, Math.floor(fIdx)));
      const t = Math.max(0, Math.min(1, fIdx - i0));
      const b0 = spineBase + i0 * SPINE_POINT_STRIDE;
      const b1 = spineBase + (i0 + 1) * SPINE_POINT_STRIDE;
      const mx = spines[b0] + (spines[b1] - spines[b0]) * t;
      const my = spines[b0 + 1] + (spines[b1 + 1] - spines[b0 + 1]) * t;
      const rdx = spines[b0 + 2] + (spines[b1 + 2] - spines[b0 + 2]) * t;
      const rdy = spines[b0 + 3] + (spines[b1 + 3] - spines[b0 + 3]) * t;
      const rl = Math.hypot(rdx, rdy) || 1;
      return { mx, my, dx: rdx / rl, dy: rdy / rl };
    };

    const last = RIBBON_SAMPLES - 1;

    for (let i = 0; i < frame.count; i++) {
      const base = i * TRAIN_POSE_STRIDE;
      const rawMx = poses[base];
      const rawMy = poses[base + 1];
      const bearing = poses[base + 2];
      const routeIdx = Math.round(poses[base + 3]);
      const laneSign = poses[base + 4];
      const alongTrackM = poses[base + 5];
      const carCount = Math.round(poses[base + 7]);

      const routeId = ROUTE_ORDER[routeIdx] || 'BOGOR';
      const tripId = frame.trains[i]?.tripId || String(i);
      const tripKey = hashString(tripId);
      const isSelected =
        (this.focusedTripKey !== null && tripKey === this.focusedTripKey) ||
        Boolean(this.journeyTripKeys && this.journeyTripKeys.has(tripKey));

      // Skip off-screen trains during close/deep zoom (always keep selected/followed train!)
      if (!isSelected && (rawMx < cullMinX || rawMx > cullMaxX || rawMy < cullMinY || rawMy > cullMaxY)) {
        continue;
      }
      const isLaneRouteMatch = Boolean(selLane && selLane.routeId === routeId);

      // Keep pure route color; focus dimming is handled cleanly via alpha in TRAIN_FRAG!
      const rgb = ROUTE_RGB[routeId];
      const isFocusedTrain = isSelected || isLaneRouteMatch;

      const phasePx = this.reducedMotion ? 0 : (2.0 * alongTrackM) / Math.max(0.05, mpp);

      // 1:1 true physical train length on the map at ALL zooms!
      // Only the width adapts smoothly with zoom:
      // - Circle when 1:1 length is small (<= 2.5 * halfWid) so it never looks like a tiny stubby pill
      // - Singular full-shape curved capsule when longer, including early deep zoom (until each car is >= 2.4 * halfWid long)
      // - Individual car separation ONLY in close deep zoom when each car is clearly elongated (never thin slices!)
      const isLrtRoute = routeId === 'LRT_CB' || routeId === 'LRT_BK' || routeId === 'LRT_JKT';
      const carLenM = isLrtRoute ? 14.5 : 20.0;
      const rawPhysLenM = carCount * carLenM + (carCount - 1) * 1.1;
      // Short 2-car LRT trainsets (~30m) get a readable minimum visual capsule length at mid/deep zoom
      // (and when selected/followed) so they stay clearly visible even when stopped at a station marker
      const minVisualLenPx =
        isLrtRoute && (deep || zoom >= 14.0 || isSelected)
          ? isSelected
            ? 34.0
            : 24.0
          : isSelected && (deep || zoom >= 14.0)
            ? 30.0
            : 0.0;
      const physLenPx = Math.max(rawPhysLenM / Math.max(0.05, mpp), minVisualLenPx);
      const physLenM = Math.max(rawPhysLenM, physLenPx * mpp);
      let halfWidPx: number;
      if (deep) {
        halfWidPx = Math.max(5.5, Math.min(11.0, 13.6 * scaleK * 0.5));
      } else {
        const zt = Math.max(0, Math.min(1, (zoom - 10.5) / (15.6 - 10.5)));
        halfWidPx = 6.8 - zt * 1.3;
      }
      if (isSelected && (deep || zoom >= 13.8)) {
        halfWidPx *= 1.14;
      }

      // Selected train gets +100; MRT gets +200 (black/metallic tapered); LRT gets +400 (light-rail livery)
      const styleOffset = routeId === 'MRT_NS' ? 200.0 : isLrtRoute ? 400.0 : 0.0;
      const modeSelOffset = (isSelected ? 100.0 : isFocusedTrain ? 100.0 : 0.0) + styleOffset;

      if (!deep && physLenPx <= halfWidPx * 2.5) {
        // Far-zoom mode-coded marker: KRL = upright rounded square, MRT = directional triangle, LRT = circle
        const isMrtRoute = routeId === 'MRT_NS';
        const dotR = halfWidPx;
        const padR = (isMrtRoute ? dotR * 1.85 : dotR) + aaPad;
        const dx = isMrtRoute ? Math.cos(bearing) : 1;
        const dy = isMrtRoute ? Math.sin(bearing) : 0;
        const rx = -dy;
        const ry = dx;
        const cx = rawMx - RTC_MX;
        const cy = rawMy - RTC_MY;
        const corners: [number, number][] = [
          [-1, -1], [1, -1], [-1, 1],
          [-1, 1], [1, -1], [1, 1],
        ];
        for (let k = 0; k < 6; k++) {
          const lx = corners[k][0] * padR;
          const ly = corners[k][1] * padR;
          const vx = cx + (dx * lx + rx * ly) * mercPerPx;
          const vy = cy + (dy * lx + ry * ly) * mercPerPx;
          pushVert(vx, vy, lx, ly, rgb, dotR * 2, dotR, phasePx, modeSelOffset);
        }
        this.hitPolylines.push({ tripId, halfWidPx: dotR, pts: new Float64Array([rawMx, rawMy]) });
        continue;
      }

      // Show car separation ONLY when zoomed in deep enough that each car is clearly elongated (not thin slices)
      const showCarCuts = deep && physLenPx / carCount >= halfWidPx * 2.4;
      const spineBase = i * trainSpanFloats;
      const mode = (showCarCuts ? carCount : 1.0) + modeSelOffset;

      if (deep) {
        const totalSpanMerc = physLenPx * mercPerPx;

        const anchor = this.deepTrackGraph.snapCenter(
          rawMx,
          rawMy,
          Math.cos(bearing),
          Math.sin(bearing),
          routeId,
          laneSign,
        );
        if (anchor) {
          this.deepTrackGraph.sampleRibbon(
            anchor,
            totalSpanMerc,
            RIBBON_SAMPLES,
            tripKey,
            laneSign,
            sx,
            sy,
            RTC_MX,
            RTC_MY,
          );
        } else {
          const spanM = Math.min(TRAIN_SPINE_HALF_SPAN_M * 2 - 4, physLenM);
          const ribbonStepM = spanM / last;
          for (let k = 0; k < RIBBON_SAMPLES; k++) {
            const offM = -spanM * 0.5 + k * ribbonStepM;
            const sp = sampleTrainSpineAt(spineBase, offM);
            sx[k] = sp.mx - RTC_MX;
            sy[k] = sp.my - RTC_MY;
          }
        }
      } else {
        const spanM = Math.min(TRAIN_SPINE_HALF_SPAN_M * 2 - 4, physLenM);
        const ribbonStepM = spanM / last;
        for (let k = 0; k < RIBBON_SAMPLES; k++) {
          const offM = -spanM * 0.5 + k * ribbonStepM;
          const sp = sampleTrainSpineAt(spineBase, offM);
          sx[k] = sp.mx - RTC_MX;
          sy[k] = sp.my - RTC_MY;
        }
      }

      // Save exact world Mercator polyline for full-body click/tap selection
      const hitPts = new Float64Array(RIBBON_SAMPLES * 2);
      for (let k = 0; k < RIBBON_SAMPLES; k++) {
        hitPts[k * 2] = sx[k] + RTC_MX;
        hitPts[k * 2 + 1] = sy[k] + RTC_MY;
      }
      this.hitPolylines.push({ tripId, halfWidPx, pts: hitPts });

      // Compute exact cumulative screen-pixel arc-length so cars NEVER stretch or accordion
      alongArr[0] = 0;
      for (let k = 1; k < RIBBON_SAMPLES; k++) {
        const segPx = Math.hypot(sx[k] - sx[k - 1], sy[k] - sy[k - 1]) / mercPerPx;
        alongArr[k] = alongArr[k - 1] + segPx;
      }
      const totalLenPx = Math.max(8, alongArr[last]);

      // Pad rear/front endpoints by aaPad px so rounded pill/car endcaps never clip
      let firstDx = sx[1] - sx[0];
      let firstDy = sy[1] - sy[0];
      const firstL = Math.hypot(firstDx, firstDy);
      if (firstL > 1e-12) {
        firstDx /= firstL;
        firstDy /= firstL;
        sx[0] -= firstDx * aaPad * mercPerPx;
        sy[0] -= firstDy * aaPad * mercPerPx;
        alongArr[0] = -aaPad;
      }
      let lastDx = sx[last] - sx[last - 1];
      let lastDy = sy[last] - sy[last - 1];
      const lastL = Math.hypot(lastDx, lastDy);
      if (lastL > 1e-12) {
        lastDx /= lastL;
        lastDy /= lastL;
        sx[last] += lastDx * aaPad * mercPerPx;
        sy[last] += lastDy * aaPad * mercPerPx;
        alongArr[last] = totalLenPx + aaPad;
      }

      // Compute smooth averaged miter normals directly from the final exact track curve
      let fallbackNx = -Math.sin(bearing);
      let fallbackNy = Math.cos(bearing);
      for (let k = 0; k < last; k++) {
        const dx = sx[k + 1] - sx[k];
        const dy = sy[k + 1] - sy[k];
        const l = Math.hypot(dx, dy);
        if (l > 1e-12) {
          segNx[k] = -dy / l;
          segNy[k] = dx / l;
          fallbackNx = segNx[k];
          fallbackNy = segNy[k];
        } else {
          segNx[k] = fallbackNx;
          segNy[k] = fallbackNy;
        }
      }

      vnx[0] = segNx[0];
      vny[0] = segNy[0];
      vnx[last] = segNx[last - 1];
      vny[last] = segNy[last - 1];
      for (let k = 1; k < last; k++) {
        const mx = segNx[k - 1] + segNx[k];
        const my = segNy[k - 1] + segNy[k];
        const ml = Math.hypot(mx, my);
        if (ml > 1e-6) {
          const ux = mx / ml;
          const uy = my / ml;
          const dot = Math.max(0.74, ux * segNx[k] + uy * segNy[k]);
          const miter = Math.min(1.35, 1 / dot);
          vnx[k] = ux * miter;
          vny[k] = uy * miter;
        } else {
          vnx[k] = segNx[k];
          vny[k] = segNy[k];
        }
      }

      const extHalfPx = halfWidPx + aaPad;
      const extHalfMerc = extHalfPx * mercPerPx;

      for (let k = 0; k < last; k++) {
        const ax = sx[k], ay = sy[k], anx = vnx[k] * extHalfMerc, any = vny[k] * extHalfMerc, au = alongArr[k];
        const bx = sx[k + 1], by = sy[k + 1], bnx = vnx[k + 1] * extHalfMerc, bny = vny[k + 1] * extHalfMerc, bu = alongArr[k + 1];

        pushVert(ax - anx, ay - any, au, -extHalfPx, rgb, totalLenPx, halfWidPx, phasePx, mode);
        pushVert(ax + anx, ay + any, au,  extHalfPx, rgb, totalLenPx, halfWidPx, phasePx, mode);
        pushVert(bx - bnx, by - bny, bu, -extHalfPx, rgb, totalLenPx, halfWidPx, phasePx, mode);

        pushVert(bx - bnx, by - bny, bu, -extHalfPx, rgb, totalLenPx, halfWidPx, phasePx, mode);
        pushVert(ax + anx, ay + any, au,  extHalfPx, rgb, totalLenPx, halfWidPx, phasePx, mode);
        pushVert(bx + bnx, by + bny, bu,  extHalfPx, rgb, totalLenPx, halfWidPx, phasePx, mode);
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.trainVbo);
    const byteLen = ptr * 4;
    if (byteLen > this.trainVboCapacity) {
      const nextCap = Math.max(byteLen, Math.ceil(this.trainScratch.byteLength));
      gl.bufferData(gl.ARRAY_BUFFER, nextCap, gl.DYNAMIC_DRAW);
      this.trainVboCapacity = nextCap;
    }
    if (ptr > 0) {
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, out.subarray(0, ptr));
    }
    this.trainVertCount = ptr / TRAIN_FLOAT_STRIDE;
    this.trainsDirty = false;
  }

  private drawTrackBuffer(
    gl: WebGLRenderingContext,
    prog: WebGLProgram,
    vbo: WebGLBuffer,
    vertCount: number,
    matrix: Parameters<maplibregl.CustomRenderMethod>[1],
    mercPerPx: number,
    scaleK: number,
    timeSec: number,
    opacity: number,
  ): void {
    if (vertCount <= 0 || !this.trackLocs) return;
    const loc = this.trackLocs;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);

    const stride = TRACK_FLOAT_STRIDE * 4;
    gl.enableVertexAttribArray(loc.pos);
    gl.vertexAttribPointer(loc.pos, 2, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(loc.norm);
    gl.vertexAttribPointer(loc.norm, 2, gl.FLOAT, false, stride, 8);
    gl.enableVertexAttribArray(loc.dist);
    gl.vertexAttribPointer(loc.dist, 1, gl.FLOAT, false, stride, 16);
    gl.enableVertexAttribArray(loc.col);
    gl.vertexAttribPointer(loc.col, 3, gl.FLOAT, false, stride, 20);
    gl.enableVertexAttribArray(loc.meta);
    gl.vertexAttribPointer(loc.meta, 2, gl.FLOAT, false, stride, 32);
    gl.enableVertexAttribArray(loc.side);
    gl.vertexAttribPointer(loc.side, 1, gl.FLOAT, false, stride, 40);

    gl.uniformMatrix4fv(loc.uMatrix, false, matrix as unknown as Float32Array);
    gl.uniform1f(loc.uMercPerPx, mercPerPx);
    gl.uniform1f(loc.uScaleK, scaleK);
    gl.uniform1f(loc.uTimeSec, timeSec);
    gl.uniform1f(loc.uReducedMotion, this.reducedMotion ? 1 : 0);
    gl.uniform1f(loc.uOpacity, opacity);

    gl.drawArrays(gl.TRIANGLES, 0, vertCount);
  }

  public render(gl: WebGLRenderingContext, matrix: Parameters<maplibregl.CustomRenderMethod>[1]): void {
    if (!this.map || !this.trackProg || !this.trainProg) return;
    this.renderCount += 1;

    const zoom = this.map.getZoom();
    const worldPx = 512 * Math.pow(2, zoom);
    const mercPerPx = 1 / worldPx;
    const scaleK = Math.pow(2, zoom - 17.35);
    const timeSec = (performance.now() - this.startTimeMs) / 1000;
    const deep = zoom >= 15.6;

    if (this.deepDirty) this.rebuildDeepBuffers();
    if (this.selectedDirty) this.rebuildSelectedLaneBuffer();
    if (this.trailDirty || (this.selectedTrailMerc && deep !== this.lastTrailDeep)) {
      this.rebuildTrailBuffer(deep);
    }
    if (this.trainsDirty || Math.abs(zoom - this.lastZoom) > 0.04) {
      this.rebuildTrainBuffer(zoom, mercPerPx);
      this.lastZoom = zoom;
    }

    const m = matrix as unknown as ArrayLike<number>;
    const rtcMatrix = this.rtcMatrix;
    for (let i = 0; i < 16; i++) rtcMatrix[i] = m[i];
    rtcMatrix[12] = m[0] * RTC_MX + m[4] * RTC_MY + m[12];
    rtcMatrix[13] = m[1] * RTC_MX + m[5] * RTC_MY + m[13];
    rtcMatrix[14] = m[2] * RTC_MX + m[6] * RTC_MY + m[14];
    rtcMatrix[15] = m[3] * RTC_MX + m[7] * RTC_MY + m[15];

    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    // Preserve destination alpha = 1.0 on MapLibre's premultiplied canvas so dimmed tracks never wash out!
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const hasLaneFocus = Boolean(this.selectedLaneId);
    const hasTrainFocus = this.focusedTripKey !== null;
    const hasFocus = hasLaneFocus || hasTrainFocus;
    const dimTrackOpacity = this.journeyDimMode ? 0.18 : 0.30;
    const bgTrackOpacity = this.journeyDimMode
      ? 0.18
      : hasLaneFocus
        ? 0.38
        : hasTrainFocus
          ? 0.48
          : 0.98;

    if (!deep) {
      if (this.overviewDimVbo && this.overviewDimVertCount > 0) {
        this.drawTrackBuffer(gl, this.trackProg, this.overviewDimVbo, this.overviewDimVertCount, rtcMatrix, mercPerPx, 1, timeSec, dimTrackOpacity);
      }
      if (this.overviewVbo) {
        this.drawTrackBuffer(gl, this.trackProg, this.overviewVbo, this.overviewVertCount, rtcMatrix, mercPerPx, 1, timeSec, this.journeyDimMode ? 0.18 : hasFocus ? 0.42 : 0.96);
      }
    } else {
      if (this.deepTrackDimVbo && this.deepTrackDimVertCount > 0) {
        this.drawTrackBuffer(gl, this.trackProg, this.deepTrackDimVbo, this.deepTrackDimVertCount, rtcMatrix, mercPerPx, scaleK, timeSec, dimTrackOpacity);
      }
      if (this.deepTrackVbo) {
        this.drawTrackBuffer(gl, this.trackProg, this.deepTrackVbo, this.deepTrackVertCount, rtcMatrix, mercPerPx, scaleK, timeSec, bgTrackOpacity);
      }
      if (this.kpbOverVbo) {
        this.drawTrackBuffer(gl, this.trackProg, this.kpbOverVbo, this.kpbOverVertCount, rtcMatrix, mercPerPx, scaleK, timeSec, hasLaneFocus ? 0.32 : 0.99);
      }
      if (this.selectedLaneVbo && this.selectedLaneVertCount > 0) {
        this.drawTrackBuffer(gl, this.trackProg, this.selectedLaneVbo, this.selectedLaneVertCount, rtcMatrix, mercPerPx, scaleK, timeSec, 1.0);
        if (!this.reducedMotion) {
          this.map.triggerRepaint();
        }
      }
    }

    if (this.trailVbo && this.trailVertCount > 0) {
      this.drawTrackBuffer(gl, this.trackProg, this.trailVbo, this.trailVertCount, rtcMatrix, mercPerPx, scaleK, timeSec, 1.0);
    }

    if (this.trainVbo && this.trainVertCount > 0 && this.trainLocs) {
      const prog = this.trainProg;
      const tloc = this.trainLocs;
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trainVbo);

      const stride = TRAIN_FLOAT_STRIDE * 4;
      gl.enableVertexAttribArray(tloc.pos);
      gl.vertexAttribPointer(tloc.pos, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(tloc.uv);
      gl.vertexAttribPointer(tloc.uv, 2, gl.FLOAT, false, stride, 8);
      gl.enableVertexAttribArray(tloc.col);
      gl.vertexAttribPointer(tloc.col, 3, gl.FLOAT, false, stride, 16);
      gl.enableVertexAttribArray(tloc.params);
      gl.vertexAttribPointer(tloc.params, 4, gl.FLOAT, false, stride, 28);

      gl.uniformMatrix4fv(tloc.uMatrix, false, rtcMatrix);
      gl.uniform1f(tloc.uTimeSec, timeSec);
      gl.uniform1f(tloc.uReducedMotion, this.reducedMotion ? 1 : 0);
      gl.uniform1f(tloc.uHasFocus, this.journeyDimMode ? 2 : hasFocus ? 1 : 0);

      gl.drawArrays(gl.TRIANGLES, 0, this.trainVertCount);
    }
  }
}
