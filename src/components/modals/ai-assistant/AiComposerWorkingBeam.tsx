import React, { useEffect, useRef, useState } from 'react';

interface AiComposerWorkingBeamProps {
  active: boolean;
  isDark: boolean;
}

const GEMINI_COLORS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.26, 0.52, 0.96, 1],
  [0.61, 0.45, 0.80, 1],
  [0.92, 0.26, 0.21, 1],
  [0.98, 0.55, 0.20, 1],
  [0.98, 0.74, 0.02, 1],
  [0.20, 0.66, 0.33, 1],
];

const GEMINI_FLAT_COLORS = new Float32Array(32);
GEMINI_COLORS.forEach((color, idx) => {
  GEMINI_FLAT_COLORS[idx * 4] = color[0];
  GEMINI_FLAT_COLORS[idx * 4 + 1] = color[1];
  GEMINI_FLAT_COLORS[idx * 4 + 2] = color[2];
  GEMINI_FLAT_COLORS[idx * 4 + 3] = color[3];
});

const CANVAS_PAD = 6;
const FALLBACK_PAD = 5;
const CYCLE_SECONDS = 2.8;
const FADE_IN_SECONDS = 0.32;
const FADE_OUT_SECONDS = 0.55;
const BLUR_FRAME_MS = 50;

const BEAM_VERT_SRC = 'attribute vec2 a_pos;void main(){gl_Position=vec4(a_pos,0.0,1.0);}';

const BEAM_FRAG_SRC = `
  precision highp float;
  const float PI = 3.14159265359;
  uniform vec2 u_res;
  uniform float u_dpr;
  uniform vec2 u_size;
  uniform float u_pad;
  uniform float u_radius;
  uniform float u_phase;
  uniform float u_arc;
  uniform float u_glow;
  uniform float u_thickness;
  uniform float u_intensity;
  uniform float u_fade;
  uniform float u_dark;
  uniform vec4 u_colors[8];
  uniform int u_count;

  float sdRoundedBox(vec2 p, vec2 hs, float r) {
    vec2 q = abs(p) - (hs - r);
    return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
  }

  float perimeterParam(vec2 p, vec2 hs, float r) {
    vec2 ih = max(hs - r, vec2(0.0));
    float q = PI * r * 0.5;
    float L = 4.0 * ih.x + 4.0 * ih.y + 4.0 * q;
    float baseBL = ih.y + q + 2.0 * ih.x;
    float baseL = baseBL + q;
    float baseTL = baseL + 2.0 * ih.y;
    float baseTR = baseTL + q + 2.0 * ih.x;
    vec2 ap = abs(p);
    float s;
    if (ap.x > ih.x && ap.y > ih.y) {
      vec2 v = ap - ih;
      float ang = atan(v.y, v.x);
      if (p.x >= 0.0 && p.y >= 0.0) s = ih.y + r * ang;
      else if (p.x < 0.0 && p.y >= 0.0) s = baseBL + r * (PI * 0.5 - ang);
      else if (p.x < 0.0) s = baseTL + r * ang;
      else s = baseTR + r * (PI * 0.5 - ang);
    } else if ((hs.x - ap.x) < (hs.y - ap.y)) {
      if (p.x >= 0.0) s = p.y >= 0.0 ? p.y : L + p.y;
      else s = baseL + (ih.y - p.y);
    } else {
      if (p.y >= 0.0) s = ih.y + q + (ih.x - p.x);
      else s = baseTL + q + (p.x + ih.x);
    }
    return fract(s / max(L, 0.001));
  }

  vec4 getColor(int idx) {
    if (idx <= 0) return u_colors[0];
    if (idx == 1) return u_colors[1];
    if (idx == 2) return u_colors[2];
    if (idx == 3) return u_colors[3];
    if (idx == 4) return u_colors[4];
    if (idx == 5) return u_colors[5];
    if (idx == 6) return u_colors[6];
    return u_colors[7];
  }

  vec4 samplePalette(float t) {
    if (u_count <= 1) return u_colors[0];
    float x = clamp(t, 0.0, 1.0) * float(u_count - 1);
    int i = int(floor(x));
    if (i > u_count - 2) i = u_count - 2;
    float f = x - float(i);
    return mix(getColor(i), getColor(i + 1), f);
  }

  vec2 boundaryPoint(float s, vec2 hs, float r) {
    vec2 ih = max(hs - r, vec2(0.0));
    float q = PI * r * 0.5;
    float L = 4.0 * ih.x + 4.0 * ih.y + 4.0 * q;
    float rr = max(r, 0.001);
    s = s - L * floor(s / max(L, 0.001));
    float l = ih.y;
    if (s < l) return vec2(hs.x, s); s -= l;
    l = q; if (s < l) { float a = s / rr; return vec2(ih.x, ih.y) + r * vec2(cos(a), sin(a)); } s -= l;
    l = 2.0 * ih.x; if (s < l) return vec2(ih.x - s, hs.y); s -= l;
    l = q; if (s < l) { float a = PI * 0.5 + s / rr; return vec2(-ih.x, ih.y) + r * vec2(cos(a), sin(a)); } s -= l;
    l = 2.0 * ih.y; if (s < l) return vec2(-hs.x, ih.y - s); s -= l;
    l = q; if (s < l) { float a = PI + s / rr; return vec2(-ih.x, -ih.y) + r * vec2(cos(a), sin(a)); } s -= l;
    l = 2.0 * ih.x; if (s < l) return vec2(-ih.x + s, -hs.y); s -= l;
    l = q; if (s < l) { float a = PI * 1.5 + s / rr; return vec2(ih.x, -ih.y) + r * vec2(cos(a), sin(a)); } s -= l;
    return vec2(hs.x, -ih.y + s);
  }

  vec4 orbitGlowBlobs(vec2 p, float absSd, vec2 hs, float r, float sigmaBase) {
    vec2 ih = max(hs - r, vec2(0.0));
    float q = PI * r * 0.5;
    float L = 4.0 * ih.x + 4.0 * ih.y + 4.0 * q;
    float delta = u_arc * L / 48.0;
    float sigmaN = max(sigmaBase, 0.5);
    float sigmaT = max(sigmaN, 0.72 * delta);
    if (absSd > 3.0 * sigmaN) return vec4(0.0);
    float inv2t2 = 0.5 / (sigmaT * sigmaT);
    float inv2n2 = 0.5 / (sigmaN * sigmaN);
    float norm = delta / (sigmaT * 2.50663);
    float start = 1.0 - u_arc;
    vec4 acc = vec4(0.0);
    float dn2 = absSd * absSd;
    for (int k = 0; k < 48; k++) {
      float t = (float(k) + 0.5) / 48.0;
      float sp = fract(start + t * u_arc + u_phase);
      vec2 pt = boundaryPoint(sp * L, hs, r);
      vec2 dv = p - pt;
      float d2 = dot(dv, dv);
      float dt2 = max(0.0, d2 - dn2);
      float g = exp(-(dt2 * inv2t2 + dn2 * inv2n2));
      if (g < 0.003) continue;
      float bell = pow(sin(PI * t), 1.6);
      vec4 c4 = samplePalette(t);
      float v = g * norm * bell * clamp(c4.a, 0.0, 1.0);
      acc += vec4(c4.rgb * v, v);
    }
    return acc;
  }

  void main() {
    if (u_fade <= 0.001) { gl_FragColor = vec4(0.0); return; }
    vec2 pos = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_dpr;
    vec2 hs = u_size * 0.5;
    float r = min(u_radius, min(hs.x, hs.y));
    vec2 p = pos - (vec2(u_pad) + hs);
    float thickness = clamp(u_thickness, 0.25, 2.0);
    float sd = sdRoundedBox(p, hs, r);
    if (sd > u_pad) { gl_FragColor = vec4(0.0); return; }
    float distIn = max(0.0, -sd);
    float outsideFade = min(max(u_pad - 0.4, 0.5), 4.4 * thickness);
    float outsideMask = 1.0 - smoothstep(0.0, outsideFade, max(0.0, sd));
    float insideMask = smoothstep(min(u_pad, 2.4 * thickness), -0.4 * thickness, sd);
    vec4 acc = vec4(0.0);
    float aParam = perimeterParam(p, hs, r);
    float tt = (fract(aParam - u_phase) - (1.0 - u_arc)) / u_arc;
    if (tt >= 0.0) {
      float profile = pow(sin(PI * clamp(tt, 0.0, 1.0)), 1.2);
      float crispBoost = mix(1.12, 1.0, u_dark);
      float crispInner = 0.45 * thickness;
      float crispOuter = max(crispInner + 0.55, 2.05 * thickness);
      float crisp = crispBoost * (1.0 - smoothstep(crispInner, crispOuter, abs(sd))) * smoothstep(max(0.75, 2.1 * thickness), -0.2 * thickness, sd);
      float haloWt = mix(0.46, 0.62, u_dark);
      float halo = haloWt * exp(-distIn / max(u_glow * 0.14, 0.25)) * outsideMask;
      vec4 c4 = samplePalette(tt);
      float w = (crisp + halo) * profile * clamp(c4.a, 0.0, 1.0);
      acc += vec4(c4.rgb * w, w);
    }
    vec4 blobs = orbitGlowBlobs(p, abs(sd), hs, r, max(u_glow, 0.001) * 0.72);
    float blobGain = mix(0.32, 0.54, u_dark) * max(insideMask, 0.24 * outsideMask);
    acc += blobGain * blobs;
    float total = acc.a;
    if (total <= 0.0001) { gl_FragColor = vec4(0.0); return; }
    vec3 rgb = acc.rgb / total;
    float alpha = clamp(total * u_intensity * u_fade, 0.0, 1.0);
    gl_FragColor = vec4(rgb * alpha, alpha);
  }
`;

interface GlLocations {
  res: WebGLUniformLocation | null;
  dpr: WebGLUniformLocation | null;
  size: WebGLUniformLocation | null;
  pad: WebGLUniformLocation | null;
  radius: WebGLUniformLocation | null;
  phase: WebGLUniformLocation | null;
  arc: WebGLUniformLocation | null;
  glow: WebGLUniformLocation | null;
  thickness: WebGLUniformLocation | null;
  intensity: WebGLUniformLocation | null;
  fade: WebGLUniformLocation | null;
  dark: WebGLUniformLocation | null;
  colors: WebGLUniformLocation | null;
  count: WebGLUniformLocation | null;
}

interface GlState {
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  buf: WebGLBuffer;
  loc: GlLocations;
}

interface BoxMetrics {
  w: number;
  h: number;
  r: number;
}

function initBeamGl(canvas: HTMLCanvasElement): GlState | null {
  const gl =
    canvas.getContext('webgl', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    }) ||
    (canvas.getContext('experimental-webgl', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      depth: false,
      stencil: false,
    }) as WebGLRenderingContext | null);
  if (!gl) return null;

  const compile = (type: number, src: string): WebGLShader | null => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, BEAM_VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, BEAM_FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }

  const buf = gl.createBuffer();
  if (!buf) {
    gl.deleteProgram(prog);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const posLoc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(prog);

  const u = (name: string) => gl.getUniformLocation(prog, name);
  return {
    gl,
    prog,
    buf,
    loc: {
      res: u('u_res'),
      dpr: u('u_dpr'),
      size: u('u_size'),
      pad: u('u_pad'),
      radius: u('u_radius'),
      phase: u('u_phase'),
      arc: u('u_arc'),
      glow: u('u_glow'),
      thickness: u('u_thickness'),
      intensity: u('u_intensity'),
      fade: u('u_fade'),
      dark: u('u_dark'),
      colors: u('u_colors[0]'),
      count: u('u_count'),
    },
  };
}

function isTargetVisible(el: Element | null, inViewport: boolean): boolean {
  if (document.hidden || !el || !el.isConnected || !inViewport) return false;
  if (typeof el.checkVisibility === 'function') {
    try {
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    } catch {
      return true;
    }
  }
  const rect = el.getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return false;
  const vw = window.innerWidth || document.documentElement.clientWidth || 0;
  const vh = window.innerHeight || document.documentElement.clientHeight || 0;
  if (vw > 0 && vh > 0 && (rect.bottom <= 0 || rect.right <= 0 || rect.top >= vh || rect.left >= vw)) {
    return false;
  }
  return true;
}

export const AiComposerWorkingBeam: React.FC<AiComposerWorkingBeamProps> = ({ active, isDark }) => {
  const hostRef = useRef<HTMLSpanElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);
  const [box, setBox] = useState<BoxMetrics>({ w: 0, h: 0, r: 16 });

  const animRef = useRef({
    phase: 0.62,
    fade: 0,
    lastTs: 0,
    raf: 0,
    timer: 0,
    glState: null as GlState | null,
    glFailed: false,
    active: false,
    isDark: false,
    box: { w: 0, h: 0, r: 16 },
    wake: null as (() => void) | null,
  });

  animRef.current.active = active;
  animRef.current.isDark = isDark;
  animRef.current.box = box;

  useEffect(() => {
    const parent = hostRef.current?.parentElement;
    if (!parent) return;

    const measure = () => {
      const rect = parent.getBoundingClientRect();
      if (!parent.isConnected || rect.width < 20 || rect.height < 20) {
        setBox((prev) => (prev.w === 0 && prev.h === 0 ? prev : { w: 0, h: 0, r: 16 }));
        return;
      }
      const radius = parseFloat(getComputedStyle(parent).borderRadius) || 16;
      setBox((prev) =>
        Math.abs(prev.w - rect.width) < 0.5 &&
        Math.abs(prev.h - rect.height) < 0.5 &&
        Math.abs(prev.r - radius) < 0.5
          ? prev
          : { w: rect.width, h: rect.height, r: radius }
      );
    };

    let rafId: number | null = null;
    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    };

    measure();
    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(scheduleMeasure);
      ro.observe(parent);
      return () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }
    window.addEventListener('resize', scheduleMeasure);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, []);

  useEffect(() => {
    const st = animRef.current;
    if (st.glFailed || box.w < 20 || box.h < 20) return;
    if (!st.active && st.fade <= 0.001) return;

    const canvas = canvasRef.current;
    const targetEl = hostRef.current?.parentElement || canvas;
    if (!canvas || !targetEl) return;

    let inViewport = true;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    if (!st.glState) {
      st.glState = initBeamGl(canvas);
      if (!st.glState) {
        st.glFailed = true;
        setFallback(true);
        return;
      }
    }

    let scheduleGen = 0;
    const clearScheduled = () => {
      scheduleGen += 1;
      if (st.raf) {
        cancelAnimationFrame(st.raf);
        st.raf = 0;
      }
      if (st.timer) {
        window.clearTimeout(st.timer);
        st.timer = 0;
      }
    };

    const clearCanvas = () => {
      const gl = st.glState?.gl;
      if (!gl || gl.isContextLost()) return;
      try {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
      } catch {
        return;
      }
    };

    const pause = (shouldClear = false) => {
      clearScheduled();
      st.lastTs = 0;
      if (shouldClear) clearCanvas();
    };

    let uploaded: { dpr: number; w: number; h: number; r: number; isDark: boolean } | null = null;

    const scheduleNext = (visible = isTargetVisible(targetEl, inViewport)) => {
      if (!visible || !(st.active || st.fade > 0.001)) return;
      const focused = document.hasFocus();
      if (focused) {
        if (st.timer) {
          window.clearTimeout(st.timer);
          st.timer = 0;
        }
        if (!st.raf) {
          const gen = scheduleGen;
          st.raf = requestAnimationFrame((now) => {
            if (gen !== scheduleGen) return;
            st.raf = 0;
            drawFrame(now);
          });
        }
      } else {
        // 失焦时节流至约 20fps，避免后台窗口持续占用 GPU 合成
        if (st.raf) {
          cancelAnimationFrame(st.raf);
          st.raf = 0;
        }
        if (!st.timer) {
          const gen = scheduleGen;
          st.timer = window.setTimeout(() => {
            if (gen !== scheduleGen) return;
            st.timer = 0;
            const vis = isTargetVisible(targetEl, inViewport);
            if (!vis || !(st.active || st.fade > 0.001)) {
              pause(!vis);
              return;
            }
            if (!st.raf) {
              const rafGen = scheduleGen;
              st.raf = requestAnimationFrame((now) => {
                if (rafGen !== scheduleGen) return;
                st.raf = 0;
                drawFrame(now);
              });
            }
          }, BLUR_FRAME_MS);
        }
      }
    };

    const drawFrame = (now: number) => {
      const visible = isTargetVisible(targetEl, inViewport);
      if (!visible) {
        pause(true);
        return;
      }

      const dt = st.lastTs ? Math.min(0.1, Math.max(0, (now - st.lastTs) / 1000)) : 0.016;
      st.lastTs = now;
      if (st.active) st.fade = Math.min(1, st.fade + dt / FADE_IN_SECONDS);
      else st.fade = Math.max(0, st.fade - dt / FADE_OUT_SECONDS);
      st.phase = (st.phase + dt / CYCLE_SECONDS) % 1;

      const glState = st.glState;
      if (!glState) return;
      const { gl, loc } = glState;
      if (gl.isContextLost()) {
        st.glState = null;
        st.glFailed = true;
        st.lastTs = 0;
        setFallback(true);
        return;
      }

      const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      const pxW = Math.max(1, Math.round((st.box.w + CANVAS_PAD * 2) * dpr));
      const pxH = Math.max(1, Math.round((st.box.h + CANVAS_PAD * 2) * dpr));
      const resized = canvas.width !== pxW || canvas.height !== pxH;
      if (resized) {
        canvas.width = pxW;
        canvas.height = pxH;
        gl.viewport(0, 0, pxW, pxH);
      }

      if (st.fade <= 0.001) {
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        st.lastTs = 0;
        return;
      }

      const easedFade = st.fade * st.fade * (3 - 2 * st.fade);
      const { w, h, r } = st.box;
      gl.useProgram(glState.prog);
      if (
        !uploaded ||
        resized ||
        uploaded.dpr !== dpr ||
        uploaded.w !== w ||
        uploaded.h !== h ||
        uploaded.r !== r ||
        uploaded.isDark !== st.isDark
      ) {
        gl.uniform2f(loc.res, pxW, pxH);
        gl.uniform1f(loc.dpr, dpr);
        gl.uniform2f(loc.size, w, h);
        gl.uniform1f(loc.pad, CANVAS_PAD);
        gl.uniform1f(loc.radius, Math.max(4, Math.min(r, w / 2, h / 2)));
        gl.uniform1f(loc.arc, 0.34);
        gl.uniform1f(loc.glow, st.isDark ? 12.5 : 9.0);
        gl.uniform1f(loc.thickness, 1.0);
        gl.uniform1f(loc.intensity, st.isDark ? 0.96 : 0.9);
        gl.uniform1f(loc.dark, st.isDark ? 1.0 : 0.0);
        gl.uniform4fv(loc.colors, GEMINI_FLAT_COLORS);
        gl.uniform1i(loc.count, GEMINI_COLORS.length);
        uploaded = { dpr, w, h, r, isDark: st.isDark };
      }

      gl.uniform1f(loc.phase, st.phase);
      gl.uniform1f(loc.fade, easedFade);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (st.active || st.fade > 0.001) scheduleNext(visible);
      else st.lastTs = 0;
    };

    const wake = () => {
      const visible = isTargetVisible(targetEl, inViewport);
      if (!visible) {
        pause(true);
        return;
      }
      if (st.active || st.fade > 0.001) scheduleNext(visible);
    };
    st.wake = wake;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      pause();
      st.glState = null;
      st.glFailed = true;
      setFallback(true);
    };

    let io: IntersectionObserver | null = null;
    if (typeof IntersectionObserver === 'function') {
      io = new IntersectionObserver(
        (entries) => {
          const latest = entries[entries.length - 1];
          if (!latest) return;
          inViewport = latest.isIntersecting;
          wake();
        },
        { threshold: 0 }
      );
      io.observe(targetEl);
    }

    wake();
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('blur', wake);
    window.addEventListener('resize', wake);

    return () => {
      st.wake = null;
      pause();
      io?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost, false);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('blur', wake);
      window.removeEventListener('resize', wake);
    };
  }, [active, box.w, box.h, box.r, isDark]);

  useEffect(() => {
    const st = animRef.current;
    return () => {
      if (st.raf) cancelAnimationFrame(st.raf);
      if (st.timer) window.clearTimeout(st.timer);
      if (st.glState) {
        try {
          const { gl, prog, buf } = st.glState;
          gl.deleteBuffer(buf);
          gl.deleteProgram(prog);
          gl.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {
          return;
        }
        st.glState = null;
      }
    };
  }, []);

  if (fallback && box.w >= 20 && box.h >= 20) {
    const inset = 0.5;
    const r = Math.max(4, Math.min(box.r, (box.w - inset * 2) / 2, (box.h - inset * 2) / 2));
    const left = FALLBACK_PAD + inset;
    const top = FALLBACK_PAD + inset;
    const right = FALLBACK_PAD + box.w - inset;
    const bottom = FALLBACK_PAD + box.h - inset;
    const d = `M ${left + r} ${top} H ${right - r} A ${r} ${r} 0 0 1 ${right} ${top + r} V ${bottom - r} A ${r} ${r} 0 0 1 ${right - r} ${bottom} H ${left + r} A ${r} ${r} 0 0 1 ${left} ${bottom - r} V ${top + r} A ${r} ${r} 0 0 1 ${left + r} ${top} Z`;

    return (
      <span ref={hostRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
        <svg
          className="agy-beam-fallback-svg"
          data-active={active ? 'true' : 'false'}
          viewBox={`0 0 ${(box.w + FALLBACK_PAD * 2).toFixed(1)} ${(box.h + FALLBACK_PAD * 2).toFixed(1)}`}
          preserveAspectRatio="none"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="agy-beam-fb-gemini" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgb(66,133,244)" />
              <stop offset="50%" stopColor="rgb(235,66,54)" />
              <stop offset="100%" stopColor="rgb(52,168,83)" />
            </linearGradient>
          </defs>
          <path
            className="agy-beam-fallback-arc"
            d={d}
            pathLength={100}
            stroke="url(#agy-beam-fb-gemini)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeDasharray="32 68"
          />
        </svg>
      </span>
    );
  }

  return (
    <span ref={hostRef} aria-hidden="true" className="pointer-events-none absolute inset-0">
      <canvas ref={canvasRef} className="agy-beam-canvas" aria-hidden="true" />
    </span>
  );
};
