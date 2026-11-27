// Runs approved sealed plans one step at a time (docs/adr/0194-one-approval-runs-a-sealed-plan.md). One bounded worker
// per host; the plans, their approvals and receipts live in the company database. A step that was handed out before
// this worker first saw its company (a restart, or a hosted company opened later) is recorded as uncertain and never
// replayed. A fault in one company's round is logged and skipped; it never stops the host or the other companies.
public sealed class CompanySealedPlanService(
    Func<CompanyStore[]> stores,
    ISealedStepRunner runner,
    ILogger<CompanySealedPlanService> logger
) : BackgroundService
{
    private static readonly TimeSpan ExpiryInterval = TimeSpan.FromSeconds(30);
    private readonly HashSet<string> _seen = [];
    private readonly Dictionary<string, DateTimeOffset> _expiredAt = [];

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                CompanyStore[] current;
                try
                {
                    current = stores();
                }
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    logger.LogWarning(e, "Sealed plan companies could not be listed; trying again shortly.");
                    current = [];
                }
                foreach (var store in current)
                    await RoundAsync(store, stoppingToken);
                await Task.Delay(500, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }

    private async Task RoundAsync(CompanyStore store, CancellationToken token)
    {
        try
        {
            // Only this worker hands steps out, so any step already handed out when it first sees a company predates
            // this process: its result is unknown.
            if (!_seen.Contains(store.CompanyId))
            {
                foreach (var id in store.InterruptedSealedPlans())
                {
                    store.FenceSealedStep(id, "HireZero restarted while this step ran, so its result is not known.");
                    logger.LogWarning("Sealed plan {Plan} was interrupted; its step is recorded as uncertain.", id);
                }
                _seen.Add(store.CompanyId);
            }
            var now = DateTimeOffset.UtcNow;
            if (!_expiredAt.TryGetValue(store.CompanyId, out var last) || now - last >= ExpiryInterval)
            {
                store.ExpireSealedPlans();
                _expiredAt[store.CompanyId] = now;
            }
            foreach (var plan in store.RunnableSealedPlans())
                await VisitAsync(store, plan.Id, token);
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            // A busy database or a fault in this company: skip its round. Unfenced companies are retried next round.
            logger.LogWarning(e, "Sealed plan round for company {Company} was skipped.", store.CompanyId);
        }
    }

    private async Task VisitAsync(CompanyStore store, string id, CancellationToken token)
    {
        try
        {
            await new CompanySealedPlanRunner(store, runner).RunNextAsync(id, token);
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            // A fault outside the step itself, such as a busy database while recording: never replay it.
            try
            {
                store.FenceSealedStep(id, "HireZero could not record this step's result, so it is not known.");
            }
            catch (Exception fence) when (fence is not OutOfMemoryException)
            {
                // The step stays handed out; the next start fences it as uncertain.
            }
            logger.LogWarning(e, "Sealed plan {Plan} needs the owner; the step will not be replayed.", id);
        }
    }
}
