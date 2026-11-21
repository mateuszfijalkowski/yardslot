// Conventional Commits: `typ(zakres): opis`, np. `feat(api): add availability engine`.
/** @type {import('@commitlint/types').UserConfig} */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      2,
      'always',
      ['api', 'web', 'shared', 'e2e', 'infra', 'ci', 'docs', 'deps', 'adr', 'scripts'],
    ],
    'body-max-line-length': [1, 'always', 120],
  },
};
