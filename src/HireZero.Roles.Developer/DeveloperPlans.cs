using System.Text.RegularExpressions;
using HireZero.Core;

namespace HireZero.Roles.Developer;

// What a Developer plan may contain and how its choices are worded (docs/adr/0194, docs/adr/0198). The runner for
// these steps arrives with docs/adr/0195; until a host has one, a plan with these steps cannot be approved.
public static partial class DeveloperPlans
{
    public static readonly EmployeeStepKind[] StepKinds =
    [
        new("branch", "Create a branch", "A new branch for this plan only.")
        {
            Fields = [new("branch", "Branch name", 100)],
        },
        new("coding-run", "Make the change", "A sandboxed coding run inside the plan's paths and size."),
        new("tests", "Run the tests", "The repository's declared tests.") { Reports = true },
        new("commit", "Commit", "One commit with the change.") { Fields = [new("message", "Commit message", 200)] },
        new("push", "Push the branch", "Push the plan's own branch; never force.")
        {
            Fields = [new("branch", "Branch name", 100)],
        },
        new("pull-request", "Open a pull request", "A pull request that links the plan and its evidence.")
        {
            Reports = true,
            Fields = [new("title", "Pull request title", 200), new("base", "Base branch", 100)],
        },
        new("merge", "Merge", "Merge only when checks are green and the pull request is unchanged.") { Reports = true },
    ];

    public static readonly EmployeePlanEnd[] Ends =
    [
        new(
            "pull-request",
            "Open a pull request",
            "pull-request",
            "You review the change and merge it yourself.",
            "Yes, open the pull request"
        ),
        new(
            "merge",
            "Merge when checks are green",
            "merge",
            "You will not see the exact change before it is merged. It merges only if checks pass and the pull request"
                + " is unchanged since they ran.",
            "Yes, fix and merge"
        ),
    ];

    public static readonly EmployeePlanScope Scope = new(
        "Repository",
        "Paths",
        "changed lines",
        400,
        "No new dependencies, workflow files, secrets or repository settings. Never force-pushes."
    );

    private static readonly string[] Order = [.. StepKinds.Select(k => k.Id)];

    // Steps in the declared order, each at most once, each needing the one before it; one branch of the plan's own;
    // a repository and paths that cannot reach workflow or Git internals.
    public static void Validate(SealedPlanProposal plan)
    {
        var kinds = plan.Steps.Select(s => s.Kind).ToArray();
        if (
            kinds.Distinct().Count() != kinds.Length
            || !kinds.SequenceEqual(kinds.OrderBy(k => Array.IndexOf(Order, k)))
        )
            Refuse(
                "A Developer plan lists each step once, in order: branch, change, tests, commit, push, pull request, merge."
            );
        foreach (var (step, needs) in new[] { ("push", "commit"), ("pull-request", "push"), ("merge", "pull-request") })
            if (kinds.Contains(step) && !kinds.Contains(needs))
                Refuse(
                    "A Developer plan cannot " + step.Replace('-', ' ') + " without " + needs.Replace('-', ' ') + "."
                );
        if (!Repository().IsMatch(plan.Scope.Target))
            Refuse("Name the repository as owner/name.");
        if (
            plan.Scope.Areas.Any(a =>
                a.StartsWith(".github", StringComparison.OrdinalIgnoreCase) || a.StartsWith(".git/")
            )
        )
            Refuse("A Developer plan never changes workflow files or Git internals.");
        string? Input(string kind, string field) =>
            plan.Steps.FirstOrDefault(s => s.Kind == kind)?.Inputs.GetValueOrDefault(field);
        var branch = Input("branch", "branch");
        var pushed = Input("push", "branch");
        var baseBranch = Input("pull-request", "base");
        foreach (var name in new[] { branch, pushed, baseBranch }.OfType<string>())
            if (!BranchName().IsMatch(name) || name.Contains(".."))
                Refuse("Branch names use letters, digits, '.', '_', '-' and '/'.");
        if (pushed is not null && pushed != branch)
            Refuse("A Developer plan pushes only the branch it creates.");
        if (branch is not null && (Protected.Contains(branch) || branch == baseBranch))
            Refuse("A Developer plan works on a new branch, never on " + branch + ".");
    }

    private static readonly string[] Protected = ["main", "master", "develop", "trunk"];

    private static void Refuse(string message) => throw new WorkspaceException(message, 422);

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9._-]{1,100}$")]
    private static partial Regex Repository();

    [GeneratedRegex(@"^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$")]
    private static partial Regex BranchName();
}
