// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/node_modules/**',
      'e2e/test-results/**',
      'e2e/playwright-report/**',
      '**/*.d.ts',
      'apps/api/src/generated/**',
      // Statyczne skrypty przeglądarki kopiowane bez bundlera (np. theme-init.js przed renderem).
      'apps/web/public/**',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            '*.js',
            '*.mjs',
            'scripts/*.mjs',
            'scripts/perf/*.mjs',
            'e2e/scripts/*.mjs',
          ],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-floating-promises': 'error',
      eqeqeq: ['error', 'always'],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },

  // Pliki JS (konfiguracje, skrypty) – bez reguł wymagających typów.
  {
    files: ['**/*.js', '**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    // Scalenie, nie nadpisanie: disableTypeChecked wyłącza też projectService (inaczej pliki JS
    // trafiają do projektu domyślnego TS, który ma limit 8 plików).
    languageOptions: {
      ...tseslint.configs.disableTypeChecked.languageOptions,
      globals: globals.node,
    },
  },
  {
    // Skrypty CLI (narzędzia, seed) – wypisywanie na konsolę to ich interfejs.
    files: [
      'scripts/**/*.mjs',
      'e2e/scripts/**/*.mjs',
      'tools/**/*.mjs',
      'apps/api/prisma/**/*.ts',
    ],
    rules: { 'no-console': 'off' },
  },

  // Back-end (NestJS)
  {
    files: ['apps/api/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      // DI w NestJS wymaga importu klas jako wartości (metadane dekoratorów) – type-only import zepsułby wstrzykiwanie.
      '@typescript-eslint/consistent-type-imports': 'off',
      // Klasy modułów Nest są puste z definicji.
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
  {
    files: ['apps/api/test/**/*.ts', 'apps/api/**/*.spec.ts'],
    rules: {
      // supertest zwraca `any` w res.body
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
    },
  },

  // Front-end (React)
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },

  // Musi być na końcu: wyłącza reguły stylistyczne, które obsługuje Prettier.
  prettier,
);
