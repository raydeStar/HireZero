using HireZero.Core;
using Microsoft.Data.Sqlite;

public sealed class CompanyTaskNumberTests : IDisposable
{
    private readonly TemporaryRoot _root = new("company-task-number-");

    [Fact]
    public void EachNewTaskGetsTheNextShortNumberInItsCompany()
    {
        var store = new CompanyStore(
            Path.Combine(_root.Path, "company.sqlite"),
            "owner@example.invalid",
            CompanyWorkspace.Definitions(),
            measuredRuntimeIdentity: "fictional-number-model"
        );
        var first = MeasuredQueueChecks.Seed(store);
        var second = CompanyJson.Decode<CompanyTask>(
            store.Apply(
                MeasuredQueueChecks.C("task.create") with
                {
                    EmployeeId = first.EmployeeId,
                    ThreadId = first.ThreadId,
                    Skill = "marketing-draft",
                    Body = MeasuredQueueChecks.Brief,
                }
            )
        );

        Assert.True(first.Number >= 1);
        Assert.Equal(first.Number + 1, second.Number);
        Assert.Equal(2, store.Work(second.Id).Number);

        // A chat reply is not queue work: it gets no number and the next task continues the sequence.
        var reply = CompanyJson.Decode<CompanyTask>(
            System
                .Text.Json.JsonSerializer.SerializeToElement(
                    CompanyJson.Decode<System.Text.Json.JsonElement>(
                        store.Apply(
                            MeasuredQueueChecks.C("conversation.prepare") with
                            {
                                EmployeeId = first.EmployeeId,
                                ThreadId = first.ThreadId,
                                Scope = "employee",
                                CreditAllowance = 10,
                                Body = "How is the fictional draft going?",
                            }
                        )
                    )
                )
                .GetProperty("task")
                .GetRawText()
        );
        Assert.Equal("conversation", reply.Kind);
        Assert.Equal(0, reply.Number);
        var third = CompanyJson.Decode<CompanyTask>(
            store.Apply(
                MeasuredQueueChecks.C("task.create") with
                {
                    EmployeeId = first.EmployeeId,
                    ThreadId = first.ThreadId,
                    Skill = "marketing-draft",
                    Body = MeasuredQueueChecks.Brief,
                }
            )
        );
        Assert.Equal(3, third.Number);
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        _root.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }
}
