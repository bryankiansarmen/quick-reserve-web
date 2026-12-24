import type { NextConfig } from "next";

import { ALLOW_LOCAL_IMAGES, IMAGE_REMOTE_PATTERNS } from "./lib/constants/image-hosts";
import { securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  // The parent folder already has an AGENTS.md; keep `next dev` from generating one here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders({
          supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
          isDev: process.env.NODE_ENV === "development",
        }),
      },
    ];
  },
  images: {
    remotePatterns: IMAGE_REMOTE_PATTERNS,
    // Required in Next.js 16+ for security
    qualities: [75],
    // Local Supabase storage resolves to a private IP; never allowed in production
    dangerouslyAllowLocalIP: ALLOW_LOCAL_IMAGES,
  },
};

export default nextConfig;
