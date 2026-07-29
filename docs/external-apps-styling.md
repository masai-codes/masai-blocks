# Styling Masai Blocks in external apps

Registry components (including **Meeting room** and **`IvsMeetingLive`**) use **Tailwind v4** utility classes. Those utilities are only generated if Tailwind **scans** the files where the classes appear.

## Required setup (single import)

In your app’s root CSS (or a file processed by Tailwind), import Masai Blocks global styles **once**:

```css
@import "path/to/masai-blocks/app/globals.css";
```

Examples:

- **Monorepo sibling:** `@import "../../../masai-blocks/app/globals.css";` (adjust depth to your repo layout)
- **Published package:** `@import "@your-org/masai-blocks/app/globals.css";` (after you publish and depend on the package)

`globals.css` already includes:

- `@import "tailwindcss";` and design tokens
- **`@source "../registry";`** so all `registry/**/*.tsx` (and other files under `registry/`) participate in class detection, **relative to `masai-blocks/app/`**

You do **not** need a separate `@source` in the consumer if you only import this `globals.css` entry (the `@source` lives inside Masai Blocks and resolves from there).

## Vite

1. Allow reading the Masai Blocks tree if it lives outside the app root, e.g. `server.fs.allow` pointing at the `masai-blocks` directory.
2. If you import **`IvsMeetingLive`**, keep **`amazon-ivs-web-broadcast`** in the app’s `dependencies` and, when registry code lives **outside** the app package, a **resolve alias** to that package under the app’s `node_modules` (see `ivs-test/frontend/vite.config.ts` for a reference).

## Next.js

Import the same `globals.css` from your root layout or `app/globals.css`. Ensure the Masai Blocks path is reachable from the Next project (workspace package or relative import).

## `IvsMeetingLive` layout

The component’s **root** uses `h-full w-full min-h-0 min-w-0` so it fills whatever you wrap it in. Put it inside a sized parent (e.g. `className="h-full min-h-0"` on a flex child, or `h-dvh` / `h-[600px]` on a region) and pass optional `className` on **`IvsMeetingLive`** to merge sizing utilities (`flex-1`, `min-h-0`, etc.) for your layout.

**Props API** (grouped `session` / `capabilities` / `media` / `appearance`, plus `footerActions`): see [registry/components/meeting-room/README.md](../registry/components/meeting-room/README.md).

## Checklist

- [ ] Root layout/page imports Masai Blocks `app/globals.css` (or a file that imports it).
- [ ] Build tool can read the `masai-blocks` directory (monorepo `fs.allow`, package install, etc.).
- [ ] Using `IvsMeetingLive`: `amazon-ivs-web-broadcast` installed in the app + Vite alias if applicable.

If controls or tiles look **unstyled** (icons only, no flex/radius/borders), Tailwind is not scanning `registry/` — fix the import path to **`masai-blocks/app/globals.css`**, not a trimmed copy of tokens-only CSS.
