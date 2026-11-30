import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [
      ".next/**",
      ".next-native/**",
      ".open-next/**",
      "out/**",
      "playwright-report/**",
      "test-results/**",
      "public/pdf.worker.min.mjs",
      "public/vendor/**",
    ],
  },
];

export default eslintConfig;
