// 코드 검사 규칙. 쓰는 법: npm --prefix tools/lint ci && npm --prefix tools/lint run lint
// 오류(error)는 PR의 자동 검사를 멈추고, 경고(warn)는 목록에만 나옵니다. 본체의 dev/lint와 같은 규칙입니다.
import globals from 'globals';

const rules = {
  'no-undef': 'error',
  'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-dupe-else-if': 'error',
  'no-duplicate-case': 'error',
  'no-duplicate-imports': 'error',
  'no-unreachable': 'error',
  'no-self-compare': 'error',
  'no-self-assign': 'error',
  'no-fallthrough': 'error',
  'no-const-assign': 'error',
  'no-func-assign': 'error',
  'no-redeclare': ['error', { builtinGlobals: false }],
  'no-unsafe-finally': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  'no-script-url': 'error',
  eqeqeq: ['error', 'always', { null: 'ignore' }],
  'prefer-const': ['warn', { destructuring: 'all' }],
  // 플러그인 파일 전체를 감싸는 lychee.plugin(…)도 세므로 그 줄의 경고는 무시합니다
  'max-lines-per-function': ['warn', { max: 120, skipComments: true, skipBlankLines: true }],
};

export default [
  { ignores: ['**/node_modules/**', '**/*.tpl.js'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  // 플러그인 화면(브라우저)
  { files: ['plugins/*/client.js', 'gamepack/client.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: { ...globals.browser, lychee: 'readonly' } }, rules },
  // 플러그인 서버(Cloudflare Worker)
  { files: ['plugins/*/server.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.serviceworker }, rules },
  // 게임팩 엔진·도구·제작 화면
  { files: ['gamepack/*.js'], ignores: ['gamepack/client.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals['shared-node-browser'] }, rules },
  { files: ['tools/**/*.mjs'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node }, rules },
  { files: ['maker/**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.browser }, rules },
];
