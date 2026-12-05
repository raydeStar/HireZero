using HireZero.Core;
using Microsoft.Data.Sqlite;

// Stats charts saved in the company (docs/adr/0200-stats-charts-in-the-company.md).
public sealed class CompanyDashboardTests : IDisposable
{
    private readonly TemporaryRoot _root = new("company-dashboard-");

    private CompanyStore Store() =>
        new(Path.Combine(_root.Path, "company.sqlite"), "owner@example.invalid", CompanyWorkspace.Definitions());

    private static CompanyCommand C(string action) => MeasuredQueueChecks.C(action);

    private static string Layout(int weeks, params CompanyChart[] charts) =>
        CompanyJson.Encode(new CompanyDashboardLayout(charts, weeks));

    [Fact]
    public void AStatsLayoutIsSavedInTheCompanyAndReplacedFromItsCurrentVersion()
    {
        var store = Store();
        var employee = SealedPlanFixture.HireDeveloper(store).Id;
        CompanyChart Chart(string kind, params string[] measures) =>
            new(employee + ":" + string.Join("+", measures), kind, "Fictional " + kind, measures, employee);
        var save = C("dashboard.save") with
        {
            EmployeeId = employee,
            Body = Layout(8, Chart("trend", "Visits"), Chart("steps", "Visits", "Sign-ups") with { Hidden = true }),
        };
        var saved = CompanyJson.Decode<CompanyDashboard>(store.Apply(save));
        Assert.Equal(
            (employee, employee, 1, 8, 2),
            (saved.Id, saved.EmployeeId, saved.Version, saved.Weeks, saved.Charts.Length)
        );
        Assert.True(saved.Charts[1].Hidden);
        Assert.Equal(
            CompanyJson.Encode(saved),
            CompanyJson.Encode(Assert.Single(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards")))
        );

        // A second save needs the current version; an empty list goes back to the defaults the page draws.
        var reset = save with
        {
            RequestId = Guid.NewGuid().ToString(),
            Body = Layout(4),
        };
        Assert.Throws<WorkspaceException>(() => store.Apply(reset));
        var cleared = CompanyJson.Decode<CompanyDashboard>(store.Apply(reset with { ExpectedVersion = 1 }));
        Assert.Equal((2, 4, 0), (cleared.Version, cleared.Weeks, cleared.Charts.Length));

        // The company dashboard is its own record and may chart any employee's numbers.
        var company = CompanyJson.Decode<CompanyDashboard>(
            store.Apply(C("dashboard.save") with { Body = Layout(4, Chart("number", "Visits")) })
        );
        Assert.Equal((CompanyStore.CompanyDashboardId, (string?)null), (company.Id, company.EmployeeId));
        Assert.Equal(2, MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards").Length);
        Assert.Equal(CompanyRoles.Approver, CompanyAccess.Required("dashboard.save"));
        Assert.True(store.VerifyAudit().Intact);
    }

    [Fact]
    public void AStatsLayoutIsBounded()
    {
        var store = Store();
        var employee = SealedPlanFixture.HireDeveloper(store).Id;
        var other = SealedPlanFixture.HireDeveloper(store, "Fictional Second Developer").Id;
        CompanyChart Chart(string kind, params string[] measures) =>
            new(Guid.NewGuid().ToString("N"), kind, "Fictional chart", measures, employee);
        var save = C("dashboard.save") with { EmployeeId = employee };
        foreach (
            var body in new[]
            {
                Layout(5, Chart("trend", "Visits")),
                Layout(4, Chart("pie", "Visits")),
                Layout(4, Chart("trend", "Visits", "Sign-ups")),
                Layout(4, Chart("steps", "Visits")),
                Layout(4, Chart("bars", "Visits", "visits")),
                Layout(4, Chart("bars", [.. Enumerable.Range(0, 9).Select(i => "Step " + i)])),
                Layout(4, Chart("bars")),
                Layout(4, Chart("trend", "Visits") with { EmployeeId = other }),
                Layout(
                    4,
                    Chart("trend", "Visits") with
                    {
                        Id = "same",
                    },
                    Chart("number", "Orders") with
                    {
                        Id = "same",
                    }
                ),
                Layout(4, [.. Enumerable.Range(0, 33).Select(_ => Chart("number", "Visits"))]),
                Layout(4, Chart("trend", "Visits") with { Title = " " }),
                "{\"charts\":null,\"weeks\":4}",
                "[]",
            }
        )
            Assert.Throws<WorkspaceException>(() =>
                store.Apply(save with { RequestId = Guid.NewGuid().ToString(), Body = body })
            );
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(save with { EmployeeId = "missing", Body = Layout(4, Chart("trend", "Visits")) })
        );
        Assert.Empty(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"));
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        _root.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }
}
