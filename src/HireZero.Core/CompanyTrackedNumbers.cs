namespace HireZero.Core;

// A number an employee's Stats page tracks beyond the role's own (docs/adr/0202-tracked-numbers.md): the owner counts it
// each week, or checks a site-analytics count the weekly form fills in. Values still arrive only as saved weekly
// readings; this record names the number, says where it comes from and keeps it on the page before its first week.
// Source is "owner" or "site:visitors", "site:page-views", "site:sign-ups" or "site:new-accounts" (the daily counts of
// docs/adr/0173-site-analytics.md). State is tracked or stopped.
public sealed record CompanyTrackedNumber(
    string Id,
    string EmployeeId,
    string Name,
    string Source,
    string? Note,
    string AddedBy,
    DateTimeOffset AddedAt,
    string State = "tracked",
    int Version = 1
);

public sealed record CompanyTrackedNumberInput(string? Source, string? Note);

public sealed partial class CompanyStore
{
    public const int TrackedNumbers = 8;
    public static readonly string[] TrackedSources =
    [
        "owner",
        "site:visitors",
        "site:page-views",
        "site:sign-ups",
        "site:new-accounts",
    ];

    private const string TrackedNumberSchema =
        "CREATE TABLE IF NOT EXISTS co_tracked_numbers(id TEXT NOT NULL,company_id TEXT NOT NULL,parent_id TEXT,employee_id TEXT,state TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(company_id,id),FOREIGN KEY(company_id) REFERENCES co_company(id),FOREIGN KEY(company_id,employee_id) REFERENCES co_employees(company_id,id));";

    private CompanyTrackedNumber[] Tracked(StoreConnection db, string employeeId) =>
        [.. All<CompanyTrackedNumber>(db).Where(t => t.EmployeeId == employeeId && t.State == "tracked")];

    // tracked.add: EmployeeId and Name, Body {source, note}.
    private object AddTrackedCommand(StoreConnection db, CompanyCommand c)
    {
        CompanyTrackedNumberInput input;
        try
        {
            input = CompanyJson.Decode<CompanyTrackedNumberInput>(c.Body ?? "{}") ?? new(null, null);
        }
        catch (System.Text.Json.JsonException)
        {
            throw new WorkspaceException("Send the number's source and note.", 422);
        }
        var employee = Need<CompanyEmployee>(db, Text(c.EmployeeId, 64));
        var tracked = AddTracked(db, employee, c.Name ?? "", input.Source ?? "owner", input.Note);
        // Tracking a number again brings back the chart that stopping it hid.
        var (charts, weeks, version) = EffectiveLayout(db, employee);
        bool Hid(CompanyChart chart) => chart.Hidden && chart.Measures is [var only] && Same(only, tracked.Name);
        if (charts.Any(Hid))
            StoreLayout(
                db,
                employee,
                [.. charts.Select(chart => Hid(chart) ? chart with { Hidden = false } : chart)],
                weeks,
                version
            );
        return tracked;
    }

    private CompanyTrackedNumber AddTracked(
        StoreConnection db,
        CompanyEmployee employee,
        string name,
        string source,
        string? note
    )
    {
        if (employee.State != "active")
            throw new WorkspaceException("Track numbers for an active employee.", 409);
        name = Text(name, 60).Trim();
        if (name.Length == 0)
            throw new WorkspaceException("Name the number to track.", 422);
        if (!TrackedSources.Contains(source))
            throw new WorkspaceException("Choose where the number comes from.", 422);
        note = note is null ? null : Text(note, 200).Trim();
        var tracked = Tracked(db, employee.Id);
        if (tracked.Any(t => Same(t.Name, name)))
            throw new WorkspaceException($"“{name}” is already tracked.", 409);
        if (tracked.Length >= TrackedNumbers)
            throw new WorkspaceException($"Track at most {TrackedNumbers} numbers; stop one first.", 409);
        var stopped = All<CompanyTrackedNumber>(db)
            .FirstOrDefault(t => t.EmployeeId == employee.Id && t.State == "stopped" && Same(t.Name, name));
        var number = new CompanyTrackedNumber(
            stopped?.Id ?? Id(),
            employee.Id,
            name,
            source,
            note is { Length: > 0 } ? note : null,
            CurrentActor.Value?.Subject ?? CompanyActor.System,
            Clock(),
            "tracked",
            (stopped?.Version ?? 0) + 1
        );
        Save(db, number, number.Id, employee: employee.Id, state: number.State, version: number.Version);
        Event(db, "tracked.added", number.Id, employee.Id, $"{employee.Name}'s Stats now tracks “{name}”.");
        return number;
    }

    // tracked.stop: Id and ExpectedVersion. Its recorded weeks stay; its chart leaves the defaults once no week has it.
    private object StopTracked(StoreConnection db, CompanyCommand c)
    {
        var number = Need<CompanyTrackedNumber>(db, Text(c.Id, 64));
        Version(number.Version, c.ExpectedVersion);
        if (number.State != "tracked")
            throw new WorkspaceException("This number is not tracked.", 409);
        var stopped = number with { State = "stopped", Version = number.Version + 1 };
        Save(db, stopped, stopped.Id, employee: stopped.EmployeeId, state: stopped.State, version: stopped.Version);
        Event(db, "tracked.stopped", stopped.Id, stopped.EmployeeId, $"Stopped tracking “{stopped.Name}”.");
        // A number with recorded weeks would stay on the page as a recorded number: stopping hides its chart, so it
        // leaves Stats and the weekly form, and its weeks stay for Customize to show again (docs/adr/0202).
        var employee = Need<CompanyEmployee>(db, stopped.EmployeeId);
        var (charts, weeks, version) = EffectiveLayout(db, employee);
        bool Its(CompanyChart chart) => !chart.Hidden && chart.Measures is [var only] && Same(only, stopped.Name);
        if (employee.State != "retired" && charts.Any(Its))
            StoreLayout(
                db,
                employee,
                [.. charts.Select(chart => Its(chart) ? chart with { Hidden = true } : chart)],
                weeks,
                version
            );
        return stopped;
    }
}
