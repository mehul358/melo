// A dial attempt owns its authorization, ring timer, call and callbacks.
export class CallLifecycle {
  constructor({ setTimer = setTimeout, clearTimer = clearTimeout, allowed = () => true } = {}) {
    this.setTimer = (...args) => Reflect.apply(setTimer, globalThis, args);
    this.clearTimer = (...args) => Reflect.apply(clearTimer, globalThis, args);
    this.allowed = allowed;
    this.generation = 0; this.pending = null; this.current = null;
  }
  valid(attempt) {
    return !!attempt && attempt.generation === this.generation && !attempt.controller.signal.aborted &&
      (this.pending === attempt || this.current === attempt) && this.allowed(attempt);
  }
  async dial({ mode, authorize, pending = () => {}, ringing = () => {}, start, denied = () => {} }) {
    if (this.pending || this.current) return false;
    // Claim before invoking an async authorization check.
    const attempt = { mode, generation: ++this.generation, controller: new AbortController() };
    this.pending = attempt;
    pending(attempt);
    let authorized = false;
    try { authorized = await authorize(attempt); } catch { /* Fail closed. */ }
    if (!this.valid(attempt)) return false;
    if (!authorized) { this.cancel(); denied(); return false; }
    ringing(attempt);
    if (!this.valid(attempt)) return false;
    attempt.timer = this.setTimer(() => {
      if (!this.valid(attempt) || this.pending !== attempt) return;
      this.pending = null; this.current = attempt;
      start(attempt);
    }, 2350);
    return true;
  }
  cancel() {
    ++this.generation;
    for (const attempt of [this.pending, this.current]) if (attempt) {
      this.clearTimer(attempt.timer);
      attempt.controller.abort();
    }
    this.pending = this.current = null;
  }
}
