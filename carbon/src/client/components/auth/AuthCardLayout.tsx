import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Wordmark } from '@/components/Logo';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/**
 * The page around every signed-out auth form (sign in, sign up, forgot and
 * reset password, the two-factor step): the wordmark header and one centred
 * card. Children are the card's header and content.
 */
export function AuthCardLayout({ children }: { children: ReactNode }) {
  return (
    <div data-app className="min-h-screen flex flex-col bg-background">
      <header className="h-20">
        <div className="mx-auto max-w-7xl h-full px-6 flex items-center">
          <Link to="/" className="group relative tap-area">
            <Wordmark />
          </Link>
        </div>
      </header>

      <div className="flex-1 flex items-center justify-center p-4">
        <Card className="w-full max-w-md">{children}</Card>
      </div>
    </div>
  );
}

/**
 * A full-width link that looks like the primary button, for a card whose only
 * action is to go somewhere else (an expired two-factor step, a dead reset
 * link). `Button asChild` would announce it as a button.
 */
export function AuthLinkButton({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={buttonVariants({ className: 'w-full pointer-coarse:h-11' })}>
      {children}
    </Link>
  );
}
