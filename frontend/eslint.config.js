import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
      jsxA11y.flatConfigs.recommended,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // Intentional focus on inline-rename and modal inputs is standard UX here.
      'jsx-a11y/no-autofocus': 'off',
      // Valid HTML allows associating a <label> via htmlFor OR by nesting the control.
      'jsx-a11y/label-has-associated-control': ['error', { assert: 'either', depth: 5 }],
      // Safari VoiceOver strips implicit list semantics when Tailwind's list-none is used,
      // so explicit role="list" on <ul>/<ol> is intentional.
      'jsx-a11y/no-redundant-roles': ['error', { ul: ['list'], ol: ['list'] }],
    },
  },
])
