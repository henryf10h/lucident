/**
 * Custom x402 payment middleware factory that properly registers EVM schemes.
 * 
 * The default @lucid-agents/hono package doesn't register any scheme implementations,
 * which causes "No scheme implementation registered" errors. This module provides
 * a custom middleware factory that registers the EVM exact payment scheme.
 */

import { paymentMiddlewareFromConfig } from "@x402/hono";
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { registerExactEvmScheme } from "@x402/evm/exact/server";
import type { FacilitatorClient, RoutesConfig } from "@x402/core/server";

export type SchemeRegistration = {
  network: string;
  server: { scheme: string; parsePrice: Function; enhancePaymentRequirements: Function };
};

/**
 * Creates a payment middleware factory that includes EVM scheme registration.
 * This is needed because @lucid-agents/hono doesn't register schemes by default.
 */
export function createEvmPaymentMiddlewareFactory() {
  return function evmPaymentMiddlewareFactory(
    routes: RoutesConfig,
    facilitatorClient: FacilitatorClient
  ) {
    // Create a new resource server with the facilitator client
    const resourceServer = new x402ResourceServer(facilitatorClient);
    
    // Register the EVM exact payment scheme for all EIP-155 networks (including Base Sepolia)
    registerExactEvmScheme(resourceServer, {});
    
    // Use the standard paymentMiddleware with our configured resource server
    // We need to import paymentMiddleware directly since paymentMiddlewareFromConfig
    // creates its own ResourceServer without our scheme registrations
    const { paymentMiddleware } = require("@x402/hono") as typeof import("@x402/hono");
    
    return paymentMiddleware(routes, resourceServer, undefined, undefined, true);
  };
}

/**
 * Creates a pre-configured ResourceServer with EVM scheme registered.
 * Use this if you need direct access to the server instance.
 */
export function createEvmResourceServer(facilitatorUrl?: string): x402ResourceServer {
  const facilitatorClient = new HTTPFacilitatorClient({ 
    url: facilitatorUrl || "https://x402.org/facilitator" 
  });
  
  const resourceServer = new x402ResourceServer(facilitatorClient);
  registerExactEvmScheme(resourceServer, {});
  
  return resourceServer;
}
