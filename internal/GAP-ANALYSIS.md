# Sidechain Gap Analysis

**Date:** 2026-03-01
**Version:** 0.1.0
**Primary consumer:** Conduct plugin (document-driven development workflow)

## Summary

Sidechain's core infrastructure is complete: schemas, metadata validation, dynamic sections, item operations, session tokens, CLI, and MCP server. 2 of 7 content types are implemented. The 5 missing content types block conduct from adopting sidechain for initiative document storage.

| Category                                | Status               |
| --------------------------------------- | -------------------- |
| Schema system                           | Complete             |
| Metadata validation                     | Complete             |
| Dynamic sections                        | Complete             |
| Session tokens (optimistic concurrency) | Complete             |
| Store API (30 methods)                  | Complete             |
| CLI (23 commands)                       | Complete             |
| MCP server (22 tools)                   | Complete             |
| Content types                           | 2/7 implemented      |
| Content type registry                   | Stub (returns empty) |
| Type-dispatched serialization           | Not implemented      |
| Type-dispatched item validation         | Not implemented      |

---

## Content Type Gaps

### What Exists

| Type             | Type Def | Implementation | Serialize | Deserialize | Item Ops    | Tests |
| ---------------- | -------- | -------------- | --------- | ----------- | ----------- | ----- |
| `text`           | Yes      | Yes            | Yes       | Yes         | N/A         | Yes   |
| `task-list`      | Yes      | Yes            | Yes       | Yes         | 4 functions | Yes   |
| `collection`     | Yes      | No             | No        | No          | No          | No    |
| `checklist`      | Yes      | No             | No        | No          | No          | No    |
| `table`          | Yes      | No             | No        | No          | No          | No    |
| `reference-list` | Yes      | No             | No        | No          | No          | No    |
| `key-value`      | Yes      | No             | No        | No          | No          | No    |

All 7 types have interfaces in `src/types/content-type.ts`. Only `text` and `task-list` have implementations in `src/content-types/`.

### Type Definitions (all exist)

| Type             | Interface        | Fields                                         |
| ---------------- | ---------------- | ---------------------------------------------- |
| `text`           | `string`         | Direct string content                          |
| `task-list`      | `TaskItem`       | id, title, status, tags?, refs?, body?, notes? |
| `collection`     | `CollectionItem` | id, title, body?                               |
| `checklist`      | `ChecklistItem`  | id, label, checked                             |
| `table`          | `TableContent`   | columns: ColumnDef[], rows: Row[]              |
| `reference-list` | `Ref`            | id?, target, relation?, label?                 |
| `key-value`      | `KVPair`         | key, value, type?                              |

### What Each Missing Type Needs

Each content type requires 3 components matching the `ContentType` interface:

```typescript
interface ContentType {
  id: ContentTypeId;
  description: string;
  validate(content: unknown): boolean;
  serialize(content: unknown): string;
  deserialize(text: string): unknown;
}
```

Plus item operation functions (add, update, remove) for types that support structured items.

**`collection`** — Addressable items with id, title, and markdown body.

- Serialize: `### {id}: {title}\n\n{body}` per item
- Deserialize: Parse `### ` headers back to CollectionItem[]
- Item ops: addCollectionItem, updateCollectionItem, removeCollectionItem
- Validate: each item has id (string) and title (string)

**`checklist`** — Boolean checkbox items with labels.

- Serialize: `- [x] **{id}**: {label}` or `- [ ] **{id}**: {label}`
- Deserialize: Parse checkbox markdown to ChecklistItem[]
- Item ops: addChecklistItem, updateChecklistItem (toggle checked), removeChecklistItem
- Validate: each item has id (string), label (string), checked (boolean)

**`table`** — Typed columns with rows.

- Serialize: Markdown table with `| col1 | col2 |` header + separator + rows
- Deserialize: Parse markdown table to TableContent (columns + rows)
- Item ops: addRow, updateRow, removeRow
- Validate: column defs match row keys, values match column types

**`reference-list`** — Typed links to other nodes or locations.

- Serialize: `- [{relation}] {target}: {label}` or similar notation
- Deserialize: Parse reference lines to Ref[]
- Item ops: addRef, updateRef, removeRef
- Validate: each ref has target (string required)

**`key-value`** — Named key-value pairs.

- Serialize: `{key}: {value}` lines or YAML-style
- Deserialize: Parse key-value lines to KVPair[]
- Item ops: addKVPair, updateKVPair, removeKVPair
- Validate: each pair has key (string) and value (string)

---

## Dispatch Gaps

### Store Layer — No Type-Specific Serialization

`store.writeSection()` accepts any content and stores it as-is:

```typescript
// Current behavior (store.ts)
const serializedContent = typeof content === "string" ? content : JSON.stringify(content);
```

No content-type-specific serialize/deserialize call. Unimplemented types get stored as raw JSON strings instead of their intended markdown format.

**Fix:** Dispatch through `ContentType.serialize()` on write and `ContentType.deserialize()` on read.

### Item Layer — No Type-Specific Validation

`item.add()` operates on raw arrays without validating item shape against the content type:

```typescript
// Current behavior (items.ts)
const newContent = [...contentArray, { ...data, id: itemId }];
```

Only `text` is explicitly rejected. All other types (implemented or not) accept any object shape.

**Fix:** Dispatch through type-specific item operation functions (like `addTaskItem` for task-list). Validate item fields match the type's interface.

### Content Type Registry — Returns Empty

`listContentTypes()` returns an empty array. No runtime registry maps type IDs to their implementations.

```typescript
// Current behavior (store.ts)
async listContentTypes(): Promise<ContentTypeEntry[]> {
  return Promise.resolve([]);
}
```

**Fix:** Build a registry mapping ContentTypeId → ContentType implementation. Use it for serialize/deserialize dispatch and `listContentTypes()`.

---

## Conduct Adoption Impact

### Which Schemas Work Today

| Schema                            | Works   | Blocking Types                                                                                                                                 |
| --------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Implementation Plan (phases only) | Partial | `table` (coverage-report)                                                                                                                      |
| Implementation Plan (full)        | Partial | `table` (coverage-report, remediation uses task-list which works)                                                                              |
| Requirements                      | No      | `collection` (FR/NFR items)                                                                                                                    |
| Specification                     | No      | `collection` (interfaces, data-model), `checklist` (acceptance-criteria), `table` (error-contracts, impl-files), `reference-list` (references) |
| Feedback                          | No      | `collection` (backlog, policy-observations), `reference-list` (cross-initiative)                                                               |

### Adoption Path by Priority

| Phase | Content Type     | Unblocks                                                         |
| ----- | ---------------- | ---------------------------------------------------------------- |
| 1     | `collection`     | Requirements, partial Specification, partial Feedback            |
| 2     | `checklist`      | Specification acceptance-criteria (required section)             |
| 3     | `table`          | Specification error-contracts + impl-files, Plan coverage-report |
| 4     | `reference-list` | Specification references, Feedback cross-initiative              |

`key-value` is not needed by conduct.

### Minimum Viable Adoption

Implementing `collection` alone unblocks the requirements schema — the entry point of every conduct initiative. Requirements is the first document in the workflow and has the simplest schema (2 required sections: overview as text, functional-requirements as collection).

---

## Files Reference

| Path                               | Purpose                                       | Lines |
| ---------------------------------- | --------------------------------------------- | ----- |
| `src/types/content-type.ts`        | All 7 type interfaces + ContentType interface | 92    |
| `src/content-types/text.ts`        | Text implementation                           | 59    |
| `src/content-types/task-list.ts`   | Task-list implementation                      | 420   |
| `src/content-types/index.ts`       | Exports (text + task-list only)               | 9     |
| `src/core/items.ts`                | Item operations dispatch                      | 436   |
| `src/core/store.ts`                | Store with writeSection/section               | 1400+ |
| `src/core/helpers/section-type.ts` | Type resolution from schema                   | 64    |
| `src/types/schema.ts`              | Schema types (ContentTypeId enum)             | —     |
