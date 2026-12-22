import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

/** The public download page: plain files, sharing components with the storefront but none of its server. */
const root = fileURLToPath(new URL('..', import.meta.url));

export default {
  output: 'export',
  images: { unoptimized: true },
  turbopack: { root },
  outputFileTracingRoot: root,
} satisfies NextConfig;
