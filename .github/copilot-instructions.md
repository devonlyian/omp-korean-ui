# omp updates

- `bun scripts/omp-sync.ts report` lists the settings, choices, warnings, reworded English text and slash command descriptions that the installed omp adds without a Korean translation. `check` fails while any remain; `snapshot` records the installed omp's English text in `scripts/omp-source.json`.
- To support omp X.Y.Z:
  1. `bun add --dev --exact @oh-my-pi/pi-coding-agent@X.Y.Z @oh-my-pi/pi-tui@X.Y.Z @oh-my-pi/pi-utils@X.Y.Z @oh-my-pi/pi-wire@X.Y.Z`
  2. Add each new setting to the `src/ko/settings-*.json` file the report names, matching the tone and length of nearby entries. Translate new choices and warnings in their existing entries. The 80-column settings screen shows labels and choice labels up to 30 columns, choice details up to 39 columns, and a description, together with its warning, in 3 lines of 72 columns; `check` fails on longer text (Hangul counts 2 columns), so shorten it instead of cutting meaning.
  3. Reworded description or choice description: add `"new English": "Korean"` to `src/ko/settings-revised.json` and keep the catalog entry, which still translates older omp releases. Reworded label: update the catalog label. Key rule mismatch: fix its pattern in `keyRules` in `src/ko/settings.ts`.
  4. Untranslated slash command text: add it to `src/ko/slash-descriptions.json`, or a pattern to `commandText` in `src/ko/slash-autocomplete.ts` when the text embeds a key or a live value.
  5. Run `bun scripts/omp-sync.ts snapshot`, update the omp version in `README.md`, and bump the patch `version` in `package.json`.
  6. `bun scripts/omp-sync.ts check --base origin/main --omp X.Y.Z` and `PATH="$PWD/node_modules/.bin:$PATH" bun test test/settings.test.ts test/project-frame.test.ts test/terminal.test.ts` must pass.
- An omp update pull request may change only `src/ko/*`, `scripts/omp-source.json`, `package.json` (`version` and the omp dev dependencies), `bun.lock` and `README.md`. The `omp update` workflow squash-merges it once the `check` workflow passes and writes the commit message from the changed files.
