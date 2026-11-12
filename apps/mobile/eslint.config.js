// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'android/*', 'ios/*', 'coverage/*'],
  },
  {
    rules: {
      // Supabase is accessed only through feature repositories and src/lib.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@supabase/*'],
              message: 'Access Supabase only through src/lib/supabase.ts and feature repositories.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'src/lib/supabase.ts',
      'src/lib/notifications.ts',
      'src/features/*/repository.ts',
      'src/features/*/*Repository.ts',
      '**/*.test.ts',
      '**/*.test.tsx',
      'jest.setup.ts',
    ],
    rules: { 'no-restricted-imports': 'off' },
  },
]);
