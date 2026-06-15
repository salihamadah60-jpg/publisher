---
name: GramJS Native Module Requirement
description: bufferutil and utf-8-validate must be in onlyBuiltDependencies for GramJS to start
---

The `telegram` npm package (GramJS) depends on the `websocket` package which in turn requires `bufferutil` as a native module. Without it, the server crashes on start with `Cannot find module 'bufferutil'`.

**Fix:** Add both `bufferutil` and `utf-8-validate` to `onlyBuiltDependencies` in `pnpm-workspace.yaml`, then run `pnpm install`.

**Why:** pnpm by default does not run build scripts for native modules unless explicitly allowed in `onlyBuiltDependencies`. The `bufferutil` is already in esbuild's `external` list (so it's not bundled), but it must be present at runtime as a real native `.node` file.

**How to apply:** Any time the `telegram` package is installed or workspace is reset, run `pnpm install` after setting `onlyBuiltDependencies`. Never delete these entries from `pnpm-workspace.yaml`.
