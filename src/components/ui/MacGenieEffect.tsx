import React, { useEffect, useRef } from 'react';

export interface GenieRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GenieWindowSnapshot {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface GenieAnimationPayload {
  id: number;
  mode: 'minimize' | 'restore';
  sourceRect: GenieRect;
  targetRect: GenieRect;
  snapshot: GenieWindowSnapshot | null;
}

interface MacGenieEffectProps {
  payload: GenieAnimationPayload | null;
  onFirstFrame?: (payload: GenieAnimationPayload) => void;
  onComplete: (payload: GenieAnimationPayload) => void;
}

const GRID_COLS = 24;
const GRID_ROWS = 56;
const DURATION_MS = 620;

const VERT_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
uniform vec2 u_res;
varying vec2 v_uv;
void main() {
  vec2 clip = (a_pos / u_res) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  v_uv = a_uv;
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_alpha;
void main() {
  vec4 c = texture2D(u_tex, v_uv);
  float a = c.a * u_alpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(c.rgb * u_alpha, a);
}
`;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function computeGenieVertex(
  u: number,
  v: number,
  progress: number,
  cardX: number,
  cardY: number,
  cardW: number,
  cardH: number,
  dockX: number,
  dockY: number
): { x: number; y: number } {
  const origY = cardY + v * cardH;
  const centerX = cardX + cardW * 0.5;

  const stagger = Math.pow(1 - v, 1.6);
  const startP = stagger * 0.4;
  const endP = 0.5 + stagger * 0.5;
  const t = clamp((progress - startP) / (endP - startP), 0, 1);

  const flow = t * t * t * (t * (t * 6 - 15) + 10);

  const pinchExp = 1.0 + v * 2.5;
  const widthScale = Math.pow(Math.max(1 - flow, 0), pinchExp);

  const centerShift = flow * flow;
  const newCenterX = centerX + (dockX - centerX) * centerShift;

  let newX = newCenterX + (u - 0.5) * cardW * widthScale;

  const waveEnvelope = 6 * Math.sqrt(Math.max(progress * (1 - progress), 0));
  const phase = progress * Math.PI * 2.5;
  const wave1 = Math.sin(v * Math.PI * 3.5 - phase) * waveEnvelope;
  const wave2 = Math.sin(v * Math.PI * 7.0 + phase * 0.7) * waveEnvelope * 0.3;
  newX += (wave1 + wave2) * widthScale;

  const verticalFlow = Math.pow(flow, 1.0 + v * 0.8);
  const newY = origY + (dockY - origY) * verticalFlow;

  return { x: newX, y: newY };
}

function fillGenieVertical(
  progress: number,
  win: GenieRect,
  dock: GenieRect,
  out: Float32Array,
  cols: number,
  rows: number
) {
  const dockCenterX = dock.left + dock.width * 0.5;
  const dockCenterY = dock.top + dock.height * 0.5;

  let i = 0;
  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows;
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      const pt = computeGenieVertex(
        u,
        v,
        progress,
        win.left,
        win.top,
        win.width,
        win.height,
        dockCenterX,
        dockCenterY
      );
      out[i] = pt.x;
      out[i + 1] = pt.y;
      i += 2;
    }
  }
}

function genieAlpha(progress: number): number {
  return progress < 0.72 ? 1 : clamp(1 - (progress - 0.72) / 0.28, 0, 1);
}

function drawGenieCanvas2D(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  progress: number,
  win: GenieRect,
  dock: GenieRect,
  dpr: number
) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = genieAlpha(progress);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const dockCenterX = dock.left + dock.width * 0.5;
  const dockCenterY = dock.top + dock.height * 0.5;
  const edgeSteps = 120;

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= edgeSteps; i += 1) {
    const v = i / edgeSteps;
    const pLeft = computeGenieVertex(
      0,
      v,
      progress,
      win.left,
      win.top,
      win.width,
      win.height,
      dockCenterX,
      dockCenterY
    );
    if (i === 0) ctx.moveTo(pLeft.x, pLeft.y);
    else ctx.lineTo(pLeft.x, pLeft.y);
  }
  for (let i = edgeSteps; i >= 0; i -= 1) {
    const v = i / edgeSteps;
    const pRight = computeGenieVertex(
      1,
      v,
      progress,
      win.left,
      win.top,
      win.width,
      win.height,
      dockCenterX,
      dockCenterY
    );
    ctx.lineTo(pRight.x, pRight.y);
  }
  ctx.closePath();
  ctx.clip();

  const strips = Math.max(180, Math.min(480, Math.ceil(win.height)));
  const srcH = source.height;
  const srcW = source.width;

  for (let i = 0; i < strips; i += 1) {
    const v0 = i / strips;
    const v1 = (i + 1) / strips;
    const pLeft0 = computeGenieVertex(0, v0, progress, win.left, win.top, win.width, win.height, dockCenterX, dockCenterY);
    const pRight0 = computeGenieVertex(1, v0, progress, win.left, win.top, win.width, win.height, dockCenterX, dockCenterY);
    const pLeft1 = computeGenieVertex(0, v1, progress, win.left, win.top, win.width, win.height, dockCenterX, dockCenterY);

    const drawX = pLeft0.x - 1;
    const drawY = pLeft0.y;
    const drawW = Math.max(1, pRight0.x - pLeft0.x + 2);
    const drawH = Math.max(0.5, pLeft1.y - pLeft0.y + 0.5);

    ctx.drawImage(
      source,
      0,
      v0 * srcH,
      srcW,
      Math.max(1, (v1 - v0) * srcH),
      drawX,
      drawY,
      drawW,
      drawH
    );
  }
  ctx.restore();
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('WebGL shader allocation failed');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) || 'WebGL shader compile failed');
  }
  return shader;
}

class GenieMeshRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private posBuf: WebGLBuffer;
  private uvBuf: WebGLBuffer;
  private idxBuf: WebGLBuffer;
  private texture: WebGLTexture;
  private indexCount: number;
  readonly positions: Float32Array;
  private aPos: number;
  private aUv: number;
  private uRes: WebGLUniformLocation | null;
  private uTex: WebGLUniformLocation | null;
  private uAlpha: WebGLUniformLocation | null;

  constructor(canvas: HTMLCanvasElement) {
    const gl =
      canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
      }) ||
      canvas.getContext('webgl', {
        alpha: true,
        antialias: true,
        premultipliedAlpha: true,
      });
    if (!gl) throw new Error('WebGL unavailable');

    this.canvas = canvas;
    this.gl = gl;

    const program = gl.createProgram();
    if (!program) throw new Error('WebGL program allocation failed');
    gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, VERT_SRC));
    gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || 'WebGL link failed');
    }
    this.program = program;

    this.posBuf = gl.createBuffer()!;
    this.uvBuf = gl.createBuffer()!;
    this.idxBuf = gl.createBuffer()!;
    this.texture = gl.createTexture()!;

    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    this.aPos = gl.getAttribLocation(program, 'a_pos');
    this.aUv = gl.getAttribLocation(program, 'a_uv');
    this.uRes = gl.getUniformLocation(program, 'u_res');
    this.uTex = gl.getUniformLocation(program, 'u_tex');
    this.uAlpha = gl.getUniformLocation(program, 'u_alpha');

    const vCount = (GRID_COLS + 1) * (GRID_ROWS + 1);
    this.positions = new Float32Array(vCount * 2);
    const uvs = new Float32Array(vCount * 2);
    const indices = new Uint16Array(GRID_COLS * GRID_ROWS * 6);

    let u = 0;
    for (let r = 0; r <= GRID_ROWS; r += 1) {
      for (let c = 0; c <= GRID_COLS; c += 1) {
        uvs[u] = c / GRID_COLS;
        uvs[u + 1] = 1 - r / GRID_ROWS;
        u += 2;
      }
    }

    let t = 0;
    for (let r = 0; r < GRID_ROWS; r += 1) {
      for (let c = 0; c < GRID_COLS; c += 1) {
        const i = r * (GRID_COLS + 1) + c;
        const n = i + GRID_COLS + 1;
        indices[t++] = i;
        indices[t++] = i + 1;
        indices[t++] = n + 1;
        indices[t++] = i;
        indices[t++] = n + 1;
        indices[t++] = n;
      }
    }

    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    this.indexCount = indices.length;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(window.innerWidth * dpr);
    const h = Math.round(window.innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  upload(source: HTMLCanvasElement) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      source
    );
  }

  draw(alpha: number) {
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.positions, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.aPos);
    gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.enableVertexAttribArray(this.aUv);
    gl.vertexAttribPointer(this.aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.uniform2f(this.uRes, window.innerWidth, window.innerHeight);
    gl.uniform1i(this.uTex, 0);
    gl.uniform1f(this.uAlpha, alpha);
    gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
  }

  destroy() {
    const gl = this.gl;
    gl.deleteBuffer(this.posBuf);
    gl.deleteBuffer(this.uvBuf);
    gl.deleteBuffer(this.idxBuf);
    gl.deleteTexture(this.texture);
    gl.deleteProgram(this.program);
  }
}

const VISUAL_STYLE_PROPS = [
  'display',
  'position',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'flex',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'align-items',
  'align-self',
  'justify-content',
  'gap',
  'row-gap',
  'column-gap',
  'grid-template-columns',
  'grid-template-rows',
  'background',
  'background-color',
  'background-image',
  'color',
  'opacity',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-overflow',
  'white-space',
  'word-break',
  'overflow-wrap',
  'overflow',
  'overflow-x',
  'overflow-y',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'box-shadow',
  'fill',
  'stroke',
  'stroke-width',
  'object-fit',
  'transform',
  'visibility',
  'z-index',
  'top',
  'right',
  'bottom',
  'left',
];

function copyComputedStyles(from: Element, to: Element) {
  if (!(from instanceof HTMLElement) || !(to instanceof HTMLElement)) return;
  const cs = getComputedStyle(from);
  const parts: string[] = [];
  for (let i = 0; i < VISUAL_STYLE_PROPS.length; i += 1) {
    const key = VISUAL_STYLE_PROPS[i];
    const val = cs.getPropertyValue(key);
    if (val) parts.push(`${key}:${val};`);
  }
  to.style.cssText = parts.join('');
  to.style.transition = 'none';
  to.style.animation = 'none';
  if (from instanceof HTMLInputElement && to instanceof HTMLInputElement) {
    to.setAttribute('value', from.value);
    if (from.checked) to.setAttribute('checked', 'checked');
  } else if (from instanceof HTMLTextAreaElement && to instanceof HTMLTextAreaElement) {
    to.textContent = from.value;
  }

  const fromKids = from.children;
  const toKids = to.children;
  const count = Math.min(fromKids.length, toKids.length);
  for (let i = 0; i < count; i += 1) {
    copyComputedStyles(fromKids[i], toKids[i]);
  }
}

function createFallbackSnapshotCanvas(
  width: number,
  height: number,
  isDark: boolean
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const r = Math.min(24, canvas.width * 0.04, canvas.height * 0.04);
    ctx.beginPath();
    ctx.roundRect(0, 0, canvas.width, canvas.height, r);
    ctx.fillStyle = isDark ? '#1e1e22' : '#f5f5f7';
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  return canvas;
}

export async function captureWindowSnapshot(
  el: HTMLElement
): Promise<GenieWindowSnapshot> {
  const rect = el.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  const isDark =
    el.getAttribute('data-theme') === 'dark' ||
    Boolean(el.querySelector('[data-theme="dark"]'));

  try {
    const clone = el.cloneNode(true) as HTMLElement;
    copyComputedStyles(el, clone);
    clone.style.margin = '0';
    clone.style.width = `${rect.width}px`;
    clone.style.height = `${rect.height}px`;
    clone.style.transform = 'none';
    clone.style.setProperty('visibility', 'visible', 'important');
    clone.style.setProperty('opacity', '1', 'important');
    clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');

    const serialized = new XMLSerializer().serializeToString(clone);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<foreignObject width="100%" height="100%" transform="scale(${dpr})">${serialized}</foreignObject>` +
      `</svg>`;

    const url = URL.createObjectURL(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    );
    try {
      const img = new Image();
      img.decoding = 'sync';
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(
          () => reject(new Error('snapshot timeout')),
          1200
        );
        img.onload = () => {
          window.clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('snapshot failed'));
        };
        img.src = url;
      });
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('2d context unavailable');
      ctx.drawImage(img, 0, 0);
      return { canvas, width: rect.width, height: rect.height };
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return {
      canvas: createFallbackSnapshotCanvas(width, height, isDark),
      width: rect.width,
      height: rect.height,
    };
  }
}

export interface MacWindowThumbnailProps {
  snapshot: GenieWindowSnapshot | null;
  badgeIcon: React.ReactNode;
  fallbackIcon: React.ReactNode;
}

export const MacWindowThumbnail: React.FC<MacWindowThumbnailProps> = ({
  snapshot,
  badgeIcon,
  fallbackIcon,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const out = canvasRef.current;
    if (!out || !snapshot) return;
    const { canvas: src } = snapshot;
    const aspect = Math.max(0.2, snapshot.width / Math.max(1, snapshot.height));
    const maxEdge = 128;
    const w = aspect >= 1 ? maxEdge : Math.max(1, Math.round(maxEdge * aspect));
    const h = aspect >= 1 ? Math.max(1, Math.round(maxEdge / aspect)) : maxEdge;
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, w, h);
    }
  }, [snapshot]);

  if (!snapshot) {
    return <>{fallbackIcon}</>;
  }

  return (
    <div className="relative flex h-full w-full items-end justify-center overflow-visible">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="max-h-full max-w-full rounded-[4px] shadow-[0_3px_10px_rgba(0,0,0,0.36)]"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-[2px] -right-[2px] flex h-[38%] w-[38%] min-h-[16px] min-w-[16px] items-center justify-center overflow-hidden rounded-[26%] shadow-[0_1.5px_4px_rgba(0,0,0,0.4)] ring-1 ring-white/45"
      >
        {badgeIcon}
      </span>
    </div>
  );
};

const ActiveGenieCanvas: React.FC<{
  payload: GenieAnimationPayload;
  onFirstFrame?: (payload: GenieAnimationPayload) => void;
  onComplete: (payload: GenieAnimationPayload) => void;
}> = ({ payload, onFirstFrame, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onFirstFrameRef = useRef(onFirstFrame);
  onFirstFrameRef.current = onFirstFrame;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (
      !canvas ||
      !payload.snapshot ||
      payload.sourceRect.width < 4 ||
      payload.sourceRect.height < 4 ||
      payload.targetRect.width < 2 ||
      payload.targetRect.height < 2
    ) {
      onFirstFrameRef.current?.(payload);
      onCompleteRef.current(payload);
      return;
    }

    const { sourceRect, targetRect, mode, snapshot } = payload;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    const ctx2d = canvas.getContext('2d');

    if (!ctx2d) {
      onFirstFrameRef.current?.(payload);
      onCompleteRef.current(payload);
      return;
    }

    const drawFrame = (progress: number) => {
      drawGenieCanvas2D(
        ctx2d,
        snapshot.canvas,
        progress,
        sourceRect,
        targetRect,
        dpr
      );
    };

    drawFrame(mode === 'minimize' ? 0 : 1);
    onFirstFrameRef.current?.(payload);

    let rafId = 0;
    let cancelled = false;
    let lastNow: number | null = null;
    let elapsedMs = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      if (lastNow === null) {
        lastNow = now;
      } else {
        elapsedMs += Math.min(34, Math.max(0, now - lastNow));
        lastNow = now;
      }
      const t = clamp(elapsedMs / DURATION_MS, 0, 1);
      const progress = mode === 'minimize' ? t : 1 - t;
      drawFrame(progress);

      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        onCompleteRef.current(payload);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [payload]);

  return (
    <canvas
      ref={canvasRef}
      data-genie-canvas="true"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[10020] h-screen w-screen"
    />
  );
};

export const MacGenieEffect: React.FC<MacGenieEffectProps> = ({
  payload,
  onFirstFrame,
  onComplete,
}) => {
  if (!payload) return null;
  return (
    <ActiveGenieCanvas
      key={payload.id}
      payload={payload}
      onFirstFrame={onFirstFrame}
      onComplete={onComplete}
    />
  );
};
