# Migrating `@urbicon-ui/mcp-app`

Breaking changes to this package, newest first: what moved, what it costs you, and what to grep
for before you ship.

Entries are headed by the release that shipped the change — an 8.x minor until the launch is
announced, see
[VERSIONING.md § The pre-launch window](https://github.com/urbicon/ui/blob/main/docs/VERSIONING.md#the-pre-launch-window).

## 8.45.0

### `testing` checks against ext-apps 2 and the MCP SDK 2

`@urbicon-ui/mcp-app/testing` and `/testing/host` now take their schemas from
`@modelcontextprotocol/ext-apps` 2.0.4 and `@modelcontextprotocol/core` 2. ext-apps 2 is built on
the split SDK 2 (`core`, `client`, `server`) instead of `@modelcontextprotocol/sdk` 1.x. Swap the
test dependencies, but keep `@modelcontextprotocol/sdk` if your own code imports it:

```sh
bun remove @modelcontextprotocol/sdk
bun add -d @modelcontextprotocol/ext-apps@2.0.4 @modelcontextprotocol/core
```

No method of 1.7.5 is missing, and `server/discover`, `subscriptions/listen` and
`notifications/subscriptions/acknowledged` of MCP 2026-07-28 are now known as well. Where both
versions reject a message, the sentence is the same. Four shapes that 1.7.5 rejected now pass,
because the core schemas of 2026-07-28 allow them; a test that pins one of these rejections turns
red:

- `structuredContent` of any JSON value (an array, a string, `null`), in a `tools/call` result
  and in `ui/notifications/tool-result`;
- an `outputSchema` of any object shape, no `type: "object"` needed, in `tools/list` and in the
  `toolInfo` of the host context;
- a value of any JSON type under `inputSchema.properties` or `outputSchema.properties`, such as
  `{ "a": true }`, in the same places;
- `progressToken` and `io.modelcontextprotocol/related-task` of any type in an answer's
  `result._meta`. A request's or notification's `params._meta` still rejects them,
  `ui/notifications/tool-result` included.

Grep for: `@modelcontextprotocol/ext-apps": "1.7.5"` in your `package.json`.

## 8.42.0

### The dispatcher speaks MCP 2026-07-28, and only that

MCP 2026-07-28 drops the `initialize` handshake: every request names the revision and the
client's capabilities in `params._meta`, and the HTTP layer is part of the protocol, with a
status per rejection and headers checked against the body. `createDispatcher` now owns that
layer, so it takes the `Request` instead of the parsed body:

```ts
// before
let payload: unknown;
try {
  payload = await request.json();
} catch {
  return Response.json(parseErrorResponse(), { status: 400 });
}
const answer = await dispatcher.dispatch(payload, caller);
return answer === null ? new Response(null, { status: 202 }) : Response.json(answer);

// after
return dispatcher.handle(request, caller);
```

The route keeps the caller's credentials, before `handle`. Reading the body, a body too large
to read (adapter-node's 413 past `BODY_SIZE_LIMIT`; under adapter-bun, Bun sends its own empty
413 instead), the parse error and the `202` for a notification move into `handle`.

Gone from `@urbicon-ui/mcp-app/server`:

- `parseErrorResponse` and `bodyTooLargeResponse`: `handle` answers both cases itself.
- `MCP_PROTOCOL_VERSIONS` and the `protocolVersions` option: the one revision is
  `MCP_PROTOCOL_VERSION`.
- `MAX_BATCH`: 2026-07-28 has no batches; a batch is `400`.
- `RESOURCE_NOT_FOUND` (`-32002`): a URI with no view is `INVALID_PARAMS` (`-32602`) with
  `data: { uri }`, as the revision has it.

A `views` object of your own, written to `ViewCatalog['capabilities']`, now needs
`extensions: { 'io.modelcontextprotocol/ui': {} }` beside `resources` to compile.

On the wire, `initialize` and `ping` are gone and `server/discover` is new; every result carries
`resultType`, the server's identity in `_meta["io.modelcontextprotocol/serverInfo"]`, and the
cacheable ones `ttlMs` and `cacheScope` (the new `cache` option, `NO_CACHE` by default). The
status of each case is in the
[dispatcher's reference](https://ui.urbicon.de/ai/mcp-apps/reference#server-the-dispatcher).

**Who it locks out:** a client that speaks only 2025-11-25 or older. Its `initialize` is answered
`400` with `-32022`, which names `2026-07-28` as the supported revision. That includes the MCP
SDK's 2.x clients in their default mode, `legacy`; in mode `auto` they ask `server/discover`
first and use 2026-07-28. The voice mode of claude.ai, as of 25 November 2026, connects through
a client of its own that sends `initialize` with 2025-11-25
([anthropics/claude-ai-mcp#1356](https://github.com/anthropics/claude-ai-mcp/issues/1356)), so
it gets the same `-32022`. A chat in Claude Desktop speaks 2026-07-28 and works, and Claude Code
2.1.332 asks `server/discover` (measured on 26 November 2026); the issue shows typed chats on
claude.ai asking `server/discover` too.

**Your `call`'s error line.** 2026-07-28 counts input validation errors among tool execution
errors: arguments a tool's schema rejects come back as a result with `isError: true` and a
sentence the model can correct the call from, not as `-32602`. `-32602` stays for an unknown
tool, one hidden from the caller, and `arguments` that are present but no JSON object (`null`,
an array, a string, a number); absent `arguments` are valid and go to the tool's schema. A
`call` that answered a schema rejection with `INVALID_PARAMS` should move it.

**The test host** speaks 2026-07-28 to your server as well: `mcpRequest` and `mcpResult` add the
envelope and the headers, `serverInfo(endpoint)` reads `server/discover`, and the
`version-unknown` check expects `-32602` with the URI in `data`. `mcpRequest` used to throw on
every status but 2xx; now it returns a JSON-RPC error whatever its status, and throws only on
an answer that is no JSON-RPC.

A unit test or a script that called `dispatch` with a message builds the request with
`clientRequest(url, method, params)` from `@urbicon-ui/mcp-app/testing` and reads the answer
from the `Response`: `await (await dispatcher.handle(clientRequest(…), context)).json()`.

Grep for `.dispatch(`, `parseErrorResponse`, `bodyTooLargeResponse`, `RESOURCE_NOT_FOUND`,
`-32002`, `MCP_PROTOCOL_VERSIONS` and `protocolVersions`, and for scripts and tests that post
JSON-RPC to your endpoint by hand: a `curl` or an end-to-end test without the envelope now gets
`400`.
