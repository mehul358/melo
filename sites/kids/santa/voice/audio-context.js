// A browser without an audio output can leave resume() pending forever.
// Let callers release the mic or switch to device speech in that case.
export async function startAudio(context) {
  if (context.state === "running") return;
  let timer;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Audio did not start")), 2500);
  });
  try {
    await Promise.race([context.resume(), deadline]);
  } finally {
    clearTimeout(timer);
  }
}
