# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- 5 new content types to `src/content-types/`: `collection`, `checklist`, `table`, `reference-list`, `key-value`; each implements `ContentType` interface with `serialize`, `deserialize`, `validate`, and type-specific item operation functions (`add`, `update`, `remove`)
- Content type registry at `src/content-types/registry.ts` with static Map providing O(1) lookup via `getContentType(id)` and `listContentTypes()` returning all 7 types sorted alphabetically; replaces hardcoded type conditionals
- Store dispatch integration: `writeSection`, `section`, `populate`, `listContentTypes` in `src/core/store.ts` delegate serialization/deserialization to registry instead of `JSON.stringify`/`JSON.parse`
- Items dispatch integration: `item.get`, `item.add`, `item.update` in `src/core/items.ts` deserialize/serialize via content type dispatch instead of hardcoded task-list logic
- Error wrapping for `TypeError` from type operations as `ValidationError` with message `"Content type '{typeId}': {original}"`; adds error codes EC-24 through EC-29
- Gap-analysis implementation covers all 100% of requirements; 1231 tests pass across 6 new test files

- Named group resolution with human-readable names instead of addresses; groups store metadata in `_meta.json` manifests (schema, name, client, creation timestamp)
- Client orchestration for name-to-address resolution, duplicate detection, and recovery via `rebuildMappings()` method
- Backend `GroupMeta` type and `readGroupMeta()` method with fallback to schema inference from slot files for backward compatibility
- Store interface extends `createGroup()` with optional `{ client, name }` parameters while maintaining backward compatibility
- Client provides `createGroup(schema, { name? })`, `get(nameOrAddress/path)`, `list()`, `deleteGroup(nameOrAddress)`, and `rebuildMappings()` methods
- Named groups implementation covers 46 requirements with 1003 passing tests across 30 test files
- Session wrapper for Store with automatic token caching and write validation
- Session caches tokens per (path, sectionId) on reads, injects on writes
- Explicit token parameter takes precedence over cached token
- Multiple Sessions on same Store operate independently

### Changed

- **TypeScript 7 toolchain:** Replaces ESLint and Prettier with oxlint and oxfmt; check and fix npm scripts renamed. ([#1](https://github.com/rcrsr/sidechain/pull/1))
- Make `client` field mandatory in `Store.createGroup()` via `CreateGroupOptions` interface with 3-tier runtime validation (opts presence, client field presence, non-empty string); Session layer injects `clientId` automatically, CLI adds `--client` flag with 'cli' default, MCP adds client field with 'mcp' default, breaking change for direct Store callers
- Extract duplicated patterns from `store.ts` (2,497 to 1,498 lines, -40%) and `mcp/index.ts` (1,054 to 293 lines, -72%)
- Create constants module with 6 shared constants and error formatter handling 11 error types
- Extract 3 store helpers: path resolution, section type resolution, token validation
- Integrate helpers into 16 StoreImpl methods and 2 error formatter chains
- Extract 435-line item operations module with 23 tests
- Replace 378-line MCP switch statement with TOOL_HANDLERS lookup table
- Extract 22 MCP tool definitions into TOOL_DEFINITIONS constant
- Create CLI argument validation helpers (requireArg, parseJsonFlag), eliminating 15 duplicate blocks
- Replace 3 barrel wildcard exports with 19 explicit named exports
- Create 6 shared test fixture files (476 lines), reducing test duplication from 20% to 6.9%

### Fixed

- Fix 4 skipped tests via group-to-mount cache and cross-platform permission detection
- Fix validateWriteToken to reject unrecognized token prefixes with StaleTokenError fallback
- Fix `item.remove` to dispatch through the content type registry instead of task-list-only logic
- Reject content that would inject structure (headings, item markers) on content type validation
- Table headers serialize as `id:type`; tables written with the legacy header format still read correctly
- Chain read tokens through session writes so consecutive writes no longer hit STALE_TOKEN
- Group addresses use SHA-256 (64 hex digits) instead of a 31-bit hash; legacy addresses still resolve, and `createGroup` regenerates the address on collision instead of returning another group
- Sanitize error messages: filesystem and parse errors no longer leak paths or stored content (ENOENT maps to NOT_FOUND, others to INTERNAL_ERROR); usage and validation errors keep their messages
- Declare the `token` parameter in MCP tool input schemas
- CLI accepts `--token` and JSON content flags for section writes
- Add `devEngines` (Node >= 22.12.0) for the development toolchain; runtime `engines` stays >= 18
- Build `dist/` in a vitest global setup so MCP integration tests never run a stale or missing build; raise test timeout to 15 s, harden the MCP test harness against non-JSON stdout

### Tests

- Add 182 tests (596 to 779 total, +31%), zero skipped tests
- Add 65 CLI tests across 27 commands

## [0.1.0] - 2026-02-05

### Added

- Core storage layer with groups, slots, and sections data model
- Filesystem backend with markdown serialization (YAML frontmatter + h2 sections)
- Declarative node/group schemas with field validation (types, enums, required fields)
- Dynamic sections with parameterized ID patterns (`phase-{n}`, `domain-{name}`)
- Salted content-hash concurrency tokens at node and section scope
- Library API via `Sidechain.open(config)`
- CLI with 27 commands (JSON output to stdout)
- MCP server with 22 tools over JSON-RPC 2.0 stdio
- 2 content types: text and task-list
- Client-side name resolution (`<group>/<slot>/<section>/<item>` addressing)
- 9 typed error classes with LLM-friendly messages
- 596 tests covering 103 requirements (100%)
