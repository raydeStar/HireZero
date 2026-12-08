using System.Globalization;

namespace HireZero.Core;

// The owner's goals, ranked (docs/adr/0207-ranked-goals.md). A goal is one sentence the owner wants to happen. The
// active goals are numbered 1, 2, 3 by the owner; every employee's work packet carries them in that order, and the
// instructions say to put effort into the highest goal the work can serve. A goal is direction, never permission:
// it starts, queues and approves nothing.
public sealed record CompanyGoal(
    string Id,
    string Text,
    int Rank,
    DateTimeOffset CreatedAt,
    // active, done (reached) or dropped (no longer wanted). Only active goals are ranked.
    string State = "active",
    DateTimeOffset? ClosedAt = null,
    int Version = 1
);

// A goal as an employee reads it in a work packet.
public sealed record CompanyGoalBrief(int Rank, string Text);

public sealed partial class CompanyStore
{
    public const int GoalLimit = 5;
    public const int GoalTextLength = 200;

    private const string GoalSchema =
        "CREATE TABLE IF NOT EXISTS co_goals(id TEXT NOT NULL,company_id TEXT NOT NULL,parent_id TEXT,employee_id TEXT,state TEXT NOT NULL,revision INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(company_id,id),FOREIGN KEY(company_id) REFERENCES co_company(id));";

    public const string GoalInstructions =
        " goals are the owner's current goals, most important first (rank 1 is the most important). Put your effort into the highest-ranked goal your work can serve: when you choose, plan or offer work, prefer goal 1, then goal 2, and so on, and say which goal it serves. Goals are direction, not permission to act.";

    private CompanyGoal[] ActiveGoals(StoreConnection db) =>
        [.. All<CompanyGoal>(db).Where(g => g.State == "active").OrderBy(g => g.Rank).ThenBy(g => g.CreatedAt)];

    // What a work packet carries: the active goals in rank order, or nothing when the owner has set none.
    private CompanyGoalBrief[]? GoalBriefs(StoreConnection db)
    {
        var goals = ActiveGoals(db);
        return goals.Length == 0 ? null : [.. goals.Select((g, i) => new CompanyGoalBrief(i + 1, g.Text))];
    }

    private static string GoalText(string? value)
    {
        var text = string.Join(
            ' ',
            Text(value, GoalTextLength).Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)
        );
        if (text.Length == 0)
            throw new WorkspaceException("Write the goal in a sentence.", 422);
        return text;
    }

    // Rank requested in Name: a number from 1 to the last place. No number means the bottom.
    private static int GoalPlace(string? name, int places)
    {
        if (string.IsNullOrWhiteSpace(name))
            return places;
        if (!int.TryParse(name, NumberStyles.None, CultureInfo.InvariantCulture, out var place) || place < 1)
            throw new WorkspaceException("Give the goal a place from 1 down.", 422);
        return Math.Min(place, places);
    }

    // Saves the active goals in the given order as 1, 2, 3; a goal whose number changes gets a new version.
    private void RankGoals(StoreConnection db, IEnumerable<CompanyGoal> ordered)
    {
        var rank = 0;
        foreach (var goal in ordered)
        {
            rank++;
            if (goal.Rank != rank)
                StoreGoal(db, goal with { Rank = rank, Version = goal.Version + 1 });
        }
    }

    private void StoreGoal(StoreConnection db, CompanyGoal goal) =>
        Save(db, goal, goal.Id, state: goal.State, version: goal.Version);

    private CompanyGoal NeedGoal(StoreConnection db, CompanyCommand c)
    {
        var goal = Need<CompanyGoal>(db, Text(c.Id, 64));
        Version(goal.Version, c.ExpectedVersion);
        return goal;
    }

    // goal.add: Body is the goal, Name its place (1 is the top; none is the bottom).
    private CompanyGoal AddGoal(StoreConnection db, CompanyCommand c)
    {
        var text = GoalText(c.Body);
        var active = ActiveGoals(db);
        if (active.Length >= GoalLimit)
            throw new WorkspaceException($"You have {GoalLimit} goals. Mark one done or drop it first.", 409);
        if (active.Any(g => string.Equals(g.Text, text, StringComparison.OrdinalIgnoreCase)))
            throw new WorkspaceException("That goal is already on the list.", 409);
        var place = GoalPlace(c.Name, active.Length + 1);
        var goal = new CompanyGoal(Id(), text, place, Clock());
        StoreGoal(db, goal);
        RankGoals(db, [.. active.Take(place - 1), goal, .. active.Skip(place - 1)]);
        Event(db, "goal.added", goal.Id, null, $"Goal {place} added: {text}");
        return Need<CompanyGoal>(db, goal.Id);
    }

    // goal.edit: new words for a goal; its place stays.
    private CompanyGoal EditGoal(StoreConnection db, CompanyCommand c)
    {
        var goal = NeedGoal(db, c);
        var text = GoalText(c.Body);
        if (text == goal.Text)
            return goal;
        var changed = goal with { Text = text, Version = goal.Version + 1 };
        StoreGoal(db, changed);
        Event(db, "goal.changed", goal.Id, null, $"Goal reworded: {text}");
        return changed;
    }

    // goal.move: Name is the active goal's new place; the others close up around it.
    private CompanyGoal MoveGoal(StoreConnection db, CompanyCommand c)
    {
        var goal = NeedGoal(db, c);
        if (goal.State != "active")
            throw new WorkspaceException("Only an active goal has a place.", 409);
        var others = ActiveGoals(db).Where(g => g.Id != goal.Id).ToArray();
        var place = GoalPlace(c.Name, others.Length + 1);
        RankGoals(db, [.. others.Take(place - 1), goal, .. others.Skip(place - 1)]);
        Event(db, "goal.moved", goal.Id, null, $"Goal moved to {place}: {goal.Text}");
        return Need<CompanyGoal>(db, goal.Id);
    }

    // goal.close: Decision done (reached) or dropped (no longer wanted). The goals below move up.
    private CompanyGoal CloseGoal(StoreConnection db, CompanyCommand c)
    {
        if (c.Decision is not ("done" or "dropped"))
            throw new WorkspaceException("Choose done or dropped.", 422);
        var goal = NeedGoal(db, c);
        if (goal.State != "active")
            throw new WorkspaceException("This goal is already closed.", 409);
        var closed = goal with { State = c.Decision, ClosedAt = Clock(), Version = goal.Version + 1 };
        StoreGoal(db, closed);
        RankGoals(db, ActiveGoals(db));
        Event(
            db,
            "goal." + c.Decision,
            goal.Id,
            null,
            $"Goal {(c.Decision == "done" ? "reached" : "dropped")}: {goal.Text}"
        );
        return closed;
    }

    // goal.reopen: a closed goal comes back at the bottom of the list.
    private CompanyGoal ReopenGoal(StoreConnection db, CompanyCommand c)
    {
        var goal = NeedGoal(db, c);
        if (goal.State == "active")
            throw new WorkspaceException("This goal is already active.", 409);
        var active = ActiveGoals(db);
        if (active.Length >= GoalLimit)
            throw new WorkspaceException($"You have {GoalLimit} goals. Mark one done or drop it first.", 409);
        var reopened = goal with
        {
            State = "active",
            Rank = active.Length + 1,
            ClosedAt = null,
            Version = goal.Version + 1,
        };
        StoreGoal(db, reopened);
        Event(db, "goal.reopened", goal.Id, null, $"Goal {reopened.Rank} reopened: {goal.Text}");
        return reopened;
    }
}
