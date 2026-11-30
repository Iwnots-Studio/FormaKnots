import type { NextConfig } from "next";

const isNativeExport = process.env.FORMAKNOT_BUILD_TARGET === "native";

const nextConfig: NextConfig = {
  distDir: isNativeExport ? ".next-native" : ".next",
  output: isNativeExport ? "export" : "standalone",
  trailingSlash: isNativeExport,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
