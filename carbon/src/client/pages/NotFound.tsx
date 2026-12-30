import { IconArrowLeft as ArrowLeft } from '@tabler/icons-react';
import { useLayoutEffect } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  // The same page to read at every address, also at /admin/nope (public/theme-init.js).
  useLayoutEffect(() => document.head.removeAttribute('data-app'), []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 text-center">
      <p className="text-7xl font-semibold text-muted-foreground">404</p>
      <h1 className="mt-4 text-2xl">Page not found</h1>
      <p className="mt-2 text-muted-foreground">
        The page you're looking for doesn't exist or has been moved.
      </p>
      <Button asChild className="mt-6">
        <Link to="/">
          <ArrowLeft />
          Back to Home
        </Link>
      </Button>
    </div>
  );
}
