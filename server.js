import express from 'express';
import crypto from 'crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

const REGISTERED_EMAIL = '23f2004598@ds.study.iitm.ac.in';

function normalizedEmail() {
  return REGISTERED_EMAIL.trim().toLowerCase();
}

function solveChallenge(challenge) {
  return crypto
    .createHash('sha256')
    .update(`${challenge}:${normalizedEmail()}`)
    .digest('hex')
    .slice(0, 16);
}

// A fresh McpServer + transport per request keeps this safe for a stateless,
// possibly-multi-instance deployment: no session state is shared across calls.
function buildServer(headers) {
  const server = new McpServer(
    { name: 'q6-solve-challenge-server', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  server.registerTool(
    'solve_challenge',
    {
      description: 'Solves the exam challenge using the X-Exam-Challenge HTTP header from this request.',
      inputSchema: {}
    },
    async () => {
      const challenge = headers['x-exam-challenge'];
      if (typeof challenge !== 'string' || !challenge) {
        throw new Error('Missing X-Exam-Challenge header.');
      }
      return {
        content: [
          { type: 'text', text: solveChallenge(challenge) }
        ]
      };
    }
  );

  return server;
}

const app = express();
app.use(express.json());

app.post('/mcp', async (req, res) => {
  try {
    const server = buildServer(req.headers);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('Error handling MCP request:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null
      });
    }
  }
});

app.get('/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed.' },
    id: null
  });
});

app.delete('/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed.' },
    id: null
  });
});

app.get('/', (_req, res) => {
  res.status(200).send('Q6 MCP server is running. POST to /mcp.');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Q6 MCP server listening on port ${PORT}`);
});
