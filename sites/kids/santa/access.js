// Consent covers online calls in ONE explicitly unlocked 30-minute session.
// Bind it to the server generation; never adopt another tab's replacement.
export class OnlineAccess {
  constructor({ fetchImpl = fetch, now = Date.now, invalidate = () => {}, notify = () => {},
    setTimer = setTimeout, clearTimer = clearTimeout, timeoutMs = 4000, lockTimeoutMs = timeoutMs, withCookieLock = task => task(), markUncertain = () => {}, isUncertain = () => false, coordination, barrierId = () => crypto.randomUUID() } = {}) {
    Object.assign(this, { fetch: fetchImpl, now, invalidate, notify, setTimer, clearTimer, timeoutMs, lockTimeoutMs, withCookieLock, markUncertain, isUncertain, barrierId });
    // Window APIs reject an OnlineAccess receiver in real browsers. Keep the
    // browser global receiver, including when a native API is injected.
    this.fetch = (...args) => Reflect.apply(fetchImpl, globalThis, args);
    this.setTimer = (...args) => Reflect.apply(setTimer, globalThis, args);
    this.clearTimer = (...args) => Reflect.apply(clearTimer, globalThis, args);
    let state = { epoch: "initial", phase: "locked" };
    this.coordination = coordination || { read: () => state, write: value => { state = value; } };
    this.authorized = this.consented = false; this.expiresAt = 0; this.generation = "";
    this.epoch = 0; this.cookies = Promise.resolve(); this.lockConfirmed = false;
  }
  pendingMutation() {
    try {
      const value = this.coordination.readPending ? this.coordination.readPending() : (this.coordination.pending || "");
      if (typeof value === "string" && value.length <= 64) return value;
    } catch { /* Unreadable coordination cannot establish certainty. */ }
    this.coordinationFailed = true; return null;
  }
  writePending(value) {
    try {
      if (this.coordination.writePending) this.coordination.writePending(value);
      else this.coordination.pending = value;
      if (this.pendingMutation() === value) return true;
    } catch { /* Reads alone do not prove the marker was persisted. */ }
    this.coordinationFailed = true; return false;
  }
  logoutIntent() {
    try { const value = this.coordination.readIntent ? this.coordination.readIntent() : (this.coordination.intent || "initial"); return typeof value === "string" && value.length > 0 && value.length <= 64 ? value : null; }
    catch { return null; }
  }
  publishLogout(value) {
    try {
      if (this.coordination.writeIntent) this.coordination.writeIntent(value);
      else this.coordination.intent = value;
      return this.logoutIntent() === value;
    } catch { return false; }
  }
  barrier() {
    try {
      const value = this.coordination.read();
      return value && typeof value.epoch === "string" && value.epoch.length > 0 && value.epoch.length <= 64 &&
        ["locked", "locking", "unlocking", "unlocked"].includes(value.phase) ? value : null;
    } catch { return null; }
  }
  writeBarrier(value) {
    try { this.coordination.write(value); const current = this.barrier(); return current?.epoch === value.epoch && current.phase === value.phase; }
    catch { return false; }
  }
  get lockConfirmed() {
    const barrier = this.barrier();
    return this._lockConfirmed && !this.coordinationFailed && this.pendingMutation() === "" && !this.isUncertain() && barrier?.phase === "locked" && barrier.epoch === this.confirmedBarrier && this.logoutIntent() === this.confirmedIntent;
  }
  set lockConfirmed(value) { this._lockConfirmed = value; this.confirmedBarrier = value ? this.barrier()?.epoch : ""; this.confirmedIntent = value ? this.logoutIntent() : ""; }
  get ready() {
    const barrier = this.barrier();
    return !this.coordinationFailed && this.pendingMutation() === "" && this.consented && this.authorized && !!this.generation && this.expiresAt > this.now() &&
      barrier?.phase === "unlocked" && barrier.epoch === this.sessionBarrier && !!this.sessionIntent && this.logoutIntent() === this.sessionIntent && !this.isUncertain();
  }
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
    if (message?.barrier && message.action !== "uncertain" && message.barrier !== this.barrier()?.epoch) return;
    if (message?.kind === "santa-session-changed" && ["unlock", "uncertain"].includes(message.action)) {
      this.lockConfirmed = false;
      if (message.action === "uncertain") this.markUncertain();
      if (!this.consented && this.unlockEpoch == null) this.invalidate("another-tab");
    }
    if (message?.kind === "santa-session-changed" && (this.consented || this.unlockEpoch !== null && this.unlockEpoch !== undefined) && (message.action === "lock" || message.generation !== this.generation)) this.reset("another-tab");
  }
  enqueueCookie(task) {
    const controller = new AbortController();
    let acquired = false, rejectWait;
    const deadline = new Promise((_, reject) => { rejectWait = reject; });
    const timer = this.setTimer(() => {
      controller.abort(); rejectWait(new Error("Browser tab coordination timed out."));
    }, this.lockTimeoutMs);
    const queued = this.cookies.catch(() => {}).then(() => {
      controller.signal.throwIfAborted();
      return this.withCookieLock(async () => {
        // Ignore a grant delivered after the acquisition deadline, including
        // lock-manager mocks/implementations that do not honor AbortSignal.
        controller.signal.throwIfAborted();
        acquired = true; this.clearTimer(timer);
        return task();
      }, controller.signal);
    });
    const next = Promise.race([queued, deadline]).finally(() => {
      this.clearTimer(timer);
      if (!acquired) controller.abort();
    });
    this.cookies = next.catch(() => {});
    return next;
  }
  async request(path, init = {}, externalSignal) {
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
    const submitted = this.barrier(), submittedIntent = this.logoutIntent();
    return this.enqueueCookie(async () => {
      if (epoch !== this.epoch || consent !== true || this.coordinationFailed || this.pendingMutation() !== "" || this.isUncertain() || !submitted || !submittedIntent || submittedIntent.startsWith("locking:") || this.logoutIntent() !== submittedIntent ||
          !["locked", "unlocked"].includes(submitted.phase) || this.barrier()?.epoch !== submitted.epoch) return false;
      const mutation = { epoch: this.barrierId(), phase: "unlocking" };
      if (!this.writeBarrier(mutation)) return false;
      try {
        // Persist and read back BEFORE any credential-bearing unlock request.
        // Never clear on an ambiguous outcome, even if warning writes fail.
        if (!this.writePending(mutation.epoch)) return false;
        const { ok, data } = await this.request("/api/santa-session", { method: "POST", headers: { "Content-Type": "application/json", "X-Santa-Request": "1" }, body: JSON.stringify({ code, consent: true }) });
        if (this.pendingMutation() !== mutation.epoch || !this.writePending("")) return false;
        if (epoch !== this.epoch || this.barrier()?.epoch !== mutation.epoch || this.logoutIntent() !== submittedIntent) return false;
        if (!ok || data.authorized !== true || typeof data.generation !== "string" || !data.generation || !Number.isFinite(data.expiresAt) || data.expiresAt <= this.now()) return false;
        if (!this.writeBarrier({ ...mutation, phase: "unlocked" })) return false;
        this.sessionBarrier = mutation.epoch; this.sessionIntent = submittedIntent;
        this.authorized = this.consented = true;
        this.generation = data.generation; this.expiresAt = data.expiresAt; this.lockConfirmed = false;
        this.expiryTimer = this.setTimer(() => { if (epoch === this.epoch) this.reset("expired"); }, this.expiresAt - this.now());
        this.announce({ kind: "santa-session-changed", action: "unlock", generation: this.generation, barrier: mutation.epoch });
        return true;
      } catch { if (epoch === this.epoch) this.lockConfirmed = false; return false; }
      finally {
        // A rejected code must not strand the shared barrier in "unlocking".
        // Never overwrite a newer logout/other-tab mutation.
        if (this.barrier()?.epoch === mutation.epoch && this.barrier()?.phase === "unlocking") this.writeBarrier({ ...mutation, phase: "locked" });
        if (this.unlockEpoch === epoch) this.unlockEpoch = null;
      }
    });
  }
  lock() {
    this.reset("locked"); this.lockConfirmed = false;
    // Publish logout intent synchronously BEFORE waiting for the Web Lock.
    // Queued pre-logout unlocks must recheck this shared barrier inside the lock.
    const mutation = { epoch: this.barrierId(), phase: "locking" };
    // Only logout writes this separate tombstone. Unlock cannot overwrite a
    // newer logout intent even if separate tabs interleave storage operations.
    const intent = "locking:" + mutation.epoch;
    // Attempt BOTH independently: either surviving write must block unlocks.
    const intentWritten = this.publishLogout(intent);
    const barrierWritten = this.writeBarrier(mutation);
    const coordinated = intentWritten && barrierWritten;
    if (!coordinated) {
      this.coordinationFailed = true;
      this.markUncertain();
    }
    this.announce({ kind: "santa-session-changed", action: "lock", barrier: mutation.epoch });
    // Status requests never enter this queue and are aborted synchronously.
    // Cookie writes remain serialized and each has a hard deadline.
    return this.enqueueCookie(async () => {
      try {
        const { ok } = await this.request("/api/santa-lock", { method: "DELETE", headers: { "X-Santa-Request": "1" } });
        // Reconcile while holding the origin-wide cookie mutation lock.
        const status = ok && await this.request("/api/santa-status", {});
        const confirmed = !!(status && status.ok && status.data.authorized === false && !this.coordinationFailed && this.pendingMutation() === "" && !this.isUncertain() && coordinated && this.logoutIntent() === intent && this.barrier()?.epoch === mutation.epoch &&
          this.writeBarrier({ ...mutation, phase: "locked" }) && this.publishLogout("locked:" + mutation.epoch));
        this.lockConfirmed = confirmed;
        return confirmed;
      } catch { this.lockConfirmed = false; return false; }
    }).catch(async () => {
      // No grant: still attempt cookie deletion, but never claim coordinated
      // logout. Both this request and its body retain their own deadline.
      this.lockConfirmed = false;
      try { await this.request("/api/santa-lock", { method: "DELETE", headers: { "X-Santa-Request": "1" } }); } catch { /* Remains unconfirmed. */ }
      return false;
    });
  }
}
