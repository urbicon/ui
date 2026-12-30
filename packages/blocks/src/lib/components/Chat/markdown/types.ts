/**
 * Shared contracts for the streaming markdown engine.
 *
 * The engine is a zero-dependency CommonMark/GFM *subset* parser that renders
 * to a component tree, never to an HTML string. Raw HTML in the source is
 * treated as plain text, and so is markup nested deeper than 32 levels.
 *
 * Streaming model: `createIncrementalParser()` accepts append-only chunks.
 * Settled blocks keep object identity across appends (Svelte's keyed `{#each}`
 * then skips re-rendering them); only the unsettled tail is re-parsed per
 * append, after running `repairMarkdownTail` over it. `end()` leaves that step
 * out once the text has arrived.
 */

// ── Inline nodes ─────────────────────────────────────────────────────────────

export type InlineNode =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: InlineNode[] }
  | { kind: 'em'; children: InlineNode[] }
  | { kind: 'strike'; children: InlineNode[] }
  | { kind: 'code'; text: string }
  | {
      kind: 'link';
      /** Empty string when `blocked` is true — the original URL never reaches the DOM. */
      href: string;
      title?: string;
      children: InlineNode[];
      /** Set when the URL failed the `MarkdownUrlPolicy`; render as inert text. */
      blocked?: boolean;
    }
  | {
      kind: 'image';
      /** Empty string when `blocked` is true. */
      src: string;
      alt: string;
      title?: string;
      blocked?: boolean;
    }
  | {
      /** `[id]` / `【id】` citation marker; emitted only for ids in `MarkdownParseOptions.citationIds`. */
      kind: 'citation';
      id: string;
    }
  | { kind: 'break' };

// ── Block nodes ──────────────────────────────────────────────────────────────

export interface ListItem {
  children: BlockNode[];
  /** Task-list state; undefined for ordinary items. */
  checked?: boolean;
}

export type BlockNode =
  | { kind: 'paragraph'; children: InlineNode[] }
  | { kind: 'heading'; level: 1 | 2 | 3 | 4 | 5 | 6; children: InlineNode[] }
  | {
      kind: 'code-block';
      /** First word of the fence's info string. */
      lang?: string;
      /** The rest of the info string: `title="a.ts"` in ` ```ts title="a.ts" `. */
      meta?: string;
      code: string;
      /** True while the closing fence has not streamed in yet. */
      open?: boolean;
    }
  | { kind: 'list'; ordered: boolean; start?: number; items: ListItem[] }
  | { kind: 'blockquote'; children: BlockNode[] }
  | {
      kind: 'table';
      align: ('left' | 'center' | 'right' | null)[];
      header: InlineNode[][];
      rows: InlineNode[][][];
    }
  | { kind: 'hr' };

/**
 * Top-level block with its position as the key for a keyed `{#each}`. Settled
 * blocks additionally keep referential identity (`===`) across `append()` calls.
 */
export type MarkdownBlock = BlockNode & { key: number };

/** A heading as `markdownHeadings` lists it. */
export interface MarkdownHeading {
  /** The heading's anchor, with the prefix. */
  id: string;
  /** The number of `#`, whatever rank it renders at. */
  level: 1 | 2 | 3 | 4 | 5 | 6;
  /** What a reader sees, without the markup. */
  text: string;
}

export interface MarkdownDocument {
  blocks: MarkdownBlock[];
  /** Link-reference definitions (`[label]: url "title"`), keys lowercased. */
  linkRefs: ReadonlyMap<string, { href: string; title?: string }>;
}

// ── URL policy (decision A4 — strict by default) ─────────────────────────────

export interface MarkdownUrlPolicy {
  /**
   * Allowed link protocols (with trailing colon). Relative URLs are always
   * allowed for links. @default ['http:', 'https:', 'mailto:', 'tel:']
   */
  allowedLinkProtocols?: string[];
  /**
   * Prefix allowlist for image sources, matched against the normalized
   * absolute URL. Empty (the default) blocks every external image; relative
   * sources are allowed. Prefer deep, specific prefixes — broad ones are
   * open-redirect bait. `data:` images are blocked unless a `data:` prefix
   * is listed explicitly.
   * @default []
   */
  allowedImagePrefixes?: string[];
  /** Observability hook — fires once per blocked URL occurrence. */
  onBlocked?: (kind: 'link' | 'image', url: string) => void;
}

// ── Parse options ────────────────────────────────────────────────────────────

export interface MarkdownParseOptions {
  urlPolicy?: MarkdownUrlPolicy;
  /**
   * Ids for which `[id]` / `【id】` markers become `citation` nodes. Markers
   * with unknown ids stay plain text (so `[1]` in prose is not mangled).
   */
  citationIds?: ReadonlySet<string>;
  /** Recognize bare `https://…` autolinks (GFM-style). @default false */
  autolink?: boolean;
}

// ── Engine API (implemented in blocks.ts / inline.ts / repair.ts) ────────────

export interface IncrementalMarkdownParser {
  /**
   * Append a chunk and get the current document. Settled blocks are the same
   * objects as in the previous call; the tail is freshly parsed from
   * `repairMarkdownTail(tail)`.
   */
  append(chunk: string): MarkdownDocument;
  /**
   * Append the last chunk, if there is one, and get the document for the text as it
   * stands, equal to `parseMarkdown(source)`: no marker is closed and no `[` dropped
   * that might have been a link on its way. A later `append` goes on as before.
   */
  end(chunk?: string): MarkdownDocument;
  /** Current document (same value the last `append` or `end` returned). */
  readonly document: MarkdownDocument;
  /** Full text received so far. */
  readonly source: string;
  reset(): void;
}
