/**
 * Component whose Props type extends `Omit<XVariants, '...'>`, where XVariants is a
 * `type` alias over VariantProps<typeof xVariants> and not an interface — how a component
 * keeps an axis it computes out of its props.
 */

// Stand-in for `tv(...)` so the type alias has a concrete shape.
type VariantProps<T> = {
  [K in keyof T]?: keyof T[K];
};

declare const omitFixtureVariants: {
  variant: { a: unknown; b: unknown };
  size: { sm: unknown; md: unknown };
  secretInternal: { true: unknown; false: unknown };
};

export type OmitFixtureVariants = VariantProps<typeof omitFixtureVariants>;

/**
 * @description Omit-pattern test fixture.
 */
export interface OmitFixtureProps extends Omit<OmitFixtureVariants, 'secretInternal'> {
  /** Click handler. */
  onclick?: (event: MouseEvent) => void;
}
