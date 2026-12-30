import {
  IconAlertCircle as AlertCircle,
  IconAlertTriangle as AlertTriangle,
  IconCircleCheck as CheckCircle2,
  IconInfoCircle as Info,
  type TablerIcon,
  IconX as X,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  type Notification,
  type NotificationType,
  useNotifications,
} from '@/hooks/useNotifications';
import { cn } from '@/lib/utils';
import { StripRow } from './StripRow';

/** Only the icon has the color. A whole bar of it across every page is too loud. */
const LOOKS: Record<NotificationType, { icon: TablerIcon; iconColor: string }> = {
  error: { icon: AlertCircle, iconColor: 'text-destructive' },
  warning: { icon: AlertTriangle, iconColor: 'text-warning' },
  success: { icon: CheckCircle2, iconColor: 'text-success' },
  info: { icon: Info, iconColor: 'text-info' },
};

interface RowProps {
  notification: Notification;
  onDismiss: (id: string) => void;
  /** The whole text, however long. Else at most three lines, and on a phone only the title. */
  open?: boolean;
  children?: ReactNode;
}

function Row({ notification, onDismiss, open = false, children }: RowProps) {
  const { t } = useTranslation();
  const { id, title, message, type, action, dismissible } = notification;
  const look = LOOKS[type] ?? LOOKS.info;

  return (
    <StripRow
      {...look}
      className="bg-popover text-popover-foreground"
      buttons={
        <>
          {action && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7"
              onClick={() => window.open(action.url, '_blank', 'noopener,noreferrer')}
            >
              {action.label}
            </Button>
          )}
          {children}
          {dismissible && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('notificationBar.dismiss', { title })}
              onClick={() => onDismiss(id)}
            >
              <X aria-hidden="true" className="size-3.5" />
            </Button>
          )}
        </>
      }
    >
      {/* With less room than this, the buttons are below the text. */}
      <p className={cn('min-w-0 flex-1 basis-48', !open && 'line-clamp-3')}>
        <span className="font-medium">{title}</span>
        {message && (
          <span className={cn('text-muted-foreground', !open && 'max-sm:sr-only')}>
            {` - ${message}`}
          </span>
        )}
      </p>
    </StripRow>
  );
}

/** The notifications for this visitor: the latest one, and the others under a button. */
export function NotificationBar() {
  const { t } = useTranslation();
  const { notifications, isDrawerOpen, toggleDrawer, dismissNotification } = useNotifications();
  const [latest, ...others] = notifications;

  if (!latest) return null;

  const isOpen = isDrawerOpen && others.length > 0;

  return (
    // Never as high as the window: the button that closes the list is in it. The navigation
    // below keeps its room, "Viewing as" above it does too, and one notification always shows.
    <div
      data-lenis-prevent
      className="max-h-[max(4rem,min(70svh,calc(100svh-var(--rest))))] overflow-y-auto [--rest:15rem] not-first:[--rest:18.5rem]"
    >
      <Row notification={latest} onDismiss={dismissNotification} open={isOpen}>
        {others.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7"
            aria-expanded={isOpen}
            onClick={toggleDrawer}
          >
            {isOpen
              ? t('notificationBar.hide')
              : t('notificationBar.more', { count: others.length })}
          </Button>
        )}
      </Row>
      {/* Closed it has no height, and `inert` keeps the keyboard out of it. */}
      <div
        inert={!isOpen}
        className={cn(
          'overflow-y-auto transition-all duration-300 ease-in-out',
          isOpen ? 'max-h-60' : 'max-h-0'
        )}
      >
        {others.map((notification) => (
          <Row
            key={notification.id}
            notification={notification}
            onDismiss={dismissNotification}
            open
          />
        ))}
      </div>
    </div>
  );
}
