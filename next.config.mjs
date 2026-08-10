/** @type {import('next').NextConfig} */
const nextConfig = {
  // Without this, Vercel's bundler drops config/*.md and config/*.json from the
  // serverless function because nothing imports them statically. This is the
  // single most common reason a file-driven prompt works locally and 500s in
  // production.
  outputFileTracingIncludes: {
    "/api/**": ["./config/**/*"],
    "/": ["./config/**/*"],
  },
};

export default nextConfig;
