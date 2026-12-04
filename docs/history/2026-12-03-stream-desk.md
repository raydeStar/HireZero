# 2026-12-03: The stream desk, first slice

The owner asked for a full visual overhaul: the desk "feels dated" and its small chat window "doesn't make any
sense". Three desk mockups were drawn (a single stream, a two-pane inbox, a team floor). The owner chose the stream
with the inbox's full-screen reader, then added two rules: roles matter more than names, and nothing may be removed.
[ADR 0199](../adr/0199-the-stream-desk-and-item-reader.md) records the decision.

## Built

- `web/src/company/StreamDesk.tsx`, `stream.css`: the one-column desk and the stream shell's style sheet.
- `web/src/company/voice.ts`: first-person wording for each kind of waiting item, the role-first label and the
  headline. `tests/desk-voice.test.mjs` covers it.
- `CompanyWorkspace.tsx`: the shell switch (`desk-style` preference, "Try the new desk" in Workspace tools), the
  role-first team rows and the Company group that lists every screen the icon rail and old rows opened.
- `HireOnboarding.tsx`: the name starts as the role title; no person's name is suggested.

## Checked by hand

On a private copy of a real company's data, in a preview host with model calls, sandbox, browser and billing off:
light and dark, 1440px and a 375px phone, the sidebar folded to icons, the queue sheet, Workspace tools, and the
Dashboard and employee pages opened from the new sidebar.

## Not done

- The reader, the employee page and the other screens (ADR 0199, steps 2 to 4). Opening an item from the stream
  desk still goes to the existing task drawer or screen.
- Display fonts. Headings use the interface font until the font packages are reviewed.
- The browser smoke checks do not exercise the stream shell yet.
