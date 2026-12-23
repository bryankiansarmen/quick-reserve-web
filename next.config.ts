import type { NextConfig } from "next";

import { ALLOW_LOCAL_IMAGES, IMAGE_REMOTE_PATTERNS } from "./lib/constants/image-hosts";

const nextConfig: NextConfig = {
  // The parent folder already has an AGENTS.md; keep `next dev` from generating one here.
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: {
    remotePatterns: IMAGE_REMOTE_PATTERNS,
    // Required in Next.js 16+ for security
    qualities: [75],
    // Local Supabase storage resolves to a private IP; never allowed in production
    dangerouslyAllowLocalIP: ALLOW_LOCAL_IMAGES,
  },
};

export default nextConfig;
