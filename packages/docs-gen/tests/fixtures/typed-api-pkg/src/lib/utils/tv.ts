/** The axis mapping of the real engine: a `true`/`false` axis is a boolean, any other its keys. */
type AxisValue<K> = K extends 'true' | 'false' ? boolean : K;

export type VariantProps<T> = T extends { variants: infer V }
  ? { [K in keyof V]?: AxisValue<keyof V[K]> }
  : never;

export function tv<
  const C extends { variants: Record<string, Record<string, unknown>>; [key: string]: unknown }
>(config: C): C {
  return config;
}
