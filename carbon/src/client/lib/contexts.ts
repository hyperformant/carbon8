import { createContext } from 'react';
import type { AuthContextType } from '@/components/auth/AuthProvider';
import type { SidebarContextProps } from '@/components/ui/sidebar';
import type { NotificationContextValue } from '@/hooks/useNotifications';
import type { OrganizationsContextType } from '@/hooks/useOrganizations';

/**
 * Contexts that are read in another file than their provider's. They are made here because this
 * file loads nothing else of the app, only types. When several files change at once, as with a
 * `git pull`, the dev server loads a provider's file more than once. A context made there would
 * exist twice, and the open page would crash with "must be used within a provider".
 */
export const AuthContext = createContext<AuthContextType | undefined>(undefined);
export const OrganizationsContext = createContext<OrganizationsContextType | undefined>(undefined);
export const NotificationContext = createContext<NotificationContextValue | null>(null);
export const SidebarContext = createContext<SidebarContextProps | null>(null);
