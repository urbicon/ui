/**
 * The wire between view and host, checked the way a host checks it: with the
 * Zod schemas of `@modelcontextprotocol/ext-apps` and the MCP SDK's core.
 *
 * **The spec text is not the oracle here.** The spec (2026-01-26 and draft)
 * shows `ui/message` with an object as `content`, the SDK's types
 * (`spec.types.ts`) an array of content blocks, and Claude rejects the object
 * with "Invalid params for ui/message: content: Invalid input: expected array,
 * received object" — the sentence `McpUiMessageRequestSchema` of 1.7.5
 * produces, and 2.0.4 produces it unchanged; `wire.test.ts` pins it. The peer
 * is pinned exactly for that reason.
 */

import * as sdk from '@modelcontextprotocol/core';
import * as apps from '@modelcontextprotocol/ext-apps/app-bridge';
import { INVALID_PARAMS, INVALID_REQUEST, METHOD_NOT_FOUND } from '../jsonrpc.ts';

type Issue = { path: PropertyKey[]; message: string };
type Schema = {
  safeParse(value: unknown): { success: true } | { success: false; error: { issues: Issue[] } };
};

/** The method name of a schema, when it is a request or notification with a fixed name. */
function methodOf(schema: unknown): string | undefined {
  const method = (schema as { shape?: { method?: { value?: unknown } } })?.shape?.method?.value;
  return typeof method === 'string' ? method : undefined;
}

/**
 * Requests, notifications and results by method — derived from the exports,
 * not copied: `XRequestSchema` carries its method, its result is called
 * `XResultSchema`. ext-apps first; the two share no name.
 */
function tables() {
  const requests = new Map<string, Schema>();
  const notifications = new Map<string, Schema>();
  const results = new Map<string, Schema>();
  for (const mod of [apps, sdk] as Record<string, unknown>[]) {
    for (const [name, schema] of Object.entries(mod)) {
      const method = methodOf(schema);
      if (!method) continue;
      if (name.endsWith('RequestSchema') && !requests.has(method)) {
        requests.set(method, schema as Schema);
        const result = mod[name.replace(/RequestSchema$/, 'ResultSchema')];
        if (result) results.set(method, result as Schema);
      } else if (name.endsWith('NotificationSchema') && !notifications.has(method)) {
        notifications.set(method, schema as Schema);
      }
    }
  }
  // These two answer `{}` in the SDK and have no result schema of their own
  // (`App.updateModelContext`, `Protocol.ping`: `EmptyResultSchema`).
  for (const method of ['ping', 'ui/update-model-context']) {
    if (!results.has(method)) results.set(method, sdk.EmptyResultSchema as Schema);
  }
  return { requests, notifications, results };
}

const { requests, notifications, results } = tables();

function issues(schema: Schema, value: unknown, prefix: string[]): string | null {
  const parsed = schema.safeParse(value);
  if (parsed.success) return null;
  return parsed.error.issues
    .map((issue) => {
      const path = issue.path.map(String);
      const rel = prefix.every((p, i) => path[i] === p) ? path.slice(prefix.length) : path;
      return rel.length > 0 ? `${rel.join('.')}: ${issue.message}` : issue.message;
    })
    .join('; ');
}

/**
 * What a host would object to, as a JSON-RPC error object — a test host can
 * answer a request with it as it is. **The code carries the classification**,
 * so no caller has to read it out of the sentence:
 *
 * - `-32601` — no schema knows the method (of a request, a notification, or
 *   the request an answer answers);
 * - `-32602` — the method's schema rejects the payload: the params, or the
 *   result of an answer. JSON-RPC has no code for a bad result; what a host
 *   tells apart is "unknown method" from "known method, wrong content";
 * - `-32600` — not a valid message at all: no object, a broken envelope, or
 *   an answer whose request `answers` does not name.
 */
export interface WireProblem {
  code: -32600 | -32601 | -32602;
  message: string;
}

/**
 * What a host would object to in this message — `null` when it passes. For an
 * answer, `answers` names the method of the request it answers (the answer
 * itself carries none).
 */
export function wireProblem(message: unknown, answers?: string): WireProblem | null {
  if (typeof message !== 'object' || message === null) {
    return { code: INVALID_REQUEST, message: 'not a JSON-RPC message' };
  }
  const m = message as { method?: unknown; id?: unknown; error?: unknown; result?: unknown };
  if (typeof m.method === 'string') {
    const isRequest = m.id !== undefined;
    const envelope = isRequest ? sdk.JSONRPCRequestSchema : sdk.JSONRPCNotificationSchema;
    const wrapped = issues(envelope as Schema, message, []);
    if (wrapped) return { code: INVALID_REQUEST, message: `${m.method}: ${wrapped}` };
    const schema = (isRequest ? requests : notifications).get(m.method);
    if (!schema) {
      return {
        code: METHOD_NOT_FOUND,
        message: `no schema knows the ${isRequest ? 'request' : 'notification'} ${m.method}`
      };
    }
    const problem = issues(schema, message, ['params']);
    return problem
      ? { code: INVALID_PARAMS, message: `Invalid params for ${m.method}: ${problem}` }
      : null;
  }
  if ('error' in m) {
    const problem = issues(sdk.JSONRPCErrorResponseSchema as Schema, message, []);
    return problem ? { code: INVALID_REQUEST, message: `Error response: ${problem}` } : null;
  }
  const envelope = issues(sdk.JSONRPCResultResponseSchema as Schema, message, []);
  if (envelope) return { code: INVALID_REQUEST, message: `Response: ${envelope}` };
  if (!answers) return { code: INVALID_REQUEST, message: 'response without a request' };
  const schema = results.get(answers);
  if (!schema) {
    return { code: METHOD_NOT_FOUND, message: `no schema knows the result of ${answers}` };
  }
  const problem = issues(schema, m.result, []);
  return problem
    ? { code: INVALID_PARAMS, message: `Invalid result for ${answers}: ${problem}` }
    : null;
}
