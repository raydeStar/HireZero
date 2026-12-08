// What a waiting item says on the stream desk (docs/adr/0199-the-stream-desk-and-item-reader.md): one sentence in the
// employee's own first-person words and one button, in place of a record's title. Pure functions; no host or browser.
// The words come from the item's kind. Its saved title and detail stay the source for names, and are shown as they
// are when a kind is not known here.

export type VoiceNeed = { kind: string; title: string; detail: string; employeeId?: string | null };
export type Voice = {
  // The sentence the card leads with.
  say: string;
  // A second line, when the first needs one.
  more?: string;
  // The button that opens the item. It never claims more than opening does.
  open: string;
};

// "Chip: Morning round" → "Morning round"; a title without a speaker is kept whole.
function subject(title: string) {
  const at = title.indexOf(": ");
  return at < 0 ? title : title.slice(at + 2);
}

const lower = (text: string) => (text ? text[0]!.toLowerCase() + text.slice(1) : text);

// The first-person line for an item an employee raised. `spoken` is false for company-level items, which no one
// employee says: they stay in the third person.
export function needVoice(need: VoiceNeed): Voice {
  const what = subject(need.title);
  const spoken = !!need.employeeId;
  switch (need.kind) {
    case "schedule": {
      const name = need.title.replace(/^Recurring work: /, "");
      if (/changed/i.test(need.detail))
        return {
          say: `My recurring work stopped: ${lower(name)}. Want me to start again?`,
          more: "Something I was approved to work from changed, so I paused instead of guessing.",
          open: "Review and restart",
        };
      if (/before authorizing/i.test(need.detail))
        return {
          say: `I set up recurring work: ${lower(name)}. Can you check it before I start?`,
          open: "Review the schedule",
        };
      return { say: `My recurring work needs you: ${lower(name)}.`, more: need.detail, open: "Open the schedule" };
    }
    case "knowledge": {
      const changes = what.match(/^review proposed changes to (.+)$/);
      if (changes)
        return {
          say: `I drafted changes to ${changes[1]}. They need your read before anyone works from them.`,
          open: "Read the changes",
        };
      const approve = what.match(/^approve (.+)$/);
      if (approve) return { say: `A draft of ${approve[1]} is ready. Can you read and approve it?`, open: "Read it" };
      return { say: need.title, more: need.detail, open: "Open" };
    }
    case "completion":
      return { say: `You approved my ${lower(what)}. Open it to close it out.`, open: "Open to finish" };
    case "review": {
      const several = need.detail.match(/^(\d+) drafts/);
      return several
        ? { say: `I have ${several[1]} drafts of ${lower(what)}. Pick the one you want to use.`, open: "Read them" }
        : { say: `My ${lower(what)} is ready for you to read.`, open: "Read it" };
    }
    case "authorization": {
      if (/expired/i.test(need.detail))
        return { say: `What I prepared expired before it ran. Open it to clear it.`, open: "Open" };
      const job = what.replace(/^authorize /, "");
      return job === "a reply"
        ? { say: "I have a reply ready to write. Can I go ahead?", open: "Review and approve" }
        : { say: `I'm ready to start ${lower(job)}. Can I go ahead?`, open: "Review and approve" };
    }
    case "handoff":
      return { say: `I was handed ${lower(what)}. Approve it and I'll start.`, open: "Review it" };
    case "revision":
      return {
        say: `I saved your changes to ${lower(what)}. Check the revision before I run it again.`,
        open: "Review the revision",
      };
    case "execution":
      return /unknown/i.test(need.detail)
        ? {
            say: `I can't tell how my run of ${lower(what)} ended. Please check it before anything else.`,
            open: "Check the run",
          }
        : { say: `I'm ready to run ${lower(what)} in the approved checkout. Can I go ahead?`, open: "Review the run" };
    case "publication":
      return { say: `Ready to publish: ${need.title}`, more: need.detail, open: "Review it" };
    case "unknown":
      return {
        say: `I can't tell how ${lower(what)} ended. It will not be run again; please check it.`,
        open: "Check what happened",
      };
    case "connection": {
      const name = need.title.replace(/^Connect /, "").replace(/ · asked by .+$/, "");
      return spoken
        ? { say: `I need access to ${name} to keep going.`, open: "Connect" }
        : { say: `${name} is waiting to be connected.`, open: "Connect" };
    }
    case "onboarding":
      return { say: "I can't start until my onboarding is finished.", open: "Finish onboarding" };
    // Work the employee offered (docs/adr/0205): the title is already its own question.
    case "ask":
      return { say: need.title, open: "Look at the steps" };
    case "plan":
      return { say: `I've proposed a plan: ${need.title}`, open: "Read the plan" };
    case "memory":
      return {
        say: `A note for the company's memory needs your review: ${need.title.replace(/^Review memory: /, "")}`,
        open: "Review it",
      };
    case "business-freshness":
      return {
        say: /paused/i.test(need.detail)
          ? "Work that uses your business brief is paused until its facts are checked."
          : "A source behind your business brief changed or could not be checked.",
        open: "Compare the facts",
      };
    case "meeting":
      return { say: `Meeting: ${need.title}`, more: need.detail, open: "Open the meeting" };
    default:
      return { say: need.title, more: need.detail || undefined, open: "Open" };
  }
}

// How an employee is shown: the role leads, and the name follows only when the owner gave one that differs.
export function employeeLabel(name: string, role: string): { lead: string; also?: string } {
  const same = name.trim().toLowerCase() === role.trim().toLowerCase();
  return !role ? { lead: name } : same || !name.trim() ? { lead: role } : { lead: role, also: name };
}

const unquote = (text: string) => text.trim().replace(/[.?!]+$/, "");

// The waiting item as a short noun phrase, for the desk's one-line headline ("…, starting with the changes to company
// facts."). Names come from the saved title, as in needVoice.
export function needTopic(need: VoiceNeed): string {
  const what = unquote(subject(need.title));
  switch (need.kind) {
    case "schedule":
      return `the recurring work "${unquote(need.title.replace(/^Recurring work: /, ""))}"`;
    case "knowledge": {
      const changes = what.match(/^review proposed changes to (.+)$/);
      if (changes) return `the changes to ${changes[1]}`;
      const approve = what.match(/^approve (.+)$/);
      return approve ? `the draft of ${approve[1]}` : what;
    }
    case "completion":
      return `closing out ${lower(what)}`;
    case "review":
      return /^\d+ drafts/.test(need.detail) ? `picking a draft of ${lower(what)}` : `reading ${lower(what)}`;
    case "authorization": {
      if (/expired/i.test(need.detail)) return "an approval that expired";
      return `approving ${lower(what.replace(/^authorize /, ""))}`;
    }
    case "handoff":
      return `approving ${lower(what)}`;
    case "revision":
      return `the revision of ${lower(what)}`;
    case "execution":
      return /unknown/i.test(need.detail)
        ? `checking the run of ${lower(what)}`
        : `approving the run of ${lower(what)}`;
    case "publication":
      return `publishing ${lower(what)}`;
    case "unknown":
      return `checking what happened to ${lower(what)}`;
    case "connection":
      return `connecting ${unquote(need.title.replace(/^Connect /, "").replace(/ · asked by .+$/, ""))}`;
    case "onboarding":
      return "finishing onboarding";
    // "May I make the site easier to find?" → "a request to make the site easier to find".
    case "ask": {
      const may = what.match(/^(?:may|can|shall|could) I (.+)$/i);
      return may ? `a request to ${may[1]}` : `a request: ${what}`;
    }
    case "plan":
    case "sealed-plan":
      return `the plan "${what}"`;
    case "memory":
      return "a note for the company's memory";
    case "business-freshness":
      return "checking your business brief";
    case "meeting":
      return `the meeting "${what}"`;
    default:
      return what;
  }
}

// The desk's headline: how much waits and which item comes first. "6 things wait on you, starting with the changes
// to company facts."
export function deskHeadline(count: number, topic?: string) {
  if (!count) return "Nothing waits on you.";
  if (!topic) return count === 1 ? "One thing waits on you." : `${count} things wait on you.`;
  return count === 1 ? `One thing waits on you: ${topic}.` : `${count} things wait on you, starting with ${topic}.`;
}

// The facts under the headline: who is working, how much is queued, and the last count of the lead number.
export function deskFactsLine(facts: {
  working: string[];
  queued: number;
  number?: { name: string; value: number; week: string; change?: number };
}) {
  const and = (names: string[]) =>
    names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const parts = [
    facts.working.length
      ? `${and(facts.working)} ${facts.working.length === 1 ? "is" : "are"} working now`
      : "Nobody is working right now",
  ];
  if (facts.queued) parts.push(facts.queued === 1 ? "1 task queued" : `${facts.queued} tasks queued`);
  const n = facts.number;
  if (n)
    parts.push(
      `${n.name}: ${n.value.toLocaleString()} in the week of ${n.week}` +
        (n.change ? `, ${n.change > 0 ? "up" : "down"} ${Math.abs(n.change).toLocaleString()}` : ""),
    );
  return parts.join(" · ");
}
