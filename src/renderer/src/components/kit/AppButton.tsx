import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AppTooltip } from './AppTooltip';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/*
 * AppButton draws every button in Mosaic. Its look is set on separate axes, taken from the
 * buttons in the design:
 * - `variant` sets the colour and fill.
 * - `size` sets the scale: height, padding, type role and icon size.
 * - `shape` sets the outline of the box.
 * - `iconMotion`, which is optional, moves the icon a little on hover.
 * Typography beyond the size's role, colour adjustments and layout (full width, alignment,
 * margins) go in `className`, because they depend on where a button sits, not on what it is.
 */

/**
 * The icon's transition for `iconMotion`. Only the icon moves; the button and its fill stay
 * where they are. When the system asks for reduced motion, the icon stays still.
 */
const ICON_MOTION_TRANSITION =
  '[&_svg]:transition-transform [&_svg]:duration-140 [&_svg]:ease-nudge motion-reduce:[&_svg]:transition-none';

const appButtonVariants = cva(
  'inline-flex shrink-0 items-center justify-center font-control whitespace-nowrap select-none transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        solid: 'bg-foreground font-strong text-background hover:bg-solid-hover',
        accent: 'bg-amber font-strong text-background hover:bg-amber-hover',
        // "Open" means a menu this button opened is showing. A collapsible's trigger is open
        // too, but only a menu's trigger (`aria-haspopup="menu"`) is drawn pressed.
        outline:
          'border border-line-strong text-ink-soft hover:border-line-heavy hover:bg-line hover:text-foreground aria-[haspopup=menu]:data-[state=open]:border-line-heavy aria-[haspopup=menu]:data-[state=open]:bg-line aria-[haspopup=menu]:data-[state=open]:text-foreground',
        dashed:
          'border border-dashed border-line-heavy text-ink-muted hover:border-ink-faint hover:bg-line hover:text-foreground aria-[haspopup=menu]:data-[state=open]:bg-line aria-[haspopup=menu]:data-[state=open]:text-foreground',
        ghost:
          'text-ink-soft hover:bg-line hover:text-foreground aria-[haspopup=menu]:data-[state=open]:bg-line-strong aria-[haspopup=menu]:data-[state=open]:text-foreground',
        quiet:
          'text-ink-faint hover:bg-line hover:text-ink-soft aria-[haspopup=menu]:data-[state=open]:bg-line aria-[haspopup=menu]:data-[state=open]:text-ink-soft',
        // This button opens a menu of richer rows than a select can hold, so it looks like a
        // field.
        field:
          'justify-start border border-line-strong bg-pane-sunken pr-2 pl-2.5 text-left font-regular text-foreground hover:border-line-heavy [&>svg:last-child]:ml-auto [&>svg:last-child]:text-ink-faint',
        // Shows the current choice, such as the model in the prompt box, and opens a menu to change it.
        value:
          'font-regular text-ink-muted hover:bg-line hover:text-foreground data-[state=open]:bg-line data-[state=open]:text-foreground',
        // A full-width button at the end of a list, such as "All 12 models".
        listAction:
          'w-full justify-start font-regular text-ink-muted hover:bg-line hover:text-foreground',
        // This is a row's name that opens the row. It has no fill, even on hover.
        plain: 'text-foreground',
        destructive: 'border border-del-line bg-del-soft font-strong text-del hover:bg-del-line',
        // These show a choice the user made, such as a suggestion kept or dropped. Pressing the
        // button again undoes the choice.
        kept: 'border border-add-line bg-add-soft text-add hover:bg-add-line',
        dropped: 'border border-del-line bg-del-soft text-del hover:bg-del-line',
        // This shows something that is waiting for the user in the status bar, as amber words
        // that open it.
        waiting: 'text-amber underline-offset-3 hover:underline',
        // This is the final button of a confirmation, the one that deletes.
        danger: 'bg-del font-strong text-del-ink hover:bg-del-hover',
        link: 'text-foreground underline-offset-4 hover:underline',
        // This button sits over content that scrolls under it, so it has a fill and a shadow.
        floating:
          'border border-line-strong bg-pane-raised text-ink-soft shadow-floating hover:border-line-heavy hover:text-foreground',
        // This is a filter over a list. `aria-pressed` says whether it is on.
        filter:
          'border border-line-strong font-regular text-ink-muted hover:text-foreground aria-pressed:border-line-heavy aria-pressed:bg-line-strong aria-pressed:font-control aria-pressed:text-foreground',
        // This is one of a few choices laid out as cards. The pointer moves focus, so the
        // focused card's amber edge is its only highlight.
        option:
          'border border-line-strong bg-pane-raised text-foreground focus:border-amber focus:bg-line focus-visible:border-amber focus-visible:ring-0',
        // This is one step of a sequence. The current step (`aria-current="step"`) is wider and
        // amber.
        dot: 'bg-line-heavy transition-[background-color,width] duration-120 hover:bg-ink-faint aria-[current=step]:w-4 aria-[current=step]:rounded-[0.1875rem] aria-[current=step]:bg-amber motion-reduce:transition-none',
        // This button sits in a row of folder tabs (`AppTabs`) and runs an action instead of
        // switching the view.
        tab: 'border-transparent font-regular text-ink-muted hover:border-line-strong hover:bg-line hover:text-ink-soft',
      },
      size: {
        '2xs': "h-[1.375rem] gap-1 px-1.5 text-meta [&_svg:not([class*='size-'])]:size-2.5",
        xs: "h-[1.625rem] gap-[0.3125rem] px-[0.5625rem] text-support [&_svg:not([class*='size-'])]:size-3",
        // This shows a setting's current value and opens its choices (the design's `.hchip`).
        // The text is bold and spaced, so a single character still looks like a control.
        chip: 'h-[1.375rem] gap-1 px-[0.4375rem] text-meta font-strong tracking-[0.04em]',
        sm: "h-8 gap-1.5 px-3 text-body [&_svg:not([class*='size-'])]:size-3.5",
        md: "h-9 gap-2 px-4 text-body [&_svg:not([class*='size-'])]:size-4",
        lg: "h-10 gap-2 px-6 text-body [&_svg:not([class*='size-'])]:size-4",
        dot: 'size-1.5 px-0',
      },
      shape: {
        rect: 'rounded-md',
        pill: 'rounded-full',
        // The button is as wide as it is tall, for an icon on its own.
        square: 'aspect-square rounded-md px-0',
        // This is text that opens an editor. It has no fixed height and wraps like prose.
        text: 'block h-auto min-w-0 rounded-[0.3125rem] px-1.5 py-1 text-left font-regular text-pretty wrap-break-word whitespace-normal',
        // This is a box of content that is pressed as a whole. It has its own padding, and its
        // text wraps.
        card: 'h-auto justify-start rounded-[0.5625rem] p-3 text-left font-regular whitespace-normal',
        // This is a folder tab's outline. It is open at the bottom, over the line under the row.
        tab: 'h-6.75 gap-1.5 rounded-t-md rounded-b-none border border-b-0 px-2.25 text-support',
      },
      // On hover, the icon of a few buttons in the app's frame moves a little in the direction
      // of its action (the design's "Icon Hover Motion" page). A disabled button doesn't move,
      // and buttons without `iconMotion` never move. The turns end where the icon looks the
      // same as at rest: the six-toothed gear at 60° and the plus at 90°.
      iconMotion: {
        turn60: `${ICON_MOTION_TRANSITION} motion-safe:hover:not-disabled:[&_svg]:rotate-60`,
        turn90: `${ICON_MOTION_TRANSITION} motion-safe:hover:not-disabled:[&_svg]:rotate-90`,
        tilt: `${ICON_MOTION_TRANSITION} motion-safe:hover:not-disabled:[&_svg]:-rotate-12`,
        left: `${ICON_MOTION_TRANSITION} motion-safe:hover:not-disabled:[&_svg]:-translate-x-0.5`,
        right: `${ICON_MOTION_TRANSITION} motion-safe:hover:not-disabled:[&_svg]:translate-x-0.5`,
        up: `${ICON_MOTION_TRANSITION} motion-safe:hover:not-disabled:[&_svg]:-translate-y-0.5`,
        down: `${ICON_MOTION_TRANSITION} motion-safe:hover:not-disabled:[&_svg]:translate-y-0.5`,
      },
    },
    compoundVariants: [
      // An icon on its own is drawn one step larger than an icon beside a label.
      { shape: 'square', size: '2xs', className: "[&_svg:not([class*='size-'])]:size-3" },
      {
        shape: 'square',
        size: 'xs',
        className: "[&_svg:not([class*='size-'])]:size-[0.8125rem]",
      },
      { shape: 'square', size: 'sm', className: "[&_svg:not([class*='size-'])]:size-4" },
    ],
    defaultVariants: { variant: 'solid', size: 'md', shape: 'rect' },
  }
);

type AppButtonProps = Omit<ComponentProps<typeof Button>, 'variant' | 'size'> &
  VariantProps<typeof appButtonVariants>;

/**
 * AppButton wraps the shadcn button, which handles focus and `asChild`, and styles it on the
 * axes above. Its `title` shows as an `AppTooltip` instead of the browser's own tooltip. A
 * square (icon-only) button with no `title` shows its `aria-label` instead. Every icon-only
 * button has an `aria-label`, so a button's accessible name never comes from its title.
 */
export function AppButton({
  variant,
  size,
  shape,
  iconMotion,
  className,
  asChild,
  type,
  title,
  disabled,
  ...props
}: AppButtonProps) {
  // An icon-only button shows its name on hover, as every icon button and ⋯ menu in the
  // design does. A button with words already shows its name.
  const hint = title ?? (shape === 'square' ? props['aria-label'] : undefined);
  return (
    <AppTooltip content={hint} disabled={disabled}>
      <Button
        variant={null}
        size={null}
        asChild={asChild}
        disabled={disabled}
        type={type ?? (asChild ? undefined : 'button')}
        data-variant={variant ?? 'solid'}
        data-size={size ?? 'md'}
        data-shape={shape ?? 'rect'}
        className={cn(appButtonVariants({ variant, size, shape, iconMotion }), className)}
        {...props}
      />
    </AppTooltip>
  );
}
