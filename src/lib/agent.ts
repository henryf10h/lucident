import { z } from "zod";

import { createAgentApp } from "@lucid-agents/hono";
import { createAgent } from "@lucid-agents/core";
import { http } from "@lucid-agents/http";
import { payments, paymentsFromEnv } from "@lucid-agents/payments";

// Create payments config from environment
const paymentsConfig = paymentsFromEnv();

// Create agent with payment support
const agent = await createAgent({
  name: process.env.AGENT_NAME ?? "lucident",
  version: process.env.AGENT_VERSION ?? "0.1.0",
  description: process.env.AGENT_DESCRIPTION ?? "Verifiable agent with on-chain identity",
})
  .use(http())
  .use(payments({ config: paymentsConfig }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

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

// NOTE: x402 payments temporarily disabled due to SDK network format bug
// The SDK validation requires CAIP-2 format (eip155:84532) but x402 requires v1 (base-sepolia)
// See: https://github.com/daydreamsai/lucid-agents/issues
addEntrypoint({
  key: "premium-analysis",
  description: "Premium text analysis with word count, character count, and sentiment",
  input: analysisInputSchema,
  output: analysisOutputSchema,
  // price: "0.01", // TODO: Re-enable when SDK fixes network format translation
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
console.log("  POST /entrypoints/echo/invoke - Echo text");
console.log("  POST /entrypoints/status/invoke - Agent status");
console.log("  POST /entrypoints/calculate/invoke - Calculator");
console.log("  POST /entrypoints/premium-analysis/invoke - Text analysis");
console.log("\nNote: x402 payments temporarily disabled (SDK bug with network format)\n");

export { app };
