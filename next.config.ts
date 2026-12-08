import { withWorkflow } from 'workflow/next';
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // The model that cuts the person out for words behind the head travels with the steps that cut the films.
  outputFileTracingIncludes: { '/api/exports': ['./assets/fonts/*'], '/.well-known/workflow/**': ['./assets/models/*'] },
  cacheComponents: true,
  partialPrefetching: true,
};

export default withWorkflow(nextConfig);
