import { opening, safeguard, giftReply } from "./conversation.js";

// Only these common play words may be copied into sentence starters or
// spoken directly. Leave unfamiliar ideas to the model, never quote a raw
// transcript in a fallback or put it in the system instructions.
const subjects = {
  ride: /\b(?:train|fire truck|dump truck|monster truck|truck|rocket ship|rocket|airplane|plane|race car|car|bike|bicycle|boat|bus|scooter|helicopter|spaceship|tractor|sleigh)\b/,
  friend: /\b(?:teddy bear|teddy|bear|dinosaur|dragon|unicorn|kitten|cat|dog|puppy|bunny|rabbit|lion|pony|horse|penguin|robot|barbie|doll|princess|fairy|elephant|monkey|puppet|panda|mermaid|snowman|butterfly)\b/,
  toy: /\b(?:telescope|toy|ball|puzzle|guitar|piano|castle|dollhouse|book|game|drum|kite|wand|crown|rainbow|tree|star|snowflake|present)\b/,
  play: /\b(?:blocks|lego|legos|toys|cars|trains|dolls|dinosaurs|presents|books|skates|bells)\b/,
  snack: /\b(?:cookies?|biscuits?|cake|carrots?|candy canes?|cocoa|milk|ice cream|chocolate|gingerbread|apples?|pizza)\b/,
  reindeer: /\b(?:reindeer|rudolph)\b/,
  elves: /\b(?:elves|elf)\b/,
};
const colors = /\b(?:purple|pink|green|orange|golden|gold|silver|white|black|yellow|red|blue|brown|violet|teal|turquoise)\b/;
const places = /\b(?:moon|stars|north pole|sky|beach|park|zoo|forest|mountains|clouds|space|mars|rainbow|castle)\b/;
const question = /^(?:how|what|why|do|does|did|are|is|where|when|who|can|have|will|would|could|tell me)\b/;
const label = item => [item.color, item.noun].filter(Boolean).join(" ");
const normalized = text => text.toLowerCase().replace(/’/g, "'").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();

function isWish(text, last) {
  if (last !== opening && /\b(?:to (?:go|ride|fly|travel|come)|ride with|come with)\b/.test(text)) return false;
  if (/^can i (?:have|get)\b/.test(text)) return true;
  if (question.test(text)) return false;
  return last === opening || /\b(?:i want|i wish for|i would (?:love|like)|i'd (?:love|like)|for christmas|instead|i meant|i said)\b/.test(text);
}

function subject(text) {
  text = text.replace(/\btoy (?=\w)/g, "");
  let first;
  for (const [kind, pattern] of Object.entries(subjects)) {
    const match = pattern.exec(text);
    if (match && (!first || match.index < first.index)) first = { kind, noun: match[0], index: match.index };
  }
  return first;
}

function recall(text, memory) {
  const { wish, focus, destination, rider } = memory;
  if (/\b(?:what (?:did i|do i|i) (?:wish|want|ask|say i want)|what (?:was|is) my (?:christmas )?wish|remember (?:my wish|what i))\b/.test(text)) {
    if (wish) return "You wished for " + withArticle(wish) + "!";
  }
  if (/\b(?:what colou?r|its colou?r)\b/.test(text) && /\b(?:was|did i|my|it|its|you remember|i said)\b/.test(text)) {
    const item = wish && (text.includes(wish.noun) || !focus?.color) ? wish : focus;
    if (item?.color) return "You picked " + item.color + " for your " + item.noun + "!";
  }
  if (destination && /\bwhere (?:did|are|were|should) we\b/.test(text)) return "We were heading to " + destination + "!";
  if (rider && /\bwho (?:came|was|rode|is riding)\b/.test(text)) return "Your " + rider + " came along for the ride!";
}

function withArticle(item) {
  if (["play", "snack", "elves", "reindeer"].includes(item.kind)) return label(item);
  return (/^[aeiou]/.test(label(item)) ? "an " : "a ") + label(item);
}

function topicPlan(item, text) {
  const name = label(item);
  const prefix = "Your " + name;
  switch (item.kind) {
    case "ride":
      return {
        prefix: prefix + " zooms",
        line: item.noun === "train" ? "Choo choo! Your " + name + " puffs out clouds of snow!" : prefix + " leaves a trail of stars!",
        questions: ["Where should we go first?", "Who should ride with us?", "What sound does your " + item.noun + " make?"],
      };
    case "friend":
      return {
        prefix: prefix + " loves to",
        line: /^teddy|bear/.test(name) ? "A teddy gives the snuggliest hugs!" : prefix + " is trying on my big boots!",
        questions: [!item.color && "What color is your " + item.noun + "?", "What shall we put on its head?", "What can your " + item.noun + " do?"],
      };
    case "play":
      return {
        prefix: prefix + " can", line: "The elves have a whole box of " + name + "!",
        questions: ["How should we play with them?", "Can we make up a game together?"],
      };
    case "snack":
      return {
        prefix: /\b(?:favorite|favourite)\b/.test(text) ? "My favorite" : "The elves love " + name,
        complete: true,
        line: /cookie|biscuit/.test(name) ? "I love chocolate chip cookies! I’ve got crumbs in my beard." : "The elves love " + name + " after a sleigh ride!",
        questions: ["What shall we sprinkle on top?", "Who could we share it with?"],
      };
    case "elves":
      if (/\bhow many\b/.test(text)) return {
        prefix: "There are so many elves", line: "I lose count when they start dancing!", questions: [],
      };
      if (/\b(?:sleep|bed)\b/.test(text)) return {
        prefix: "My elves sleep in", line: "My elves sleep in tiny beds with candy cane stripes!",
        questions: ["What do you think they dream about?"],
      };
      return {
        prefix: /\b(?:make|build|work|do)\b/.test(text) ? "My elves" : "",
        line: "The elves are wrapping toys and singing silly songs!",
        questions: ["What should the elves make next?", "What song should they sing?"],
      };
    case "reindeer":
      if (/\b(?:eat|food|snack|hungry)\b/.test(text)) return {
        prefix: "My reindeer love to eat", line: "Crunch, crunch! The reindeer love carrots.",
        questions: ["What snack would you give them?"],
      };
      if (/\b(?:fly|flying)\b/.test(text)) return {
        prefix: "My reindeer fly with a sprinkle of", line: "Magic snowflakes give their hooves a little lift!",
        questions: ["Where should we fly next?"],
      };
      return {
        prefix: "", line: "My reindeer are practicing their tiptoe landings!",
        questions: ["What sound do you think their hooves make?", "Would you like to ride in the sleigh?"],
      };
    default:
      return {
        prefix: prefix + " can", line: prefix + " sparkles in the snow!",
        questions: [!item.color && "What color should it be?", "What would you do with your " + item.noun + " first?"],
      };
  }
}

// Resolve brief replies such as "green", "the moon" and "my cat" against
// the question Santa actually asked. The wish survives topic changes.
function planTurn(text, memory) {
  const { last, focus, wish } = memory;
  const remembered = recall(text, memory);
  if (remembered) return { direct: remembered };
  const ask = normalized(last.split(/[.!]/).at(-1));
  const color = text.match(colors)?.[0];
  const item = subject(text);
  const newWish = isWish(text, last);
  const object = ask.match(/\b(?:hat|ribbon|wrapping paper|paper|door|sleigh)\b/)?.[0];
  if (color && !item && object && /colou?r/.test(ask)) {
    const prefix = "That " + color + " " + object;
    return { prefix, line: prefix + " will look lovely!", questions: ["Shall we add some stars?"] };
  }
  const place = text.match(places)?.[0];
  if (place && !newWish && !question.test(text) && (/^where/.test(ask) || /\b(?:go|fly|ride|to|on)\b/.test(text))) {
    const destination = { space: "space", mars: "Mars", "north pole": "the North Pole" }[place] || "the " + place;
    memory.destination = destination;
    const vehicle = focus?.kind === "ride" ? label(focus) : "sleigh";
    return {
      prefix: "Our " + vehicle + " zooms to " + destination,
      complete: true,
      line: "Off to " + destination + " in our " + vehicle + "!",
      questions: ["Who should ride with us?", "What can you see from up there?"],
    };
  }
  if (item && !newWish && !question.test(text) && (/^who.*ride/.test(ask) || /\b(?:ride with|come with|bring my)\b/.test(text))) {
    memory.rider = item.noun;
    const vehicle = focus?.kind === "ride" ? focus.noun : "sleigh";
    return {
      prefix: "Your " + item.noun + " can ride",
      line: "Your " + item.noun + " gets a cozy seat in the " + vehicle + "!",
      questions: ["What shall we pack for a little snack?", "What should we sing on the way?"],
    };
  }
  if (newWish && (item || !color)) {
    memory.wish = undefined;
    memory.rider = memory.destination = undefined;
    memory.focus = undefined;
  }
  if (item) {
    item.color = color || (item.noun === focus?.noun ? focus.color : "");
    memory.focus = item;
    if (newWish || (wish && item.noun === wish.noun && !question.test(text))) memory.wish = item;
  }
  if (/\bhow old are you\b/.test(text)) return {
    prefix: "I'm as old as", line: "I’m as old as the first Christmas snowflake!", questions: [],
  };
  if (/\b(?:joke|funny story)\b/.test(text)) return {
    line: "What do snowmen eat for breakfast? Snowflakes!", questions: [],
  };
  if (/\b(?:sad|lonely|crying)\b/.test(text)) return { direct: "It’s okay to feel sad. A hug from a grown-up can help." };
  if (/\b(?:where are you|north pole)\b/.test(text)) return {
    prefix: "I'm at the North Pole", line: "I’m in my little workshop at the North Pole!",
    questions: ["What do you think the elves are making?"],
  };
  if (color && !item && focus && !question.test(text)) {
    focus.color = color;
    return {
      prefix: "Your " + label(focus) + " looks",
      line: "I can picture your " + label(focus) + " now!",
      questions: topicPlan(focus, text).questions,
    };
  }
  if (memory.focus && (item || color || /\b(?:it|they|them|that|he|she|its)\b/.test(text))) {
    const plan = topicPlan(memory.focus, text);
    // Don't force a sentence about what a toy can do when the child
    // actually asked a question about it.
    if (question.test(text) && !newWish && !["elves", "reindeer", "snack"].includes(memory.focus.kind)) plan.prefix = "";
    return plan;
  }
  if (/^(?:yes|yeah|yep|no|nope)\b/.test(text)) {
    const yes = /^y/.test(text);
    return {
      prefix: "", line: yes ? "Let’s try it together!" : "That’s okay, little friend.",
      questions: [yes ? "How should we start?" : "What would you like to do instead?"],
    };
  }
  if (focus && !question.test(text) && !newWish) {
    return { line: "Let’s imagine that with your " + label(focus) + "!", questions: ["What happens next?"] };
  }
  return question.test(text)
    ? { line: "Now you’ve got me wondering too!", questions: ["What do you think?"] }
    : { line: "I’m picturing it now!", questions: ["Can you tell me a little more?", "What happens next?"] };
}

function compose(generated, plan, history) {
  const previous = history.filter(message => message.role === "assistant").map(message => normalized(message.content));
  const repeated = line => previous.some(reply => reply.includes(normalized(line)));
  const question = plan.questions.find(q => q && !repeated(q));
  const phrases = generated.match(/[^.!?]+[.!?]+/g) ?? [];
  const useful = phrases.map(part => part.trim()).filter(part => {
    const words = normalized(part);
    if (!words || repeated(part) || words === normalized(opening) || words === normalized(history.at(-1).content)) return false;
    if (/\breindeer\b/.test(words) && /\b(?:can't|cannot|don't|never) (?:like to )?fly\b/.test(words)) return false;
    if (/^(?:(?:how|what) about you|what(?:'s| is) your favorite toy|what do you (?:like|want) (?:to play with|for christmas)|i wish you a merry christmas)\b/.test(words)) return false;
    if (/^(?:great|wow|sure|perfect|wonderful|absolutely|ho ho ho|of course|what a wish|that(?:'s| sounds like) a (?:great|nice|wonderful|delightful) wish)$/.test(words)) return false;
    return !plan.prefix || words !== normalized(plan.prefix) || plan.complete;
  });
  // Keep short answers, even if the model appended an unrelated question.
  const statements = useful.filter(line => !line.endsWith("?"));
  const statement = statements.length === 2 && statements[0].length < 12 ? statements.join(" ") : statements[0];
  const asked = useful.find(line => line.endsWith("?"));
  const topic = subject(normalized(history.at(-1).content));
  const modelQuestion = asked && (!topic || !question || normalized(asked).includes(topic.noun));
  const lead = statement || (modelQuestion ? "" : plan.line);
  const next = modelQuestion || question;
  return {
    reply: [lead, lead.length <= 100 && next].filter(Boolean).join(" "),
    source: statement || modelQuestion ? "ai" : "prepared",
  };
}

export class Dialogue {
  history = [];
  memory = { last: opening };

  async reply(text, model, signal) {
    let safe = safeguard(text);
    if (safe) {
      // Never put a sensitive transcript in the model context.
      if (safe === giftReply) {
        // Remember only the play words, never a promise or raw request.
        planTurn("i wish for " + normalized(text), this.memory);
        if (this.memory.wish) {
          safe = "I heard your wish for " + withArticle(this.memory.wish) + "! Gifts are a surprise. What color wrapping paper do you like?";
        }
        this.wishExchange = null;
      }
      this.memory.last = safe;
      this.source = "safety";
      return safe;
    }
    const input = normalized(text).replace(/^(?:(?:um|uh|hey|hi|hello|santa|please) )+/, "");
    const plan = planTurn(input, this.memory);
    const message = { role: "user", content: text };
    this.history.push(message);
    const generated = plan.direct ? "" : await model.respond(this.history, signal, plan.prefix);
    if (signal.aborted) return "";
    const { reply, source } = plan.direct
      ? { reply: plan.direct, source: "local" }
      : compose(generated, plan, this.history);
    this.source = source === "prepared" && !generated ? model.reason || source : source;
    const response = { role: "assistant", content: reply };
    if (!plan.direct && isWish(input, this.memory.last)) {
      this.wishExchange = [message, response];
    }
    this.memory.last = reply;
    this.history.push(response);
    // Preserve the wish (even one outside the play vocabulary) plus recent
    // turns. Trim in blocks so the cached prefix stays useful between trims.
    if (this.history.length >= 12) {
      this.history = this.history.slice(-4);
      if (this.wishExchange && !this.history.includes(this.wishExchange[0])) this.history.unshift(...this.wishExchange);
    }
    model.prepare(this.history, signal);
    return reply;
  }
}
