using HireZero.Core;
using Microsoft.Data.Sqlite;

// Ranked goals (docs/adr/0207-ranked-goals.md): the owner keeps up to five goals in order, and every employee's work
// packet carries them most important first. Fictional goals.
public sealed class CompanyGoalTests : IDisposable
{
    private readonly TemporaryRoot _root = new("goals-");

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        _root.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }

    private static CompanyCommand C(string action) => MeasuredQueueChecks.C(action);

    private sealed class FixedReply : IModelProvider, IMeasuredModelProvider
    {
        public bool Qualified => false;
        public string Status => "Fictional fixed reply";
        public string RuntimeIdentity => "fictional-fixed-runtime";

        public ModelInputAccounting CountInput(ModelCall call) => throw new NotSupportedException();

        public Task<ModelReply> CompleteAsync(ModelCall call, CancellationToken token) =>
            throw new NotSupportedException();

        public Task<ModelReply> CompleteMeasuredAsync(ModelCall call, CompanyMeasuredJob job, CancellationToken token)
        {
            LastCall = call;
            return Task.FromResult(
                new ModelReply("Noted.", 130, "fictional-receipt-" + Guid.NewGuid().ToString("N"), new(100, 30))
            );
        }

        public ModelCall? LastCall { get; private set; }
    }

    private CompanyStore Store(FixedReply? model = null) =>
        new(
            Path.Combine(_root.Path, Guid.NewGuid().ToString("N"), "company.sqlite"),
            "owner@example.invalid",
            CompanyWorkspace.Definitions(),
            measuredRuntimeIdentity: (model ?? new FixedReply()).RuntimeIdentity
        );

    private static CompanyGoal Add(CompanyStore store, string text, string? place = null) =>
        CompanyJson.Decode<CompanyGoal>(store.Apply(C("goal.add") with { Body = text, Name = place }));

    private static CompanyGoal[] Goals(CompanyStore store) => MeasuredQueueChecks.Items<CompanyGoal>(store, "goals");

    private static string[] Ranked(CompanyStore store) =>
        [.. Goals(store).Where(g => g.State == "active").OrderBy(g => g.Rank).Select(g => g.Rank + " " + g.Text)];

    [Fact]
    public void GoalsKeepTheOwnersOrderAsTheyAreAddedAndMoved()
    {
        var store = Store();
        MeasuredQueueChecks.Seed(store);
        Add(store, "Get ten new sign-ups a week");
        var press = Add(store, "Be  listed in two\nlocal guides");
        Add(store, "Launch the spring kit", "1");
        Assert.Equal(
            ["1 Launch the spring kit", "2 Get ten new sign-ups a week", "3 Be listed in two local guides"],
            Ranked(store)
        );

        press = Goals(store).Single(g => g.Id == press.Id);
        store.Apply(C("goal.move") with { Id = press.Id, ExpectedVersion = press.Version, Name = "1" });
        Assert.Equal(
            ["1 Be listed in two local guides", "2 Launch the spring kit", "3 Get ten new sign-ups a week"],
            Ranked(store)
        );

        // A stale version is refused; nothing moves.
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(C("goal.move") with { Id = press.Id, ExpectedVersion = press.Version, Name = "3" })
        );
        Assert.Equal("1 Be listed in two local guides", Ranked(store)[0]);
        Assert.Throws<WorkspaceException>(() => Add(store, "launch the SPRING kit"));
        Assert.Throws<WorkspaceException>(() => Add(store, "   "));
    }

    [Fact]
    public void AClosedGoalLeavesTheRankingAndCanComeBackAtTheBottom()
    {
        var store = Store();
        MeasuredQueueChecks.Seed(store);
        var first = Add(store, "Launch the spring kit");
        Add(store, "Get ten new sign-ups a week");
        Add(store, "Be listed in two local guides");

        var done = CompanyJson.Decode<CompanyGoal>(
            store.Apply(C("goal.close") with { Id = first.Id, ExpectedVersion = first.Version, Decision = "done" })
        );
        Assert.Equal("done", done.State);
        Assert.Equal(["1 Get ten new sign-ups a week", "2 Be listed in two local guides"], Ranked(store));

        store.Apply(C("goal.reopen") with { Id = done.Id, ExpectedVersion = done.Version });
        Assert.Equal("3 Launch the spring kit", Ranked(store)[2]);

        for (var i = 0; i < 2; i++)
            Add(store, $"Fictional goal {i}");
        var full = Assert.Throws<WorkspaceException>(() => Add(store, "A sixth goal"));
        Assert.Equal(409, full.Status);
    }

    [Fact]
    public async Task AnEmployeesWorkPacketCarriesTheGoalsMostImportantFirst()
    {
        var model = new FixedReply();
        var store = Store(model);
        var seeded = MeasuredQueueChecks.Seed(store);
        Add(store, "Get ten new sign-ups a week");
        Add(store, "Launch the spring kit", "1");

        var prepared = CompanyJson.Decode<Prepared>(
            store.Apply(
                C("conversation.prepare") with
                {
                    EmployeeId = seeded.EmployeeId,
                    ThreadId = seeded.ThreadId,
                    Scope = "employee",
                    Body = "What should you work on?",
                    CreditAllowance = 1,
                }
            )
        );
        await new CompanyScheduler(store, model).RunMeasuredOnceAsync(
            C("measured.run") with
            {
                Id = prepared.Attempt.Id,
                ExpectedVersion = prepared.Attempt.Version,
                Digest = prepared.Attempt.Measured!.Digest,
                Decision = "accept-soft-limits",
            },
            model,
            TestContext.Current.CancellationToken
        );

        var call = model.LastCall!;
        Assert.Equal(
            [new CompanyGoalBrief(1, "Launch the spring kit"), new CompanyGoalBrief(2, "Get ten new sign-ups a week")],
            call.Context.Goals ?? []
        );
        Assert.Contains("rank 1 is the most important", call.Instructions);
    }

    private sealed record Prepared(CompanyMessage Message, CompanyTask Task, CompanyAttempt Attempt);
}
