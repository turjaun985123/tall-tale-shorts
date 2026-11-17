// dom-stub.ts — minimal `document` for running world builders under bun (no captures).
// world.ts canvasTex() paints textures at build time; a Proxy context absorbs every
// 2D call (gradients/measureText get shaped stubs). Imported FIRST by world2.test.ts
// so the global exists before any builder runs. Textures built on this stub are
// never rendered — the tests assert geometry, colour and determinism, not pixels.
class StubGradient { addColorStop(): void { /* no-op */ } }
class StubCtx {
  canvas: unknown;
  fillStyle: unknown = '#000'; strokeStyle: unknown = '#000'; lineWidth = 1; globalAlpha = 1;
  filter = ''; font = ''; textAlign = ''; textBaseline = ''; lineCap = ''; lineJoin = '';
  constructor(canvas: unknown) { this.canvas = canvas; }
  createLinearGradient(): StubGradient { return new StubGradient(); }
  createRadialGradient(): StubGradient { return new StubGradient(); }
  measureText(): { width: number } { return { width: 42 }; }
  getImageData(): { data: Uint8ClampedArray } { return { data: new Uint8ClampedArray(4) }; }
}
// every other 2D method is a no-op function
const ctxHandler: ProxyHandler<StubCtx> = {
  get(t, k) {
    if (k in t) return (t as unknown as Record<string | symbol, unknown>)[k as string];
    return (): void => { /* no-op draw call */ };
  },
  set(t, k, v) { (t as unknown as Record<string | symbol, unknown>)[k as string] = v; return true; },
};
class StubCanvas {
  width = 0; height = 0; style: Record<string, string> = {};
  private _ctx: CanvasRenderingContext2D;
  constructor() { this._ctx = new Proxy(new StubCtx(this), ctxHandler) as unknown as CanvasRenderingContext2D; }
  getContext(): CanvasRenderingContext2D { return this._ctx; }
}
(globalThis as unknown as { document: unknown }).document = {
  createElement: (tag: string) => (tag === 'canvas' ? new StubCanvas() : {}),
};
