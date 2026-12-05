namespace HireZero.Core;

// One chart on a Stats page (docs/adr/0200-stats-charts-in-the-company.md). Measures name the employee's weekly numbers
// (CompanyReading values) in the order the chart draws them; Core does not know what they mean.
public sealed record CompanyChart(
    string Id,
    string Kind,
    string Title,
    string[] Measures,
    string EmployeeId,
    bool Hidden = false
);

// A Stats page's saved layout: an employee's, or the company dashboard's when EmployeeId is null. Charts it does not
// list are drawn after the listed ones, so a new number shows up without anyone saving again.
public sealed record CompanyDashboard(
    string Id,
    string? EmployeeId,
    CompanyChart[] Charts,
    int Weeks,
    string UpdatedBy,
    DateTimeOffset UpdatedAt,
    int Version = 1
);

public sealed record CompanyDashboardLayout(CompanyChart[] Charts, int Weeks);

public sealed partial class CompanyStore
{
    public const string CompanyDashboardId = "company";
    public const int DashboardCharts = 32;
    public const int ChartMeasures = 8;
    public static readonly string[] ChartKinds = ["number", "trend", "bars", "steps"];
    public static readonly int[] DashboardWeeks = [4, 8, 12, 26];

    private const string DashboardSchema =
        "CREATE TABLE IF NOT EXISTS co_dashboards(id TEXT NOT NULL,company_id TEXT NOT NULL,parent_id TEXT,employee_id TEXT,state TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(company_id,id),FOREIGN KEY(company_id) REFERENCES co_company(id),FOREIGN KEY(company_id,employee_id) REFERENCES co_employees(company_id,id));";

    // dashboard.save: EmployeeId names the employee's Stats page (none for the company dashboard); Body is
    // {charts, weeks}. Saving replaces the layout as its next version, from the current version only.
    private object SaveDashboard(StoreConnection db, CompanyCommand c)
    {
        var employee = c.EmployeeId is null ? null : Need<CompanyEmployee>(db, Text(c.EmployeeId, 64));
        if (employee?.State == "retired")
            throw new WorkspaceException("A retired employee's Stats page cannot change.", 409);
        CompanyDashboardLayout? layout;
        try
        {
            layout = CompanyJson.Decode<CompanyDashboardLayout>(c.Body ?? "null");
        }
        catch (System.Text.Json.JsonException)
        {
            throw new WorkspaceException("Send the layout as its charts and weeks.", 422);
        }
        if (layout?.Charts is null || layout.Charts.Any(chart => chart is null))
            throw new WorkspaceException("Send the layout as its charts and weeks.", 422);
        return StoreLayout(db, employee, layout.Charts, layout.Weeks, c.ExpectedVersion);
    }

    // Checks a page's charts and saves them as the layout's next version, from its current version only.
    private CompanyDashboard StoreLayout(
        StoreConnection db,
        CompanyEmployee? employee,
        CompanyChart[] proposed,
        int weeks,
        int expectedVersion
    )
    {
        var layout = new CompanyDashboardLayout(proposed, weeks);
        if (!DashboardWeeks.Contains(layout.Weeks))
            throw new WorkspaceException("Show 4, 8, 12 or 26 weeks.", 422);
        if (layout.Charts.Length > DashboardCharts)
            throw new WorkspaceException($"Keep a Stats page to {DashboardCharts} charts.", 422);
        var employees = All<CompanyEmployee>(db).Select(e => e.Id).ToHashSet();
        var charts = layout
            .Charts.Select(chart =>
            {
                if (!ChartKinds.Contains(chart.Kind))
                    throw new WorkspaceException("Draw a chart as a number, trend, bars or steps.", 422);
                if (chart.Measures is null || chart.Measures.Length is 0 or > ChartMeasures)
                    throw new WorkspaceException($"Chart between 1 and {ChartMeasures} numbers.", 422);
                var measures = chart.Measures.Select(m => Text(m, 60)).ToArray();
                if (measures.Select(m => m.ToLowerInvariant()).Distinct().Count() != measures.Length)
                    throw new WorkspaceException("Name each number in a chart once.", 422);
                if (chart.Kind == "steps" && measures.Length < 2)
                    throw new WorkspaceException("Steps need at least two numbers.", 422);
                if (chart.Kind is "number" or "trend" && measures.Length != 1)
                    throw new WorkspaceException("A number or a trend shows one number.", 422);
                var owner = employee?.Id ?? Text(chart.EmployeeId, 64);
                if (chart.EmployeeId != owner || !employees.Contains(owner))
                    throw new WorkspaceException("Chart numbers of an employee on this page.", 422);
                return chart with
                {
                    Id = Text(chart.Id, 140),
                    Title = Text(chart.Title, 80),
                    Measures = measures,
                    EmployeeId = owner,
                };
            })
            .ToArray();
        if (charts.Select(chart => chart.Id).Distinct().Count() != charts.Length)
            throw new WorkspaceException("Give each chart its own id.", 422);
        var id = employee?.Id ?? CompanyDashboardId;
        var prior = Find<CompanyDashboard>(db, id);
        Version(prior?.Version ?? 0, expectedVersion);
        var dashboard = new CompanyDashboard(
            id,
            employee?.Id,
            charts,
            layout.Weeks,
            CurrentActor.Value?.Subject ?? CompanyActor.System,
            Clock(),
            (prior?.Version ?? 0) + 1
        );
        Save(db, dashboard, id, employee: employee?.Id, state: "saved", version: dashboard.Version);
        Event(
            db,
            "dashboard.saved",
            id,
            employee?.Id,
            employee is null ? "The company dashboard's layout changed" : $"{employee.Name}'s Stats page changed"
        );
        return dashboard;
    }
}
