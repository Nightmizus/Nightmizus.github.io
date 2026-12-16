import type { NextConfig } from "next";
import { syncPortraitManifest } from "./scripts/portrait-manifest.mjs";

syncPortraitManifest();

const isGitHubPagesBuild = process.env.GITHUB_PAGES === "true";

const nextConfig: NextConfig = {
  devIndicators: false,
  allowedDevOrigins: process.env.DEV_PREVIEW_HOSTS?.split(","),
  output: isGitHubPagesBuild ? "export" : undefined,
  trailingSlash: isGitHubPagesBuild,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
