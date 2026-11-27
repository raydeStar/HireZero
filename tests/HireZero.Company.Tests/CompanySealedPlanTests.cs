using HireZero.Core;
using Microsoft.Data.Sqlite;

// One approval runs a sealed plan (docs/adr/0194): the plan is checked against its role, one owner approval binds its
// exact content and end state, steps run in order with one receipt each, and anything uncertain, outside the plan,
// over its limits or stopped by the owner ends it without a retry. Fictional runner only.
public sealed class CompanySealedPlanTests : IDisposable
{
    private readonly TemporaryRoot _root = new("company-sealed-plan-");
    private DateTimeOffset _now = new(2026, 11, 27, 9, 0, 0, TimeSpan.Zero);

    private (CompanyStore Store, SealedPlanFixtureRunner Runner, CompanySealedPlan Plan) Proposed(
        string name = "plans",
        ISealedStepRunner? runner = null
    )
    {
        var fixture = new SealedPlanFixtureRunner();
        var store = new CompanyStore(
            Path.Combine(_root.Path, name + ".sqlite"),
            "owner@example.invalid",
            CompanyWorkspace.Definitions(),
            measuredRuntimeIdentity: "fictional-plan-model"
        )
        {
            Clock = () => _now,
            SealedRunner = runner ?? fixture,
        };
        var developer = SealedPlanFixture.HireDeveloper(store);
        var plan = store.ProposeSealedPlan(
            SealedPlanFixture.Proposal(developer, SealedPlanFixture.ThreadOf(store, developer))
        );
        return (store, fixture, plan);
    }

    private static CompanySealedPlan Approve(CompanyStore store, CompanySealedPlan plan, string endState) =>
        CompanyJson.Decode<CompanySealedPlan>(
            store.Apply(
                MeasuredQueueChecks.C("sealed.approve") with
                {
                    Id = plan.Id,
                    ExpectedVersion = plan.Version,
                    Digest = plan.Digest,
                    Decision = endState,
                }
            )
        );

    private static async Task<CompanySealedPlan> RunAll(CompanyStore store, ISealedStepRunner runner, string id)
    {
        while (await new CompanySealedPlanRunner(store, runner).RunNextAsync(id, CancellationToken.None)) { }
        return store.SealedPlan(id);
    }

    private static string[] EmployeeMessages(CompanyStore store, CompanySealedPlan plan) =>
        [
            .. CompanyJson
                .Decode<CompanyMessage[]>(
                    System
                        .Text.Json.JsonSerializer.SerializeToElement(
                            store.Thread(plan.EmployeeId, plan.ThreadId),
                            CompanyJson.Options
                        )
                        .GetProperty("messages")
                        .GetRawText()
                )
                .Where(m => m.Author == plan.EmployeeId)
                .Select(m => m.Body),
        ];

    private CompanyNeed[] Needs(CompanyStore store) =>
        store.Today("2026-11-27", _now.AddDays(-1), _now.AddDays(1)).NeedsYou;

    [Fact]
    public void AProposalIsCheckedAgainstItsRoleAndWaitsForTheOwner()
    {
        var (store, _, plan) = Proposed();
        Assert.Equal("proposed", plan.State);
        Assert.False(string.IsNullOrEmpty(plan.Digest));
        Assert.Contains(
            Needs(store),
            n => n.Kind == "sealed-plan" && n.TargetId == plan.Id && n.ThreadId == plan.ThreadId
        );
        var developer = MeasuredQueueChecks.Items<CompanyEmployee>(store, "employees").Single();
        var thread = SealedPlanFixture.ThreadOf(store, developer);
        var unknown = SealedPlanFixture.Proposal(developer, thread) with
        {
            Steps = [new("deploy", "Deploy to production")],
            EndStates = ["pull-request"],
        };
        Assert.Contains(
            "does not declare",
            Assert.Throws<WorkspaceException>(() => store.ProposeSealedPlan(unknown)).Message
        );
        var bounds = SealedPlanFixture.Proposal(developer, thread) with { EndStates = ["ship-it-anyway"] };
        Assert.Throws<WorkspaceException>(() => store.ProposeSealedPlan(bounds));
        Assert.Throws<WorkspaceException>(() =>
            store.ProposeSealedPlan(SealedPlanFixture.Proposal(developer, thread) with { Limits = new(0, 60, 0) })
        );
    }

    [Fact]
    public void OnlyTheOwnerApprovesTheExactCurrentUnexpiredPlanThatAHostCanRun()
    {
        var (store, _, plan) = Proposed();
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(
                MeasuredQueueChecks.C("sealed.approve") with
                {
                    Id = plan.Id,
                    ExpectedVersion = plan.Version,
                    Digest = "a-different-plan",
                }
            )
        );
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
                        MeasuredQueueChecks.C("sealed.approve") with
                        {
                            Id = plan.Id,
                            ExpectedVersion = plan.Version,
                            Digest = plan.Digest,
                        },
                        member.Subject,
                        out _
                    )
                )
                .Status
        );
        Assert.Throws<WorkspaceException>(() => Approve(store, plan, "launch-everything"));

        var (noRunner, _, waiting) = Proposed("no-runner", new NoRunner());
        Assert.Contains(
            "cannot run",
            Assert.Throws<WorkspaceException>(() => Approve(noRunner, waiting, "pull-request")).Message
        );

        _now = _now.AddDays(4);
        Assert.Contains(
            "expired",
            Assert.Throws<WorkspaceException>(() => Approve(store, plan, "pull-request")).Message
        );
        Assert.Equal(1, store.ExpireSealedPlans());
        Assert.Equal("expired", store.SealedPlan(plan.Id).State);
        Assert.DoesNotContain(Needs(store), n => n.TargetId == plan.Id);
    }

    [Fact]
    public async Task OneApprovalRunsEveryStepToTheChosenEndStateAndReportsMilestones()
    {
        var (store, runner, plan) = Proposed();
        var approved = Approve(store, plan, "pull-request");
        Assert.Equal("running", approved.State);
        Assert.Equal(5, approved.Through);

        var done = await RunAll(store, runner, plan.Id);

        Assert.Equal("completed", done.State);
        Assert.Equal(6, done.Receipts.Length);
        Assert.All(done.Receipts, r => Assert.Equal("done", r.Outcome));
        Assert.Equal(
            ["branch", "coding-run", "tests", "commit", "push", "pull-request"],
            runner.Calls.Select(c => c.Kind).ToArray()
        );
        Assert.DoesNotContain(runner.Calls, c => c.Kind == "merge");
        var messages = EmployeeMessages(store, plan);
        Assert.Contains(messages, m => m.StartsWith("Starting “"));
        Assert.Contains(messages, m => m.StartsWith("Run the repository's tests: 14 of 14"));
        Assert.Contains(
            messages,
            m => m.StartsWith("Done: “") && m.Contains("https://example.invalid/crane-shop/pull/7")
        );
        Assert.Equal(runner.TokensPerStep * 8, done.UsedTokens);
        // The inbox hears about the plan waiting and the plan finishing, and each opens the plan.
        var notices = store.Inbox("owner@example.invalid").Items.Select(i => i.Notice).ToArray();
        Assert.Contains(notices, n => n.Title == "A plan is waiting for your yes" && n.TargetId == plan.Id);
        Assert.Contains(notices, n => n.Title == "A plan finished" && n.Destination == "sealed-plan");
        Assert.False(await new CompanySealedPlanRunner(store, runner).RunNextAsync(plan.Id, CancellationToken.None));
    }

    [Fact]
    public async Task AnUncertainStepEndsThePlanAndIsNeverRetried()
    {
        var (store, runner, plan) = Proposed();
        runner.Mode = "uncertain-at:4";
        Approve(store, plan, "merge");

        var stopped = await RunAll(store, runner, plan.Id);

        Assert.Equal("unknown", stopped.State);
        Assert.Equal(5, runner.Calls.Count);
        Assert.Equal("uncertain", stopped.Receipts[^1].Outcome);
        Assert.Contains(EmployeeMessages(store, plan), m => m.Contains("I did not retry it"));
        Assert.Contains(Needs(store), n => n.Kind == "sealed-plan" && n.Title.StartsWith("Check what happened"));
        Assert.Null(store.TakeSealedStep(plan.Id));
        var checkedPlan = CompanyJson.Decode<CompanySealedPlan>(
            store.Apply(
                MeasuredQueueChecks.C("sealed.acknowledge") with
                {
                    Id = plan.Id,
                    ExpectedVersion = stopped.Version,
                    Body = "The fictional branch exists; I opened the pull request myself.",
                }
            )
        );
        Assert.Equal("checked", checkedPlan.State);
        Assert.EndsWith("I opened the pull request myself.", checkedPlan.Reason);
        Assert.DoesNotContain(Needs(store), n => n.TargetId == plan.Id);
        Assert.Equal(5, runner.Calls.Count);

        var (faulty, faultyRunner, other) = Proposed("fault");
        faultyRunner.Mode = "throw-at:1";
        Approve(faulty, other, "pull-request");
        var interrupted = await RunAll(faulty, faultyRunner, other.Id);
        Assert.Equal("unknown", interrupted.State);
        Assert.Equal("uncertain", interrupted.Receipts[^1].Outcome);
    }

    [Fact]
    public async Task FailuresAndStepsOutsideThePlanStopItWithAReason()
    {
        var (store, runner, plan) = Proposed();
        runner.Mode = "failed-at:2";
        Approve(store, plan, "pull-request");
        var failed = await RunAll(store, runner, plan.Id);
        Assert.Equal("failed", failed.State);
        Assert.Contains("1 of 14 tests", failed.Reason);

        var (outside, outsideRunner, wide) = Proposed("outside");
        outsideRunner.Mode = "outside-at:1";
        Approve(outside, wide, "pull-request");
        var stopped = await RunAll(outside, outsideRunner, wide.Id);
        Assert.Equal("stopped", stopped.State);
        Assert.StartsWith("It needed something outside the plan", stopped.Reason);
        Assert.Contains(EmployeeMessages(outside, wide), m => m.Contains("Nothing outside the plan was done"));
    }

    [Fact]
    public async Task TheOwnerCanStopARunningPlanAndAStepInFlightStillReports()
    {
        var (store, runner, plan) = Proposed();
        var approved = Approve(store, plan, "merge");
        await new CompanySealedPlanRunner(store, runner).RunNextAsync(plan.Id, CancellationToken.None);
        var request = store.TakeSealedStep(plan.Id)!;
        Assert.True(store.SealedStepAuthorized(plan.Id, request.Step));
        // The owner's view is older than the plan: each receipt changed its version. Stopping still applies.
        store.Apply(MeasuredQueueChecks.C("sealed.stop") with { Id = plan.Id, ExpectedVersion = approved.Version });

        Assert.False(store.SealedStepAuthorized(plan.Id, request.Step));
        var reported = store.RecordSealedStep(plan.Id, request.Step, new("not-sent", "Stopped before the call."));
        Assert.Equal("stopped", reported.State);
        Assert.Equal(2, reported.Receipts.Length);
        Assert.Null(store.TakeSealedStep(plan.Id));
        Assert.Contains(EmployeeMessages(store, plan), m => m.StartsWith("Stopped as you asked. 1 of 7 steps"));
        // The owner's own Stop is not news to them.
        Assert.DoesNotContain(
            store.Inbox("owner@example.invalid").Items,
            i => i.Notice.Title == "A plan stopped" && i.Notice.TargetId == plan.Id
        );
    }

    [Fact]
    public async Task APlanStopsWhenItGoesOverItsLimitsAndAnInterruptedStepIsFencedAsUncertain()
    {
        var (store, runner, plan) = Proposed();
        runner.TokensPerStep = 6_000;
        Approve(store, plan, "merge");
        var over = await RunAll(store, runner, plan.Id);
        Assert.Equal("stopped", over.State);
        Assert.Equal("It went over its tokens limit.", over.Reason);
        Assert.Equal(2, over.Receipts.Length);

        var (restarted, _, other) = Proposed("restart");
        Approve(restarted, other, "pull-request");
        Assert.NotNull(restarted.TakeSealedStep(other.Id));
        Assert.Equal([other.Id], restarted.InterruptedSealedPlans());
        restarted.FenceSealedStep(other.Id, "HireZero restarted while this step ran.");
        var fenced = restarted.SealedPlan(other.Id);
        Assert.Equal("unknown", fenced.State);
        Assert.Empty(restarted.InterruptedSealedPlans());
    }

    [Fact]
    public void DecliningKeepsTheOwnersReason()
    {
        var (store, _, plan) = Proposed();
        var declined = CompanyJson.Decode<CompanySealedPlan>(
            store.Apply(
                MeasuredQueueChecks.C("sealed.decline") with
                {
                    Id = plan.Id,
                    ExpectedVersion = plan.Version,
                    Body = "Not this week.",
                }
            )
        );
        Assert.Equal("declined", declined.State);
        Assert.Equal("Not this week.", declined.Reason);
        Assert.Throws<WorkspaceException>(() => Approve(store, declined, "pull-request"));
    }

    [Fact]
    public void TheRoleWordsTheChoiceAndChecksScopeAndInputs()
    {
        var (store, _, plan) = Proposed();
        Assert.Equal(["Yes, open the pull request", "Yes, fix and merge"], plan.EndStates.Select(e => e.Action));
        Assert.Contains("will not see the exact change", plan.EndStates[1].Note);
        Assert.Equal([5, 6], plan.EndStates.Select(e => e.Through));
        Assert.Equal("changed lines", plan.Scope.Unit);
        Assert.Contains("Never force-pushes", plan.Scope.Rules);
        Assert.Equal("fix/shipping-once", plan.Steps[0].Inputs["branch"]);

        var developer = MeasuredQueueChecks.Items<CompanyEmployee>(store, "employees").Single();
        var proposal = SealedPlanFixture.Proposal(developer, SealedPlanFixture.ThreadOf(store, developer));
        void Refused(SealedPlanProposal p, string text) =>
            Assert.Contains(text, Assert.Throws<WorkspaceException>(() => store.ProposeSealedPlan(p)).Message);
        Refused(proposal with { Scope = proposal.Scope with { Areas = [".github/workflows/"] } }, "workflow");
        Refused(proposal with { Scope = proposal.Scope with { Areas = ["../outside/"] } }, "relative");
        Refused(proposal with { Scope = proposal.Scope with { MaxSize = 5_000 } }, "at most 400 changed lines");
        Refused(proposal with { Scope = proposal.Scope with { Target = "not a repository" } }, "owner/name");
        var steps = proposal.Steps.ToArray();
        steps[4] = steps[4] with { Inputs = new() { ["branch"] = "main" } };
        Refused(proposal with { Steps = steps }, "pushes only the branch it creates");
        steps = proposal.Steps.ToArray();
        steps[0] = steps[0] with { Inputs = [] };
        Refused(proposal with { Steps = steps }, "needs exactly: branch");
        Refused(proposal with { Steps = [.. proposal.Steps.Reverse()] }, "in order");
        Refused(proposal with { Evidence = [new("Looks like a link", "javascript:alert(1)")] }, "http(s) addresses");
    }

    [Fact]
    public async Task AChangeOutsideTheScopeStopsThePlanBeforeTheNextStep()
    {
        var (store, runner, plan) = Proposed();
        runner.Mode = "scope-at:1";
        Approve(store, plan, "merge");
        var stopped = await RunAll(store, runner, plan.Id);
        Assert.Equal("stopped", stopped.State);
        Assert.Contains("src/checkout/pay.ts", stopped.Reason);
        Assert.Equal(["branch", "coding-run"], runner.Calls.Select(c => c.Kind).ToArray());

        var (small, smallRunner, _) = Proposed("small");
        var developer = MeasuredQueueChecks.Items<CompanyEmployee>(small, "employees").Single();
        var proposal = SealedPlanFixture.Proposal(
            developer,
            SealedPlanFixture.ThreadOf(small, developer),
            "Smaller fix"
        );
        var tight = small.ProposeSealedPlan(proposal with { Scope = proposal.Scope with { MaxSize = 10 } });
        Approve(small, tight, "pull-request");
        var grown = await RunAll(small, smallRunner, tight.Id);
        Assert.Equal("stopped", grown.State);
        Assert.Contains("grew to 18 changed lines, over the plan's 10", grown.Reason);
    }

    [Fact]
    public async Task AZeroSpendLimitAllowsNoSpend()
    {
        var (store, runner, plan) = Proposed();
        Assert.Equal(0, plan.Limits.SpendCents);
        runner.SpendCentsPerStep = 3;
        Approve(store, plan, "pull-request");
        var stopped = await RunAll(store, runner, plan.Id);
        Assert.Equal("stopped", stopped.State);
        Assert.Equal("It went over its spend limit.", stopped.Reason);
        Assert.Single(runner.Calls);
    }

    [Fact]
    public async Task APausedCompanyHoldsTheNextStepAndResumesItWithoutAReplay()
    {
        var (store, runner, plan) = Proposed();
        Approve(store, plan, "pull-request");
        await new CompanySealedPlanRunner(store, runner).RunNextAsync(plan.Id, CancellationToken.None);
        var inFlight = store.TakeSealedStep(plan.Id)!;
        CompanyWorkControlTests.Set(store, paused: true);
        Assert.False(store.SealedStepAuthorized(plan.Id, inFlight.Step));
        var held = store.RecordSealedStep(plan.Id, inFlight.Step, new("not-sent", "Paused before the call."));
        Assert.Equal("running", held.State);
        Assert.False(held.DispatchTaken);
        Assert.Single(held.Receipts);
        Assert.Null(store.TakeSealedStep(plan.Id));

        CompanyWorkControlTests.Set(store, paused: false);
        var done = await RunAll(store, runner, plan.Id);
        Assert.Equal("completed", done.State);
        Assert.Equal(6, done.Receipts.Length);
        Assert.Equal(1, runner.Calls.Count(c => c.Kind == "coding-run"));
    }

    [Fact]
    public void HostileOrEmptyRunnerTextIsCleanedNotTurnedIntoAnUnknownOutcome()
    {
        var (store, _, plan) = Proposed();
        Approve(store, plan, "pull-request");
        var request = store.TakeSealedStep(plan.Id)!;
        var recorded = store.RecordSealedStep(
            plan.Id,
            request.Step,
            new("done", "   ") { Link = "javascript:alert(1)", Digest = new string('x', 900) }
        );
        Assert.Equal("running", recorded.State);
        var receipt = recorded.Receipts.Single();
        Assert.Equal("done", receipt.Outcome);
        Assert.Equal("No summary was reported.", receipt.Summary);
        Assert.Null(receipt.Link);
        Assert.True(receipt.Digest!.Length <= 128);
    }

    [Fact]
    public void AStepThatTurnsUncertainAfterStopStillAsksTheOwnerToCheck()
    {
        var (store, _, plan) = Proposed();
        var approved = Approve(store, plan, "pull-request");
        var request = store.TakeSealedStep(plan.Id)!;
        store.Apply(MeasuredQueueChecks.C("sealed.stop") with { Id = plan.Id, ExpectedVersion = approved.Version });
        var uncertain = store.RecordSealedStep(
            plan.Id,
            request.Step,
            new("uncertain", "The fictional host timed out.")
        );
        Assert.Equal("unknown", uncertain.State);
        Assert.Contains(Needs(store), n => n.TargetId == plan.Id && n.Title.StartsWith("Check what happened"));
        Assert.Contains(
            EmployeeMessages(store, plan),
            m => m.StartsWith("You stopped “") && m.Contains("did not retry")
        );
    }

    [Fact]
    public void ARetiredEmployeesPlanCannotBeApproved()
    {
        var (store, _, plan) = Proposed();
        var developer = MeasuredQueueChecks.Items<CompanyEmployee>(store, "employees").Single();
        store.Apply(
            MeasuredQueueChecks.C("employee.lifecycle") with
            {
                Id = developer.Id,
                ExpectedVersion = developer.Version,
                Decision = "retire",
            }
        );
        Assert.Contains(
            "no longer active",
            Assert.Throws<WorkspaceException>(() => Approve(store, plan, "pull-request")).Message
        );
    }

    [Fact]
    public async Task TheWorkerFencesACompanyItFirstSeesAfterStartingAndSurvivesFaults()
    {
        var (store, runner, plan) = Proposed();
        Approve(store, plan, "pull-request");
        Assert.NotNull(store.TakeSealedStep(plan.Id));
        var stores = new System.Collections.Concurrent.ConcurrentQueue<CompanyStore>([
            new FaultingStoreStandIn(_root).Store,
        ]);
        var service = new CompanySealedPlanService(
            () => [.. stores],
            runner,
            Microsoft.Extensions.Logging.Abstractions.NullLogger<CompanySealedPlanService>.Instance
        );
        await service.StartAsync(CancellationToken.None);
        try
        {
            await Task.Delay(700, TestContext.Current.CancellationToken);
            // A company opened after the worker started, with a step handed out before: recorded as uncertain.
            stores.Enqueue(store);
            var deadline = DateTime.UtcNow.AddSeconds(10);
            while (store.SealedPlan(plan.Id).State != "unknown" && DateTime.UtcNow < deadline)
                await Task.Delay(100, TestContext.Current.CancellationToken);
            Assert.Equal("unknown", store.SealedPlan(plan.Id).State);
            Assert.Empty(runner.Calls);
        }
        finally
        {
            await service.StopAsync(CancellationToken.None);
        }
    }

    // A company whose database file has been removed: every round faults, and the worker must carry on.
    private sealed class FaultingStoreStandIn
    {
        public CompanyStore Store { get; }

        public FaultingStoreStandIn(TemporaryRoot root)
        {
            var path = Path.Combine(root.Path, "faulting.sqlite");
            Store = new CompanyStore(
                path,
                "owner@example.invalid",
                CompanyWorkspace.Definitions(),
                measuredRuntimeIdentity: "x"
            );
            SqliteConnection.ClearAllPools();
            File.Delete(path);
            Directory.CreateDirectory(path);
        }
    }

    private sealed class NoRunner : ISealedStepRunner
    {
        public bool Handles(string roleId, string kind) => false;

        public Task<SealedStepOutcome> RunAsync(
            SealedStepRequest request,
            Func<bool> stillAuthorized,
            CancellationToken token
        ) => throw new InvalidOperationException();
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        _root.DisposeAsync().AsTask().GetAwaiter().GetResult();
    }
}
