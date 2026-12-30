import { AUDIT_EVENT_TYPES, type AuditEventRow, type AuditEventType } from '@shared/audit-log';
import { IconLoader2 as Loader2 } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListPagination } from '@/components/admin/list-controls';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiJson } from '@/lib/api';
import { ContentPanel } from '../../components/ContentPanel';

type Filters = { user: string; type: AuditEventType | ''; from: string; to: string };

type EventsPage = {
  events: AuditEventRow[];
  pagination: { total: number; totalPages: number };
};

const LIMIT = 50;

export async function fetchSecurityEvents(filters: Filters, page: number): Promise<EventsPage> {
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  for (const key of ['user', 'type', 'from', 'to'] as const) {
    if (filters[key]) params.set(key, filters[key]);
  }
  return apiJson<EventsPage>(
    `/api/v1/admin/audit-log?${params}`,
    {},
    'Failed to load security events'
  );
}

/** Metadata as `key: value` pairs, for the details column. */
function details(metadata: Record<string, unknown>): string {
  return Object.entries(metadata)
    .filter(([, v]) => v !== null && v !== '')
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(', ');
}

export default function AdminSecurityEvents() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<Filters>({ user: '', type: '', from: '', to: '' });
  const [page, setPage] = useState(1);

  const update = (patch: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };

  const { data, isLoading, isLoadingError, error } = useQuery({
    queryKey: ['admin-security-events', filters, page],
    queryFn: () => fetchSecurityEvents(filters, page),
  });

  const events = data?.events ?? [];
  const typeLabel = (type: string) => t(`admin.securityEvents.types.${type}`);

  return (
    <>
      <PageHeader
        title={t('admin.securityEvents.title')}
        description={t('admin.securityEvents.description')}
      />

      <ContentPanel variant="full">
        <Card>
          <CardHeader>
            <CardTitle>
              {t('admin.securityEvents.listTitle')}
              {data && ` (${data.pagination.total})`}
            </CardTitle>
            <CardDescription>{t('admin.securityEvents.listDescription')}</CardDescription>
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Input
                aria-label={t('admin.securityEvents.userFilter')}
                placeholder={t('admin.securityEvents.userFilter')}
                value={filters.user}
                onChange={(e) => update({ user: e.target.value.trim() })}
                className="sm:w-64"
              />
              <Select
                value={filters.type || 'all'}
                onValueChange={(v) =>
                  update({ type: !v || v === 'all' ? '' : (v as AuditEventType) })
                }
              >
                <SelectTrigger
                  className="w-full sm:w-56"
                  aria-label={t('admin.securityEvents.columns.event')}
                >
                  <span>
                    {filters.type ? typeLabel(filters.type) : t('admin.securityEvents.allTypes')}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('admin.securityEvents.allTypes')}</SelectItem>
                  {AUDIT_EVENT_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {typeLabel(type)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(['from', 'to'] as const).map((end) => (
                <div key={end} className="flex w-full flex-wrap items-center gap-x-2 sm:w-auto">
                  <Label
                    htmlFor={`events-${end}`}
                    className="w-10 font-normal text-muted-foreground sm:w-auto"
                  >
                    {t(`admin.securityEvents.${end}`)}
                  </Label>
                  <Input
                    id={`events-${end}`}
                    type="date"
                    value={filters[end]}
                    onChange={(e) => update({ [end]: e.target.value })}
                    className="flex-1 basis-32 sm:w-40 sm:flex-none"
                  />
                </div>
              ))}
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : isLoadingError ? (
              <div className="py-8 text-center text-destructive">
                {error instanceof Error ? error.message : t('admin.securityEvents.loadFailed')}
              </div>
            ) : events.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                {t('admin.securityEvents.empty')}
              </div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('admin.securityEvents.columns.when')}</TableHead>
                      <TableHead>{t('admin.securityEvents.columns.event')}</TableHead>
                      <TableHead>{t('admin.securityEvents.columns.actor')}</TableHead>
                      <TableHead>{t('admin.securityEvents.columns.subject')}</TableHead>
                      <TableHead>{t('admin.securityEvents.columns.ip')}</TableHead>
                      <TableHead>{t('admin.securityEvents.columns.details')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {events.map((e) => (
                      <TableRow key={e.id}>
                        <TableCell className="text-sm whitespace-nowrap">
                          {new Date(e.occurredAt).toLocaleString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{typeLabel(e.type)}</Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {e.actorEmail ?? e.actorUserId ?? '-'}
                        </TableCell>
                        <TableCell className="text-sm">
                          {e.subjectEmail ?? e.subjectUserId ?? '-'}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {e.ip ?? '-'}
                        </TableCell>
                        <TableCell
                          className="text-sm text-muted-foreground max-w-xs truncate"
                          title={e.userAgent ?? undefined}
                        >
                          {details(e.metadata) || '-'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <ListPagination
                  page={page}
                  totalPages={data?.pagination.totalPages ?? 1}
                  onPage={setPage}
                />
              </>
            )}
          </CardContent>
        </Card>
      </ContentPanel>
    </>
  );
}
