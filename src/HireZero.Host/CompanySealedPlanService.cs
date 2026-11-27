// Runs approved sealed plans one step at a time (docs/adr/0194-one-approval-runs-a-sealed-plan.md). One bounded worker
// per host; the plans, their approvals and receipts live in the company database. A step that was handed out when the
// host stopped is recorded as uncertain on the next start and never replayed.
public sealed class CompanySealedPlanService : BackgroundService
{
    private readonly Func<CompanyStore[]> _stores;
    private readonly ISealedStepRunner _runner;
    private readonly ILogger<CompanySealedPlanService> _logger;
    private readonly (CompanyStore Store, string Id)[] _interrupted;

    public CompanySealedPlanService(
        Func<CompanyStore[]> stores,
        ISealedStepRunner runner,
        ILogger<CompanySealedPlanService> logger
    )
    {
        _stores = stores;
        _runner = runner;
        _logger = logger;
        // Constructed before the server accepts requests: only steps handed out before this start are interrupted.
        _interrupted = stores().SelectMany(s => s.InterruptedSealedPlans().Select(id => (s, id))).ToArray();
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        foreach (var (store, id) in _interrupted)
        {
            store.FenceSealedStep(id, "HireZero restarted while this step ran, so its result is not known.");
            _logger.LogWarning(
                "Sealed plan {Plan} was interrupted; its step is recorded as uncertain, not replayed.",
                id
            );
        }
        try
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                foreach (var store in _stores())
                {
                    store.ExpireSealedPlans();
                    foreach (var plan in store.RunnableSealedPlans())
                        await Visit(store, plan.Id, stoppingToken);
                }
                await Task.Delay(500, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { }
    }

    private async Task Visit(CompanyStore store, string id, CancellationToken token)
    {
        try
        {
            await new CompanySealedPlanRunner(store, _runner).RunNextAsync(id, token);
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
            _logger.LogWarning("Sealed plan {Plan} needs the owner; the step will not be replayed.", id);
        }
    }
}
