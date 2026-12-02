# Best Beef website (investor demo)

Frontend-only demo. Project rules live in `CLAUDE.md`; the build kit and daily prompts in `kit/`.

## Commands

```bash
npm run dev          # local dev server
npm run lint
npm run typecheck
npm run build        # production build
npm run test:e2e     # browser checks (Playwright, needs a build first)
```

## Where things are

- `src/app/[locale]/` pages (`en`, `km`); `styleguide/` is hidden, not linked and only available in `next dev` or when `SHOW_STYLEGUIDE=1` is set (only the Playwright dev server sets it; 404 on every deployment)
- `src/components/motion/` the interaction kit
- `src/components/shell/` header, mobile menu, bottom bar, footer
- `src/lib/data/` all content, read through the getters in `src/lib/data/index.ts`
- `messages/en.json`, `messages/km.json` all text (`TODO-KM` = Khmer copy still needed)
