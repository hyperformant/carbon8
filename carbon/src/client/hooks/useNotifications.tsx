import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth/AuthProvider';
import { ApiError, apiJson } from '@/lib/api';

export type NotificationType = 'info' | 'warning' | 'error' | 'success';
export type NotificationVisibility = 'all' | 'authenticated' | 'public';

export type Notification = {
  id: string;
  title: string;
  message?: string;
  type: NotificationType;
  visibility?: NotificationVisibility;
  dismissible: boolean;
  action?: {
    label: string;
    url: string;
  };
  createdAt: string;
};

type NotificationContextValue = {
  notifications: Notification[];
  hasNotifications: boolean;
  isLoading: boolean;
  /** Failed, with none loaded before. */
  isLoadingError: boolean;
  isDrawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  dismissNotification: (id: string) => void;
  refetch: () => void;
};

const NotificationContext = createContext<NotificationContextValue | null>(null);

/** What was closed in this browser. A visitor has no account that could remember it. */
const CLOSED_KEY = 'closed-notifications';
function closedHere(): string[] {
  try {
    return (localStorage.getItem(CLOSED_KEY) ?? '').split(' ');
  } catch {
    // Storage is blocked, so nothing was closed.
    return [];
  }
}

async function fetchNotifications(): Promise<Notification[]> {
  try {
    const data = await apiJson<{ notifications: Notification[] }>(
      '/api/v1/notifications',
      {},
      'Failed to fetch notifications'
    );
    const closed = closedHere();
    return data.notifications.filter(({ id }) => !closed.includes(id));
  } catch (err) {
    // Signed out: no notifications, not an error.
    if (err instanceof ApiError && err.status === 401) return [];
    throw err;
  }
}

async function dismissNotificationApi(notificationId: string): Promise<void> {
  await apiJson<void>(
    `/api/v1/notifications/${notificationId}/dismiss`,
    { method: 'POST' },
    'Failed to dismiss notification'
  );
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const {
    data: notifications = [],
    isLoading,
    isLoadingError,
    refetch,
  } = useQuery({
    queryKey: ['notifications', !!user],
    // Keyed on sign-in state so signing in or out refetches (the cookie decides
    // what the server returns).
    queryFn: fetchNotifications,
    staleTime: Infinity, // Only fetch on page load
    refetchOnWindowFocus: false,
  });

  const dismissMutation = useMutation({
    mutationFn: async (id: string) => {
      if (user) await dismissNotificationApi(id);
      else localStorage.setItem(CLOSED_KEY, [...closedHere(), id].join(' '));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
    onError: () => toast.error(t('notificationBar.dismissFailed')),
  });

  const openDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);
  const toggleDrawer = useCallback(() => setIsDrawerOpen((prev) => !prev), []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        hasNotifications: notifications.length > 0,
        isLoading,
        isLoadingError,
        isDrawerOpen,
        openDrawer,
        closeDrawer,
        toggleDrawer,
        dismissNotification: dismissMutation.mutate,
        refetch,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}
