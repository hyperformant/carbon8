import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Wordmark } from '@/components/Logo';
import { buttonVariants } from '@/components/ui/button';
import { Section } from '@/components/ui/section';
import { cn } from '@/lib/utils';

interface AuthCardLayoutProps {
  title: string;
  description?: string;
  children: ReactNode;
}

/**
 * The page around every signed-out auth form (sign in, sign up, forgot and reset password,
 * the two-factor step): the logo, and below it one panel with a heading and the form.
 */
export function AuthCardLayout({ title, description, children }: AuthCardLayoutProps) {
  return (
    <div data-app="sign-in" className="flex min-h-[calc(100svh-var(--top-strip-h))] flex-col">
      <header className="mx-auto flex h-20 w-full max-w-7xl items-center px-6">
        <Link to="/" className="relative tap-area">
          <Wordmark />
        </Link>
      </header>

      <main className="flex flex-1 flex-col">
        <Section
          tone="brand"
          className="mt-1 flex flex-1 flex-col items-center justify-center wrap-break-word text-balance px-7.75 py-12 lg:mt-1"
        >
          <h1 className="max-w-full text-center text-[min(2.75rem,11.3vw)] leading-[1.05] tracking-[-0.042em] lg:text-6xl">
            {title}
          </h1>
          {description && (
            <p className="mt-3.5 max-w-[min(32.5rem,100%)] text-center text-muted-foreground lg:text-lg lg:leading-normal">
              {description}
            </p>
          )}
          <div
            className={cn(
              'mt-7.5 w-full max-w-100 space-y-6',
              // Larger than in the app. The parts are shared with it, so the size is set here.
              '**:data-[slot=button]:h-12 **:data-[slot=button]:text-base **:data-[slot=input]:h-12 **:data-[slot=input]:text-base **:data-[slot=input-otp-slot]:h-12 **:data-[slot=input-otp-slot]:w-[min(3rem,12.5vw)] **:data-[slot=input-otp-slot]:text-lg',
              // On the panel a link has the color of the text around it.
              '[&_:is(a,button):not([data-slot])]:underline [&_:is(a,button):not([data-slot])]:underline-offset-4 [&_:is(a,button):not([data-slot]):hover]:decoration-2'
            )}
          >
            {children}
          </div>
        </Section>
      </main>
    </div>
  );
}

/**
 * A full-width link that looks like the primary button, for a page whose only
 * action is to go somewhere else (an expired two-factor step, a dead reset
 * link). `Button asChild` would announce it as a button.
 */
export function AuthLinkButton({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} data-slot="button" className={buttonVariants({ className: 'w-full' })}>
      {children}
    </Link>
  );
}
