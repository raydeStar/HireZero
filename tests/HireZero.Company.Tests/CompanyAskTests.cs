using System.Text.Json;
using HireZero.Core;
using Microsoft.Data.Sqlite;

// Asks with steps (docs/adr/0205-asks-with-steps.md): a private reply may end with "[ask: ...]" and "[step: ...]"
// lines; they are removed from the text and become one ask. The owner changes, drops and restores steps, and one yes
// puts each kept step on the employee's work queue. Fictional replies.
public sealed class CompanyAskTests : IDisposable
{
    private readonly TemporaryRoot _root = new("asks-");

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        _root.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }

    private static CompanyCommand C(string action) => MeasuredQueueChecks.C(action);

    private sealed class FixedReply(string body) : IModelProvider, IMeasuredModelProvider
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
                new ModelReply(Body, 130, "fictional-receipt-" + Guid.NewGuid().ToString("N"), new(100, 30))
            );
        }

        public string Body { get; set; } = body;
        public ModelCall? LastCall { get; private set; }
    }

    private sealed record Prepared(CompanyMessage Message, CompanyTask Task, CompanyAttempt Attempt);

    private sealed record Approved(CompanyAsk Ask, CompanyTask[] Tasks);

    private const string Offer =
        "Search is where new visitors would come from, and the site does not help it yet.\n"
        + "[ask: May I make the site easier to find in search?]\n"
        + "[step: 1. Rewrite the home page title and description]\n"
        + "[step: Add a plain-language page for each kit]\n"
        + "[step: Write alt text for the product photos]\n"
        + "[step: add a plain-language page for each kit]\n"
        + "[step: ]";

    private (CompanyStore Store, FixedReply Model, CompanyTask Seeded) Company(
        string reply,
        CompanyRole[]? roles = null
    )
    {
        var model = new FixedReply(reply);
        var store = new CompanyStore(
            Path.Combine(_root.Path, Guid.NewGuid().ToString("N"), "company.sqlite"),
            "owner@example.invalid",
            roles ?? CompanyWorkspace.Definitions(),
            measuredRuntimeIdentity: model.RuntimeIdentity
        );
        return (store, model, MeasuredQueueChecks.Seed(store));
    }

    private static async Task<Prepared> Reply(CompanyStore store, FixedReply model, CompanyTask seeded)
    {
        var prepared = CompanyJson.Decode<Prepared>(
            store.Apply(
                C("conversation.prepare") with
                {
                    EmployeeId = seeded.EmployeeId,
                    ThreadId = seeded.ThreadId,
                    Scope = "employee",
                    Body = "What would you do next?",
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
            model
        );
        return prepared;
    }

    private static CompanyAsk[] Asks(CompanyStore store) => MeasuredQueueChecks.Items<CompanyAsk>(store, "asks");

    private static CompanyNeed[] Needs(CompanyStore store)
    {
        var day = new DateTimeOffset(DateTime.UtcNow.Date, TimeSpan.Zero);
        return store.Today(day.ToString("yyyy-MM-dd"), day, day.AddDays(1)).NeedsYou;
    }

    private static CompanyTask[] Queue(CompanyStore store, string employee) =>
        [
            .. MeasuredQueueChecks
                .Items<CompanyTask>(store, "tasks")
                .Where(t => t.EmployeeId == employee && t.State == "queued"),
        ];

    private static CompanyAsk Step(
        CompanyStore store,
        CompanyAsk ask,
        string step,
        string decision,
        string? body = null
    ) =>
        CompanyJson.Decode<CompanyAsk>(
            store.Apply(
                C("ask.step") with
                {
                    Id = ask.Id,
                    ExpectedVersion = ask.Version,
                    Name = step,
                    Decision = decision,
                    Body = body,
                }
            )
        );

    [Fact]
    public async Task AReplyOffersWorkAndOneYesQueuesTheKeptSteps()
    {
        var (store, model, seeded) = Company(Offer);
        var before = Queue(store, seeded.EmployeeId).Length;
        var prepared = await Reply(store, model, seeded);

        // The reply was told how to offer work, and the lines are gone from what the owner reads.
        Assert.Contains("[ask: May I ...?]", model.LastCall!.Instructions);
        var detail = JsonSerializer.SerializeToElement(
            store.Thread(seeded.EmployeeId, prepared.Task.ThreadId),
            CompanyJson.Options
        );
        var reply = detail.GetProperty("messages").EnumerateArray().Last();
        Assert.Equal(
            "Search is where new visitors would come from, and the site does not help it yet.",
            reply.GetProperty("body").GetString()
        );

        // One ask after that reply: the question, and each step once, without its list number.
        var ask = Assert.Single(Asks(store));
        Assert.Equal("open", ask.State);
        Assert.Equal(reply.GetProperty("sequence").GetInt64(), ask.AfterSequence);
        Assert.Equal("May I make the site easier to find in search?", ask.Question);
        Assert.Equal("marketing-goal-draft", ask.Skill);
        Assert.Equal(
            [
                "Rewrite the home page title and description",
                "Add a plain-language page for each kit",
                "Write alt text for the product photos",
            ],
            ask.Steps.Select(s => s.Text)
        );
        // Nothing is on the work queue yet, and the ask is the first thing waiting on the owner.
        Assert.Equal(before, Queue(store, seeded.EmployeeId).Length);
        var need = Needs(store)[0];
        Assert.Equal(
            ("ask", ask.Question, ask.Id, ask.ThreadId),
            (need.Kind, need.Title, need.TargetId, need.ThreadId)
        );

        // The owner rewords one step, drops another, drops and restores the third.
        ask = Step(store, ask, "s1", "change", "  Rewrite the home page title only ");
        Assert.Equal(
            ("Rewrite the home page title only", "Rewrite the home page title and description"),
            (ask.Steps[0].Text, ask.Steps[0].Original)
        );
        ask = Step(store, ask, "s2", "remove");
        ask = Step(store, ask, "s3", "remove");
        ask = Step(store, ask, "s3", "restore");
        Assert.Equal([false, true, false], ask.Steps.Select(s => s.Removed));
        // Changing a step back to the employee's words forgets the change.
        Assert.Null(
            Step(store, Step(store, ask, "s3", "change", "Alt text"), "s3", "change", ask.Steps[2].Text)
                .Steps[2]
                .Original
        );
        ask = Assert.Single(Asks(store));
        Assert.Throws<WorkspaceException>(() => Step(store, ask with { Version = ask.Version - 1 }, "s1", "remove"));
        Assert.Throws<WorkspaceException>(() => Step(store, ask, "s9", "remove"));
        Assert.Throws<WorkspaceException>(() => Step(store, ask, "s1", "change", "  "));
        Assert.Equal(before, Queue(store, seeded.EmployeeId).Length);

        // Yes: the two kept steps are two queued tasks, in order, in the ask's conversation, as the role's ask skill.
        var approved = CompanyJson.Decode<Approved>(
            store.Apply(C("ask.approve") with { Id = ask.Id, ExpectedVersion = ask.Version })
        );
        Assert.Equal("queued", approved.Ask.State);
        Assert.Equal(approved.Tasks.Select(t => t.Id), approved.Ask.Tasks);
        var queued = Queue(store, seeded.EmployeeId).Where(t => approved.Ask.Tasks.Contains(t.Id)).ToArray();
        Assert.Equal(2, queued.Length);
        Assert.All(queued, t => Assert.Equal(("marketing-goal-draft", ask.ThreadId), (t.Skill, t.ThreadId)));
        Assert.StartsWith("Rewrite the home page title only\n", queued[0].Input);
        Assert.StartsWith("Write alt text for the product photos\n", queued[1].Input);
        Assert.Contains(ask.Question, queued[0].Input);
        Assert.True(queued[0].Number < queued[1].Number);
        Assert.DoesNotContain(Needs(store), n => n.Kind == "ask");

        // A closed ask cannot be changed or approved again.
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(C("ask.approve") with { Id = ask.Id, ExpectedVersion = approved.Ask.Version })
        );
        Assert.Throws<WorkspaceException>(() => Step(store, approved.Ask, "s2", "restore"));
        Assert.Equal(CompanyRoles.Approver, CompanyAccess.Required("ask.approve"));
        Assert.True(store.VerifyAudit().Intact);
    }

    [Fact]
    public async Task ALaterAskReplacesAnOpenOneAndNoQueuesNothing()
    {
        var (store, model, seeded) = Company(Offer);
        await Reply(store, model, seeded);
        model.Body = "[ask: May I draft a welcome email for new sign-ups?]\n[step: Draft the email]";
        var second = await Reply(store, model, seeded);
        var asks = Asks(store);
        Assert.Equal(["replaced", "open"], asks.Select(a => a.State));
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(C("ask.approve") with { Id = asks[0].Id, ExpectedVersion = asks[0].Version })
        );
        // A reply that was only the ask is saved as its question.
        var detail = JsonSerializer.SerializeToElement(
            store.Thread(seeded.EmployeeId, second.Task.ThreadId),
            CompanyJson.Options
        );
        Assert.Equal(
            "May I draft a welcome email for new sign-ups?",
            detail.GetProperty("messages").EnumerateArray().Last().GetProperty("body").GetString()
        );

        // With every step dropped there is nothing to say yes to.
        var before = Queue(store, seeded.EmployeeId).Length;
        var empty = Step(store, asks[1], "s1", "remove");
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(C("ask.approve") with { Id = empty.Id, ExpectedVersion = empty.Version })
        );
        var declined = CompanyJson.Decode<CompanyAsk>(
            store.Apply(C("ask.decline") with { Id = empty.Id, ExpectedVersion = empty.Version })
        );
        Assert.Equal("declined", declined.State);
        Assert.Equal(before, Queue(store, seeded.EmployeeId).Length);
        Assert.DoesNotContain(Needs(store), n => n.Kind == "ask");
    }

    [Fact]
    public async Task AnAskNeedsItsQuestionAndAStepAndTakesAtMostFive()
    {
        var (store, model, seeded) = Company("Steps without a question.\n[step: Draft the email]");
        await Reply(store, model, seeded);
        model.Body = "A question without steps. [ask: May I tidy the pricing page?]";
        var prepared = await Reply(store, model, seeded);
        Assert.Empty(Asks(store));
        var detail = JsonSerializer.SerializeToElement(
            store.Thread(seeded.EmployeeId, prepared.Task.ThreadId),
            CompanyJson.Options
        );
        Assert.Equal(
            "A question without steps.",
            detail.GetProperty("messages").EnumerateArray().Last().GetProperty("body").GetString()
        );

        model.Body =
            "[ask: May I plan the spring launch?]\n"
            + string.Join("\n", Enumerable.Range(1, 7).Select(i => $"[step: Fictional step {i}]"))
            + "\n[step: "
            + new string('x', CompanyStore.AskTextLength + 1)
            + "]";
        await Reply(store, model, seeded);
        var ask = Assert.Single(Asks(store));
        Assert.Equal(
            Enumerable.Range(1, CompanyStore.AskSteps).Select(i => $"Fictional step {i}"),
            ask.Steps.Select(s => s.Text)
        );
    }

    [Fact]
    public async Task ARoleWithoutAnAskSkillIsNotToldAboutAsksAndRaisesNone()
    {
        var roles = CompanyWorkspace.Definitions().Select(r => r with { AskSkill = null }).ToArray();
        var (store, model, seeded) = Company(Offer, roles);
        await Reply(store, model, seeded);
        Assert.DoesNotContain("[ask:", model.LastCall!.Instructions);
        Assert.Empty(Asks(store));
    }

    [Fact]
    public async Task AFullWorkQueueRefusesTheWholeAsk()
    {
        var (store, model, seeded) = Company(Offer);
        await Reply(store, model, seeded);
        var ask = Assert.Single(Asks(store));
        // The seeded company already has one queued task; eight more leave room for one, and the ask keeps three.
        for (var i = 0; i < 8; i++)
            store.Apply(
                C("task.create") with
                {
                    EmployeeId = seeded.EmployeeId,
                    ThreadId = seeded.ThreadId,
                    Skill = "marketing-goal-draft",
                    Body = "Fictional queued work " + i,
                }
            );
        var before = Queue(store, seeded.EmployeeId).Length;
        var refused = Assert.Throws<WorkspaceException>(() =>
            store.Apply(C("ask.approve") with { Id = ask.Id, ExpectedVersion = ask.Version })
        );
        Assert.Contains("room for 1 more", refused.Message);
        Assert.Equal(before, Queue(store, seeded.EmployeeId).Length);
        Assert.Equal("open", Assert.Single(Asks(store)).State);
    }
}
