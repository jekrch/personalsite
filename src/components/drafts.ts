import { FC } from "react"

// Unpublished page sections live in src/drafts/, which is gitignored. They also
// render only under the dev server: `npm run deploy` builds from the local
// working tree, so being untracked alone wouldn't keep them off the live site.
// Even there they're opt-in: `npm run start:drafts` (VITE_DRAFTS=1) shows them,
// plain `npm start` doesn't.
const modules: Record<string, { default: FC }> = import.meta.env.DEV && import.meta.env.VITE_DRAFTS === "1"
  ? import.meta.glob<{ default: FC }>("../drafts/*.tsx", { eager: true })
  : {}

/** The draft section named `name`, or undefined when it's absent, this is a build, or drafts weren't asked for. */
export const draft = (name: string): FC | undefined => modules[`../drafts/${name}.tsx`]?.default
