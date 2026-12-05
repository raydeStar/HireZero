using System.Text.Json;
using System.Text.RegularExpressions;

namespace HireZero.Core;

// One change an employee suggested for its Stats page (docs/adr/0201-stats-changes-from-the-conversation.md).
// Op is hide, show, kind, first, add, weeks or track (docs/adr/0202); Text is how the card words it. Source is a track's
// CompanyTrackedNumber source.
public sealed record CompanyStatsChange(
    string Op,
    string Text,
    string? Target = null,
    string? Kind = null,
    string[]? Measures = null,
    int? Weeks = null,
    string? Source = null
);

// The changes one reply or shift round suggested, shown as a card after it and on the Stats page. Nothing changes until the owner applies it.
// State is open, applied, dismissed or replaced (a later suggestion in the same conversation).
public sealed record CompanyStatsProposal(
    string Id,
    string EmployeeId,
    string ThreadId,
    long AfterSequence,
    CompanyStatsChange[] Changes,
    string State = "open",
    int Version = 1
);

public sealed partial class CompanyStore
{
    public const int StatsChangesPerReply = 5;

    private const string StatsProposalSchema =
        "CREATE TABLE IF NOT EXISTS co_stats_proposals(id TEXT NOT NULL,company_id TEXT NOT NULL,parent_id TEXT,employee_id TEXT,state TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(company_id,id),FOREIGN KEY(company_id) REFERENCES co_company(id),FOREIGN KEY(company_id,employee_id) REFERENCES co_employees(company_id,id));";

    public const int StatsChangesPerRound = 2;

    private const string StatsTags =
        "[stats: hide Title], [stats: show Title], [stats: Title as number|trend|bars|steps], [stats: first Title], [stats: add steps|bars|trend|number: Number, Number], [stats: weeks 4|8|12|26], [stats: track Name] for a new number the owner counts each week, or [stats: track Name from site visitors|page views|sign-ups|new accounts] when site analytics is connected. Use only listed charts and numbers, except a tracked Name; never invent a number's values; the owner applies it.";

    // Kept short: the reply packet is capped.
    public const string StatsInstructions =
        " stats is the owner's Stats page for you. If the owner asks to change it or to track something, say what you suggest in one sentence and end with up to three lines from: "
        + StatsTags;

    // A shift round may suggest a chart on its own (docs/adr/0202), sparingly.
    public const string StatsRoundInstructions =
        " stats is the owner's Stats page for you. Only when this round found a number worth watching that the page does not show, or a chart that no longer helps, end the report with at most two lines from: "
        + StatsTags
        + " Most rounds need none.";

    [GeneratedRegex(@"[ \t]*\[stats:\s*([^\]\r\n]{1,200})\][ \t]*")]
    private static partial Regex StatsTag();

    [GeneratedRegex(
        @"^(?:(?<op>hide|show|first)\s+(?<title>.+)|add\s+(?<kind>number|trend|bars|steps)\s*:\s*(?<measures>.+)|track\s+(?<track>.+?)(?:\s+from\s+(?:site\s+(?:analytics\s+)?)?(?<source>visitors|page\s*views|sign-?ups|new\s+accounts))?|weeks\s+(?<weeks>\d{1,2})|(?<title>.+?)\s+as\s+(?<kind>number|trend|bars|steps))$",
        RegexOptions.IgnoreCase
    )]
    private static partial Regex StatsOp();

    // The charts an employee's page shows when nobody has chosen: the role's own, then one per tracked number, weekly
    // number and KPI the role declares, as a trend once it has two recorded weeks and as a number before that.
    private CompanyChart[] DefaultCharts(StoreConnection db, CompanyEmployee employee)
    {
        var role = Role(employee.RoleId);
        var readings = All<CompanyReading>(db)
            .Where(r => r.EmployeeId == employee.Id)
            .OrderBy(r => r.Week, StringComparer.Ordinal)
            .TakeLast(ReadingWeeksShown)
            .ToArray();
        var names = Tracked(db, employee.Id).Select(t => t.Name).ToList();
        names.AddRange(readings.SelectMany(r => r.Values.Select(v => v.Name)));
        foreach (var kpi in role.Manifest?.Kpis ?? [])
            names.Add(kpi.Name);
        // A role's chart is drawn only in a form the page could save: each number named once, as many as its kind takes.
        var roleCharts = (role.StatsCharts?.Invoke(DepartmentContext(db, employee)) ?? [])
            .Select(chart =>
                chart with
                {
                    Measures =
                    [
                        .. chart
                            .Measures.Select(m => m.Trim())
                            .Where(m => m.Length is > 0 and <= 60)
                            .DistinctBy(m => m.ToLowerInvariant()),
                    ],
                }
            )
            .Where(chart => chart.Measures.Length <= ChartMeasures && Fits(chart.Kind, chart.Measures.Length))
            .Select(chart => new CompanyChart(
                employee.Id + ":" + chart.Key,
                chart.Kind,
                chart.Title,
                chart.Measures,
                employee.Id
            ));
        CompanyChart[] charts =
        [
            .. roleCharts,
            .. names
                .DistinctBy(name => name.ToLowerInvariant())
                .Select(name => new CompanyChart(
                    employee.Id + ":" + name,
                    readings.Count(r => r.Values.Any(v => Same(v.Name, name))) >= 2 ? "trend" : "number",
                    name,
                    [name],
                    employee.Id
                )),
        ];
        // A number named like a role chart's key would share its id, and a page with two charts of one id cannot be
        // saved: the role's chart keeps the id.
        return [.. charts.DistinctBy(chart => chart.Id)];
    }

    private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);

    // The approved department context's fields, for a role's suggested charts.
    private Dictionary<string, string> DepartmentContext(StoreConnection db, CompanyEmployee employee)
    {
        var department = Find<CompanyDepartment>(db, employee.DepartmentId);
        var knowledge = Find<CompanyKnowledge>(db, department?.Knowledge);
        if (knowledge is not { State: "approved" })
            return [];
        try
        {
            using var document = JsonDocument.Parse(knowledge.Body);
            return document.RootElement.ValueKind == JsonValueKind.Object
                ? document
                    .RootElement.EnumerateObject()
                    .Where(p => p.Value.ValueKind == JsonValueKind.String)
                    .ToDictionary(p => p.Name, p => p.Value.GetString()!)
                : [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    // What the page shows now: saved charts in their order and form (a saved chart stays while it is a default or one
    // someone added), then the defaults the layout does not list yet. The web draws the same (WorkspaceDashboard.tsx).
    private (CompanyChart[] Charts, int Weeks, int Version) EffectiveLayout(
        StoreConnection db,
        CompanyEmployee employee
    )
    {
        var defaults = DefaultCharts(db, employee);
        var saved = Find<CompanyDashboard>(db, employee.Id);
        var kept = (saved?.Charts ?? [])
            .Where(chart =>
                defaults.Any(d => d.Id == chart.Id) || chart.Id.Contains(":custom:", StringComparison.Ordinal)
            )
            .ToArray();
        return (
            [.. kept, .. defaults.Where(d => !kept.Any(k => k.Id == d.Id))],
            saved?.Weeks ?? 4,
            saved?.Version ?? 0
        );
    }

    // The stats line of a private reply's packet: the page's charts in order and the numbers it can chart.
    private string StatsLine(StoreConnection db, CompanyEmployee employee)
    {
        var (charts, weeks, _) = EffectiveLayout(db, employee);
        var numbers = charts.SelectMany(c => c.Measures).DistinctBy(m => m.ToLowerInvariant());
        var line =
            $"weeks {weeks}; charts: "
            + string.Join(
                "; ",
                charts.Select(c =>
                    c.Title
                    + " ("
                    + c.Kind
                    + (
                        c.Measures.Length > 1 || !Same(c.Measures[0], c.Title)
                            ? " of " + string.Join(", ", c.Measures)
                            : ""
                    )
                    + (c.Hidden ? ", hidden" : "")
                    + ")"
                )
            )
            + "; numbers: "
            + string.Join(", ", numbers);
        return line.Length <= 900 ? line : line[..900];
    }

    // The stats lines a reply carried, removed from its text, and the changes they name that fit the page now.
    private (string Body, CompanyStatsChange[] Changes) TakeStatsLines(
        string body,
        CompanyEmployee employee,
        StoreConnection db,
        int most = StatsChangesPerReply
    )
    {
        var tags = StatsTag().Matches(body).Select(m => m.Groups[1].Value.Trim()).Take(most).ToArray();
        if (tags.Length == 0)
            return (body, []);
        var text = StatsTag().Replace(body, "").TrimEnd();
        var (charts, weeks, _) = EffectiveLayout(db, employee);
        var numbers = All<CompanyTrackedNumber>(db).Where(t => t.EmployeeId == employee.Id).ToArray();
        var room = TrackedNumbers - numbers.Count(t => t.State == "tracked");
        var tracking = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var changes = new List<CompanyStatsChange>();
        foreach (var tag in tags)
        {
            var parsed = ParseStatsChange(tag);
            if (parsed is null)
                continue;
            if (parsed.Op == "track")
            {
                // A number already on the page needs no tracking, unless it is one that was stopped (its chart is
                // hidden and comes back). A page tracks at most eight; a skipped line uses none of that room.
                var name = parsed.Target!;
                var stopped = numbers.Any(t => t.State == "stopped" && Same(t.Name, name));
                var tracked = numbers.Any(t => t.State == "tracked" && Same(t.Name, name));
                if (tracked || (Known(charts, name) is not null && !stopped) || room <= 0 || !tracking.Add(name))
                    continue;
                room--;
            }
            var change = Canonical(parsed, charts);
            try
            {
                (charts, weeks) = ApplyStatsChange(charts, weeks, change, employee.Id);
                changes.Add(change);
            }
            catch (WorkspaceException) { }
        }
        return (text.Length > 0 ? text : body, [.. changes]);
    }

    private static CompanyStatsChange? ParseStatsChange(string tag)
    {
        var m = StatsOp().Match(tag.Trim());
        if (!m.Success)
            return null;
        static string Clean(string value) => value.Trim().Trim('"', '“', '”', '\'', '‘', '’', '*').Trim();
        var title = m.Groups["title"].Success ? Clean(m.Groups["title"].Value) : null;
        var kind = m.Groups["kind"].Success ? m.Groups["kind"].Value.ToLowerInvariant() : null;
        if (title is { Length: 0 or > 80 })
            return null;
        if (m.Groups["track"].Success)
        {
            var name = Clean(m.Groups["track"].Value);
            if (name.Length is 0 or > 60)
                return null;
            var source = m.Groups["source"].Success
                ? "site:"
                    + System
                        .Text.RegularExpressions.Regex.Replace(m.Groups["source"].Value.ToLowerInvariant(), @"\s+", "-")
                        .Replace("signups", "sign-ups")
                        .Replace("pageviews", "page-views")
                : "owner";
            return new("track", TrackText(name, source), name, Source: source);
        }
        if (m.Groups["weeks"].Success)
            return int.TryParse(m.Groups["weeks"].Value, out var weeks) && DashboardWeeks.Contains(weeks)
                ? new("weeks", $"Show {weeks} weeks of history", Weeks: weeks)
                : null;
        if (m.Groups["measures"].Success)
        {
            var measures = m.Groups["measures"]
                .Value.Split(',')
                .Select(Clean)
                .Where(x => x.Length is > 0 and <= 60)
                .ToArray();
            return measures.Length == 0
                ? null
                : new(
                    "add",
                    $"Add a {kind} chart of {string.Join(kind == "steps" ? " → " : ", ", measures)}",
                    Kind: kind,
                    Measures: measures
                );
        }
        return m.Groups["op"].Value.ToLowerInvariant() switch
        {
            "hide" => new("hide", $"Hide “{title}”", title),
            "show" => new("show", $"Show “{title}”", title),
            "first" => new("first", $"Move “{title}” to the top", title),
            _ => new("kind", $"Show “{title}” as {KindWords(kind!)}", title, kind),
        };
    }

    // Applies one change to a page, or refuses it when it no longer fits: a chart that is gone, a number the page
    // cannot chart, or a form that does not suit the chart.
    private static (CompanyChart[] Charts, int Weeks) ApplyStatsChange(
        CompanyChart[] charts,
        int weeks,
        CompanyStatsChange change,
        string employeeId
    )
    {
        CompanyChart Target() =>
            charts.FirstOrDefault(c => Same(c.Title, change.Target ?? ""))
            ?? throw new WorkspaceException($"There is no chart called “{change.Target}” on the page now.", 409);
        switch (change.Op)
        {
            case "weeks":
                return (charts, change.Weeks ?? weeks);
            case "hide" or "show":
            {
                var target = Target();
                return (
                    [.. charts.Select(c => c.Id == target.Id ? c with { Hidden = change.Op == "hide" } : c)],
                    weeks
                );
            }
            case "first":
            {
                var target = Target();
                return ([target with { Hidden = false }, .. charts.Where(c => c.Id != target.Id)], weeks);
            }
            case "kind":
            {
                var target = Target();
                if (!Fits(change.Kind!, target.Measures.Length))
                    throw new WorkspaceException($"“{target.Title}” cannot be shown as {change.Kind}.", 409);
                return (
                    [.. charts.Select(c => c.Id == target.Id ? c with { Kind = change.Kind!, Hidden = false } : c)],
                    weeks
                );
            }
            case "track":
            {
                // Tracking a number the page already has only shows its chart again, if stopping it hid it.
                if (Known(charts, change.Target!) is not null)
                    return (
                        [
                            .. charts.Select(c =>
                                c.Hidden && c.Measures is [var only] && Same(only, change.Target!)
                                    ? c with
                                    {
                                        Hidden = false,
                                    }
                                    : c
                            ),
                        ],
                        weeks
                    );
                // A number named like one of the role's chart keys has no id of its own to take; the page stays as it is.
                if (charts.Any(c => c.Id == employeeId + ":" + change.Target))
                    return (charts, weeks);
                var chart = new CompanyChart(
                    employeeId + ":" + change.Target,
                    "number",
                    change.Target!,
                    [change.Target!],
                    employeeId
                );
                return ([chart, .. charts], weeks);
            }
            case "add":
            {
                var known = charts.SelectMany(c => c.Measures).DistinctBy(m => m.ToLowerInvariant()).ToArray();
                var measures = change
                    .Measures!.Select(m =>
                        known.FirstOrDefault(k => Same(k, m))
                        ?? throw new WorkspaceException($"There is no number called “{m}” to chart.", 409)
                    )
                    .DistinctBy(m => m.ToLowerInvariant())
                    .ToArray();
                if (!Fits(change.Kind!, measures.Length) || measures.Length > ChartMeasures)
                    throw new WorkspaceException($"A {change.Kind} chart cannot show {measures.Length} numbers.", 409);
                var id =
                    employeeId
                    + ":custom:"
                    + ContentGuard.Digest(change.Kind + "|" + string.Join("|", measures).ToLowerInvariant())[..12];
                var title =
                    measures.Length == 1 ? measures[0]
                    : change.Kind == "steps" ? $"{measures[0]} to {measures[^1]}"
                    : string.Join(", ", measures);
                var chart = new CompanyChart(
                    id,
                    change.Kind!,
                    title.Length <= 80 ? title : title[..80],
                    measures,
                    employeeId
                );
                return ([chart, .. charts.Where(c => c.Id != id)], weeks);
            }
            default:
                throw new WorkspaceException("Unknown Stats change.", 422);
        }
    }

    private static string? Known(CompanyChart[] charts, string number) =>
        charts.SelectMany(c => c.Measures).FirstOrDefault(m => Same(m, number));

    private static string TrackText(string name, string source) =>
        source == "owner"
            ? $"Start tracking “{name}”; you enter it each week"
            : $"Start tracking “{name}” from site analytics ({source[5..].Replace('-', ' ')})";

    private static string KindWords(string kind) =>
        kind switch
        {
            "number" => "a number",
            "trend" => "a trend",
            _ => kind,
        };

    // A change worded with the page's own spelling of each chart and number.
    private static CompanyStatsChange Canonical(CompanyStatsChange change, CompanyChart[] charts)
    {
        if (change.Op == "add")
        {
            var known = charts.SelectMany(c => c.Measures).ToArray();
            var measures = change.Measures!.Select(m => known.FirstOrDefault(k => Same(k, m)) ?? m).ToArray();
            return change with
            {
                Measures = measures,
                Text = $"Add a {change.Kind} chart of {string.Join(change.Kind == "steps" ? " → " : ", ", measures)}",
            };
        }
        var title = charts.FirstOrDefault(c => Same(c.Title, change.Target ?? ""))?.Title;
        return title is null || change.Target is null
            ? change
            : change with
            {
                Target = title,
                Text = change.Text.Replace(change.Target, title),
            };
    }

    private static bool Fits(string kind, int measures) =>
        kind switch
        {
            "number" or "trend" => measures == 1,
            "steps" => measures >= 2,
            "bars" => measures >= 1,
            _ => false,
        };

    // Saves a reply's suggestion as the open card in its conversation; an earlier open one there is replaced.
    private void ProposeStats(StoreConnection db, CompanyTask task, CompanyMessage reply, CompanyStatsChange[] changes)
    {
        foreach (var open in All<CompanyStatsProposal>(db).Where(p => p.ThreadId == task.ThreadId && p.State == "open"))
            Save(
                db,
                open with
                {
                    State = "replaced",
                    Version = open.Version + 1,
                },
                open.Id,
                employee: open.EmployeeId,
                state: "replaced",
                version: open.Version + 1
            );
        var proposal = new CompanyStatsProposal(Id(), task.EmployeeId, task.ThreadId, reply.Sequence, changes);
        Save(
            db,
            proposal,
            proposal.Id,
            employee: proposal.EmployeeId,
            state: proposal.State,
            version: proposal.Version
        );
        Event(
            db,
            "stats.proposed",
            proposal.Id,
            proposal.EmployeeId,
            "A Stats change was suggested. Nothing changes until the owner applies it."
        );
    }

    // stats.apply: applies every change to the page as it is now, in one save; stats.dismiss closes the card.
    private object DecideStatsProposal(StoreConnection db, CompanyCommand c, bool apply)
    {
        var proposal = Need<CompanyStatsProposal>(db, Text(c.Id, 64));
        Version(proposal.Version, c.ExpectedVersion);
        if (proposal.State != "open")
            throw new WorkspaceException("This suggestion is already closed.", 409);
        var employee = Need<CompanyEmployee>(db, proposal.EmployeeId);
        if (apply)
        {
            if (employee.State == "retired")
                throw new WorkspaceException("A retired employee's Stats page cannot change.", 409);
            var (charts, weeks, version) = EffectiveLayout(db, employee);
            foreach (var change in proposal.Changes)
            {
                if (change.Op == "track" && !Tracked(db, employee.Id).Any(t => Same(t.Name, change.Target!)))
                    AddTracked(db, employee, change.Target!, change.Source ?? "owner", null);
                (charts, weeks) = ApplyStatsChange(charts, weeks, change, employee.Id);
            }
            StoreLayout(db, employee, charts, weeks, version);
        }
        var closed = proposal with { State = apply ? "applied" : "dismissed", Version = proposal.Version + 1 };
        Save(db, closed, closed.Id, employee: closed.EmployeeId, state: closed.State, version: closed.Version);
        if (!apply)
            Event(db, "stats.dismissed", closed.Id, closed.EmployeeId, "A suggested Stats change was dismissed.");
        return closed;
    }
}
