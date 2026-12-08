using System.Text.RegularExpressions;

namespace HireZero.Core;

// One piece of work an employee offers to do as part of an ask (docs/adr/0205-asks-with-steps.md). Original keeps the
// employee's words once the owner has changed them; a removed step stays on the ask so it can be put back.
public sealed record CompanyAskStep(string Id, string Text, string? Original = null, bool Removed = false);

// Work an employee offers on its own: one question and the steps it would take. Nothing is queued until the owner says
// yes; then each kept step is one task on the employee's work queue, in order, named in Tasks.
// State is open, queued, declined or replaced (a later ask in the same conversation).
public sealed record CompanyAsk(
    string Id,
    string EmployeeId,
    string ThreadId,
    long AfterSequence,
    string Question,
    CompanyAskStep[] Steps,
    string Skill,
    string State = "open",
    int Version = 1
)
{
    public string[] Tasks { get; init; } = [];
}

public sealed partial class CompanyStore
{
    public const int AskSteps = 5;
    public const int AskTextLength = 200;

    private const string AskSchema =
        "CREATE TABLE IF NOT EXISTS co_asks(id TEXT NOT NULL,company_id TEXT NOT NULL,parent_id TEXT,employee_id TEXT,state TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(company_id,id),FOREIGN KEY(company_id) REFERENCES co_company(id),FOREIGN KEY(company_id,employee_id) REFERENCES co_employees(company_id,id));";

    private const string AskTags =
        "one line [ask: May I ...?] (one plain sentence naming the outcome), then up to five lines [step: ...], each one piece of work you would do yourself, most useful first. The owner can change or drop a step; the kept steps go on your work queue.";

    // Kept short: the reply packet is capped.
    public const string AskInstructions =
        " ask: when you see work worth doing that the owner has not asked for, or the owner asks what you would do next, offer it: end with "
        + AskTags
        + " Offer at most one, and none when the owner only wants an answer.";

    public const string AskRoundInstructions =
        " ask: only when this round found work worth doing beyond today's jobs, end the report with "
        + AskTags
        + " Most rounds need none.";

    [GeneratedRegex(@"[ \t]*\[(ask|step):\s*([^\]\r\n]{1,300})\][ \t]*", RegexOptions.IgnoreCase)]
    private static partial Regex AskTag();

    [GeneratedRegex(@"^(?:[-*•]|\d{1,2}[.)])\s+")]
    private static partial Regex ListMark();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Blank();

    // Who may offer work this way: a role that names the skill a step is queued as, in a private reply or a shift
    // round. A meeting turn, a revision and the company conversation never do.
    private bool AsksAllowed(StoreConnection db, CompanyTask task, CompanyRole role) =>
        role.AskSkill is not null
        && task.MeetingId is null
        && task.Revision is null
        && (task.Kind == "conversation" || task.Kind == "work" && role.ShiftSkills.Contains(task.Skill))
        && Need<CompanyThread>(db, task.ThreadId).Scope != "company";

    private static string AskText(string value) =>
        Blank().Replace(ListMark().Replace(value.Trim(), ""), " ").Trim().Trim('"', '“', '”', '*').Trim();

    // The ask lines a reply carried, removed from its text. An ask needs its question and at least one step; lines
    // that are too long, empty or repeated are left out, and steps past the fifth are dropped.
    private static (string Body, string? Question, string[] Steps) TakeAskLines(string body)
    {
        var tags = AskTag().Matches(body);
        if (tags.Count == 0)
            return (body, null, []);
        var text = AskTag().Replace(body, "").TrimEnd();
        string[] Lines(string kind) =>
            [
                .. tags.Where(m => string.Equals(m.Groups[1].Value, kind, StringComparison.OrdinalIgnoreCase))
                    .Select(m => AskText(m.Groups[2].Value))
                    .Where(line => line.Length is > 0 and <= AskTextLength)
                    .DistinctBy(line => line.ToLowerInvariant()),
            ];
        var question = Lines("ask").FirstOrDefault();
        var steps = Lines("step").Take(AskSteps).ToArray();
        if (question is null || steps.Length == 0)
            return (text.Length > 0 ? text : body, null, []);
        // A reply that was only the ask is saved as its question, so the conversation never shows an empty message.
        return (text.Length > 0 ? text : question, question, steps);
    }

    // Saves a reply's ask as the open one in its conversation; an earlier open one there is replaced.
    private void RaiseAsk(
        StoreConnection db,
        CompanyTask task,
        CompanyMessage reply,
        string skill,
        string question,
        string[] steps
    )
    {
        foreach (var open in All<CompanyAsk>(db).Where(a => a.ThreadId == task.ThreadId && a.State == "open"))
            StoreAsk(db, open with { State = "replaced", Version = open.Version + 1 });
        var ask = new CompanyAsk(
            Id(),
            task.EmployeeId,
            task.ThreadId,
            reply.Sequence,
            question,
            [.. steps.Select((step, i) => new CompanyAskStep("s" + (i + 1), step))],
            skill
        );
        StoreAsk(db, ask);
        Event(
            db,
            "ask.raised",
            ask.Id,
            ask.EmployeeId,
            "Offered: " + question + " Nothing is on the work queue until the owner says yes."
        );
    }

    private void StoreAsk(StoreConnection db, CompanyAsk ask) =>
        Save(db, ask, ask.Id, employee: ask.EmployeeId, state: ask.State, version: ask.Version);

    private CompanyAsk OpenAsk(StoreConnection db, CompanyCommand c)
    {
        var ask = Need<CompanyAsk>(db, Text(c.Id, 64));
        Version(ask.Version, c.ExpectedVersion);
        if (ask.State != "open")
            throw new WorkspaceException("This ask is already closed.", 409);
        return ask;
    }

    // ask.step: Name is the step, Decision is change (Body holds the new words), remove or restore. Only the ask
    // changes; nothing is queued.
    private CompanyAsk ChangeAskStep(StoreConnection db, CompanyCommand c)
    {
        var ask = OpenAsk(db, c);
        var index = Array.FindIndex(ask.Steps, s => s.Id == c.Name);
        if (index < 0)
            throw new WorkspaceException("That step is not part of this ask.", 404);
        var step = ask.Steps[index];
        switch (c.Decision)
        {
            case "change":
            {
                var text = AskText(Text(c.Body, AskTextLength));
                if (text.Length == 0)
                    throw new WorkspaceException("Say what this step should be, or remove it.", 422);
                var original = step.Original ?? step.Text;
                step = step with { Text = text, Original = text == original ? null : original };
                break;
            }
            case "remove":
                step = step with { Removed = true };
                break;
            case "restore":
                step = step with { Removed = false };
                break;
            default:
                throw new WorkspaceException("Choose change, remove or restore.", 422);
        }
        var changed = ask with
        {
            Steps = [.. ask.Steps.Select((s, i) => i == index ? step : s)],
            Version = ask.Version + 1,
        };
        StoreAsk(db, changed);
        return changed;
    }

    // ask.approve: each kept step becomes one queued task for the employee, in order, in the ask's conversation. This is
    // the same as the owner assigning that work: starting a task still follows the company's own rules for spend.
    private object ApproveAsk(StoreConnection db, CompanyCommand c)
    {
        var ask = OpenAsk(db, c);
        var kept = ask.Steps.Where(s => !s.Removed).ToArray();
        if (kept.Length == 0)
            throw new WorkspaceException("Keep at least one step, or say no to the whole ask.", 422);
        var waiting = All<CompanyTask>(db)
            .Count(t => t.EmployeeId == ask.EmployeeId && t.State is "queued" or "blocked");
        if (waiting + kept.Length > 10)
            throw new WorkspaceException(
                $"The work queue has room for {Math.Max(0, 10 - waiting)} more. Remove a step or finish some queued work first. Nothing was added.",
                409
            );
        var tasks = kept.Select(step =>
                NewTask(
                    db,
                    ask.EmployeeId,
                    ask.ThreadId,
                    ask.Skill,
                    step.Text + "\n\nOne step of work you offered and the owner accepted: " + ask.Question,
                    [],
                    [],
                    null,
                    null,
                    null
                )
            )
            .ToArray();
        var queued = ask with { State = "queued", Tasks = [.. tasks.Select(t => t.Id)], Version = ask.Version + 1 };
        StoreAsk(db, queued);
        Event(
            db,
            "ask.approved",
            queued.Id,
            queued.EmployeeId,
            (tasks.Length == 1 ? "1 step" : tasks.Length + " steps")
                + " went on the work queue"
                + (kept.Length < ask.Steps.Length ? $"; {ask.Steps.Length - kept.Length} left out." : ".")
        );
        return new { ask = queued, tasks };
    }

    // ask.decline: the owner said no. Nothing was queued and nothing is.
    private CompanyAsk DeclineAsk(StoreConnection db, CompanyCommand c)
    {
        var ask = OpenAsk(db, c);
        var declined = ask with { State = "declined", Version = ask.Version + 1 };
        StoreAsk(db, declined);
        Event(db, "ask.declined", declined.Id, declined.EmployeeId, "The owner said no to: " + ask.Question);
        return declined;
    }
}
