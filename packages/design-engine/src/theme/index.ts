/**
 * Public API of the theme module: a theme from one hue, the library's colour ramps
 * it re-tints, and the parser that reads custom properties out of a stylesheet.
 */

export {
  baseDeclarations,
  buildTokenGraph,
  type Declaration,
  derivedDeclarations,
  parseDeclarations,
  references,
  type TokenGraph
} from './css-declarations.js';
export { FOUNDATION_RAMPS } from './ramps.gen.js';
export {
  contrast,
  createTheme,
  type HueCollision,
  type Lch,
  oklch,
  type RampName,
  rampStops,
  type Theme,
  type ThemeDeclaration,
  type ThemeOptions,
  themeCss
} from './theme.js';
