import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // This project serves two things: the app's API under /api, and the public
  // marketing and legal pages at the root. The pages are static, the routes
  // are not, and nothing crosses between them.
  reactStrictMode: true,
  images: {
    // next/image serves quality 75 and ignores any other value unless it is
    // listed here, silently. The hero is the one photo on the site that is
    // worth the extra bytes, so 82 has to be declared to take effect.
    qualities: [75, 82],
  },
  // next dev writes its own AGENTS.md and CLAUDE.md, and the text it writes
  // contains em dashes, which this repo forbids. api/AGENTS.md carries the
  // same guidance in the project's own words.
  agentRules: false,
};

export default nextConfig;
