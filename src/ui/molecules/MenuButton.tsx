import type { ReactNode } from 'react'
import { DropdownMenu } from 'radix-ui'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/ui/atoms'

type MenuItem = { label: string; icon?: ReactNode; onSelect: () => void }

type MenuButtonProps = { label: string; items: MenuItem[]; disabled?: boolean }

/** Un botón que abre una lista de acciones. */
export const MenuButton = ({ label, items, disabled }: MenuButtonProps) => (
  <DropdownMenu.Root>
    <DropdownMenu.Trigger asChild disabled={disabled}>
      <Button variant="secondary" className="pr-2">
        {label}
        <ChevronDown className="size-4 text-text-muted" />
      </Button>
    </DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align="end"
        sideOffset={4}
        className="z-50 min-w-48 rounded-panel border border-line bg-canvas p-1 shadow-float"
      >
        {items.map((item) => (
          <DropdownMenu.Item
            key={item.label}
            onSelect={item.onSelect}
            className="flex h-8 cursor-default items-center gap-2.5 rounded-[6px] px-2.5 text-[14px] text-text outline-none data-[highlighted]:bg-subtle [&_svg]:size-4 [&_svg]:stroke-[1.75] [&_svg]:text-text-soft"
          >
            {item.icon}
            {item.label}
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>
)
