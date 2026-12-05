using System.Text.Json;
using HireZero.Core;
using HireZero.Roles.Marketing;
using Microsoft.Data.Sqlite;

// Stats changes from the conversation (docs/adr/0201-stats-changes-from-the-conversation.md): a private reply sees its
// Stats page and may end with "[stats: ...]" lines; they are removed from the text, the ones that fit the page become
// one card after the reply, and nothing changes until the owner applies it. A reply or a shift round may also start
// tracking a new number (docs/adr/0202-tracked-numbers.md). Fictional replies and numbers.
public sealed class CompanyStatsProposalTests : IDisposable
{
    private readonly TemporaryRoot _root = new("stats-proposals-");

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
        var seeded = MeasuredQueueChecks.Seed(store);
        // Two recorded weeks, so both numbers are trends by default.
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
        foreach (var (week, visits, signups) in new[] { (monday.AddDays(-7), 40, 6), (monday, 55, 9) })
            store.Apply(
                C("reading.record") with
                {
                    EmployeeId = seeded.EmployeeId,
                    Name = week.ToString("yyyy-MM-dd"),
                    Body = CompanyJson.Encode(
                        new[]
                        {
                            new CompanyMeasure("Visit the site", visits),
                            new CompanyMeasure("Start signup", signups),
                        }
                    ),
                }
            );
        return (store, model, seeded);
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
                    Body = "I don't need the signup chart; show visits as bars.",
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

    private static CompanyStatsProposal[] Proposals(CompanyStore store) =>
        MeasuredQueueChecks.Items<CompanyStatsProposal>(store, "statsProposals");

    [Fact]
    public async Task AReplySuggestsStatsChangesThatTheOwnerApplies()
    {
        var (store, model, seeded) = Company(
            "Done as a suggestion: hide signups, visits as bars, and the two as steps.\n"
                + "[stats: hide Start signup]\n[stats: Visit the site as bars]\n"
                + "[stats: add steps: Visit the site, start signup]\n[stats: hide Not a chart]\n"
                + "[stats: Start signup as steps]"
        );
        var prepared = await Reply(store, model, seeded);

        // The reply saw its page and was told how to suggest a change.
        Assert.StartsWith(
            "weeks 4; charts: Visit the site (trend); Start signup (trend);",
            model.LastCall!.Context.Stats
        );
        Assert.Contains("numbers: Visit the site, Start signup", model.LastCall.Context.Stats);
        Assert.Contains("[stats: hide Title]", model.LastCall.Instructions);

        // The tags are gone from what the owner reads; the three that fit the page are one card after the reply.
        var detail = JsonSerializer.SerializeToElement(
            store.Thread(seeded.EmployeeId, prepared.Task.ThreadId),
            CompanyJson.Options
        );
        var reply = detail.GetProperty("messages").EnumerateArray().Last();
        Assert.Equal(
            "Done as a suggestion: hide signups, visits as bars, and the two as steps.",
            reply.GetProperty("body").GetString()
        );
        var proposal = Assert.Single(Proposals(store));
        Assert.Equal(reply.GetProperty("sequence").GetInt64(), proposal.AfterSequence);
        Assert.Equal(
            [
                "Hide “Start signup”",
                "Show “Visit the site” as bars",
                "Add a steps chart of Visit the site → Start signup",
            ],
            proposal.Changes.Select(c => c.Text)
        );
        Assert.Empty(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"));

        // Apply makes every change in one save; the added chart uses the page's own spelling of each number.
        var applied = CompanyJson.Decode<CompanyStatsProposal>(
            store.Apply(C("stats.apply") with { Id = proposal.Id, ExpectedVersion = proposal.Version })
        );
        Assert.Equal("applied", applied.State);
        var page = Assert.Single(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"));
        Assert.Equal(
            [
                ("steps", "Visit the site to Start signup", false),
                ("bars", "Visit the site", false),
                ("trend", "Start signup", true),
            ],
            page.Charts.Take(3).Select(c => (c.Kind, c.Title, c.Hidden))
        );
        Assert.Contains(":custom:", page.Charts[0].Id);
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(C("stats.apply") with { Id = proposal.Id, ExpectedVersion = applied.Version })
        );

        // The added chart stays on the page, and the next reply sees it.
        model.Body = "Moved it. [stats: first Start signup]";
        await Reply(store, model, seeded);
        Assert.Contains(
            "Visit the site to Start signup (steps of Visit the site, Start signup)",
            model.LastCall!.Context.Stats
        );
        Assert.Contains("Start signup (trend, hidden)", model.LastCall.Context.Stats);
        Assert.Equal(CompanyRoles.Approver, CompanyAccess.Required("stats.apply"));
        Assert.True(store.VerifyAudit().Intact);
    }

    [Fact]
    public async Task ALaterSuggestionReplacesAnOpenOneAndDismissingChangesNothing()
    {
        var (store, model, seeded) = Company("Try weekly bars. [stats: Visit the site as bars]");
        await Reply(store, model, seeded);
        model.Body = "Or eight weeks instead. [stats: weeks 8]\nNothing to change here: [stats: as as as]";
        await Reply(store, model, seeded);
        var proposals = Proposals(store);
        Assert.Equal(["replaced", "open"], proposals.Select(p => p.State));
        Assert.Equal("Show 8 weeks of history", Assert.Single(proposals[1].Changes).Text);
        Assert.Throws<WorkspaceException>(() =>
            store.Apply(C("stats.apply") with { Id = proposals[0].Id, ExpectedVersion = proposals[0].Version })
        );

        var dismissed = CompanyJson.Decode<CompanyStatsProposal>(
            store.Apply(C("stats.dismiss") with { Id = proposals[1].Id, ExpectedVersion = proposals[1].Version })
        );
        Assert.Equal("dismissed", dismissed.State);
        Assert.Empty(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"));

        // A reply with no fitting change raises no card, and its text is kept.
        model.Body = "That number is not tracked yet; it needs a connected source. [stats: hide Facebook replies]";
        await Reply(store, model, seeded);
        Assert.Equal(2, Proposals(store).Length);
    }

    // "Please track responses to my Facebook post" (docs/adr/0202): the reply suggests a tracked number; applying it puts
    // the number on the page before any week has it, and the owner's weekly numbers can then include it.
    [Fact]
    public async Task AReplyCanStartTrackingANewNumber()
    {
        var (store, model, seeded) = Company(
            "I can't read Facebook, but you can count the replies each Friday.\n"
                + "[stats: track \"Facebook post replies\"]\n[stats: track Visit the site]\n"
                + "[stats: track Site signups from site sign-ups]"
        );
        await Reply(store, model, seeded);
        Assert.Contains("[stats: track Name]", model.LastCall!.Instructions);
        var proposal = Assert.Single(Proposals(store));
        Assert.Equal(
            [
                "Start tracking “Facebook post replies”; you enter it each week",
                "Start tracking “Site signups” from site analytics (sign ups)",
            ],
            proposal.Changes.Select(c => c.Text)
        );
        store.Apply(C("stats.apply") with { Id = proposal.Id, ExpectedVersion = proposal.Version });

        var tracked = MeasuredQueueChecks.Items<CompanyTrackedNumber>(store, "trackedNumbers");
        Assert.Equal(
            [("Facebook post replies", "owner"), ("Site signups", "site:sign-ups")],
            tracked.Select(t => (t.Name, t.Source)).OrderBy(t => t.Name)
        );
        var page = Assert.Single(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"));
        Assert.Equal(["Site signups", "Facebook post replies"], page.Charts.Take(2).Select(c => c.Title));
        Assert.All(page.Charts.Take(2), c => Assert.Equal("number", c.Kind));

        // A week can hold the role's numbers and the tracked ones together.
        var monday = DateOnly.FromDateTime(DateTime.UtcNow);
        monday = monday.AddDays(-(((int)monday.DayOfWeek + 6) % 7));
        var week = CompanyJson.Decode<CompanyReading>(
            store.Apply(
                C("reading.record") with
                {
                    EmployeeId = seeded.EmployeeId,
                    Name = monday.ToString("yyyy-MM-dd"),
                    ExpectedVersion = 1,
                    Body = CompanyJson.Encode(
                        Enumerable
                            .Range(1, 7)
                            .Select(i => new CompanyMeasure("Other " + i, i))
                            .Concat([
                                new("Visit the site", 55),
                                new("Start signup", 9),
                                new("Facebook post replies", 14),
                                new("Site signups", 9),
                            ])
                    ),
                }
            )
        );
        Assert.Equal(11, week.Values.Length);

        // The next reply sees the tracked number and cannot track it twice.
        model.Body = "Already there. [stats: track facebook post replies]";
        await Reply(store, model, seeded);
        Assert.Contains("Facebook post replies (number)", model.LastCall!.Context.Stats);
        Assert.Equal("applied", Assert.Single(Proposals(store)).State);
    }

    [Fact]
    public void TrackedNumbersAreBoundedAndCanBeStopped()
    {
        var (store, _, seeded) = Company("Unused.");
        CompanyTrackedNumber Track(string name, string source = "owner") =>
            CompanyJson.Decode<CompanyTrackedNumber>(
                store.Apply(
                    C("tracked.add") with
                    {
                        EmployeeId = seeded.EmployeeId,
                        Name = name,
                        Body = CompanyJson.Encode(new { source, note = "  Counted by hand on Fridays  " }),
                    }
                )
            );
        var first = Track(" Newsletter replies ");
        Assert.Equal(("Newsletter replies", "Counted by hand on Fridays"), (first.Name, first.Note));
        Assert.Throws<WorkspaceException>(() => Track("newsletter REPLIES"));
        Assert.Throws<WorkspaceException>(() => Track("Calls", "site:weather"));
        Assert.Throws<WorkspaceException>(() => Track("   "));
        for (var i = 2; i <= CompanyStore.TrackedNumbers; i++)
            Track("Number " + i, i % 2 == 0 ? "owner" : "site:visitors");
        Assert.Throws<WorkspaceException>(() => Track("One too many"));

        var stopped = CompanyJson.Decode<CompanyTrackedNumber>(
            store.Apply(C("tracked.stop") with { Id = first.Id, ExpectedVersion = first.Version })
        );
        Assert.Equal("stopped", stopped.State);
        Assert.DoesNotContain(
            MeasuredQueueChecks.Items<CompanyTrackedNumber>(store, "trackedNumbers"),
            t => t.Id == first.Id
        );
        var again = Track("Newsletter replies");
        Assert.Equal((first.Id, 3), (again.Id, again.Version));
        Assert.Equal(CompanyRoles.Approver, CompanyAccess.Required("tracked.add"));
        Assert.True(store.VerifyAudit().Intact);
    }

    // Stopping a number that has recorded weeks takes it off the page; its weeks stay (docs/adr/0202).
    [Fact]
    public void StoppingANumberHidesItsChartAndKeepsItsWeeks()
    {
        var (store, _, seeded) = Company("Unused.");
        var tracked = CompanyJson.Decode<CompanyTrackedNumber>(
            store.Apply(
                C("tracked.add") with
                {
                    EmployeeId = seeded.EmployeeId,
                    Name = "Newsletter replies",
                    Body = CompanyJson.Encode(new { source = "owner" }),
                }
            )
        );
        store.Apply(
            C("reading.record") with
            {
                EmployeeId = seeded.EmployeeId,
                Name = "2026-01-05",
                Body = CompanyJson.Encode(new[] { new CompanyMeasure("Newsletter replies", 7) }),
            }
        );
        store.Apply(C("tracked.stop") with { Id = tracked.Id, ExpectedVersion = tracked.Version });
        var page = Assert.Single(
            MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"),
            d => d.EmployeeId == seeded.EmployeeId
        );
        var chart = Assert.Single(page.Charts, c => c.Measures is ["Newsletter replies"]);
        Assert.True(chart.Hidden);
        Assert.Contains(
            MeasuredQueueChecks.Items<CompanyReading>(store, "readings"),
            r => r.Values.Any(v => v.Name == "Newsletter replies")
        );

        // Tracking it again shows the chart again.
        store.Apply(
            C("tracked.add") with
            {
                EmployeeId = seeded.EmployeeId,
                Name = "Newsletter replies",
                Body = CompanyJson.Encode(new { source = "owner" }),
            }
        );
        page = Assert.Single(
            MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"),
            d => d.EmployeeId == seeded.EmployeeId
        );
        Assert.False(Assert.Single(page.Charts, c => c.Measures is ["Newsletter replies"]).Hidden);
        Assert.True(store.VerifyAudit().Intact);
    }

    // A reply can bring back a number that was stopped, and a line that is dropped uses none of the eight
    // (docs/adr/0202).
    [Fact]
    public async Task AReplyCanTrackAStoppedNumberAgainInTheLastFreePlace()
    {
        var (store, model, seeded) = Company(
            "Back on the page.\n[stats: track Visit the site]\n[stats: track Newsletter replies]\n"
                + "[stats: track newsletter replies]\n[stats: track One too many]"
        );
        CompanyTrackedNumber Track(string name) =>
            CompanyJson.Decode<CompanyTrackedNumber>(
                store.Apply(
                    C("tracked.add") with
                    {
                        EmployeeId = seeded.EmployeeId,
                        Name = name,
                        Body = CompanyJson.Encode(new { source = "owner" }),
                    }
                )
            );
        var number = Track("Newsletter replies");
        for (var i = 2; i <= CompanyStore.TrackedNumbers; i++)
            Track("Number " + i);
        store.Apply(
            C("reading.record") with
            {
                EmployeeId = seeded.EmployeeId,
                Name = "2026-01-05",
                Body = CompanyJson.Encode(new[] { new CompanyMeasure("Newsletter replies", 7) }),
            }
        );
        store.Apply(C("tracked.stop") with { Id = number.Id, ExpectedVersion = number.Version });

        await Reply(store, model, seeded);
        var proposal = Assert.Single(Proposals(store));
        Assert.Equal(
            ["Start tracking “Newsletter replies”; you enter it each week"],
            proposal.Changes.Select(c => c.Text)
        );
        store.Apply(C("stats.apply") with { Id = proposal.Id, ExpectedVersion = proposal.Version });
        var again = Assert.Single(
            MeasuredQueueChecks.Items<CompanyTrackedNumber>(store, "trackedNumbers"),
            t => t.Name == "Newsletter replies"
        );
        Assert.Equal((number.Id, "tracked"), (again.Id, again.State));
        var page = Assert.Single(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"));
        Assert.False(Assert.Single(page.Charts, c => c.Measures is ["Newsletter replies"]).Hidden);
    }

    // A role's chart that names a number twice, or a tracked number named like the chart's key, must not leave a page
    // that cannot be saved.
    [Fact]
    public async Task ARolesChartAndALikeNamedNumberStillSave()
    {
        var roles = CompanyWorkspace
            .Definitions()
            .Select(role =>
                role.Id == "marketing"
                    ? role with
                    {
                        StatsCharts = _ =>
                            [
                                new(
                                    "ladder",
                                    "steps",
                                    "Goal ladder",
                                    ["Visit the site", " visit the site", "Start signup"]
                                ),
                            ],
                    }
                    : role
            )
            .ToArray();
        var (store, model, seeded) = Company("Longer view.\n[stats: weeks 12]\n[stats: track Ladder]", roles);
        store.Apply(
            C("tracked.add") with
            {
                EmployeeId = seeded.EmployeeId,
                Name = "ladder",
                Body = CompanyJson.Encode(new { source = "owner" }),
            }
        );
        await Reply(store, model, seeded);
        var proposal = Assert.Single(Proposals(store));
        store.Apply(C("stats.apply") with { Id = proposal.Id, ExpectedVersion = proposal.Version });
        var page = Assert.Single(MeasuredQueueChecks.Items<CompanyDashboard>(store, "dashboards"));
        Assert.Equal(12, page.Weeks);
        Assert.Equal(page.Charts.Length, page.Charts.Select(c => c.Id).Distinct().Count());
        Assert.Equal(["Visit the site", "Start signup"], page.Charts[0].Measures);
    }

    // A shift round may suggest a chart on its own (docs/adr/0202): at most two changes, and the report for review keeps
    // none of the lines.
    [Fact]
    public async Task AShiftRoundMaySuggestTwoStatsChanges()
    {
        var (store, model, seeded) = Company(
            "## What I looked at\nThe ladder.\n## One question\nNone today.\n"
                + "[stats: track Demo requests]\n[stats: Visit the site as bars]\n[stats: weeks 12]"
        );
        var round = CompanyJson.Decode<CompanyTask>(
            store.Apply(
                C("task.create") with
                {
                    EmployeeId = seeded.EmployeeId,
                    ThreadId = seeded.ThreadId,
                    Skill = MarketingShift.Skill,
                    Body = "Run this morning's round.",
                }
            )
        );
        var attempt = CompanyJson.Decode<CompanyAttempt>(
            store.Apply(
                C("measured.prepare") with
                {
                    Id = round.Id,
                    ExpectedVersion = round.Version,
                    CreditAllowance = 1,
                }
            )
        );
        await new CompanyScheduler(store, model).RunMeasuredOnceAsync(
            C("measured.run") with
            {
                Id = attempt.Id,
                ExpectedVersion = attempt.Version,
                Digest = attempt.Measured!.Digest,
                Decision = "accept-soft-limits",
            },
            model,
            TestContext.Current.CancellationToken
        );
        Assert.Contains("Most rounds need none.", model.LastCall!.Instructions);
        Assert.Contains("charts: Visit the site (trend)", model.LastCall.Context.Stats);
        var artifact = Assert.Single(
            MeasuredQueueChecks.Items<CompanyArtifact>(store, "artifacts"),
            a => a.TaskId == round.Id
        );
        Assert.Equal("## What I looked at\nThe ladder.\n## One question\nNone today.", artifact.Body);
        var proposal = Assert.Single(Proposals(store));
        Assert.Equal(round.ThreadId, proposal.ThreadId);
        Assert.Equal(["track", "kind"], proposal.Changes.Select(c => c.Op));

        // Ordinary work does not see the page, and its tags stay as written.
        model.Body = "A draft. [stats: weeks 8]";
        var draft = CompanyJson.Decode<CompanyAttempt>(
            store.Apply(
                C("measured.prepare") with
                {
                    Id = seeded.Id,
                    ExpectedVersion = store.Work(seeded.Id).Version,
                    CreditAllowance = 1,
                }
            )
        );
        await new CompanyScheduler(store, model).RunMeasuredOnceAsync(
            C("measured.run") with
            {
                Id = draft.Id,
                ExpectedVersion = draft.Version,
                Digest = draft.Measured!.Digest,
                Decision = "accept-soft-limits",
            },
            model,
            TestContext.Current.CancellationToken
        );
        Assert.Null(model.LastCall!.Context.Stats);
        Assert.DoesNotContain("[stats:", model.LastCall.Instructions);
        Assert.Single(Proposals(store));
    }

    [Fact]
    public void TheGoalLadderIsMarketingsFirstStatsChart()
    {
        var steps = "- **See us**: visits\n2) Start signup: signups\n\nPay: orders\n-   \n";
        Assert.Equal(["See us", "Start signup", "Pay"], MarketingLadder.StepNames(steps));
        var chart = Assert.Single(MarketingLadder.StatsCharts(new Dictionary<string, string> { ["steps"] = steps }));
        Assert.Equal(("ladder", "steps", "Goal ladder"), (chart.Key, chart.Kind, chart.Title));
        Assert.Empty(MarketingLadder.StatsCharts(new Dictionary<string, string> { ["steps"] = "Only one: x" }));
        Assert.Empty(MarketingLadder.StatsCharts(new Dictionary<string, string>()));
    }
}
