// Simulates iPad Safari audio activation rules (T189 SLEEP).
// AudioContext stays suspended and passes no sound unless constructed or resumed during a trusted
// click, pointerup (touch), touchend, mousedown, or keydown. Touch pointerdown does NOT unlock it.
import type { Page } from '@playwright/test';

const GATE_SCRIPT = `(() => {
  const OrigCtx = window.AudioContext || window.webkitAudioContext;
  if (!OrigCtx || window.__qaAudioGate) return;
  const origResume = OrigCtx.prototype.resume;
  const origSuspend = OrigCtx.prototype.suspend;
  const origCreateMSS = OrigCtx.prototype.createMediaStreamSource;
  const stateDesc = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state');

  let active = false;
  let timer = null;
  const activate = (ev) => {
    if (!ev.isTrusted) return;
    if (ev.type === 'pointerup' && ev.pointerType !== 'touch') return;
    active = true;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => { active = false; timer = null; }, 0);
  };
  for (const name of ['click', 'pointerup', 'touchend', 'mousedown', 'keydown']) {
    window.addEventListener(name, activate, { capture: true, passive: true });
  }

  const metas = new WeakMap();
  const records = [];

  const registerCtx = (ctx) => {
    const meta = { unlocked: active, gates: [], createdInGesture: active };
    metas.set(ctx, meta);
    const rec = { get unlocked() { return meta.unlocked; }, createdInGesture: meta.createdInGesture, get state() { return ctx.state; } };
    records.push(rec);
    if (!meta.unlocked) {
      void origSuspend.call(ctx).catch(() => undefined);
    }
  };

  const GatedAudioContext = function (...args) {
    const ctx = new OrigCtx(...args);
    registerCtx(ctx);
    return ctx;
  };
  GatedAudioContext.prototype = OrigCtx.prototype;
  Object.setPrototypeOf(GatedAudioContext, OrigCtx);

  Object.defineProperty(OrigCtx.prototype, 'state', {
    configurable: true,
    get() {
      const meta = metas.get(this);
      if (meta && !meta.unlocked) return 'suspended';
      return stateDesc ? stateDesc.get.call(this) : 'running';
    },
  });

  OrigCtx.prototype.resume = function () {
    const meta = metas.get(this);
    if (meta && !meta.unlocked) {
      if (!active) return Promise.resolve();
      meta.unlocked = true;
      meta.gates.forEach((g) => { g.gain.value = 1; });
    }
    return origResume.call(this);
  };

  OrigCtx.prototype.createMediaStreamSource = function (stream) {
    const meta = metas.get(this);
    const real = origCreateMSS.call(this, stream);
    if (!meta) return real;
    const gate = this.createGain();
    gate.gain.value = meta.unlocked ? 1 : 0;
    real.connect(gate);
    meta.gates.push(gate);
    const origDisconnect = real.disconnect.bind(real);
    return new Proxy(real, {
      get(target, prop) {
        if (prop === 'connect') return (...args) => gate.connect(...args);
        if (prop === 'disconnect') return () => { origDisconnect(); gate.disconnect(); };
        const v = Reflect.get(target, prop);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
  };

  window.AudioContext = GatedAudioContext;
  if ('webkitAudioContext' in window) window.webkitAudioContext = GatedAudioContext;
  window.__qaAudioGate = {
    contexts: () => records.map((r) => ({ unlocked: r.unlocked, createdInGesture: r.createdInGesture, state: r.state })),
    isActive: () => active,
  };
})();`;

export const installSafariAudioGate = async (page: Page): Promise<void> => {
  await page.addInitScript(GATE_SCRIPT);
};
