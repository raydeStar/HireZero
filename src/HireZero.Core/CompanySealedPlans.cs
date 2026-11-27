using System.Text.Json.Serialization;

namespace HireZero.Core;

// One approval runs a sealed plan (docs/adr/0194-one-approval-runs-a-sealed-plan.md). An employee proposes a plan: the
// problem, its evidence, ordered steps of kinds its role declares, the scope, the limits and the end states the owner
// may choose. One owner approval runs every step in order. Core stores the plan, its approval and a receipt per step,
// and enforces order, limits, expiry, stop and one attempt per step; it knows nothing about what a step does. The role
// declares step kinds, end states and scope and checks the plan; a runner (an integration) makes each call and
// reports one outcome. docs/adr/0198 makes the scope structured and has the role, not the proposal, word the choice.
public sealed record CompanySealedEvidence(string Label, string? Url = null, string? Detail = null);

// One step: a declared kind, the employee's label for it, and its typed inputs (the role's declared fields).
public sealed record CompanySealedStep(string Kind, string Label)
{
    public Dictionary<string, string> Inputs { get; init; } = [];
}

// Where the plan ends if the owner chooses this, as the role words it: the last step it includes (Through,
// zero-based), what the owner should know before choosing it, and the yes button's words.
public sealed record CompanySealedEndState(string Id, string Label, int Through, string Note, string Action);

// What the plan may touch: one target (a repository), areas inside it (path prefixes) and a size limit in the role's
// unit. Every reported change must stay inside it, or the plan stops.
public sealed record CompanySealedScope(string Target, string[] Areas, int MaxSize, string Unit, string Rules)
{
    public bool Covers(string area) =>
        !area.Contains("..")
        && Areas.Any(a =>
            area.Equals(a.TrimEnd('/'), StringComparison.Ordinal)
            || area.StartsWith(a.TrimEnd('/') + "/", StringComparison.Ordinal)
        );
}

// The whole plan's limits (docs/adr/0013): tokens, seconds and spend in US cents, across every step.
public sealed record CompanySealedLimits(int Tokens, int Seconds, int SpendCents);

public sealed record CompanySealedReceipt(int Step, string Kind, string Outcome, string Summary, DateTimeOffset At)
{
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Link { get; init; }

    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Digest { get; init; }

    public int Tokens { get; init; }
    public int Seconds { get; init; }
    public int SpendCents { get; init; }

    // What the step changed, as path-like areas, and the total size of the change so far.
    public string[] Areas { get; init; } = [];
    public int Size { get; init; }
}

public sealed record CompanySealedPlan(
    string Id,
    string EmployeeId,
    string ThreadId,
    string Title,
    string Problem,
    string Change,
    CompanySealedEvidence[] Evidence,
    CompanySealedStep[] Steps,
    CompanySealedScope Scope,
    CompanySealedLimits Limits,
    CompanySealedEndState[] EndStates,
    string Digest,
    DateTimeOffset ProposedAt,
    DateTimeOffset ExpiresAt,
    long AfterSequence,
    string State = "proposed",
    int Version = 1
)
{
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? EndState { get; init; }

    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? ApprovedBy { get; init; }

    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateTimeOffset? ApprovedAt { get; init; }

    // The next step to run. While DispatchTaken, that step has been handed to the runner and has no receipt yet.
    public int Next { get; init; }
    public bool DispatchTaken { get; init; }

    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateTimeOffset? StepStartedAt { get; init; }

    public CompanySealedReceipt[] Receipts { get; init; } = [];

    // Why the plan stopped, failed, is uncertain or was declined, in the owner's words where they gave some.
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Reason { get; init; }

    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateTimeOffset? FinishedAt { get; init; }

    // The last step the chosen end state includes.
    public int Through => EndStates.FirstOrDefault(e => e.Id == EndState)?.Through ?? Steps.Length - 1;
    public int UsedTokens => Receipts.Sum(r => r.Tokens);
    public int UsedSeconds => Receipts.Sum(r => r.Seconds);
    public int UsedSpendCents => Receipts.Sum(r => r.SpendCents);

    // The size of the change so far, as the latest step that measured it reported.
    public int UsedSize => Receipts.LastOrDefault(r => r.Size > 0)?.Size ?? 0;
}

// What an employee proposes. The store checks it against the role's declared step kinds, inputs, end states and
// scope, and bounds every field. EndStates names which of the role's declared end states the plan offers, in order.
public sealed record SealedPlanProposal(
    string EmployeeId,
    string ThreadId,
    string Title,
    string Problem,
    string Change,
    CompanySealedEvidence[] Evidence,
    CompanySealedStep[] Steps,
    CompanySealedScope Scope,
    CompanySealedLimits Limits,
    string[] EndStates
)
{
    public TimeSpan ExpiresIn { get; init; } = TimeSpan.FromDays(3);
}

// One step handed to a runner, with what is left of the plan's limits.
public sealed record SealedStepRequest(
    CompanySealedPlan Plan,
    string RoleId,
    int Step,
    CompanySealedStep Kind,
    CompanySealedLimits Remaining
);

// One outcome per step. "done" and "failed" are certain; "uncertain" means the call may or may not have happened;
// "not-sent" means nothing was attempted; "outside" means the step needed something the plan does not name.
public sealed record SealedStepOutcome(string Outcome, string Summary)
{
    public string? Link { get; init; }
    public string? Digest { get; init; }
    public int Tokens { get; init; }
    public int Seconds { get; init; }
    public int SpendCents { get; init; }

    // What the step changed (path-like areas inside the plan's target) and the change's total size so far. Core stops
    // the plan when either goes outside its scope.
    public string[] Areas { get; init; } = [];
    public int Size { get; init; }

    public static readonly string[] Outcomes = ["done", "failed", "uncertain", "not-sent", "outside"];
}

// Makes the calls for the step kinds it handles. It must check stillAuthorized immediately before any external call,
// make at most one attempt per call, and report "uncertain" when it cannot tell whether a call took effect.
public interface ISealedStepRunner
{
    bool Handles(string roleId, string kind);

    Task<SealedStepOutcome> RunAsync(SealedStepRequest request, Func<bool> stillAuthorized, CancellationToken token);
}

public sealed partial class CompanyStore
{
    public const int SealedStepsLimit = 20;
    public static readonly TimeSpan SealedExpiryLimit = TimeSpan.FromDays(14);
    public const string SealedSchema =
        "CREATE TABLE IF NOT EXISTS co_sealed_plans(id TEXT NOT NULL,company_id TEXT NOT NULL,parent_id TEXT,employee_id TEXT,state TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(company_id,id),FOREIGN KEY(company_id) REFERENCES co_company(id),FOREIGN KEY(company_id,employee_id) REFERENCES co_employees(company_id,id));";

    // The runner the host has, if any. A plan whose steps it cannot run is never approved.
    public ISealedStepRunner? SealedRunner { get; init; }

    private void Put(StoreConnection db, CompanySealedPlan p) =>
        Save(db, p, p.Id, p.ThreadId, p.EmployeeId, p.State, p.Version);

    private static string SealedDigest(CompanySealedPlan p) =>
        CompanyJson.Digest(
            new
            {
                p.EmployeeId,
                p.ThreadId,
                p.Title,
                p.Problem,
                p.Change,
                p.Evidence,
                p.Steps,
                p.Scope,
                p.Limits,
                p.EndStates,
                p.ExpiresAt,
            }
        );

    // A step's inputs are exactly its kind's declared fields, each bounded and within its choices.
    private static Dictionary<string, string> StepInputs(EmployeeStepKind kind, Dictionary<string, string> inputs)
    {
        if (inputs.Count != kind.Fields.Length || kind.Fields.Any(f => !inputs.ContainsKey(f.Id)))
            throw new WorkspaceException(
                "The step '" + kind.Name + "' needs exactly: " + string.Join(", ", kind.Fields.Select(f => f.Id)) + ".",
                422
            );
        return kind.Fields.ToDictionary(
            f => f.Id,
            f =>
            {
                var value = Text(inputs[f.Id], f.MaxLength);
                if (f.Choices is { } choices && !choices.Contains(value))
                    throw new WorkspaceException("Choose one of the listed values for " + f.Label + ".", 422);
                return value;
            }
        );
    }

    // An absolute http(s) address, or null.
    private static string? WebLink(string? value) =>
        Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri)
        && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp)
        && value!.Trim().Length <= 500
            ? uri.AbsoluteUri
            : null;

    // Text a runner reports comes from outside systems. It is cleaned and clipped, never refused, so a hostile or
    // empty summary cannot turn a known outcome into an unknown one.
    private static string RunnerText(string? value, int max, string fallback)
    {
        var text = ContentGuard.Clean(value, max).Text.Trim();
        return text.Length == 0 ? fallback : text;
    }

    public CompanySealedPlan SealedPlan(string id)
    {
        using var db = Open();
        return Need<CompanySealedPlan>(db, id);
    }

    // An employee proposes a plan in its own conversation. Nothing runs until an owner approves it.
    public CompanySealedPlan ProposeSealedPlan(SealedPlanProposal proposal)
    {
        using var db = Open();
        return Transaction(
            db,
            () =>
            {
                DemandWorkAdmission(db);
                var employee = Need<CompanyEmployee>(db, proposal.EmployeeId);
                if (employee.State != "active")
                    throw new WorkspaceException("Only an active employee can propose a plan.", 409);
                var thread = Need<CompanyThread>(db, proposal.ThreadId);
                if (thread.EmployeeId != employee.Id)
                    throw new WorkspaceException("A plan is proposed in the employee's own conversation.", 422);
                var role = Role(employee.RoleId);
                var manifest = role.Manifest;
                var kinds = manifest?.StepKinds ?? [];
                if (proposal.Steps.Length is 0 or > SealedStepsLimit)
                    throw new WorkspaceException($"A plan has 1 to {SealedStepsLimit} steps.", 422);
                var unknown = proposal.Steps.FirstOrDefault(s => kinds.All(k => k.Id != s.Kind));
                if (unknown is not null)
                    throw new WorkspaceException(
                        "This role does not declare the step kind '" + Text(unknown.Kind, 40) + "'.",
                        422
                    );
                var steps = proposal
                    .Steps.Select(s => new CompanySealedStep(s.Kind, Text(s.Label, 200))
                    {
                        Inputs = StepInputs(kinds.Single(k => k.Id == s.Kind), s.Inputs),
                    })
                    .ToArray();
                if (proposal.Limits is not { Tokens: > 0, Seconds: > 0, SpendCents: >= 0 })
                    throw new WorkspaceException("A plan needs positive token and time limits.", 422);
                // The role words each end state; the proposal only chooses which ones it offers.
                if (
                    proposal.EndStates.Length == 0
                    || proposal.EndStates.Distinct().Count() != proposal.EndStates.Length
                )
                    throw new WorkspaceException("A plan offers at least one distinct end state.", 422);
                var ends = proposal
                    .EndStates.Select(id =>
                    {
                        var declared =
                            manifest?.PlanEnds.FirstOrDefault(e => e.Id == id)
                            ?? throw new WorkspaceException(
                                "This role does not declare the end state '" + Text(id, 40) + "'.",
                                422
                            );
                        var through = Array.FindLastIndex(steps, s => s.Kind == declared.ThroughKind);
                        if (through < 0)
                            throw new WorkspaceException(
                                "The end state '" + declared.Label + "' needs a step this plan does not have.",
                                422
                            );
                        return new CompanySealedEndState(
                            declared.Id,
                            declared.Label,
                            through,
                            declared.Note,
                            declared.Action
                        );
                    })
                    .ToArray();
                var declaredScope =
                    manifest?.PlanScope ?? throw new WorkspaceException("This role declares no plan scope.", 422);
                var areas = proposal.Scope.Areas.Select(a => Text(a, 200)).Distinct().ToArray();
                if (
                    areas.Length is 0 or > 20
                    || areas.Any(a => a.Contains("..") || a.StartsWith('/') || a.Contains('\\'))
                    || proposal.Scope.MaxSize <= 0
                    || proposal.Scope.MaxSize > declaredScope.MaxSize
                )
                    throw new WorkspaceException(
                        "A plan names 1 to 20 relative "
                            + declaredScope.AreaLabel.ToLowerInvariant()
                            + " and a size of at most "
                            + declaredScope.MaxSize
                            + " "
                            + declaredScope.SizeUnit
                            + ".",
                        422
                    );
                var scope = new CompanySealedScope(
                    Text(proposal.Scope.Target, 200),
                    areas,
                    proposal.Scope.MaxSize,
                    declaredScope.SizeUnit,
                    declaredScope.Rules
                );
                role.ValidatePlan?.Invoke(proposal with { Steps = steps, Scope = scope });
                if (proposal.ExpiresIn <= TimeSpan.Zero || proposal.ExpiresIn > SealedExpiryLimit)
                    throw new WorkspaceException("A plan expires within 14 days.", 422);
                var now = Clock();
                var after = All<CompanyMessage>(db)
                    .Where(m => m.ThreadId == thread.Id)
                    .Select(m => m.Sequence)
                    .DefaultIfEmpty(0)
                    .Max();
                var plan = new CompanySealedPlan(
                    Id(),
                    employee.Id,
                    thread.Id,
                    Text(proposal.Title, 160),
                    Text(proposal.Problem, 2000),
                    Text(proposal.Change, 2000),
                    [
                        .. proposal
                            .Evidence.Take(12)
                            .Select(e => new CompanySealedEvidence(
                                Text(e.Label, 200),
                                e.Url is null
                                    ? null
                                    : WebLink(e.Url)
                                        ?? throw new WorkspaceException(
                                            "Evidence links must be http(s) addresses.",
                                            422
                                        ),
                                e.Detail is null ? null : Text(e.Detail, 600)
                            )),
                    ],
                    steps,
                    scope,
                    proposal.Limits,
                    ends,
                    "",
                    now,
                    now + proposal.ExpiresIn,
                    after
                );
                plan = plan with { Digest = SealedDigest(plan) };
                Put(db, plan);
                Event(
                    db,
                    "sealed.proposed",
                    plan.Id,
                    employee.Id,
                    employee.Name + " proposed a plan: " + plan.Title + ". Nothing runs until an owner approves it."
                );
                return plan;
            }
        );
    }

    // sealed.approve: the owner's one approval. Binds the exact plan (version and digest) and the end state they chose.
    private CompanySealedPlan ApproveSealedPlan(StoreConnection db, CompanyCommand c)
    {
        var subject = CurrentActor.Value?.Subject;
        if (Find<CompanyMember>(db, subject) is not { State: "active", Role: CompanyRoles.Owner })
            throw new WorkspaceException("An active owner must approve a plan.", 403);
        DemandWorkAdmission(db);
        var plan = Need<CompanySealedPlan>(db, c.Id);
        Version(plan.Version, c.ExpectedVersion);
        if (plan.State != "proposed")
            throw new WorkspaceException("This plan is no longer waiting for approval.", 409);
        if (c.Digest != plan.Digest)
            throw new WorkspaceException("This plan changed. Refresh and read it again before approving.", 409);
        if (Clock() >= plan.ExpiresAt)
            throw new WorkspaceException("This plan expired. Ask for a fresh plan.", 409);
        var end = plan.EndStates.FirstOrDefault(e => e.Id == (c.Decision ?? plan.EndStates[0].Id));
        if (end is null)
            throw new WorkspaceException("Choose one of the plan's end states.", 422);
        var employee = Need<CompanyEmployee>(db, plan.EmployeeId);
        if (employee.State != "active")
            throw new WorkspaceException(employee.Name + " is no longer active, so this plan cannot start.", 409);
        var role = Role(employee.RoleId);
        var missing = plan
            .Steps.Take(end.Through + 1)
            .FirstOrDefault(s => SealedRunner?.Handles(role.Id, s.Kind) != true);
        if (missing is not null)
            throw new WorkspaceException(
                "HireZero cannot run the step '" + missing.Label + "' here yet, so this plan cannot start.",
                409
            );
        plan = plan with
        {
            State = "running",
            EndState = end.Id,
            ApprovedBy = subject,
            ApprovedAt = Clock(),
            Version = plan.Version + 1,
        };
        Put(db, plan);
        Event(db, "sealed.approved", plan.Id, plan.EmployeeId, "Owner approved the plan: " + plan.Title + ".");
        SealedMessage(
            db,
            plan,
            "Starting “" + plan.Title + "”, ending at: " + end.Label + ". I’ll post each milestone here."
        );
        return plan;
    }

    // sealed.decline: the plan is not run. The owner's reason, if any, stays with it.
    private CompanySealedPlan DeclineSealedPlan(StoreConnection db, CompanyCommand c)
    {
        var plan = Need<CompanySealedPlan>(db, c.Id);
        Version(plan.Version, c.ExpectedVersion);
        if (plan.State != "proposed")
            throw new WorkspaceException("Only a plan waiting for approval can be declined.", 409);
        plan = plan with
        {
            State = "declined",
            Reason = string.IsNullOrWhiteSpace(c.Body) ? null : Text(c.Body, 600),
            FinishedAt = Clock(),
            Version = plan.Version + 1,
        };
        Put(db, plan);
        Event(db, "sealed.declined", plan.Id, plan.EmployeeId, "Owner declined the plan: " + plan.Title + ".");
        return plan;
    }

    // sealed.stop: the next step does not start. Steps already taken stay taken; a step in flight still reports.
    // Every receipt changes the plan's version, so stopping does not ask for the version the owner last saw: stopping
    // is always safe and applies to the plan as it is now.
    private CompanySealedPlan StopSealedPlan(StoreConnection db, CompanyCommand c)
    {
        var plan = Need<CompanySealedPlan>(db, c.Id);
        if (plan.State != "running")
            throw new WorkspaceException("Only a running plan can be stopped.", 409);
        var done = plan.Receipts.Count(r => r.Outcome == "done");
        plan = plan with
        {
            State = "stopped",
            Reason = "Stopped by the owner.",
            FinishedAt = Clock(),
            Version = plan.Version + 1,
        };
        Put(db, plan);
        Event(db, "sealed.stopped", plan.Id, plan.EmployeeId, "Owner stopped the plan: " + plan.Title + ".");
        SealedMessage(
            db,
            plan,
            "Stopped as you asked. "
                + done
                + " of "
                + (plan.Through + 1)
                + " steps were done and stay done"
                + (plan.DispatchTaken ? "; the step in progress will report what it did" : "")
                + ". Nothing else will start."
        );
        return plan;
    }

    // sealed.acknowledge: after an uncertain step the owner checked the outside system. Their note is kept and the
    // plan closes; nothing is retried or resumed.
    private CompanySealedPlan AcknowledgeSealedPlan(StoreConnection db, CompanyCommand c)
    {
        var plan = Need<CompanySealedPlan>(db, c.Id);
        Version(plan.Version, c.ExpectedVersion);
        if (plan.State != "unknown")
            throw new WorkspaceException("Only a plan with an uncertain step waits to be checked.", 409);
        var note = string.IsNullOrWhiteSpace(c.Body) ? "no note" : Text(c.Body, 600);
        plan = plan with
        {
            State = "checked",
            Reason = plan.Reason + " Checked by the owner: " + note,
            Version = plan.Version + 1,
        };
        Put(db, plan);
        Event(
            db,
            "sealed.checked",
            plan.Id,
            plan.EmployeeId,
            "Owner checked the uncertain step of " + plan.Title + "."
        );
        return plan;
    }

    // A spend limit of zero means no spend at all; any other limit may be reached but not passed.
    private static bool SpendExhausted(CompanySealedPlan p) =>
        p.Limits.SpendCents == 0 ? p.UsedSpendCents > 0 : p.UsedSpendCents >= p.Limits.SpendCents;

    private void SealedMessage(StoreConnection db, CompanySealedPlan plan, string body) =>
        Message(db, Need<CompanyThread>(db, plan.ThreadId), plan.EmployeeId, Text(body, 2000));

    // Plans whose next step can be handed to a runner now.
    public CompanySealedPlan[] RunnableSealedPlans()
    {
        using var db = Open();
        return
        [
            .. All<CompanySealedPlan>(db).Where(p => p.State == "running" && !p.DispatchTaken && p.Next <= p.Through),
        ];
    }

    // Plans with a step handed out and no receipt: after a restart these are uncertain and are never replayed.
    public string[] InterruptedSealedPlans()
    {
        using var db = Open();
        return [.. All<CompanySealedPlan>(db).Where(p => p.DispatchTaken).Select(p => p.Id)];
    }

    // Hands the next step to the runner, once. Checks the approval is still the owner's, the plan is running and the
    // limits are not spent; otherwise the plan stops and nothing is handed out.
    public SealedStepRequest? TakeSealedStep(string id)
    {
        using var db = Open();
        return Transaction(
            db,
            () =>
            {
                var plan = Need<CompanySealedPlan>(db, id);
                if (plan.State != "running" || plan.DispatchTaken || plan.Next > plan.Through)
                    return (SealedStepRequest?)null;
                // While the company's new work is paused, the next step waits; it starts when work resumes.
                if (UsagePolicy(db).WorkPaused)
                    return null;
                var employee = Need<CompanyEmployee>(db, plan.EmployeeId);
                string? stop =
                    Find<CompanyMember>(db, plan.ApprovedBy) is not { State: "active", Role: CompanyRoles.Owner }
                        ? "The owner who approved it no longer has owner access."
                    : employee.State != "active" ? employee.Name + " is no longer active."
                    : plan.UsedTokens >= plan.Limits.Tokens ? "It used its whole token limit."
                    : plan.UsedSeconds >= plan.Limits.Seconds ? "It used its whole time limit."
                    : SpendExhausted(plan) ? "It used its whole spend limit."
                    : null;
                if (stop is not null)
                {
                    FinishSealed(
                        db,
                        plan,
                        "stopped",
                        stop,
                        "I stopped “" + plan.Title + "” before the next step. " + stop
                    );
                    return null;
                }
                plan = plan with { DispatchTaken = true, StepStartedAt = Clock(), Version = plan.Version + 1 };
                Put(db, plan);
                var step = plan.Steps[plan.Next];
                Event(
                    db,
                    "sealed.step",
                    plan.Id,
                    plan.EmployeeId,
                    "Started step " + (plan.Next + 1) + ": " + step.Label
                );
                return new SealedStepRequest(
                    plan,
                    employee.RoleId,
                    plan.Next,
                    step,
                    new(
                        plan.Limits.Tokens - plan.UsedTokens,
                        plan.Limits.Seconds - plan.UsedSeconds,
                        Math.Max(0, plan.Limits.SpendCents - plan.UsedSpendCents)
                    )
                );
            }
        );
    }

    // The runner asks this immediately before each external call.
    public bool SealedStepAuthorized(string id, int step)
    {
        using var db = Open();
        var plan = Find<CompanySealedPlan>(db, id);
        return plan is { State: "running", DispatchTaken: true }
            && plan.Next == step
            && !UsagePolicy(db).WorkPaused
            && Find<CompanyMember>(db, plan.ApprovedBy) is { State: "active", Role: CompanyRoles.Owner };
    }

    // One receipt per step. Certain success moves to the next step or finishes; anything else ends the plan and says
    // why. An uncertain outcome is recorded as such and never retried.
    public CompanySealedPlan RecordSealedStep(string id, int step, SealedStepOutcome outcome)
    {
        if (!SealedStepOutcome.Outcomes.Contains(outcome.Outcome))
            throw new WorkspaceException("Unknown step outcome.", 422);
        using var db = Open();
        return Transaction(
            db,
            () =>
            {
                var plan = Need<CompanySealedPlan>(db, id);
                if (!plan.DispatchTaken || plan.Next != step)
                    throw new WorkspaceException("This step was not handed out or already has its receipt.", 409);
                var kind = plan.Steps[step];
                // Nothing was attempted while the company was paused: release the step without a receipt, so it
                // starts when work resumes. This is not a replay, because nothing was sent.
                if (outcome.Outcome == "not-sent" && plan.State == "running" && UsagePolicy(db).WorkPaused)
                {
                    plan = plan with { DispatchTaken = false, StepStartedAt = null, Version = plan.Version + 1 };
                    Put(db, plan);
                    Event(
                        db,
                        "sealed.held",
                        plan.Id,
                        plan.EmployeeId,
                        "Step " + (step + 1) + " waits: new work is paused for this company."
                    );
                    return plan;
                }
                var areas = outcome.Areas.Take(200).Select(a => RunnerText(a, 300, "(unnamed)")).Distinct().ToArray();
                var receipt = new CompanySealedReceipt(
                    step,
                    kind.Kind,
                    outcome.Outcome,
                    RunnerText(outcome.Summary, 600, "No summary was reported."),
                    Clock()
                )
                {
                    Link = WebLink(outcome.Link),
                    Digest = outcome.Digest is null ? null : RunnerText(outcome.Digest, 128, "unknown"),
                    Tokens = Math.Max(0, outcome.Tokens),
                    Seconds = Math.Max(0, outcome.Seconds),
                    SpendCents = Math.Max(0, outcome.SpendCents),
                    Areas = areas,
                    Size = Math.Max(0, outcome.Size),
                };
                plan = plan with
                {
                    Receipts = [.. plan.Receipts, receipt],
                    DispatchTaken = false,
                    StepStartedAt = null,
                    Next = outcome.Outcome == "done" ? step + 1 : step,
                    Version = plan.Version + 1,
                };
                Event(
                    db,
                    "sealed.receipt",
                    plan.Id,
                    plan.EmployeeId,
                    "Step " + (step + 1) + " (" + kind.Label + "): " + outcome.Outcome + "."
                );
                var label = "step " + (step + 1) + " (" + kind.Label + ")";
                var link = receipt.Link is null ? "" : " " + receipt.Link;
                // The owner stopped the plan while this step ran: keep the receipt and say what it did.
                if (plan.State != "running")
                {
                    // An uncertain step still needs the owner to check, stopped or not.
                    if (outcome.Outcome == "uncertain")
                        return FinishSealed(
                            db,
                            plan,
                            "unknown",
                            receipt.Summary,
                            "You stopped “"
                                + plan.Title
                                + "”, but I can’t confirm whether "
                                + label
                                + " took effect: "
                                + receipt.Summary
                                + " I did not retry it. Please check, then tell me what you find."
                        );
                    Put(db, plan);
                    SealedMessage(
                        db,
                        plan,
                        "The step in progress finished as " + outcome.Outcome + ": " + receipt.Summary + link
                    );
                    return plan;
                }
                switch (outcome.Outcome)
                {
                    case "uncertain":
                        return FinishSealed(
                            db,
                            plan,
                            "unknown",
                            receipt.Summary,
                            "I can’t confirm whether "
                                + label
                                + " took effect: "
                                + receipt.Summary
                                + " I did not retry it. Please check, then tell me what you find."
                        );
                    case "outside":
                        return FinishSealed(
                            db,
                            plan,
                            "stopped",
                            "It needed something outside the plan: " + receipt.Summary,
                            "I stopped “"
                                + plan.Title
                                + "” at "
                                + label
                                + " because it needed something outside the plan: "
                                + receipt.Summary
                                + " Nothing outside the plan was done. I can propose a new plan if you want."
                        );
                    case "failed" or "not-sent":
                        return FinishSealed(
                            db,
                            plan,
                            "failed",
                            receipt.Summary,
                            "I stopped “"
                                + plan.Title
                                + "” at "
                                + label
                                + ": "
                                + receipt.Summary
                                + " Steps already taken stay taken."
                        );
                }
                // The step succeeded, but code checks what it changed against the approved scope before anything else
                // runs (docs/adr/0198). Anything outside it stops the plan before the next step, such as a push.
                var outsideArea = areas.FirstOrDefault(a => !plan.Scope.Covers(a));
                var outsideScope =
                    outsideArea is not null ? "it changed " + outsideArea + ", which the plan does not name."
                    : receipt.Size > plan.Scope.MaxSize
                        ? "the change grew to "
                            + receipt.Size
                            + " "
                            + plan.Scope.Unit
                            + ", over the plan's "
                            + plan.Scope.MaxSize
                            + "."
                    : null;
                if (outsideScope is not null)
                    return FinishSealed(
                        db,
                        plan,
                        "stopped",
                        "It went outside the plan's scope: " + outsideScope,
                        "I stopped “"
                            + plan.Title
                            + "” after "
                            + label
                            + " because "
                            + outsideScope
                            + " Nothing after it ran. I can propose a new plan if you want."
                    );
                var over =
                    plan.UsedTokens > plan.Limits.Tokens ? "tokens"
                    : plan.UsedSeconds > plan.Limits.Seconds ? "time"
                    : plan.UsedSpendCents > plan.Limits.SpendCents ? "spend"
                    : null;
                if (plan.Next > plan.Through)
                    return FinishSealed(
                        db,
                        plan,
                        "completed",
                        null,
                        "Done: “" + plan.Title + "”. " + receipt.Summary + link
                    );
                if (over is not null)
                    return FinishSealed(
                        db,
                        plan,
                        "stopped",
                        "It went over its " + over + " limit.",
                        "I stopped “"
                            + plan.Title
                            + "” after "
                            + label
                            + " because it went over its "
                            + over
                            + " limit. Steps already taken stay taken."
                    );
                Put(db, plan);
                if (
                    Role(Need<CompanyEmployee>(db, plan.EmployeeId).RoleId)
                        .Manifest?.StepKinds.FirstOrDefault(k => k.Id == kind.Kind) is
                    { Reports: true }
                )
                    SealedMessage(db, plan, kind.Label + ": " + receipt.Summary + link);
                return plan;
            }
        );
    }

    private CompanySealedPlan FinishSealed(
        StoreConnection db,
        CompanySealedPlan plan,
        string state,
        string? reason,
        string message
    )
    {
        plan = plan with
        {
            State = state,
            Reason = reason,
            FinishedAt = Clock(),
            DispatchTaken = false,
            Version = plan.Version + (plan.State == state ? 0 : 1),
        };
        Put(db, plan);
        Event(db, "sealed." + state, plan.Id, plan.EmployeeId, plan.Title + ": " + (reason ?? state) + ".");
        SealedMessage(db, plan, message);
        return plan;
    }

    // A step that was handed out when the host stopped, or whose runner faulted, may or may not have happened.
    public void FenceSealedStep(string id, string reason)
    {
        var plan = SealedPlan(id);
        if (plan.DispatchTaken)
            RecordSealedStep(id, plan.Next, new SealedStepOutcome("uncertain", reason));
    }

    // Unapproved plans past their expiry need a new approval; they are never started late.
    public int ExpireSealedPlans()
    {
        using var db = Open();
        // Read first: the write lock is taken only when a plan has actually expired.
        if (!All<CompanySealedPlan>(db).Any(p => p.State == "proposed" && Clock() >= p.ExpiresAt))
            return 0;
        return Transaction(
            db,
            () =>
            {
                var expired = All<CompanySealedPlan>(db)
                    .Where(p => p.State == "proposed" && Clock() >= p.ExpiresAt)
                    .ToArray();
                foreach (var plan in expired)
                {
                    Put(db, plan with { State = "expired", FinishedAt = Clock(), Version = plan.Version + 1 });
                    Event(
                        db,
                        "sealed.expired",
                        plan.Id,
                        plan.EmployeeId,
                        "The plan " + plan.Title + " expired before it was approved."
                    );
                }
                return expired.Length;
            }
        );
    }
}

// Runs one plan step: takes it, hands it to the runner with a stop check, and records exactly one receipt. A fault or
// a timeout after the hand-off is recorded as uncertain, never retried.
public sealed class CompanySealedPlanRunner(CompanyStore store, ISealedStepRunner runner)
{
    public async Task<bool> RunNextAsync(string id, CancellationToken token)
    {
        var request = store.TakeSealedStep(id);
        if (request is null)
            return false;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(TimeSpan.FromSeconds(Math.Max(1, request.Remaining.Seconds)));
        SealedStepOutcome outcome;
        try
        {
            outcome = await runner.RunAsync(
                request,
                () => !limit.IsCancellationRequested && store.SealedStepAuthorized(id, request.Step),
                limit.Token
            );
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested)
        {
            // The host is stopping: the step stays handed out and is fenced as uncertain on the next start.
            throw;
        }
        catch (OperationCanceledException)
        {
            outcome = new("uncertain", "The step ran past the plan's time limit, so its result is not known.");
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            outcome = new("uncertain", "The step was interrupted before it reported a result.");
        }
        store.RecordSealedStep(id, request.Step, outcome);
        return true;
    }
}
