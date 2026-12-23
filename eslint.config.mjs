import { registerHooks } from "node:module";

// TypeScript 7 (the native compiler) ships no JavaScript compiler API, and
// typescript-eslint refuses to load with it. Following the TypeScript 7
// "running side-by-side with TypeScript 6.0" advice, `tsc` stays on 7 while
// packages under node_modules that `require("typescript")` get the TS 6 API
// from @typescript/typescript6. Only the module lookup changes; every lint
// rule stays as it was. The config is imported after the hook is in place.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "typescript" && context.parentURL?.includes("/node_modules/")) {
      return nextResolve("@typescript/typescript6", context);
    }
    return nextResolve(specifier, context);
  },
});

const { default: nextCoreWebVitals } = await import("eslint-config-next/core-web-vitals");
const { default: nextTypescript } = await import("eslint-config-next/typescript");

// eslint-config-next 16 ships native flat configs; they are used directly.
const config = [
  { ignores: ["node_modules/**", ".next/**", "next-env.d.ts"] },
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    // eslint-config-next 16 brings eslint-plugin-react-hooks 7, which adds
    // React Compiler rules that eslint-config-next 15 did not enable. Keep
    // the rule set this repo was linted with; adopting these rules means
    // changing component code and is its own ticket.
    rules: {
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      "react-hooks/set-state-in-effect": "off",
    },
  },
];

export default config;
