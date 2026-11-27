using HireZero.Core;
using Microsoft.Data.Sqlite;

// My role (docs/adr/0197): the owner confirms an employee's role as written; any later edit shows as changed since
// confirmed. Hiring suggests a person's name and job title for each role.
public sealed class CompanyRoleConfirmTests : IDisposable
{
    private readonly TemporaryRoot _root = new("company-role-confirm-");

    [Fact]
    public void TheOwnerConfirmsTheRoleAsWrittenAndAnEditClearsIt()
    {
        var store = new CompanyStore(
            Path.Combine(_root.Path, "company.sqlite"),
            "owner@example.invalid",
            CompanyWorkspace.Definitions(),
            measuredRuntimeIdentity: "fictional-role-model"
        );
        var task = MeasuredQueueChecks.Seed(store);
        var employee = MeasuredQueueChecks
            .Items<CompanyEmployee>(store, "employees")
            .Single(e => e.Id == task.EmployeeId);
        Assert.False(employee.RoleConfirmed);

        store.Apply(
            MeasuredQueueChecks.C("member.invite") with
            {
                Body = "approver@example.invalid",
                Decision = "approver",
            }
        );
        var member = store.SignIn("fictional-approver", "approver@example.invalid", true, "Fictional Approver")!;
        Assert.Equal(
            403,
            Assert
                .Throws<WorkspaceException>(() =>
                    store.Apply(
                        MeasuredQueueChecks.C("employee.role-confirm") with
                        {
                            Id = employee.Id,
                            ExpectedVersion = employee.Version,
                        },
                        member.Subject,
                        out _
                    )
                )
                .Status
        );

        var confirmed = CompanyJson.Decode<CompanyEmployee>(
            store.Apply(
                MeasuredQueueChecks.C("employee.role-confirm") with
                {
                    Id = employee.Id,
                    ExpectedVersion = employee.Version,
                }
            )
        );
        Assert.True(confirmed.RoleConfirmed);
        Assert.NotNull(confirmed.RoleConfirmedAt);

        var edited = CompanyJson.Decode<CompanyEmployee>(
            store.Apply(
                MeasuredQueueChecks.C("employee.role-settings") with
                {
                    Id = employee.Id,
                    ExpectedVersion = confirmed.Version,
                    SuccessMeasure = "Fictional workshop sign-ups per week",
                }
            )
        );
        Assert.False(edited.RoleConfirmed);
        Assert.Equal(confirmed.RoleConfirmedAt, edited.RoleConfirmedAt);
    }

    [Fact]
    public void HiringSuggestsAPersonsNameAndTitleForEachHireableRole()
    {
        var roles = CompanyWorkspace.Definitions().ToDictionary(r => r.Id);
        Assert.Equal("Chip", roles["marketing"].Manifest!.Onboarding.SuggestedName);
        Assert.Equal("Growth marketer", roles["marketing"].Manifest!.Onboarding.SuggestedTitle);
        foreach (var id in new[] { "developer", "support", "ceo" })
        {
            Assert.False(string.IsNullOrWhiteSpace(roles[id].Manifest!.Onboarding.SuggestedName));
            Assert.False(string.IsNullOrWhiteSpace(roles[id].Manifest!.Onboarding.SuggestedTitle));
        }
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        _root.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }
}
