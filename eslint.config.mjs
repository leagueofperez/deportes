import js from '@eslint/js'
import prettier from 'eslint-plugin-prettier'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import globals from 'globals'

const allJsFiles = ['**/*.js', '**/*.mjs', '**/*.cjs']
const browserJsFiles = ['public/**/*.js', 'public/**/*.mjs', 'public/**/*.cjs']
const testJsFiles = ['**/*.test.js', '**/tests/**/*.js']

export default [
  {
    ignores: [
      'node_modules/**',
      'dist/**',
      '.astro/**',
      '.netlify/**',
      '.vercel/**',
      'coverage/**'
    ]
  },
  {
    ...js.configs.recommended,
    files: allJsFiles,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module'
    }
  },
  {
    files: allJsFiles,
    plugins: {
      prettier,
      'simple-import-sort': simpleImportSort
    },
    rules: {
      'prettier/prettier': 'error',
      'simple-import-sort/imports': 'warn',
      'simple-import-sort/exports': 'warn',
      'func-style': ['error', 'expression', { allowArrowFunctions: true }],
      'prefer-arrow-callback': 'error',
      'prefer-const': 'error',
      'no-var': 'error'
    }
  },
  {
    files: browserJsFiles,
    languageOptions: {
      globals: globals.browser
    }
  },
  {
    files: allJsFiles,
    ignores: ['public/**'],
    languageOptions: {
      globals: globals.node
    }
  },
  {
    files: testJsFiles,
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.vitest
      }
    }
  }
]
