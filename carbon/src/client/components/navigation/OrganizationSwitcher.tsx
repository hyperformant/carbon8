import {
  IconBuilding as Building2,
  IconSelector as ChevronsUpDown,
  IconPlus as Plus,
  IconSettings as Settings,
} from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { CreateOrganizationDialog } from './CreateOrganizationDialog';
import { type Beside, IconName, PHONE_SPACING } from './NavigationLink';

/** What a bar decides about a button with a menu: its look, and where the menu opens. */
export interface MenuButtonProps extends Beside {
  /** The icon alone, with its name in a tooltip. */
  icon?: boolean;
  align?: 'start' | 'end';
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
}

interface OrganizationName {
  id: string;
  name: string;
}

export interface OrganizationSwitcherProps {
  organizations: OrganizationName[];
  selected: OrganizationName | null;
  onSelect: (id: string) => void;
  onCreate: (name: string) => Promise<unknown>;
}

/** Shows the organization that is selected. Its menu picks another one, or makes one. */
export function OrganizationSwitcher({
  organizations,
  selected,
  onSelect,
  onCreate,
  icon = false,
  align,
  open,
  onOpenChange,
  className,
  ...beside
}: OrganizationSwitcherProps & MenuButtonProps) {
  const { t } = useTranslation();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const label = selected
    ? t('navigation.currentOrganization', { name: selected.name })
    : t('sidebar.selectOrganization');

  return (
    <>
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <IconName name={label} disabled={!icon} {...beside}>
          <DropdownMenuTrigger
            aria-label={label}
            className={cn(
              'relative flex cursor-pointer items-center rounded-md border text-sm transition-colors hover:bg-accent-strong focus-visible:-outline-offset-2 aria-expanded:bg-accent-strong',
              icon && 'justify-center',
              className
            )}
          >
            <Building2
              aria-hidden="true"
              className={cn('size-4 shrink-0', !icon && 'text-muted-foreground')}
            />
            {!icon && (
              <>
                <span className="min-w-0 flex-1 truncate text-left font-medium">
                  {selected?.name ?? label}
                </span>
                <ChevronsUpDown
                  aria-hidden="true"
                  className="size-4 shrink-0 text-muted-foreground"
                />
              </>
            )}
          </DropdownMenuTrigger>
        </IconName>
        <DropdownMenuContent
          align={align}
          // As wide as the longest name, up to 320px, and never narrower than the button. On
          // a phone it ends where the floating bar ends.
          className={cn(
            PHONE_SPACING,
            'w-max min-w-[min(max(14rem,var(--anchor-width)),var(--available-width))] max-w-[min(20rem,calc(100vw-5.5rem))]'
          )}
          {...beside}
        >
          <DropdownMenuRadioGroup value={selected?.id} onValueChange={onSelect}>
            {organizations.map(({ id, name }) => (
              <div key={id} className="flex items-center gap-1">
                <DropdownMenuRadioItem value={id} closeOnClick className="min-w-0 flex-1">
                  <Building2 aria-hidden="true" />
                  <span className="truncate">{name}</span>
                </DropdownMenuRadioItem>
                <DropdownMenuLinkItem
                  render={<Link to={`/organizations/${id}/details`} />}
                  aria-label={t('navigation.organizationSettings', { name })}
                  className="justify-center px-2.5 text-muted-foreground focus:text-foreground pointer-coarse:min-w-11"
                >
                  <Settings aria-hidden="true" />
                </DropdownMenuLinkItem>
              </div>
            ))}
          </DropdownMenuRadioGroup>
          {organizations.length > 0 && <DropdownMenuSeparator />}
          <DropdownMenuItem onClick={() => setIsCreateOpen(true)}>
            <Plus aria-hidden="true" />
            {t('sidebar.createOrganization')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <CreateOrganizationDialog
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        onCreate={onCreate}
      />
    </>
  );
}
