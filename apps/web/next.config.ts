import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@job-tracker/types"],
  experimental: {
    // Attachments (up to 5 MB) and the CSV import (up to 1 MB) are uploaded
    // through server actions; the default limit is 1 MB including overhead.
    serverActions: { bodySizeLimit: "6mb" },
  },
};

export default nextConfig;
