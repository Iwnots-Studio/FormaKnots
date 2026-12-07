import { readFileSync } from "node:fs";
import type { NextConfig } from "next";

// Single source of truth for the in-app version (shown by /updates). ADR-006 D8.
const appVersion = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;

const isNativeExport = process.env.FORMAKNOT_BUILD_TARGET === "native";

const nextConfig: NextConfig = {
  distDir: isNativeExport ? ".next-native" : ".next",
  output: isNativeExport ? "export" : "standalone",
  trailingSlash: isNativeExport,
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
