import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

/**
 * ESLint, scoped to what it is actually good for here.
 *
 * `npm run lint` was `tsc --noEmit` twice, which is a type check, not a lint:
 * it cannot see a floating promise, a hook called conditionally, an unused
 * import that survived a refactor, or a `catch` that swallows a rejection. This
 * adds those without asking the repository to adopt a style it did not choose —
 * formatting stays with Prettier, and `npm run format:check` is the gate for
 * that.
 *
 * The ruleset is the type-aware-free one on purpose: `recommended-type-checked`
 * is better, and it is also a much larger change than this one. What is on is
 * what catches the mistakes this codebase actually makes: an await that is not
 * awaited, a hook whose dependencies lie, a variable left behind.
 */
export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "dist-server/**",
      "node_modules/**",
      "data/**",
      "src/sample/**",
      "public/**",
      // `.tools/` is this machine's scratch space — probes, captured output,
      // the cloudflared binary — and it is gitignored for the same reason. It
      // used to be linted anyway, so `npm run lint` reported warnings nobody
      // could fix in a pull request, on files nobody else can see.
      ".tools/**",
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    // TypeScript does this better, and its answer is the one that fails the
    // build; `no-undef` on a TypeScript file only reports types as globals.
    rules: {
      "no-undef": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      eqeqeq: ["error", "smart"],
      "no-var": "error",
      "prefer-const": "error",
    },
  },

  {
    files: ["server/**/*.ts", "api/**/*.ts", "scripts/**/*.ts"],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { "react-hooks": reactHooks },
    rules: {
      /*
       * The two rules that describe a bug: a hook called conditionally, and an
       * effect whose dependency list lies about what it reads.
       *
       * The plugin's v7 `recommended` set also includes the React Compiler
       * rules — `set-state-in-effect`, `purity`, `immutability`,
       * `preserve-manual-memoization`. They are good rules and they are also a
       * refactor of six components (state derived during render, memoisation
       * the compiler can prove), which is its own change with its own review.
       * Turning them on here would either block every pull request or be
       * silenced with blanket disables, and both are worse than naming the
       * migration as outstanding.
       */
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },

  {
    // Config and tooling files run in Node, and are not part of either program.
    files: ["*.config.js", "*.config.ts", "eslint.config.js"],
    languageOptions: { globals: { ...globals.node } },
  },
);
