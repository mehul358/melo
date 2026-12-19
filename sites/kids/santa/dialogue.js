import { inputSafety } from "./conversation.js";

export class Dialogue {
  history = [];
  mode = null;
  revision = null;

  reset() { this.history = []; this.source = ""; this.terminal = false; }
  async reply(text, model, signal) {
    const mode = model.mode, revision = model.revision;
    if (this.mode !== mode || this.revision !== revision) this.reset();
    this.mode = mode; this.revision = revision;
    const safety = inputSafety(text);
    if (safety) {
      this.reset(); // Do not retain a sensitive turn or resend earlier context.
      this.source = "safety"; this.terminal = safety.terminal;
      return safety.reply;
    }
    const history = [...this.history, { role: "user", content: text }];
    const reply = await model.respond(history, signal);
    signal.throwIfAborted();
    if (model.mode !== mode || model.revision !== revision) { this.reset(); throw new Error("The call mode changed. Please start a new call."); }
    if (!reply) throw new Error(model.error || "Santa couldn’t answer. Please try again.");
    this.history = [...history, { role: "assistant", content: reply }];
    if (this.history.length > 20) this.history = [...this.history.slice(0, 2), ...this.history.slice(-16)];
    this.source = mode === "remote" ? "remote" : "ai";
    model.prepare(this.history, signal);
    return reply;
  }
}
