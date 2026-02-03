import { z } from "zod";

import { createAgentApp } from "@lucid-agents/hono";
import { createAgent } from "@lucid-agents/core";
import { http } from "@lucid-agents/http";
import { payments, paymentsFromEnv } from "@lucid-agents/payments";

const agent = await createAgent({
  name: process.env.AGENT_NAME ?? "lucident",
  version: process.env.AGENT_VERSION ?? "0.1.0",
  description: process.env.AGENT_DESCRIPTION ?? "Verifiable agent with on-chain identity",
})
  .use(http())
  .use(payments({ config: paymentsFromEnv() }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

// ============================================
// FREE ENTRYPOINTS (3)
// ============================================

// 1. Echo - Returns the input text
addEntrypoint({
  key: "echo",
  description: "Echo back the input text",
  input: z.object({
    text: z.string().min(1, "Please provide some text."),
  }),
  price: "0",
  handler: async ({ input }) => {
    return {
      output: {
        text: input.text,
      },
    };
  },
});

// 2. Health Check - Returns agent status and metadata
addEntrypoint({
  key: "status",
  description: "Get agent status and metadata",
  input: z.object({}),
  price: "0",
  handler: async () => {
    return {
      output: {
        name: process.env.AGENT_NAME ?? "lucident",
        version: process.env.AGENT_VERSION ?? "0.1.0",
        description: process.env.AGENT_DESCRIPTION,
        network: process.env.NETWORK ?? "eip155:84532",
        status: "online",
        timestamp: new Date().toISOString(),
      },
    };
  },
});

// 3. Calculator - Basic math operations
addEntrypoint({
  key: "calculate",
  description: "Perform basic math operations (add, subtract, multiply, divide)",
  input: z.object({
    operation: z.enum(["add", "subtract", "multiply", "divide"]),
    a: z.number(),
    b: z.number(),
  }),
  price: "0",
  handler: async ({ input }) => {
    const { operation, a, b } = input;
    let result: number;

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
          return {
            output: {
              error: "Division by zero is not allowed",
              result: null,
            },
          };
        }
        result = a / b;
        break;
    }

    return {
      output: {
        operation,
        a,
        b,
        result,
      },
    };
  },
});

// ============================================
// PAID ENTRYPOINT (0.01 USDC on Base Sepolia)
// ============================================

// Premium Analysis - Requires 0.01 USDC payment
// USDC has 6 decimals, so 0.01 USDC = 10000 base units
addEntrypoint({
  key: "premium-analysis",
  description: "Premium text analysis with word count, character count, and sentiment (requires 0.01 USDC)",
  input: z.object({
    text: z.string().min(1, "Please provide text to analyze."),
  }),
  price: "10000", // 0.01 USDC (6 decimals)
  handler: async ({ input }) => {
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
          network: "base-sepolia",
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
console.log("  PAID (0.01 USDC):");
console.log("    POST /entrypoints/premium-analysis/invoke - Text analysis\n");

export { app };
