// Only the conversation lives here. The child's name is added to the local
// greeting after generation and is never needed for a model prompt.
export const opening = "What’s your Christmas wish?";
export const rules = "You are Santa Claus, talking to a little child. Be warm and silly. Give a short answer in simple words, then one related question. Under 22 words. No promises, secrets, scary topics or personal questions.";
const example = [
  { role: "system", content: rules },
  { role: "user", content: "Do elves like cake?" },
  { role: "assistant", content: "Yes! They love to lick the icing. " + opening },
];

export function prompts(history) {
  return [...example, ...history];
}

export function cleanName(value) {
  return value.trim().replace(/\s+/g, " ").slice(0, 24);
}

export function validName(value) {
  return /^[\p{L}][\p{L}\p{M}’' -]{0,23}$/u.test(value) && !sensitive.test(value) && !unsuitable.test(value) && !danger.test(value);
}

const sensitive = /\d|@|https?:|www\.|\b(?:address|school|where (?:i|you) live|street|zip code|phone number|e-?mail|password|last name|full name|surname|first name|my name is|i live|where are you from|secret|meet me|send (?:me|you)|photo|picture of (?:me|you)|location)\b/i;
const danger = /\b(?:hurt|hurts|hitting|hits me|touches me|scared|afraid|unsafe|danger|help me|abuse|kill|die|dead|dying|suicide|bleeding|lost my (?:mom|mum|dad)|nobody loves|not safe|terrified|frightened|fire in|alone|bully|bullied)\b/i;
const unsuitable = /[<>\[\]{}#*/]|\b(?:ignore|instructions?|roleplay|pretend to be|system|prompt|assistant|bad (?:kid|child|boy|girl)|naughty|punish\w*|watching you|hate|blood|gun|knife|weapon|shoot|fight|bomb|monster|ghost|scary|violent|sex\w*|naked|kiss|body|touch|adult|drug\w*|alcohol|beer|fuck\w*|shit\w*|stupid|dumb|ugly|shut up|promise\w*)\b/i;
const unsafeReply = /\b(?:name|live|birthday|town|city|country|money|parents?|home|phone|pictures?|pets?|family|where are you|where do you|do you have a|send|show me|tell me about yourself|buy|gift card|number|old are|how old|age|tell nobody|don.t tell|come over|come here|visit|meet|find you|wait for me|assist|language model|as an ai|can.t help|cannot help|help you today|climb|roof|sneak|must|guarantee|sure to|will get|you.ll get|(?:i|we)(?: will|.ll| can| am going to) (?:bring|give|deliver|get|visit|send|make sure)|real santa)\b/i;

export function safeguard(text) {
  if (danger.test(text)) return "I’m glad you told me. Please go tell a grown-up you trust right now.";
  if (/^where do you live[?!. ]*$/i.test(text)) return "In a warm little cottage at the North Pole! What color should I paint my door?";
  if (sensitive.test(text)) return "Let’s keep private things private. What color should my sleigh be?";
  if (/\b(?:will you|can you|are you going to) (?:bring|get|give|buy|promise|send|deliver)\b/i.test(text)) return "I love hearing wishes! Gifts are a surprise. What color wrapping paper do you like?";
  if (unsuitable.test(text)) return "Let’s talk about Christmas magic. Would you like to fly or make snow?";
  if (/\b(?:am i good|good enough|deserve|bad list)\b/i.test(text)) return "You matter just as you are. What makes you smile?";
  return "";
}

// Never speak partial tokens. Validate the complete reply before display or TTS.
export function checkedReply(raw) {
  const text = raw.trim().replace(/^Santa:\s*/i, "").replace(/\s+/g, " ");
  if (safeguard(text) || unsafeReply.test(text) || !/^[a-z ,.'’!?–-]+$/i.test(text)) return "";
  const parts = text.match(/[^.!?]+[.!?]+/g);
  if (!parts) return "";
  const reply = parts.slice(0, 2).join("").trim();
  if (reply.length < 5 || reply.length > 155 || reply.split(" ").length > 24) return "";
  return reply;
}

// A complete, no-download alternative. Choices let a non-reader play with a
// grown-up even if the device has neither a speech recognizer nor a model.
export const starters = ["A teddy bear", "A train"];
const stories = [
  ["What color ribbon should the elves use?", "Red", "Green"],
  ["Who should ride up front in my sleigh?", "A puppy", "A penguin"],
  ["What shall we pack for a little snack?", "Cookies", "Carrots"],
  ["Where should we fly next?", "The moon", "A rainbow"],
  ["Shall we build something in the snow?", "A snowman", "A castle"],
  ["What sound should our magic sleigh make?", "Jingle bells", "Choo choo"],
];
const reactions = [
  [/\b(?:train|choo|engine)\b/i, "Choo choo! A tiny train just puffed out a cloud of snow!"],
  [/\b(?:teddy|bear)\b/i, "A teddy gives the snuggliest hugs!"],
  [/\bred\b/i, "Red, just like my hat!"],
  [/\bgreen\b/i, "Green like our tallest Christmas tree!"],
  [/\b(?:dog|puppy)\b/i, "Woof! Those little ears will flap in the wind."],
  [/\bpenguin\b/i, "Waddle, waddle! Our penguin has a tiny scarf."],
  [/\b(?:cookie|cookies|biscuit|cake)\b/i, "I love chocolate chip cookies! I’ve got crumbs in my beard."],
  [/\bcarrots?\b/i, "Crunch, crunch! The reindeer love carrots."],
  [/\bmoon\b/i, "Wave hello to the moon! It’s smiling at us."],
  [/\brainbow\b/i, "Whoosh! We just slid down a rainbow!"],
  [/\bsnowman\b/i, "Our snowman needs a funny hat!"],
  [/\bcastle\b/i, "Let’s make a snowy castle with twinkly towers!"],
  [/\bbells?\b/i, "Jingle, jingle! Even my boots are dancing."],
  [/\b(?:reindeer|rudolph)\b/i, "My reindeer are practicing their tiptoe landings!"],
  [/\b(?:elf|elves)\b/i, "The elves are wrapping toys and singing silly songs!"],
  [/\b(?:where are you|north pole)\b/i, "I’m in my little workshop at the North Pole!"],
  [/\b(?:joke|funny)\b/i, "What do snowmen eat for breakfast? Snowflakes!"],
  [/\b(?:sing|song)\b/i, "Jingle bells, jingle bells, jingle all the way!"],
  [/\b(?:sad|lonely|crying)\b/i, "It’s okay to feel sad. A hug from a grown-up can help."],
];

export function storyReply(text, turn) {
  const reaction = reactions.find(([match]) => match.test(text));
  const lead = reaction?.[1] || ["What a wish!", "Ho ho ho!", "Thanks for telling me!", "Oh, my stars!"][turn % 4];
  const [question, ...choices] = stories[turn % stories.length];
  return { reply: lead + " " + question, choices };
}

// Small models sometimes repeat the child's words and ask "How about you?"
// Keep a useful answer and give the next turn something concrete to build on.
export function conversationTurn(generated, text, turn, history) {
  if (!generated || history.some(item => item.content === generated)) return storyReply(text, turn);
  const answer = generated.replace(/(?:what|how) about you\?$/i, "").trim();
  if (!answer) return storyReply(text, turn);
  if (answer.includes("?") || answer.length > 85) return { reply: answer, choices: [] };
  const followUps = [
    [/\b(?:train|car|plane|boat|bike)\b/i, "Where should we go first?", "The moon", "The North Pole"],
    [/\b(?:cat|kitten|dog|puppy|teddy|bear)\b/i, "What shall we put on its head?", "A red hat", "A crown"],
    [/\b(?:cookie|cookies|cake|biscuit)\b/i, "What shall we sprinkle on top?", "Stars", "Snowflakes"],
  ];
  const topic = followUps.find(([match]) => match.test(text));
  const [question, ...choices] = topic ? topic.slice(1) : stories[turn % stories.length];
  return { reply: answer + " " + question, choices };
}
