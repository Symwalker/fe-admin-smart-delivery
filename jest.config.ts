import type { Config } from "jest";

const config: Config = {
  testEnvironment: "jsdom",
  roots: ["<rootDir>"],
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
    "\\.(css|less|sass|scss)$": "<rootDir>/__mocks__/styleMock.ts",
  },
  transform: {
    "^.+\\.(ts|tsx|js|jsx|mjs)$": ["ts-jest", { tsconfig: "tsconfig.test.json" }],
  },
  // next-intl (and its core dep use-intl) ship ESM-only builds. Jest's default
  // transformIgnorePatterns skips all of node_modules, so a real
  // `import "@/i18n/routing"` pulls in untransformed ESM and throws
  // "Unexpected token 'export'". Un-ignore those packages so ts-jest transpiles
  // them to CommonJS for the test run.
  //
  // @formatjs/* and intl-messageformat belong on this list too, and their
  // absence was NOT theoretical: use-intl's formatter chain requires both, so
  // `import "@/i18n/navigation"` (which calls createNavigation) has never been
  // loadable in a test. The one suite that tried wrapped it in try/catch and
  // rethrew a message with the stack stripped, so the real cause stayed
  // invisible and the test just read as "navigation is broken".
  transformIgnorePatterns: ["/node_modules/(?!(next-intl|use-intl|@formatjs|intl-messageformat)/)"],
  testMatch: ["<rootDir>/__tests__/**/?(*.)+(spec|test).[jt]s?(x)"],
};

export default config;
