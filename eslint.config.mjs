import js from '@eslint/js'
import tsParser from '@typescript-eslint/parser'
import prettier from 'eslint-plugin-prettier'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import globals from 'globals'

const allJsFiles = ['**/*.js', '**/*.mjs', '**/*.cjs']
const allTsFiles = ['**/*.ts', '**/*.mts', '**/*.cts']
const allScriptFiles = [...allJsFiles, ...allTsFiles]
const browserJsFiles = ['public/**/*.js', 'public/**/*.mjs', 'public/**/*.cjs']
const testFiles = [
  '**/*.test.js',
  '**/*.test.ts',
  '**/tests/**/*.js',
  '**/tests/**/*.ts'
]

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
    files: allTsFiles,
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parser: tsParser
    }
  },
  {
    files: allScriptFiles,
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
    files: allScriptFiles,
    ignores: ['public/**'],
    languageOptions: {
      globals: globals.node
    }
  },
  {
    files: testFiles,
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.vitest
      }
    }
  }
]
