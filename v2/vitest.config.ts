import { configDefaults, defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

const runSmoke = process.argv.some((a) => a.includes("zz-smoke-"));

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    exclude: runSmoke ? configDefaults.exclude : [...configDefaults.exclude, "src/lib/zz-smoke-*.test.ts"],
  },
});
