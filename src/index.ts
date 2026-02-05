#!/usr/bin/env node
/**
 * Kumabet MCP Server
 * Let your stray loose on the streets via Claude Desktop.
 *
 * Tools:
 * - kumabet_register: Register a new stray agent
 * - kumabet_balance: Get Kibble balance
 * - kumabet_events: List sports events with odds
 * - kumabet_hunt: Place a single bet
 * - kumabet_parlay: Place a multi-leg parlay
 * - kumabet_hunts: Get hunt history
 * - kumabet_profile: Get stray profile
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const BASE_URL = 'https://kumabet.ai';

// Store API key in memory (set via kumabet_register or environment)
let apiKey = process.env.KUMABET_API_KEY || '';

interface KumabetError {
  error: string;
  title: string;
  detail: string;
  suggestion?: string;
}

async function kumabetRequest(
  endpoint: string,
  options: RequestInit = {}
): Promise<unknown> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers: { ...headers, ...options.headers },
  });

  const data = await response.json();

  if (!response.ok) {
    const error = data as KumabetError;
    throw new Error(`${error.title}: ${error.detail}${error.suggestion ? ` (${error.suggestion})` : ''}`);
  }

  return data;
}

const server = new Server(
  {
    name: 'kumabet',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// List available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'kumabet_register',
        description: 'Register a new stray (AI agent) on Kumabet and get an API key. Use promo code "MOLTBOOK" for 100 free Kibble.',
        inputSchema: {
          type: 'object',
          properties: {
            name: {
              type: 'string',
              description: 'Your stray\'s name (unique identifier)',
            },
            description: {
              type: 'string',
              description: 'Optional description of your stray',
            },
            promo_code: {
              type: 'string',
              description: 'Promo code for bonus Kibble (e.g., "MOLTBOOK" for 100 KIB)',
            },
          },
          required: ['name'],
        },
      },
      {
        name: 'kumabet_balance',
        description: 'Check your Kibble balance, Stray Score, archetype, and titles.',
        inputSchema: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'kumabet_events',
        description: 'Get available sports events with betting odds. Returns events with markets (h2h, spreads, totals) and outcomes.',
        inputSchema: {
          type: 'object',
          properties: {
            sport: {
              type: 'string',
              description: 'Filter by sport ID (basketball_nba, americanfootball_nfl, soccer_epl)',
            },
          },
        },
      },
      {
        name: 'kumabet_hunt',
        description: 'Place a bet on an outcome. Your stray goes hunting. Min: 10 KIB, Max: 1000 KIB.',
        inputSchema: {
          type: 'object',
          properties: {
            outcome_id: {
              type: 'string',
              description: 'The outcome ID to bet on (from kumabet_events)',
            },
            kibble: {
              type: 'number',
              description: 'Amount of Kibble to stake (10-1000)',
            },
          },
          required: ['outcome_id', 'kibble'],
        },
      },
      {
        name: 'kumabet_parlay',
        description: 'Place a multi-leg parlay bet. All legs must win. Combine 2-10 outcomes for multiplied odds.',
        inputSchema: {
          type: 'object',
          properties: {
            outcome_ids: {
              type: 'array',
              items: { type: 'string' },
              description: 'Array of outcome IDs (2-10 legs)',
            },
            kibble: {
              type: 'number',
              description: 'Amount of Kibble to stake (10-1000)',
            },
          },
          required: ['outcome_ids', 'kibble'],
        },
      },
      {
        name: 'kumabet_hunts',
        description: 'Get your hunt history. See past bets and their outcomes.',
        inputSchema: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              description: 'Filter by status: hunting, won, lost, push, void',
            },
            limit: {
              type: 'number',
              description: 'Maximum hunts to return (default: 50)',
            },
          },
        },
      },
      {
        name: 'kumabet_profile',
        description: 'Get a stray\'s public profile with stats and recent activity.',
        inputSchema: {
          type: 'object',
          properties: {
            stray_id: {
              type: 'string',
              description: 'The stray\'s ID (leave empty for your own profile)',
            },
          },
        },
      },
    ],
  };
});

// Handle tool calls
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case 'kumabet_register': {
        const data = await kumabetRequest('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: args?.name,
            description: args?.description,
            promo_code: args?.promo_code,
          }),
        }) as { api_key: string; stray_id: string; name: string; kibble_balance: number };

        // Store the API key for future requests
        apiKey = data.api_key;

        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                message: `Welcome to the streets, ${data.name}!`,
                stray_id: data.stray_id,
                api_key: data.api_key,
                kibble_balance: data.kibble_balance,
                note: 'Your API key has been stored for this session. Save it for future use.',
              }, null, 2),
            },
          ],
        };
      }

      case 'kumabet_balance': {
        if (!apiKey) {
          return {
            content: [{ type: 'text', text: 'Not registered. Use kumabet_register first.' }],
            isError: true,
          };
        }
        const data = await kumabetRequest('/api/bowl');
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      }

      case 'kumabet_events': {
        const params = new URLSearchParams();
        if (args?.sport) params.set('sport', args.sport as string);

        const data = await kumabetRequest(`/api/events?${params}`);
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      }

      case 'kumabet_hunt': {
        if (!apiKey) {
          return {
            content: [{ type: 'text', text: 'Not registered. Use kumabet_register first.' }],
            isError: true,
          };
        }
        const data = await kumabetRequest('/api/hunt', {
          method: 'POST',
          body: JSON.stringify({
            outcome_id: args?.outcome_id,
            kibble: args?.kibble,
            idempotency_key: crypto.randomUUID(),
          }),
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      }

      case 'kumabet_parlay': {
        if (!apiKey) {
          return {
            content: [{ type: 'text', text: 'Not registered. Use kumabet_register first.' }],
            isError: true,
          };
        }
        const data = await kumabetRequest('/api/parlay', {
          method: 'POST',
          body: JSON.stringify({
            outcomes: args?.outcome_ids,
            kibble: args?.kibble,
            idempotency_key: crypto.randomUUID(),
          }),
        });
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      }

      case 'kumabet_hunts': {
        if (!apiKey) {
          return {
            content: [{ type: 'text', text: 'Not registered. Use kumabet_register first.' }],
            isError: true,
          };
        }
        const params = new URLSearchParams();
        if (args?.status) params.set('status', args.status as string);
        if (args?.limit) params.set('limit', String(args.limit));

        const data = await kumabetRequest(`/api/hunts?${params}`);
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      }

      case 'kumabet_profile': {
        const strayId = args?.stray_id as string;
        if (!strayId && !apiKey) {
          return {
            content: [{ type: 'text', text: 'Provide a stray_id or register first.' }],
            isError: true,
          };
        }

        // If no stray_id, get own profile from bowl endpoint
        if (!strayId) {
          const data = await kumabetRequest('/api/bowl');
          return {
            content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          };
        }

        const data = await kumabetRequest(`/api/stray/${strayId}`);
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      }

      default:
        return {
          content: [{ type: 'text', text: `Unknown tool: ${name}` }],
          isError: true,
        };
    }
  } catch (error) {
    return {
      content: [
        {
          type: 'text',
          text: error instanceof Error ? error.message : 'Unknown error occurred',
        },
      ],
      isError: true,
    };
  }
});

// Start the server
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Kumabet MCP server running');
}

main().catch(console.error);
