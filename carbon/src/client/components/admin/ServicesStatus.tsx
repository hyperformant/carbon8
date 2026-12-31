import {
  IconActivity as Activity,
  IconAlertCircle as AlertCircle,
  IconCircleCheck as CheckCircle2,
  IconLoader2 as Loader2,
  IconPower as Power,
  IconRefresh as RefreshCw,
} from '@tabler/icons-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  type ServiceStatus,
  servicesStatusQueryKey,
  useServicesStatus,
} from '@/hooks/api/useServicesStatus';
import { apiJson } from '@/lib/api';

const APP_VERSION = import.meta.env.VITE_APP_VERSION || '0.1.0';

async function restartService(container: string, fallback: string): Promise<void> {
  await apiJson(
    `/api/_internal/services/status/restart/${container}`,
    { method: 'POST' },
    fallback
  );
}

async function restartAllServices(fallback: string): Promise<void> {
  const { results } = await apiJson<{ results: { success: boolean; error?: string }[] }>(
    '/api/_internal/services/status/restart',
    { method: 'POST' },
    fallback
  );
  // The answer is 200 also when some of them did not restart.
  const failed = results.find((result) => !result.success);
  if (failed) throw new Error(failed.error ?? fallback);
}

/**
 * In local development this request passes Traefik, so a restart of Traefik loses the answer.
 * That is a TypeError and says nothing about the restart: the status read again after it does.
 */
function showRestartError(err: Error) {
  if (!(err instanceof TypeError)) toast.error(err.message);
}

function StatusIcon({ status }: { status: ServiceStatus['status'] }) {
  switch (status) {
    case 'healthy':
      return <CheckCircle2 className="size-4 shrink-0 text-success" />;
    case 'unhealthy':
      return <AlertCircle className="size-4 shrink-0 text-destructive" />;
    default:
      return <Activity className="size-4 shrink-0 text-warning" />;
  }
}

const STATUS_BADGE = {
  healthy: 'success',
  unhealthy: 'destructive',
  unknown: 'warning',
} as const;

export function ServicesStatus() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [restartingContainers, setRestartingContainers] = useState<Set<string>>(new Set());

  const { data, isLoading, isFetching, error, refetch } = useServicesStatus();

  // Track if we're refreshing with a minimum display time
  // This ensures the spinner is visible even for very fast responses
  const [showRefreshing, setShowRefreshing] = useState(false);
  const isActuallyRefreshing = isFetching && !isLoading;

  useEffect(() => {
    if (isActuallyRefreshing) {
      setShowRefreshing(true);
    } else if (showRefreshing) {
      // Keep showing for minimum 500ms after fetch completes
      const timer = setTimeout(() => setShowRefreshing(false), 500);
      return () => clearTimeout(timer);
    }
  }, [isActuallyRefreshing, showRefreshing]);

  const isRefreshing = showRefreshing;

  const restartMutation = useMutation({
    mutationFn: (container: string) => restartService(container, t('admin.restartFailed')),
    onMutate: (container) => {
      setRestartingContainers((prev) => new Set(prev).add(container));
    },
    onError: showRestartError,
    onSettled: (_, __, container) => {
      setRestartingContainers((prev) => {
        const next = new Set(prev);
        next.delete(container);
        return next;
      });
      // Refetch status after restart
      queryClient.invalidateQueries({ queryKey: servicesStatusQueryKey });
    },
  });

  const restartAllMutation = useMutation({
    mutationFn: () => restartAllServices(t('admin.restartFailed')),
    onMutate: () => {
      if (data?.services) {
        setRestartingContainers(
          new Set(data.services.filter((s) => s.restartable).map((s) => s.container))
        );
      }
    },
    onError: showRestartError,
    onSettled: () => {
      setRestartingContainers(new Set());
      // Refetch status after restart
      queryClient.invalidateQueries({ queryKey: servicesStatusQueryKey });
    },
  });

  const handleRestart = (container: string) => {
    restartMutation.mutate(container);
  };

  const handleRestartAll = () => {
    restartAllMutation.mutate();
  };

  const isAnyRestarting = restartingContainers.size > 0 || restartAllMutation.isPending;

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="size-5" />
            Services Status
          </CardTitle>
          <CardDescription>Loading service status...</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <RefreshCw className="size-6 animate-spin text-muted-foreground" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="size-5" />
            Services Status
          </CardTitle>
          <CardDescription>Unable to fetch service status</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center gap-4 py-4 text-center">
            <AlertCircle className="size-8 text-destructive" />
            <p className="text-sm text-muted-foreground">
              Could not connect to the services status endpoint.
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              <RefreshCw className="mr-2 size-4" />
              Retry
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const { summary, services } = data;
  // Restarts only work where the API can run docker compose (local dev).
  const anyRestartable = services.some((s) => s.restartable);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Activity className="size-5" />
              Services Status
            </CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-x-2">
              {summary.healthy} of {summary.total} services healthy
              {isRefreshing && (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" />
                  Refreshing...
                </span>
              )}
            </CardDescription>
          </div>
          <div className="text-sm @2xs:text-right">
            <p className="font-medium">{data.environment}</p>
            <p className="text-muted-foreground">v{APP_VERSION}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          {services.map((service) => {
            const isRestarting = restartingContainers.has(service.container);
            return (
              <div
                key={service.container}
                className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border px-3 py-2"
              >
                <div className="flex min-w-0 flex-1 basis-32 items-center gap-3">
                  {isRestarting ? (
                    <RefreshCw className="size-4 shrink-0 animate-spin text-muted-foreground" />
                  ) : (
                    <StatusIcon status={service.status} />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{service.name}</p>
                    {service.error && !isRestarting && (
                      <p className="text-xs text-destructive">{service.error}</p>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {isRestarting ? (
                    <span className="text-xs text-muted-foreground">Restarting...</span>
                  ) : isRefreshing ? (
                    <Loader2 className="size-3 animate-spin text-muted-foreground" />
                  ) : service.latencyMs !== undefined && service.status === 'healthy' ? (
                    <span className="text-xs text-muted-foreground">{service.latencyMs}ms</span>
                  ) : null}
                  {isRestarting ? null : (
                    <Badge variant={STATUS_BADGE[service.status]}>{service.status}</Badge>
                  )}
                  {service.restartable ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      onClick={() => handleRestart(service.container)}
                      disabled={isAnyRestarting}
                      title={`Restart ${service.name}`}
                      aria-label={`Restart ${service.name}`}
                    >
                      <Power className="size-3.5" />
                    </Button>
                  ) : anyRestartable ? (
                    // Keeps the column aligned with the rows that have a button.
                    <span className="size-7" />
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
      {anyRestartable && (
        <CardFooter className="border-t pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRestartAll}
            disabled={isAnyRestarting}
            className="w-full"
          >
            {restartAllMutation.isPending ? (
              <Loader2 className="mr-2 size-4 animate-spin" />
            ) : (
              <Power className="mr-2 size-4" />
            )}
            {restartAllMutation.isPending ? 'Restarting All Services...' : 'Restart All Services'}
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}
