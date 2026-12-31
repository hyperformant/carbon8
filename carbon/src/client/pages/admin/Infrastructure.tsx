import {
  IconActivity as Activity,
  IconAlertCircle as AlertCircle,
  IconCircleCheck as CheckCircle2,
  IconCloud as Cloud,
  IconDatabase as Database,
  IconWorld as Globe,
  IconDeviceSdCard as HardDrive,
  IconLoader2 as Loader2,
  IconNetwork as Network,
  IconServer as Server,
} from '@tabler/icons-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ServicesStatus } from '@/components/admin/ServicesStatus';
import { ContentPanel } from '@/components/ContentPanel';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { type ServiceStatus, useServicesStatus } from '@/hooks/api/useServicesStatus';
import { cn } from '@/lib/utils';

// Service topology: layers from top (user-facing) to bottom (data)
function topologyLayers(t: TFunction) {
  return [
    {
      key: 'edge',
      name: t('admin.infrastructure.layers.edge.name'),
      icon: Globe,
      services: ['traefik', 'app-docker-proxy'],
      description: t('admin.infrastructure.layers.edge.description'),
    },
    {
      key: 'application',
      name: t('admin.infrastructure.layers.application.name'),
      icon: Server,
      // Better Auth runs inside the app, so it has no tile of its own.
      services: ['app'],
      description: t('admin.infrastructure.layers.application.description'),
    },
    {
      key: 'data',
      name: t('admin.infrastructure.layers.data.name'),
      icon: Database,
      // s3 is Garage, the local dev object store; production uses the
      // provider's S3 and runs no container for it.
      services: ['db', 's3', 'redis'],
      description: t('admin.infrastructure.layers.data.description'),
    },
    {
      key: 'monitoring',
      name: t('admin.infrastructure.layers.monitoring.name'),
      icon: Activity,
      services: ['prometheus', 'grafana', 'loki'],
      description: t('admin.infrastructure.layers.monitoring.description'),
    },
  ] as const;
}

function StatusDot({ status }: { status: ServiceStatus['status'] }) {
  return (
    <span
      className={cn(
        'inline-block size-2.5 rounded-full',
        status === 'healthy' && 'bg-success',
        status === 'unhealthy' && 'bg-destructive',
        status === 'unknown' && 'bg-warning'
      )}
    />
  );
}

export default function Infrastructure() {
  const { t } = useTranslation();
  const { data, isLoading } = useServicesStatus();

  const serviceMap = new Map(data?.services.map((s) => [s.container, s]) ?? []);
  // Only the containers this environment runs, and no layer without one.
  const layers = topologyLayers(t)
    .map((layer) => ({
      ...layer,
      running: layer.services.flatMap((name) => serviceMap.get(name) ?? []),
    }))
    .filter((layer) => layer.running.length > 0);

  return (
    <>
      <PageHeader title="Infrastructure" description="Service topology and system health" />

      <ContentPanel>
        {/* Summary badges */}
        {data && (
          <div className="flex flex-wrap gap-3">
            <Badge variant="outline" className="gap-1.5 px-3 py-1.5">
              <CheckCircle2 className="size-3.5 text-success" />
              {data.summary.healthy} healthy
            </Badge>
            {data.summary.unhealthy > 0 && (
              <Badge variant="outline" className="gap-1.5 px-3 py-1.5">
                <AlertCircle className="size-3.5 text-destructive" />
                {data.summary.unhealthy} unhealthy
              </Badge>
            )}
            <Badge variant="outline" className="gap-1.5 px-3 py-1.5">
              <HardDrive className="size-3.5" />
              {data.summary.total} services
            </Badge>
          </div>
        )}

        {/* Topology */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Network className="size-5" />
              Service Topology
            </CardTitle>
            <CardDescription>Visual map of your infrastructure stack</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : !data ? (
              <p className="py-8 text-center text-destructive">{t('common.notLoaded')}</p>
            ) : (
              <div className="space-y-3">
                {layers.map((layer, i) => (
                  <div key={layer.key}>
                    {/* Layer */}
                    <div className="rounded-lg border p-4">
                      <div className="mb-3 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                        <layer.icon className="size-4 shrink-0" />
                        <span className="font-medium">{layer.name}</span>
                        <span className="text-xs">({layer.description})</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {layer.running.map((svc) => (
                          <div
                            key={svc.container}
                            className={cn(
                              'flex items-center gap-2 rounded-md border px-3 py-2 text-sm',
                              svc.status === 'unhealthy' && 'border-destructive',
                              svc.status === 'unknown' && 'border-warning'
                            )}
                          >
                            <StatusDot status={svc.status} />
                            <span className="font-medium">{svc.name}</span>
                            {svc.latencyMs !== undefined && svc.status === 'healthy' && (
                              <span className="text-xs text-muted-foreground">
                                {svc.latencyMs}ms
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Connector */}
                    {i < layers.length - 1 && (
                      <div className="flex justify-center py-1">
                        <div className="h-3 w-px bg-border" />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Deployment info */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Cloud className="size-5" />
              Deployment
            </CardTitle>
            <CardDescription>Configuration and deployment details</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <InfoRow label="Environment" value={data?.environment} />
              <InfoRow label="Version" value={import.meta.env.VITE_APP_VERSION || '0.1.0'} />
              <InfoRow label="Site URL" value={window.location.origin} />
              <InfoRow
                label="HA Mode"
                value={
                  data &&
                  (data.services.some((s) => s.container.includes('standby'))
                    ? 'Multi-region'
                    : 'Single region')
                }
              />
            </div>
          </CardContent>
        </Card>

        {/* Full services status (existing component) */}
        <ServicesStatus />
      </ContentPanel>
    </>
  );
}

function InfoRow({ label, value }: { label: string; value: string | undefined }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium">{value ?? '–'}</p>
    </div>
  );
}
