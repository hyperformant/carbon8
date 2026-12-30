import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Whether a link stays in this app, so that the router can open it. */
export function isOwnPage(href: string): boolean {
  return href.startsWith('/');
}

export function getUserInitials(user: { email?: string; name?: string | null } | null): string {
  if (!user) return '?';
  const name = user.name?.trim();
  if (name) {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }
  return user.email?.[0]?.toUpperCase() || '?';
}
