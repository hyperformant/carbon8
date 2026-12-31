import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Whether the router can open this link: a page of this app, and not a file such as `/terms.pdf`. */
export function isOwnPage(href: string): boolean {
  return href.startsWith('/') && !/\.\w+([?#]|$)/.test(href);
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
