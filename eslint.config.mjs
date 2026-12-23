import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

// eslint-config-next 16 ships flat configs, so no FlatCompat is needed.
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
