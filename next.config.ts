import { withWorkflow } from 'workflow/next';
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  outputFileTracingIncludes: { '/api/exports': ['./assets/fonts/*'] },
  cacheComponents: true,
  partialPrefetching: true,
};

export default withWorkflow(nextConfig);
