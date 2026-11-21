/** Uruchamiane przez hook pre-commit tylko na zmienionych plikach. */
export default {
  '*.{ts,tsx,js,mjs}': ['eslint --fix --max-warnings=0 --no-warn-ignored', 'prettier --write'],
  '*.{json,md,yml,yaml,scss,css,html}': ['prettier --write'],
};
