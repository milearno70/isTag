import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default [
  {
    ignores: ["dist/**/*", "apps/**", "node_modules/**"],
  },
  firebaseRulesPlugin.configs["flat/recommended"],
];
