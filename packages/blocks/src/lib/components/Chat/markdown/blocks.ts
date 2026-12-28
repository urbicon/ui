import { closesFence, openFence } from './fence';
import { type InlineContext, MAX_DEPTH, parseInlines } from './inline';
import { repairMarkdownTail } from './repair';
import type {
  BlockNode,
  IncrementalMarkdownParser,
  InlineNode,
  ListItem,
  MarkdownBlock,
  MarkdownDocument,
  MarkdownParseOptions
} from './types';

/**
 * Block-level engine: a line-based scanner (phase A) producing raw block
 * spans + link-reference definitions, an inline materializer (phase B), the
 * one-shot `parseMarkdown`, and the incremental parser with a settled-block
 * cache.
 *
 * Streaming correctness model (the P0 invariant):
 * - Only the region up to the start of the second-to-last raw block is ever
 *   settled. A block can only be extended by lines immediately following it,
 *   so once a *complete* further block plus the start of another exists, it
 *   can no longer change — the two-block buffer covers loose lists, lazy
 *   continuation and table assembly.
 * - `repairMarkdownTail` runs on the *last block only*, and only until `end()`.
 *   Repairing earlier text could close markers that the one-shot parse would
 *   render literally, which would break `stream(chunks) === parse(fullText)`.
 * - Whether a container still nests is decided from its raw lines and its depth
 *   alone, so both parsers stop at the same level ({@link MAX_DEPTH}).
 * - Late link-reference definitions (`[ref]: url` streaming in after use —
 *   the Astryx lesson): settled blocks record the labels they failed to
 *   resolve; when a matching definition arrives, the parser re-parses from
 *   scratch, reconciling block keys by position so keyed `{#each}` patches
 *   instead of remounting.
 */

// ── Line splitting ───────────────────────────────────────────────────────────

interface Line {
  text: string;
  /** Offset of the line start in the scanned text. */
  start: number;
}

function splitLines(text: string): Line[] {
  const lines: Line[] = [];
  let start = 0;
  for (let i = 0; i <= text.length; i += 1) {
    if (i === text.length || text[i] === '\n') {
      lines.push({ text: text.slice(start, i), start });
      start = i + 1;
    }
  }
  return lines;
}

// ── Phase A: raw block scan ──────────────────────────────────────────────────

/** `end` is the offset behind the last line that is not blank. */
type RawBlock = { end: number } & RawContent;

type RawContent =
  | { type: 'paragraph'; start: number; lines: string[] }
  | { type: 'heading'; start: number; level: 1 | 2 | 3 | 4 | 5 | 6; text: string }
  | { type: 'fence'; start: number; lang?: string; meta?: string; code: string[]; open: boolean }
  | { type: 'list'; start: number; ordered: boolean; startNumber?: number; lines: string[] }
  /** `lines` keep their `>`: below {@link MAX_DEPTH} they are shown as they stand. */
  | { type: 'quote'; start: number; lines: string[] }
  | { type: 'table'; start: number; header: string; delimiter: string; rows: string[] }
  | { type: 'hr'; start: number };

interface ScanResult {
  blocks: RawBlock[];
  refs: Map<string, { href: string; title?: string }>;
  /**
   * Label of a reference definition sitting on the final, not-yet-terminated
   * line — its URL may still be streaming in. Such a definition is used for
   * display (one-shot parity if the stream really ends here) but never for
   * settling, and it does not count as "arrived" for invalidation purposes.
   */
  unstableRefLabel?: string;
}

const HEADING = /^ {0,3}(#{1,6})\s+/;
const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>\s?/;
const LIST_MARKER = /^(\s*)([-*+]|\d{1,9}[.)])(\s+|$)/;
const REF_DEF = /^ {0,3}\[([^\]]+)\]:\s*(\S+)(?:\s+["'(](.*)["')])?\s*$/;

function isBlank(line: string): boolean {
  return line.trim().length === 0;
}

/**
 * The text of a heading, `rest` being the line behind the opening `#`s and their
 * whitespace: a closing run of `#` is dropped, but only behind whitespace.
 *
 * A loop, because in a pattern the text, the whitespace and the closing run
 * would compete for the same characters.
 */
function headingText(rest: string): string {
  const line = rest.trimEnd();
  let closing = line.length;
  while (line[closing - 1] === '#') closing -= 1;
  const text = line.slice(0, closing).trimEnd();
  return closing < line.length && text.length < closing ? text : rest;
}

function isTableDelimiter(line: string): boolean {
  const cells = splitTableRow(line);
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
}

export function scanBlocks(text: string): ScanResult {
  const lines = splitLines(text);
  const blocks: RawBlock[] = [];
  const refs = new Map<string, { href: string; title?: string }>();
  let unstableRefLabel: string | undefined;

  let i = 0;
  /** Add a block that reaches up to line `next`, and go on there. */
  const add = (block: RawContent, next: number) => {
    let last = next - 1;
    while (last > i && isBlank(lines[last].text)) last -= 1;
    blocks.push({ ...block, end: lines[last].start + lines[last].text.length });
    i = next;
  };

  while (i < lines.length) {
    const line = lines[i];
    if (isBlank(line.text)) {
      i += 1;
      continue;
    }

    const fence = openFence(line.text);
    if (fence) {
      const code: string[] = [];
      let open = true;
      let j = i + 1;
      for (; j < lines.length; j += 1) {
        if (closesFence(lines[j].text, fence)) {
          open = false;
          j += 1;
          break;
        }
        code.push(lines[j].text);
      }
      const { lang, meta } = fence;
      add({ type: 'fence', start: line.start, lang, meta, code, open }, j);
      continue;
    }

    const heading = HEADING.exec(line.text);
    if (heading) {
      add(
        {
          type: 'heading',
          start: line.start,
          level: heading[1].length as 1 | 2 | 3 | 4 | 5 | 6,
          text: headingText(line.text.slice(heading[0].length))
        },
        i + 1
      );
      continue;
    }

    // Before the list: `* * *` is both (CommonMark § 4.1).
    if (HR.test(line.text)) {
      add({ type: 'hr', start: line.start }, i + 1);
      continue;
    }

    if (QUOTE.test(line.text)) {
      const quoteLines: string[] = [];
      let j = i;
      while (j < lines.length && QUOTE.test(lines[j].text)) {
        quoteLines.push(lines[j].text);
        j += 1;
      }
      add({ type: 'quote', start: line.start, lines: quoteLines }, j);
      continue;
    }

    const listMatch = LIST_MARKER.exec(line.text);
    if (listMatch) {
      const baseIndent = listMatch[1].length;
      const ordered = /\d/.test(listMatch[2]);
      const startNumber = ordered ? Number.parseInt(listMatch[2], 10) : undefined;
      const listLines: string[] = [];
      let j = i;
      let pendingBlanks = 0;
      while (j < lines.length) {
        const current = lines[j].text;
        if (isBlank(current)) {
          pendingBlanks += 1;
          j += 1;
          continue;
        }
        const marker = LIST_MARKER.exec(current);
        const indent = /^\s*/.exec(current)?.[0].length ?? 0;
        if (indent < baseIndent + 2 && HR.test(current)) break;
        const isSameKindMarker =
          marker && marker[1].length <= baseIndent + 1 && /\d/.test(marker[2]) === ordered;
        const isContinuation = indent >= baseIndent + 2;
        const isLazy = pendingBlanks === 0 && listLines.length > 0 && !marker;
        if (isSameKindMarker || isContinuation || (isLazy && indent > 0) || (isLazy && !marker)) {
          for (; pendingBlanks > 0; pendingBlanks -= 1) listLines.push('');
          listLines.push(current);
          j += 1;
          continue;
        }
        break;
      }
      add({ type: 'list', start: line.start, ordered, startNumber, lines: listLines }, j);
      continue;
    }

    const refDef = REF_DEF.exec(line.text);
    if (refDef) {
      const label = refDef[1].trim().toLowerCase();
      // First definition wins (CommonMark) — critical for stream/one-shot parity.
      if (!refs.has(label)) {
        refs.set(label, { href: refDef[2], title: refDef[3] });
        // `splitLines` emits a trailing empty line when the text ends in \n,
        // so index === length-1 means this line is still unterminated.
        if (i === lines.length - 1) unstableRefLabel = label;
      }
      i += 1;
      continue;
    }

    if (line.text.includes('|') && i + 1 < lines.length && isTableDelimiter(lines[i + 1].text)) {
      const rows: string[] = [];
      let j = i + 2;
      while (j < lines.length && !isBlank(lines[j].text) && lines[j].text.includes('|')) {
        rows.push(lines[j].text);
        j += 1;
      }
      const delimiter = lines[i + 1].text;
      add({ type: 'table', start: line.start, header: line.text, delimiter, rows }, j);
      continue;
    }

    // Paragraph: consecutive non-blank lines that start no other block type.
    const paragraphLines: string[] = [line.text];
    let j = i + 1;
    while (j < lines.length) {
      const current = lines[j].text;
      if (
        isBlank(current) ||
        openFence(current) ||
        HEADING.test(current) ||
        HR.test(current) ||
        QUOTE.test(current) ||
        LIST_MARKER.exec(current) ||
        (current.includes('|') && j + 1 < lines.length && isTableDelimiter(lines[j + 1].text))
      ) {
        break;
      }
      paragraphLines.push(current);
      j += 1;
    }
    add({ type: 'paragraph', start: line.start, lines: paragraphLines }, j);
  }

  return { blocks, refs, unstableRefLabel };
}

// ── Phase B: materialization ─────────────────────────────────────────────────

interface MaterializeContext extends InlineContext {
  onUnresolvedRef?: (label: string) => void;
  /**
   * The list item or table row that this source gave the last time, else `make()`.
   * An open list is parsed again with every chunk, and the renderer skips what is
   * the same object.
   */
  reuse?: Reuse;
}

type Reuse = <T>(source: string, make: () => T) => T;

function parseContext(
  linkRefs: MaterializeContext['linkRefs'],
  options: MarkdownParseOptions,
  hooks: Pick<MaterializeContext, 'onUnresolvedRef' | 'reuse'> = {}
): MaterializeContext {
  let longestCitationId = 0;
  for (const id of options.citationIds ?? []) {
    longestCitationId = Math.max(longestCitationId, id.length);
  }
  return { linkRefs, options, longestCitationId, ...hooks };
}

/** `depth` is the number of containers around the block. */
function materialize(raw: RawBlock, ctx: MaterializeContext, depth: number): BlockNode {
  switch (raw.type) {
    case 'paragraph':
      return { kind: 'paragraph', children: parseInlines(raw.lines.join('\n'), ctx, depth) };
    case 'heading':
      return { kind: 'heading', level: raw.level, children: parseInlines(raw.text, ctx, depth) };
    case 'fence':
      return {
        kind: 'code-block',
        lang: raw.lang,
        meta: raw.meta,
        code: raw.code.join('\n'),
        ...(raw.open ? { open: true } : {})
      };
    case 'hr':
      return { kind: 'hr' };
    case 'quote': {
      if (depth >= MAX_DEPTH) return sourceText(raw.lines);
      const inner = scanBlocks(raw.lines.map((line) => line.replace(QUOTE, '')).join('\n'));
      return {
        kind: 'blockquote',
        children: inner.blocks.map((b) => materialize(b, ctx, depth + 1))
      };
    }
    case 'table':
      return materializeTable(raw, ctx, depth);
    case 'list':
      if (depth >= MAX_DEPTH) return sourceText(raw.lines);
      return materializeList(raw, ctx, depth);
  }
}

/** A block shown as written, line by line. */
function sourceText(lines: string[]): BlockNode {
  const children = lines.flatMap((text, index): InlineNode[] => [
    ...(index > 0 ? [{ kind: 'break' } as const] : []),
    ...(text ? [{ kind: 'text', text } as const] : [])
  ]);
  return { kind: 'paragraph', children };
}

// GFM: a marker is a task only when text follows it on the same line; `\s+`
// would match the line end and turn `- [ ] ` into an unnamed task.
const TASK_MARKER = /^\[([ xX])\][ \t]+(?=\S)/;

function materializeList(
  raw: Extract<RawBlock, { type: 'list' }>,
  ctx: MaterializeContext,
  depth: number
): BlockNode {
  const items: ListItem[] = [];
  let currentContent: string[] | null = null;
  let currentChecked: boolean | undefined;
  let contentIndent = 2;

  const flush = () => {
    if (currentContent === null) return;
    const source = currentContent.join('\n');
    const checked = currentChecked;
    const make = (): ListItem => ({
      children: scanBlocks(source).blocks.map((b) => materialize(b, ctx, depth + 1)),
      ...(checked !== undefined ? { checked } : {})
    });
    items.push(ctx.reuse ? ctx.reuse(`item ${depth} ${checked} ${source}`, make) : make());
  };

  for (const line of raw.lines) {
    const marker = LIST_MARKER.exec(line);
    const indent = /^\s*/.exec(line)?.[0].length ?? 0;
    if (
      marker &&
      indent <= (items.length === 0 && currentContent === null ? indent : contentIndent - 1)
    ) {
      flush();
      contentIndent = marker[1].length + marker[2].length + (marker[3]?.length || 1);
      let rest = line.slice(marker[0].length);
      const task = TASK_MARKER.exec(rest);
      currentChecked = undefined;
      if (task) {
        currentChecked = task[1] !== ' ';
        rest = rest.slice(task[0].length);
      }
      currentContent = [rest];
    } else if (currentContent) {
      currentContent.push(line.slice(Math.min(indent, contentIndent)));
    }
  }
  flush();

  return {
    kind: 'list',
    ordered: raw.ordered,
    ...(raw.ordered && raw.startNumber !== undefined && raw.startNumber !== 1
      ? { start: raw.startNumber }
      : {}),
    items
  };
}

function splitTableRow(row: string): string[] {
  const cells: string[] = [];
  let current = '';
  for (let i = 0; i < row.length; i += 1) {
    const ch = row[i];
    if (ch === '\\' && row[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (ch === '|') {
      cells.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current);
  // Leading/trailing pipes produce empty edge cells — drop them.
  if (cells.length > 0 && cells[0].trim() === '') cells.shift();
  if (cells.length > 0 && cells[cells.length - 1].trim() === '') cells.pop();
  return cells.map((c) => c.trim());
}

function materializeTable(
  raw: Extract<RawBlock, { type: 'table' }>,
  ctx: MaterializeContext,
  depth: number
): BlockNode {
  const reuse: Reuse = ctx.reuse ?? ((_, make) => make());
  const align = reuse(`align ${raw.delimiter}`, () =>
    splitTableRow(raw.delimiter).map((cell) => {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      if (left && right) return 'center' as const;
      if (right) return 'right' as const;
      if (left) return 'left' as const;
      return null;
    })
  );
  const cells = (row: string) =>
    reuse(`row ${depth} ${row}`, () =>
      splitTableRow(row).map((cell) => parseInlines(cell, ctx, depth))
    );
  const header = cells(raw.header);
  const rows = raw.rows.map(cells);
  return { kind: 'table', align, header, rows };
}

// ── Normalization (streaming-safe CRLF handling) ─────────────────────────────

function normalizeChunk(
  chunk: string,
  prevEndedWithCR: boolean
): { text: string; endsWithCR: boolean } {
  let text = chunk;
  if (prevEndedWithCR && text.startsWith('\n')) text = text.slice(1);
  const endsWithCR = text.endsWith('\r');
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return { text, endsWithCR };
}

// ── One-shot parse ───────────────────────────────────────────────────────────

export function parseMarkdown(text: string, options: MarkdownParseOptions = {}): MarkdownDocument {
  const normalized = normalizeChunk(text, false).text;
  const { blocks: rawBlocks, refs } = scanBlocks(normalized);
  const ctx = parseContext(refs, options);
  const blocks: MarkdownBlock[] = rawBlocks.map(
    (raw, index) => Object.assign(materialize(raw, ctx, 0), { key: index }) as MarkdownBlock
  );
  return { blocks, linkRefs: refs };
}

// ── Incremental parser ───────────────────────────────────────────────────────

/** Blocks kept unsettled at the end of the stream (see module docstring). */
const TAIL_BUFFER = 2;

export function createIncrementalParser(
  options: MarkdownParseOptions = {}
): IncrementalMarkdownParser {
  let raw = '';
  let norm = '';
  let endsWithCR = false;
  let settledUpTo = 0;
  let settled: MarkdownBlock[] = [];
  let settledRefs = new Map<string, { href: string; title?: string }>();
  let unresolvedLabels = new Set<string>();
  let nextKey = 0;
  let doc: MarkdownDocument = { blocks: [], linkRefs: settledRefs };
  /** Set by `end()`: `doc` is the source as it stands, with nothing completed. */
  let ended = false;
  /** What {@link MaterializeContext.reuse} gave out for `doc`, and the definitions it was made with. */
  let made = new Map<string, unknown>();
  let madeWith = '';

  function mergeRefs(
    tailRefs: Map<string, { href: string; title?: string }>
  ): Map<string, { href: string; title?: string }> {
    const merged = new Map(settledRefs);
    for (const [label, def] of tailRefs) {
      if (!merged.has(label)) merged.set(label, def);
    }
    return merged;
  }

  function compute(): void {
    const tail = norm.slice(settledUpTo);
    const scan = scanBlocks(tail);
    const merged = mergeRefs(scan.refs);

    // Late reference definition that a settled block failed to resolve →
    // re-parse everything, reconciling keys so the UI patches in place. An
    // unstable definition (final unterminated line) does not count as
    // arrived yet — invalidating on it would freeze a half-streamed URL.
    let invalidated = false;
    for (const label of unresolvedLabels) {
      if (scan.refs.has(label) && label !== scan.unstableRefLabel && !settledRefs.has(label)) {
        invalidated = true;
        break;
      }
    }
    if (invalidated) {
      const previous = doc.blocks;
      settledUpTo = 0;
      settled = [];
      settledRefs = new Map();
      unresolvedLabels = new Set();
      nextKey = 0;
      computeFresh(previous);
      return;
    }

    computeTail(tail, scan, merged);
  }

  function computeFresh(previousBlocks: MarkdownBlock[]): void {
    const tail = norm;
    const scan = scanBlocks(tail);
    computeTail(tail, scan, mergeRefs(scan.refs));
    // Key reconciliation by position: same-kind blocks keep their old key.
    let maxKey = -1;
    doc.blocks.forEach((block, index) => {
      const old = previousBlocks[index];
      if (old && old.kind === block.kind) block.key = old.key;
      maxKey = Math.max(maxKey, block.key);
    });
    nextKey = Math.max(nextKey, maxKey + 1);
  }

  function computeTail(
    tail: string,
    scan: ScanResult,
    merged: Map<string, { href: string; title?: string }>
  ): void {
    const rawBlocks = scan.blocks;

    // Settle everything before the second-to-last block. Never settle while
    // the raw text ends in a bare CR (its normalization could still change), nor
    // when `end()` shows a last line as a definition that may still grow.
    const mayGrow = endsWithCR || (ended && scan.unstableRefLabel !== undefined);
    if (rawBlocks.length > TAIL_BUFFER && !mayGrow) {
      const settleCount = rawBlocks.length - TAIL_BUFFER;
      const boundary = rawBlocks[settleCount].start;
      // Settling must never bake in a half-streamed definition — resolve
      // against stable refs only; the unresolved hook plus the invalidation
      // path above pick the block up once the definition completes.
      const stableRefs = scan.unstableRefLabel === undefined ? merged : new Map(merged);
      if (scan.unstableRefLabel !== undefined && !settledRefs.has(scan.unstableRefLabel)) {
        stableRefs.delete(scan.unstableRefLabel);
      }
      const settleCtx = parseContext(stableRefs, options, {
        onUnresolvedRef: (label) => unresolvedLabels.add(label)
      });
      for (let k = 0; k < settleCount; k += 1) {
        // A settling block must keep the key it was *displayed* under, or the
        // keyed {#each} remounts it. In the steady state nextKey coincides
        // with the shown key by construction, but after a computeFresh
        // reconciliation the shown keys lag behind nextKey — so always prefer
        // the previous document's key at this position (same kind).
        const prevShown = doc.blocks[settled.length + k];
        const block = materialize(rawBlocks[k], settleCtx, 0) as MarkdownBlock;
        block.key = prevShown && prevShown.kind === block.kind ? prevShown.key : nextKey;
        nextKey = Math.max(nextKey, block.key + 1);
        settled.push(block);
      }
      // Reference definitions inside the settled region become permanent.
      const settledRegion = scanBlocks(tail.slice(0, boundary));
      for (const [label, def] of settledRegion.refs) {
        if (!settledRefs.has(label)) settledRefs.set(label, def);
      }
      settledUpTo += boundary;
      computeTail(norm.slice(settledUpTo), scanBlocks(norm.slice(settledUpTo)), merged);
      return;
    }

    // Display path: repair only the last block's slice, then parse the buffer.
    const last = rawBlocks.at(-1);
    if (ended || !last) {
      const late = [...unresolvedLabels].some((label) => scan.refs.has(label));
      if (late) show([], scanBlocks(norm));
      else show(settled, scan);
      return;
    }
    // Up to its end only: behind it stand blank lines and definitions, and a marker
    // added there would close nothing or change a URL.
    const repaired = repairMarkdownTail(tail.slice(last.start, last.end));
    show(settled, scanBlocks(tail.slice(0, last.start) + repaired + tail.slice(last.end)));
  }

  /** Make `doc` out of the blocks in `kept` and the scan of what follows them. */
  function show(kept: MarkdownBlock[], scan: ScanResult): void {
    const refs = mergeRefs(scan.refs);
    const definitions = `${settledRefs.size} ${JSON.stringify([...scan.refs])}`;
    const before = definitions === madeWith ? made : undefined;
    const now = new Map<string, unknown>();
    const reuse: Reuse = <T>(source: string, make: () => T): T => {
      const known = now.get(source) ?? before?.get(source);
      const value = known === undefined ? make() : (known as T);
      now.set(source, value);
      return value;
    };
    const ctx = parseContext(refs, options, { reuse });
    // Tail keys mirror the settle path: reuse the key each position was last
    // displayed under (kept stable across computeFresh reconciliation); fresh
    // positions draw collision-free keys above nextKey without persisting the
    // counter — the same position deterministically redraws the same key.
    const usedKeys = new Set(kept.map((block) => block.key));
    let alloc = nextKey;
    const takeFresh = (): number => {
      while (usedKeys.has(alloc)) alloc += 1;
      const key = alloc;
      alloc += 1;
      return key;
    };
    const tailBlocks = scan.blocks.map((rawBlock, index) => {
      const block = materialize(rawBlock, ctx, 0) as MarkdownBlock;
      const prevShown = doc.blocks[kept.length + index];
      block.key =
        prevShown && prevShown.kind === block.kind && !usedKeys.has(prevShown.key)
          ? prevShown.key
          : takeFresh();
      usedKeys.add(block.key);
      return block;
    });
    made = now;
    madeWith = definitions;
    doc = { blocks: [...kept, ...tailBlocks], linkRefs: refs };
  }

  function take(chunk: string): MarkdownDocument {
    raw += chunk;
    const normalized = normalizeChunk(chunk, endsWithCR);
    norm += normalized.text;
    endsWithCR = normalized.endsWithCR;
    compute();
    return doc;
  }

  return {
    append(chunk: string): MarkdownDocument {
      ended = false;
      return take(chunk);
    },
    end(chunk = ''): MarkdownDocument {
      if (ended && chunk === '') return doc;
      ended = true;
      return take(chunk);
    },
    get document(): MarkdownDocument {
      return doc;
    },
    get source(): string {
      return raw;
    },
    reset(): void {
      raw = '';
      norm = '';
      endsWithCR = false;
      settledUpTo = 0;
      settled = [];
      settledRefs = new Map();
      unresolvedLabels = new Set();
      nextKey = 0;
      ended = false;
      made = new Map();
      madeWith = '';
      doc = { blocks: [], linkRefs: settledRefs };
    }
  };
}
