// The first website address in a message, as the owner wrote it.
export const urlIn = (text: string) =>
  /\b(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?/i.exec(text)?.[0]?.replace(/[.,;)]+$/, "") ?? "";

export type Heard = { name: string; website: string; about: string; goal: string };

// Words around a repeated name: "It's called Sunrise Bakery", "Sorry, it's Sunrise Bakery again".
const filler =
  /\b(?:it's|it’s|its|it|is|called|named|the|name|we're|we’re|we|are|our|my|business|company|sorry|oh|yes|yeah|like|as|i|said|again|just)\b/g;
const onlyRepeats = (message: string, name: string) => {
  const text = message.toLowerCase();
  const own = name.toLowerCase();
  return (
    !!own &&
    text.includes(own) &&
    !text
      .split(own)
      .join(" ")
      .replace(filler, " ")
      .replace(/[^\p{L}\p{N}]+/gu, "")
  );
};

// What the owner told HireZero, in order: the business name (their answer to the greeting), their website or what they
// do, then their goal. If HireZero asked for the name again, a reply that only repeats it is not the website or the
// description, so the goal is still to come (2026-11-08: the details card came up early, with the website's
// description as the goal). `ready` is when the details card can ask the owner to check them.
export function heard(messages: string[]): { facts: Heard; ready: boolean } {
  const said = messages.map((m) => m.trim());
  const name = said[0] ?? "";
  const rest = said.slice(1);
  if (rest.length && !urlIn(rest[0]) && onlyRepeats(rest[0], name)) rest.shift();
  return {
    facts: {
      name,
      website: urlIn(said.join(" ")),
      about: rest[0] && !urlIn(rest[0]) ? rest[0] : "",
      goal: rest[1] ?? "",
    },
    ready: rest.length >= 2,
  };
}
