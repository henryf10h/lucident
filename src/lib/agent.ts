import { z } from "zod";
import { Hono } from "hono";

import { withPayments } from "@lucid-agents/hono";
import { createAgent } from "@lucid-agents/core";
import { http } from "@lucid-agents/http";
import { payments, paymentsFromEnv } from "@lucid-agents/payments";
import { wallets, walletsFromEnv } from "@lucid-agents/wallet";
import { paymentMiddleware } from "@x402/hono";
import { x402ResourceServer, HTTPFacilitatorClient } from "@x402/core/server";
import { registerExactEvmScheme } from "@x402/evm/exact/server";

// Create a custom payment middleware factory that registers EVM schemes
function createEvmPaymentMiddlewareFactory() {
  return function evmPaymentMiddlewareFactory(
    routes: any,
    facilitatorClient: any
  ) {
    // Create a new resource server with the facilitator client
    const resourceServer = new x402ResourceServer(facilitatorClient);
    
    // Register the EVM exact payment scheme for all EIP-155 networks
    registerExactEvmScheme(resourceServer, {});
    
    // Return the payment middleware with our configured resource server
    return paymentMiddleware(routes, resourceServer, undefined, undefined, true);
  };
}

// Store middleware factory for later use
const evmMiddlewareFactory = createEvmPaymentMiddlewareFactory();

// Create agent with wallet and payment support
const agent = await createAgent({
  name: process.env.AGENT_NAME ?? "lucident",
  version: process.env.AGENT_VERSION ?? "0.1.0",
  description: process.env.AGENT_DESCRIPTION ?? "Verifiable agent with on-chain identity",
})
  .use(http())
  .use(wallets({ config: walletsFromEnv() }))
  .use(payments({ config: paymentsFromEnv() }))
  .build();

// Create the Hono app manually to inject our custom middleware
// Use 'any' type to avoid Hono version conflicts between packages
const honoApp: any = new Hono();

// Helper to register entrypoint routes with custom middleware
function registerEntrypointWithPayments(
  app: any,
  entrypoint: any,
  runtime: any,
  paymentsConfig: any
) {
  const invokePath = `/entrypoints/${entrypoint.key}/invoke`;
  const streamPath = `/entrypoints/${entrypoint.key}/stream`;

  // For paid entrypoints, use our custom middleware factory
  if (entrypoint.price) {
    withPayments({
      app,
      path: invokePath,
      entrypoint,
      kind: "invoke",
      payments: paymentsConfig,
      middlewareFactory: evmMiddlewareFactory,
      runtime,
    });
    
    withPayments({
      app,
      path: streamPath,
      entrypoint,
      kind: "stream",
      payments: paymentsConfig,
      middlewareFactory: evmMiddlewareFactory,
      runtime,
    });
  }

  // Register the actual handler routes
  app.post(invokePath, (c: any) => runtime.handlers.invoke(c.req.raw, { key: entrypoint.key }));
  app.post(streamPath, (c: any) => runtime.handlers.stream(c.req.raw, { key: entrypoint.key }));
}

// Register standard routes
honoApp.get("/health", (c: any) => agent.handlers.health(c.req.raw));
honoApp.get("/entrypoints", (c: any) => agent.handlers.entrypoints(c.req.raw));
honoApp.get("/.well-known/agent.json", (c: any) => agent.handlers.manifest(c.req.raw));
honoApp.get("/.well-known/agent-card.json", (c: any) => agent.handlers.manifest(c.req.raw));
honoApp.get("/favicon.svg", (c: any) => agent.handlers.favicon(c.req.raw));
honoApp.post("/tasks", (c: any) => agent.handlers.tasks(c.req.raw));
honoApp.get("/tasks", (c: any) => agent.handlers.listTasks(c.req.raw));
honoApp.get("/tasks/:taskId", (c: any) => agent.handlers.getTask(c.req.raw, { taskId: c.req.param("taskId") }));
honoApp.post("/tasks/:taskId/cancel", (c: any) => agent.handlers.cancelTask(c.req.raw, { taskId: c.req.param("taskId") }));
honoApp.get("/tasks/:taskId/subscribe", (c: any) => agent.handlers.subscribeTask(c.req.raw, { taskId: c.req.param("taskId") }));

if (agent.handlers.landing) {
  honoApp.get("/", (c: any) => agent.handlers.landing!(c.req.raw));
} else {
  honoApp.get("/", (c: any) => c.text("Lucident Agent", 200));
}

// Custom addEntrypoint function
const addEntrypoint = (def: any) => {
  agent.entrypoints.add(def);
  const entrypoint = agent.entrypoints.snapshot().find((item: any) => item.key === def.key);
  if (!entrypoint) {
    throw new Error(`Failed to register entrypoint "${def.key}"`);
  }
  registerEntrypointWithPayments(honoApp, entrypoint, agent, agent.payments?.config);
};

// Export app as honoApp
const app = honoApp;

// ============================================
// FREE ENTRYPOINTS (3)
// ============================================

// Input/Output schemas
const echoInputSchema = z.object({
  text: z.string().min(1, "Please provide some text."),
});

const echoOutputSchema = z.object({
  text: z.string(),
});

// 1. Echo - Returns the input text (FREE)
addEntrypoint({
  key: "echo",
  description: "Echo back the input text",
  input: echoInputSchema,
  output: echoOutputSchema,
  handler: async (ctx) => {
    const input = ctx.input as z.infer<typeof echoInputSchema>;
    return {
      output: {
        text: input.text,
      },
    };
  },
});

// 2. Status - Returns agent status and metadata (FREE)
const statusOutputSchema = z.object({
  name: z.string(),
  version: z.string(),
  description: z.string().optional(),
  network: z.string(),
  status: z.string(),
  timestamp: z.string(),
});

addEntrypoint({
  key: "status",
  description: "Get agent status and metadata",
  input: z.object({}),
  output: statusOutputSchema,
  handler: async () => {
    return {
      output: {
        name: process.env.AGENT_NAME ?? "lucident",
        version: process.env.AGENT_VERSION ?? "0.1.0",
        description: process.env.AGENT_DESCRIPTION,
        network: process.env.NETWORK ?? "base",
        status: "online",
        timestamp: new Date().toISOString(),
      },
    };
  },
});

// 3. Calculator - Basic math operations (FREE)
const calculateInputSchema = z.object({
  operation: z.enum(["add", "subtract", "multiply", "divide"]),
  a: z.number(),
  b: z.number(),
});

const calculateOutputSchema = z.object({
  operation: z.string(),
  a: z.number(),
  b: z.number(),
  result: z.number().nullable(),
  error: z.string().optional(),
});

addEntrypoint({
  key: "calculate",
  description: "Perform basic math operations (add, subtract, multiply, divide)",
  input: calculateInputSchema,
  output: calculateOutputSchema,
  handler: async (ctx) => {
    const input = ctx.input as z.infer<typeof calculateInputSchema>;
    const { operation, a, b } = input;
    let result: number | null = null;
    let error: string | undefined;

    switch (operation) {
      case "add":
        result = a + b;
        break;
      case "subtract":
        result = a - b;
        break;
      case "multiply":
        result = a * b;
        break;
      case "divide":
        if (b === 0) {
          error = "Division by zero is not allowed";
        } else {
          result = a / b;
        }
        break;
    }

    return {
      output: {
        operation,
        a,
        b,
        result,
        error,
      },
    };
  },
});

// ============================================
// PAID ENTRYPOINT (0.01 USDC)
// ============================================

const analysisInputSchema = z.object({
  text: z.string().min(1, "Please provide text to analyze."),
});

const analysisOutputSchema = z.object({
  analysis: z.object({
    wordCount: z.number(),
    characterCount: z.number(),
    characterCountNoSpaces: z.number(),
    averageWordLength: z.number(),
    sentiment: z.enum(["positive", "negative", "neutral"]),
    sentimentDetails: z.object({
      positiveIndicators: z.number(),
      negativeIndicators: z.number(),
    }),
    topWords: z.array(z.object({
      word: z.string(),
      count: z.number(),
    })),
  }),
  payment: z.object({
    amount: z.string(),
    network: z.string(),
  }),
});

// PAID endpoint - 0.01 USDC on Base Sepolia via x402
addEntrypoint({
  key: "premium-analysis",
  description: "Premium text analysis with word count, character count, and sentiment (0.01 USDC)",
  input: analysisInputSchema,
  output: analysisOutputSchema,
  price: "0.01",
  handler: async (ctx) => {
    const input = ctx.input as z.infer<typeof analysisInputSchema>;
    const { text } = input;

    // Word analysis
    const words = text.trim().split(/\s+/).filter(w => w.length > 0);
    const wordCount = words.length;
    const characterCount = text.length;
    const characterCountNoSpaces = text.replace(/\s/g, "").length;

    // Simple sentiment analysis
    const positiveWords = ["good", "great", "excellent", "amazing", "wonderful", "fantastic", "love", "happy", "joy", "best"];
    const negativeWords = ["bad", "terrible", "awful", "horrible", "hate", "sad", "worst", "poor", "disappointing", "fail"];

    const lowerText = text.toLowerCase();
    const positiveCount = positiveWords.filter(w => lowerText.includes(w)).length;
    const negativeCount = negativeWords.filter(w => lowerText.includes(w)).length;

    let sentiment: "positive" | "negative" | "neutral";
    if (positiveCount > negativeCount) {
      sentiment = "positive";
    } else if (negativeCount > positiveCount) {
      sentiment = "negative";
    } else {
      sentiment = "neutral";
    }

    // Word frequency (top 5)
    const wordFrequency: Record<string, number> = {};
    words.forEach(word => {
      const lower = word.toLowerCase().replace(/[^a-z]/g, "");
      if (lower.length > 2) {
        wordFrequency[lower] = (wordFrequency[lower] || 0) + 1;
      }
    });

    const topWords = Object.entries(wordFrequency)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([word, count]) => ({ word, count }));

    // Average word length
    const avgWordLength = words.length > 0
      ? words.reduce((sum, w) => sum + w.length, 0) / words.length
      : 0;

    return {
      output: {
        analysis: {
          wordCount,
          characterCount,
          characterCountNoSpaces,
          averageWordLength: Math.round(avgWordLength * 100) / 100,
          sentiment,
          sentimentDetails: {
            positiveIndicators: positiveCount,
            negativeIndicators: negativeCount,
          },
          topWords,
        },
        payment: {
          amount: "0.01 USDC",
          network: process.env.NETWORK ?? "base",
        },
      },
    };
  },
});

console.log("\nEntrypoints available:");
console.log("  FREE:");
console.log("    POST /entrypoints/echo/invoke - Echo text");
console.log("    POST /entrypoints/status/invoke - Agent status");
console.log("    POST /entrypoints/calculate/invoke - Calculator");
console.log("  PAID (0.01 USDC on Base Sepolia):");
console.log("    POST /entrypoints/premium-analysis/invoke - Text analysis\n");

export { app };
