# 0203. Asking about a Stats chart

Status: Accepted 2026-12-04, at the owner's request after [ADR 0202](0202-tracked-numbers.md): "a little button, that
pops up a modal, and when you send a message, it redirects to the main chat, which referenced that modal". Extends
[ADR 0176](0176-conversation-text-attachments.md) with one more attachment kind.

## Context

Stats charts could be reshaped from the conversation ([ADR 0201](0201-stats-changes-from-the-conversation.md)), but a
question about one chart ("why did this drop?") meant switching to Chat and describing the chart in words. The
employee then answered from whatever weeks happened to be in its context, not from the chart the owner was looking at.

## Decision

**Each chart has an Ask button.** On Stats (an employee's or the company dashboard), a member who can work sees a small
button by each chart's title, for a chart whose employee is active. It opens a dialog with the chart itself, the text
that will go with the question ("What Chip sees with your message"), four starter questions and a message box.

**Send goes to the main chat.** Send in chat opens the employee's chat (the conversation open on Stats, else the one
last used, else the one with the latest work) and sends the question there, exactly as Send in the message box would:
the same reply path, spend limit, delivery choice and refusals. Nothing is sent from the dialog itself, so there is one
send path. If the chat cannot send it (a reply still waiting, say), the question stays in the message box with the
reason. Words the owner had typed but not sent in that chat wait and come back after the question is sent.

**The chart travels as an attachment.** The question carries a `stats-chart` attachment: the chart's title as its name,
and as text its kind, numbers, source and each week in the page's window, as the owner saw them. It is an ordinary
conversation attachment under ADR 0176: owner-selected reference text, within the same three-attachment, 6,000-byte
limit, kept with its message and thread, never company knowledge. The instructions name the kind so the employee knows
it is the chart from its own Stats page. Core does not read or check the numbers; they are what the page showed.

**The chat shows the reference.** In the conversation, a question asked this way shows "About the chart “Name”" above
its words. It opens to the numbers that went with it, with a link back to Stats.

## Consequences

- One click and a sentence ask about a chart, and the reply sees the same weeks the owner saw.
- A reply may still suggest Stats changes for the owner to apply (ADR 0201, 0202), so "this chart isn't useful" can end
  in a card.
- The numbers in the attachment are a snapshot. A later week does not change an earlier question.
- Other cards (work, results) do not have this button yet; the same pattern would fit them.
