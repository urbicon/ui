/**
 * Utility types over an interface in the same file, without a tsconfig around it.
 */

/** Base props declared next to the component. */
export interface PickLocalBaseProps {
  /** Label text displayed above the widget. */
  label?: string;
  /** Size of the widget. @default 'md' */
  size?: 'sm' | 'md' | 'lg';
  /** Internal flag that consumers must not set. */
  hidden?: boolean;
}

/**
 * @description Pick-from-a-local-interface fixture.
 */
export interface PickLocalProps extends Pick<PickLocalBaseProps, 'label' | 'size'> {
  /** Click handler. */
  onclick?: (event: MouseEvent) => void;
}

/**
 * @description Partial-of-a-local-interface fixture.
 */
export interface PartialFixtureProps extends Partial<PickLocalBaseProps> {
  /** Click handler. */
  onclick?: (event: MouseEvent) => void;
}
