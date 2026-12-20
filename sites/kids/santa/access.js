// Consent covers online calls in ONE explicitly unlocked 30-minute session.
// Bind it to the server generation; never adopt another tab's replacement.
export class OnlineAccess {
  constructor({ fetchImpl = fetch, now = Date.now, invalidate = () => {}, notify = () => {},
    setTimer = setTimeout, clearTimer = clearTimeout, timeoutMs = 4000, withCookieLock = task => task(), markUncertain = () => {}, isUncertain = () => false } = {}) {
    Object.assign(this, { fetch: fetchImpl, now, invalidate, notify, setTimer, clearTimer, timeoutMs, withCookieLock, markUncertain, isUncertain });
    this.authorized = this.consented = false; this.expiresAt = 0; this.generation = "";
    this.epoch = 0; this.cookies = Promise.resolve(); this.lockConfirmed = true;
  }
  get ready() { return this.consented && this.authorized && !!this.generation && this.expiresAt > this.now(); }
  reset(reason = "locked") {
    ++this.epoch;
    this.status?.abort(); this.status = null; this.unlockEpoch = null;
    this.clearTimer(this.expiryTimer);
    this.authorized = this.consented = false; this.expiresAt = 0; this.generation = "";
    this.invalidate(reason);
    return this.epoch;
  }
  announce(message) { try { this.notify(message); } catch { /* Status generation checks remain authoritative. */ } }
  receive(message) {
    if (message?.kind === "santa-session-changed" && ["unlock", "uncertain"].includes(message.action)) {
      this.lockConfirmed = false;
      if (message.action === "uncertain") this.markUncertain();
      if (!this.consented && this.unlockEpoch == null) this.invalidate("another-tab");
    }
    if (message?.kind === "santa-session-changed" && (this.consented || this.unlockEpoch !== null && this.unlockEpoch !== undefined) && (message.action === "lock" || message.generation !== this.generation)) this.reset("another-tab");
  }
  enqueueCookie(task) {
    const next = this.cookies.catch(() => {}).then(() => this.withCookieLock(task));
    this.cookies = next.catch(() => {});
    return next;
  }
  async request(path, init, externalSignal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (externalSignal?.aborted) controller.abort();
    externalSignal?.addEventListener("abort", abort, { once: true });
    let rejectAbort;
    const cancelled = new Promise((_, reject) => { rejectAbort = () => reject(new Error("Session request cancelled or timed out.")); });
    controller.signal.addEventListener("abort", rejectAbort, { once: true });
    const timer = this.setTimer(abort, this.timeoutMs);
    try {
      controller.signal.throwIfAborted();
      const work = (async () => {
        const response = await this.fetch(path, { credentials: "same-origin", cache: "no-store", redirect: "error", ...init, signal: controller.signal });
        return { ok: response.ok, data: await response.json() };
      })();
      return await Promise.race([work, cancelled]);
    } catch (error) {
      if (init.method === "POST" || init.method === "DELETE") {
        // An abort/deadline cannot prove whether the browser accepted Set-Cookie.
        // Persist a conservative origin-wide warning; never claim logout success.
        this.markUncertain(); this.lockConfirmed = false;
        this.announce({ kind: "santa-session-changed", action: "uncertain" });
      }
      throw error;
    } finally {
      this.clearTimer(timer);
      externalSignal?.removeEventListener("abort", abort);
      controller.signal.removeEventListener("abort", rejectAbort);
    }
  }
  async check({ signal } = {}) {
    if (!this.ready) { this.reset("expired"); return false; }
    this.status?.abort();
    const controller = new AbortController(); this.status = controller;
    const abort = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const epoch = this.epoch, generation = this.generation;
    try {
      const { ok, data } = await this.request("/api/santa-status", {}, controller.signal);
      if (epoch !== this.epoch || this.status !== controller) return false;
      if (!ok || data.authorized !== true || data.generation !== generation || data.expiresAt !== this.expiresAt) { this.reset("session-changed"); return false; }
      return this.ready;
    } catch {
      if (epoch === this.epoch && this.status === controller && !signal?.aborted) this.reset("status-unavailable");
      return false;
    } finally {
      signal?.removeEventListener("abort", abort);
      if (this.status === controller) this.status = null;
    }
  }
  unlock(code, consent) {
    const epoch = this.reset("unlock");
    this.unlockEpoch = epoch;
    return this.enqueueCookie(async () => {
      if (epoch !== this.epoch || consent !== true || this.isUncertain()) return false;
      try {
        const { ok, data } = await this.request("/api/santa-session", { method: "POST", headers: { "Content-Type": "application/json", "X-Santa-Request": "1" }, body: JSON.stringify({ code, consent: true }) });
        if (epoch !== this.epoch) return false;
        if (!ok || data.authorized !== true || typeof data.generation !== "string" || !data.generation || !Number.isFinite(data.expiresAt) || data.expiresAt <= this.now()) return false;
        this.authorized = this.consented = true;
        this.generation = data.generation; this.expiresAt = data.expiresAt; this.lockConfirmed = true;
        this.expiryTimer = this.setTimer(() => { if (epoch === this.epoch) this.reset("expired"); }, this.expiresAt - this.now());
        this.announce({ kind: "santa-session-changed", action: "unlock", generation: this.generation });
        return true;
      } catch { if (epoch === this.epoch) this.lockConfirmed = false; return false; }
      finally { if (this.unlockEpoch === epoch) this.unlockEpoch = null; }
    });
  }
  lock() {
    this.reset("locked"); this.lockConfirmed = false;
    this.announce({ kind: "santa-session-changed", action: "lock" });
    // Status requests never enter this queue and are aborted synchronously.
    // Cookie writes remain serialized and each has a hard deadline.
    return this.enqueueCookie(async () => {
      try {
        const { ok } = await this.request("/api/santa-lock", { method: "DELETE", headers: { "X-Santa-Request": "1" } });
        // Reconcile while holding the origin-wide cookie mutation lock.
        const status = ok && await this.request("/api/santa-status", {});
        const confirmed = !!(status && status.ok && status.data.authorized === false && !this.isUncertain());
        this.lockConfirmed = confirmed;
        return confirmed;
      } catch { this.lockConfirmed = false; return false; }
    });
  }
}
