import { inputSafety } from "./conversation.js";

// Distress/privacy handling precedes authorization and remains available offline.
export async function processTurn({ text, dialogue, model, signal, authorize = async () => true }) {
  signal.throwIfAborted();
  const safety = inputSafety(text);
  if (safety) {
    model.cancel();
    dialogue.reset(); dialogue.source = "safety"; dialogue.terminal = safety.terminal;
    return { reply: safety.reply, terminal: safety.terminal, safety: true };
  }
  const mode = model.mode, revision = model.revision;
  if (mode === "remote" && !await authorize(signal)) throw new Error("Ask a grown-up to consent and unlock online calls.");
  signal.throwIfAborted();
  if (mode !== model.mode || revision !== model.revision) throw new Error("Call mode changed. Start a new call.");
  const reply = await dialogue.reply(text.trim().slice(0, 160), model, signal);
  return { reply, terminal: dialogue.terminal, safety: dialogue.source === "safety" };
}
