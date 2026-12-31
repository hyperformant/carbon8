'use client';

import {
  IconCircleCheckFilled as CircleCheckIcon,
  IconInfoCircleFilled as InfoIcon,
  IconLoader2 as Loader2Icon,
  IconCircleXFilled as OctagonXIcon,
  IconAlertTriangleFilled as TriangleAlertIcon,
} from '@tabler/icons-react';
import { useTheme } from 'next-themes';
import { Toaster as Sonner, type ToasterProps } from 'sonner';

/** What toasts stay above: a navigation bar at the bottom (index.css), and a phone's home line. */
const BELOW = 'var(--bottom-bar-h, 0px) + env(safe-area-inset-bottom)';

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-success" />,
        info: <InfoIcon className="size-4 text-info" />,
        warning: <TriangleAlertIcon className="size-4 text-warning" />,
        error: <OctagonXIcon className="size-4 text-destructive" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          '--normal-bg': 'var(--popover)',
          '--normal-text': 'var(--popover-foreground)',
          '--normal-border': 'var(--border-strong)',
          '--border-radius': 'calc(var(--radius) * 1.4)',
        } as React.CSSProperties
      }
      offset={{ bottom: `calc(24px + ${BELOW})` }}
      mobileOffset={{ bottom: `calc(16px + ${BELOW})` }}
      toastOptions={{
        classNames: {
          // Sonner's own focus ring is a shadow.
          toast: 'shadow-none! focus-visible:outline-2! focus-visible:outline-ring!',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
