import {
  IconArchive as Archive,
  IconEye as Eye,
  IconLoader2 as Loader2,
  IconMail as Mail,
  IconMessage2 as MessageSquare,
  IconTrash as Trash2,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiJson } from '@/lib/api';
import { cn } from '@/lib/utils';
import { ContentPanel } from '../../components/ContentPanel';

interface ContactSubmission {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
}

const queryKey = ['admin', 'contact-submissions'];

/**
 * SECURITY: a visitor wrote both values. Not encoded, a subject like `Hi&bcc=...` would add a
 * recipient or a text to the admin's reply, and a line break a mail header.
 */
function replyLink({ email, subject }: ContactSubmission): string {
  const address = email.split('@').map(encodeURIComponent).join('@');
  const line = `Re: ${subject.replace(/[\r\n]+/g, ' ')}`;
  return `mailto:${address}?subject=${encodeURIComponent(line)}`;
}

function StatusBadge({ status }: { status: string }) {
  const variants: Record<string, 'default' | 'secondary' | 'outline' | 'destructive'> = {
    unread: 'default',
    read: 'secondary',
    replied: 'outline',
    archived: 'outline',
  };
  return <Badge variant={variants[status] || 'outline'}>{status}</Badge>;
}

export default function AdminContactSubmissions() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const { data, isLoading, isLoadingError, error } = useQuery<{
    submissions: ContactSubmission[];
    total: number;
  }>({
    queryKey,
    queryFn: () =>
      apiJson<{ submissions: ContactSubmission[]; total: number }>(
        '/api/v1/admin/contact?limit=50',
        {},
        'Failed to fetch submissions'
      ),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiJson<void>(
        `/api/v1/admin/contact/${id}`,
        { method: 'PATCH', body: { status } },
        'Failed to update'
      ),
    // Waits for the list, which is where the new status shows.
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiJson<void>(`/api/v1/admin/contact/${id}`, { method: 'DELETE' }, 'Failed to delete'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      setSelectedId(null);
      toast.success('Submission deleted');
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const submissions = data?.submissions ?? [];
  // Read from the list, so the open message shows the status that is saved.
  const selected = submissions.find((submission) => submission.id === selectedId);

  const open = (submission: ContactSubmission) => {
    setSelectedId(submission.id);
    if (submission.status === 'unread') {
      updateMutation.mutate({ id: submission.id, status: 'read' });
    }
  };

  return (
    <>
      <PageHeader
        title="Contact Submissions"
        description={data ? `${data.total} total submissions` : isLoading && t('common.loading')}
      />

      <ContentPanel variant="default">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="size-5" />
              Submissions
            </CardTitle>
            <CardDescription>Contact form submissions from your website</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            ) : isLoadingError ? (
              <div className="py-8 text-center text-destructive">{error.message}</div>
            ) : submissions.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">
                No contact submissions yet.
              </p>
            ) : (
              <div className="space-y-2">
                {submissions.map((submission) => (
                  // The subject is the row's button, stretched over the row under the other two.
                  <div
                    key={submission.id}
                    className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border p-3 transition-colors hover:bg-accent"
                  >
                    <div className="min-w-0 flex-1 basis-48 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <button
                          type="button"
                          onClick={() => open(submission)}
                          className={cn(
                            'min-w-0 cursor-pointer text-left text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring',
                            submission.status !== 'unread' && 'text-muted-foreground'
                          )}
                        >
                          {submission.subject}
                        </button>
                        <StatusBadge status={submission.status} />
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {submission.name} ({submission.email}) &middot;{' '}
                        {new Date(submission.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="ml-auto flex items-center gap-1 pointer-coarse:gap-3">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('common.archiveName', { name: submission.subject })}
                        onClick={() =>
                          updateMutation.mutate({ id: submission.id, status: 'archived' })
                        }
                      >
                        <Archive className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('common.deleteName', { name: submission.subject })}
                        onClick={() => deleteMutation.mutate(submission.id)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </ContentPanel>

      {/* Submission detail dialog */}
      <Dialog open={!!selected} onOpenChange={() => setSelectedId(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{selected?.subject}</DialogTitle>
            <DialogDescription>
              From {selected?.name} ({selected?.email}) &middot;{' '}
              {selected && new Date(selected.created_at).toLocaleString()}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm whitespace-pre-wrap">{selected?.message}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={selected && replyLink(selected)}>
                  <Mail className="size-3.5 mr-1" />
                  Reply via Email
                </a>
              </Button>
              {selected && selected.status !== 'replied' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => updateMutation.mutate({ id: selected.id, status: 'replied' })}
                  disabled={
                    updateMutation.isPending && updateMutation.variables.status === 'replied'
                  }
                >
                  <Eye className="size-3.5 mr-1" />
                  Mark as Replied
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
