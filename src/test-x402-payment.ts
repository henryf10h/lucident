/**
 * Test script for x402 payment flow on Base Sepolia.
 * 
 * This script acts as a client that:
 * 1. Calls the paid endpoint (which returns 402 Payment Required)
 * 2. Automatically signs an EIP-3009 TransferWithAuthorization
 * 3. Retries the request with the payment header
 * 4. Receives the response from the paid endpoint
 * 
 * Usage: 
 *   1. Start the server: bun run start
 *   2. Run this test: bun run src/test-x402-payment.ts
 */

import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

async function testPaidEndpoint() {
  console.log("=== x402 Payment Test on Base Sepolia ===\n");

  // 1. Load private key from environment
  const privateKey = process.env.DEVELOPER_WALLET_PRIVATE_KEY || process.env.AGENT_WALLET_PRIVATE_KEY;
  
  if (!privateKey) {
    throw new Error("No private key found. Set DEVELOPER_WALLET_PRIVATE_KEY or AGENT_WALLET_PRIVATE_KEY in .env");
  }

  // 2. Create viem account from private key
  const account = privateKeyToAccount(privateKey as `0x${string}`);
  console.log("Client Wallet:", account.address);
  console.log("Network: Base Sepolia (eip155:84532)");
  console.log("Endpoint: http://localhost:3000/entrypoints/premium-analysis/invoke");
  console.log("Price: 0.01 USDC\n");

  // 3. Create payment-wrapped fetch with EVM scheme
  const fetchWithPayment = wrapFetchWithPaymentFromConfig(fetch, {
    schemes: [
      {
        network: "eip155:*", // Wildcard matches all EVM chains including Base Sepolia
        client: new ExactEvmScheme(account),
      },
    ],
  });

  // 4. Call the paid endpoint
  console.log("Calling paid endpoint...");
  console.log("(This will automatically handle 402 -> sign payment -> retry)\n");
  
  const startTime = Date.now();
  
  try {
    const response = await fetchWithPayment(
      "http://localhost:3000/entrypoints/premium-analysis/invoke",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: { 
            text: "This is an amazing and wonderful test of the x402 payment protocol! The great thing about this system is that it enables seamless micropayments for AI agents." 
          }
        }),
      }
    );

    const elapsed = Date.now() - startTime;
    
    // 5. Print result
    console.log("=== Response ===");
    console.log("HTTP Status:", response.status);
    console.log("Time:", elapsed, "ms\n");
    
    if (response.ok) {
      const data = await response.json();
      console.log("Payment successful! Response:\n");
      console.log(JSON.stringify(data, null, 2));
    } else {
      console.error("Request failed with status:", response.status);
      const text = await response.text();
      console.error("Response body:", text);
    }
  } catch (error) {
    console.error("Error during payment test:", error);
    throw error;
  }
}

// Run the test
testPaidEndpoint()
  .then(() => {
    console.log("\n=== Test Complete ===");
    process.exit(0);
  })
  .catch((error) => {
    console.error("\n=== Test Failed ===");
    console.error(error);
    process.exit(1);
  });
