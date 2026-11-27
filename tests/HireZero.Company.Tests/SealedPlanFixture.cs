using HireZero.Core;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;

// Fictional sealed plans for checks and the browser demo (docs/adr/0194). The runner touches nothing outside this
// process: every "pull request" is an example.invalid link and every outcome is chosen by the test.
public static class SealedPlanFixture
{
    public static CompanyEmployee HireDeveloper(CompanyStore store, string name = "Fictional Developer")
    {
        T A<T>(CompanyCommand c) => CompanyJson.Decode<T>(store.Apply(c));
        var department = A<CompanyDepartment>(
            MeasuredQueueChecks.C("department.create") with
            {
                Name = "Fictional plan engineering",
            }
        );
        var employee = A<CompanyEmployee>(
            MeasuredQueueChecks.C("employee.hire") with
            {
                DepartmentId = department.Id,
                RoleId = "developer",
                Name = name,
                Responsibility = "Fix scoped issues in the fictional crane shop repository",
            }
        );
        var fields = CompanyWorkspace
            .Definitions()
            .Single(r => r.Id == "developer")
            .OnboardingFields.ToDictionary(k => k, k => "Fictional approved " + k);
        var knowledge = A<CompanyKnowledge>(
            MeasuredQueueChecks.C("knowledge.save") with
            {
                DepartmentId = department.Id,
                Body = CompanyJson.Encode(fields),
            }
        );
        store.Apply(
            MeasuredQueueChecks.C("knowledge.review") with
            {
                Id = knowledge.Id,
                ExpectedVersion = knowledge.Version,
                Digest = knowledge.Digest,
                Decision = "approve",
            }
        );
        return MeasuredQueueChecks.Items<CompanyEmployee>(store, "employees").Single(e => e.Id == employee.Id);
    }

    // Browser demo controls, mapped only when HIREZERO_BROWSER_SEALED=1. POST /__fixture/sealed-propose proposes one
    // fictional plan for the first active Developer (hiring one if there is none); POST /__fixture/sealed-mode sets how
    // the next steps turn out and how slowly they run; GET /__fixture/sealed lists the runner's calls.
    public static void Map(WebApplication app, SealedPlanFixtureRunner runner)
    {
        var store = app.Services.GetRequiredService<CompanyStore>();
        app.MapPost(
            "/__fixture/sealed-propose",
            () =>
            {
                var developer =
                    MeasuredQueueChecks
                        .Items<CompanyEmployee>(store, "employees")
                        .FirstOrDefault(e => e.RoleId == "developer" && e.State == "active")
                    ?? HireDeveloper(store);
                var count = MeasuredQueueChecks.Items<CompanySealedPlan>(store, "sealedPlans").Length;
                return Results.Ok(
                    store.ProposeSealedPlan(
                        Proposal(
                            developer,
                            ThreadOf(store, developer),
                            count == 0 ? "" : "Fix the doubled shipping line, attempt " + (count + 1)
                        )
                    )
                );
            }
        );
        app.MapPost(
            "/__fixture/sealed-mode",
            (System.Text.Json.JsonElement body) =>
            {
                runner.Mode = body.TryGetProperty("mode", out var mode) ? mode.GetString() ?? "ok" : "ok";
                runner.DelayMs = body.TryGetProperty("delayMs", out var delay) ? delay.GetInt32() : runner.DelayMs;
                return Results.Ok(new { runner.Mode, runner.DelayMs });
            }
        );
        app.MapGet("/__fixture/sealed", () => Results.Ok(new { calls = runner.Calls.Count, runner.Mode }));
    }

    public static string ThreadOf(CompanyStore store, CompanyEmployee employee) =>
        MeasuredQueueChecks.Items<CompanyThread>(store, "threads").First(t => t.EmployeeId == employee.Id).Id;

    // Steps 0-6; "Open a pull request" ends after step 5, "Merge when checks are green" after step 6. The Developer
    // role words both choices and the yes button (docs/adr/0198).
    public static SealedPlanProposal Proposal(CompanyEmployee employee, string threadId, string title = "") =>
        new(
            employee.Id,
            threadId,
            title.Length > 0 ? title : "Fix the doubled shipping line in the fictional crane shop's checkout",
            "Orders with two kits show the shipping line twice, so the total is 4.00 too high. Issue 12 has three"
                + " reports from fictional customers.",
            "Sum shipping once per order in the cart total, and add a test with a two-kit order.",
            [
                new("Issue 12: shipping charged twice", "https://example.invalid/crane-shop/issues/12"),
                new(
                    "src/cart/total.ts line 41 adds shipping inside the item loop",
                    "https://example.invalid/crane-shop/blob/main/src/cart/total.ts#L41"
                ),
                new("Reproduced with the repository's tests", null, "1 failing test before the change"),
            ],
            [
                new("branch", "Create the branch fix/shipping-once")
                {
                    Inputs = new() { ["branch"] = "fix/shipping-once" },
                },
                new("coding-run", "Change src/cart/total.ts and add a test"),
                new("tests", "Run the repository's tests"),
                new("commit", "Commit the change") { Inputs = new() { ["message"] = "Sum shipping once per order" } },
                new("push", "Push fix/shipping-once") { Inputs = new() { ["branch"] = "fix/shipping-once" } },
                new("pull-request", "Open a pull request that links issue 12")
                {
                    Inputs = new() { ["title"] = "Sum shipping once per order (issue 12)", ["base"] = "main" },
                },
                new("merge", "Merge when checks are green"),
            ],
            new("fictional-org/crane-shop", ["src/cart/", "tests/cart/"], 60, "", ""),
            new(40_000, 900, 0),
            ["pull-request", "merge"]
        );
}

// Outcome per step is chosen by Mode: "ok", or "<outcome>-at:<step>" with outcome failed, uncertain, outside, scope
// (succeeds but changes a path outside the plan), throw or not-sent. DelayMs slows each step so a browser can watch it run.
public sealed class SealedPlanFixtureRunner : ISealedStepRunner
{
    public string Mode { get; set; } = "ok";
    public int DelayMs { get; set; }
    public int TokensPerStep { get; set; } = 1_200;
    public int SpendCentsPerStep { get; set; }
    public List<(string Plan, int Step, string Kind)> Calls { get; } = [];

    public bool Handles(string roleId, string kind) => roleId == "developer";

    public async Task<SealedStepOutcome> RunAsync(
        SealedStepRequest request,
        Func<bool> stillAuthorized,
        CancellationToken token
    )
    {
        if (DelayMs > 0)
            await Task.Delay(DelayMs, token);
        // The last check before the fictional external call.
        if (!stillAuthorized())
            return new("not-sent", "The plan was stopped before this step's call was made.");
        lock (Calls)
            Calls.Add((request.Plan.Id, request.Step, request.Kind.Kind));
        var mode = Mode.Split(":");
        if (mode.Length == 2 && int.Parse(mode[1]) == request.Step)
            switch (mode[0])
            {
                case "failed-at":
                    return new("failed", "The fictional tests failed: 1 of 14 tests still fails.")
                    {
                        Tokens = TokensPerStep,
                        Seconds = 3,
                    };
                case "uncertain-at":
                    return new(
                        "uncertain",
                        "The fictional host timed out after the request was sent; the push may or may not exist."
                    )
                    {
                        Tokens = TokensPerStep,
                        Seconds = 3,
                    };
                case "outside-at":
                    return new("outside", "the change also needed src/checkout/, which the plan does not name.")
                    {
                        Tokens = TokensPerStep,
                        Seconds = 3,
                    };
                case "scope-at":
                    return new("done", "Changed 3 files, 26 lines.")
                    {
                        Tokens = TokensPerStep * 8,
                        Seconds = 40,
                        Areas = ["src/cart/total.ts", "src/checkout/pay.ts"],
                        Size = 26,
                    };
                case "not-sent-at":
                    return new("not-sent", "The fictional repository refused the branch name before any change.");
                case "throw-at":
                    throw new IOException("Fictional runner fault.");
            }
        SealedStepOutcome outcome = request.Kind.Kind switch
        {
            "branch" => new("done", "Created fix/shipping-once from main.") { Seconds = 1 },
            "coding-run" => new("done", "Changed 2 files, 18 lines, inside src/cart/ and tests/cart/.")
            {
                Tokens = TokensPerStep * 8,
                Seconds = 40,
                Digest = "fictional-diff-digest",
                Areas = ["src/cart/total.ts", "tests/cart/total.test.ts"],
                Size = 18,
            },
            "tests" => new("done", "14 of 14 fictional tests pass.") { Seconds = 12 },
            "commit" => new("done", "One commit: Sum shipping once per order.") { Seconds = 1 },
            "push" => new("done", "Pushed fix/shipping-once.") { Seconds = 2 },
            "pull-request" => new("done", "Pull request 7 opened; fictional checks are green.")
            {
                Link = "https://example.invalid/crane-shop/pull/7",
                Seconds = 2,
            },
            "merge" => new("done", "Merged pull request 7 into main.")
            {
                Link = "https://example.invalid/crane-shop/pull/7",
                Seconds = 2,
            },
            _ => new("outside", "this fixture has no step called " + request.Kind.Kind + "."),
        };
        return outcome with { SpendCents = SpendCentsPerStep };
    }
}
