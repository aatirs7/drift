import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // This is an API only deployment. There are no pages to render.
  reactStrictMode: true,
  // next dev writes its own AGENTS.md and CLAUDE.md, and the text it writes
  // contains em dashes, which this repo forbids. api/AGENTS.md carries the
  // same guidance in the project's own words.
  agentRules: false,
};

export default nextConfig;
