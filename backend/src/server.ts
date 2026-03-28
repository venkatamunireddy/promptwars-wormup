// ============================================================
// NexusAI — Express Backend Server
// Simulates Cloud Functions endpoints locally
// ============================================================

import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { processRequest } from './services.js';
import type { FlowType } from './types.js';

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const PORT = 3001;

// Middleware
app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '50mb' }));

// ---- Health Check ----
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'healthy',
    service: 'NexusAI Backend',
    mode: 'mock',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    services: {
      'fn-ingest': 'active',
      'fn-gemini': 'active (mock)',
      'fn-triage': 'active (mock)',
      'fn-route': 'active (mock)',
      'fn-healthcare': 'active (mock)',
      'fn-audit': 'active (mock)',
      'fn-dlp': 'active (mock)',
    },
  });
});

// ---- Main Processing Endpoint ----
app.post('/api/process', upload.fields([
  { name: 'image', maxCount: 5 },
  { name: 'audio', maxCount: 1 },
]), async (req, res) => {
  try {
    const flowType = (req.body.flowType || 'medical') as FlowType;
    const textContent = req.body.textContent || '';
    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    const hasImage = !!(files?.image?.length);
    const hasAudio = !!(files?.audio?.length);

    console.log(`\n⚡ [NexusAI] Processing ${flowType.toUpperCase()} request`);
    console.log(`   Text: ${textContent ? textContent.substring(0, 80) + '...' : '(none)'}`);
    console.log(`   Image: ${hasImage ? 'yes' : 'no'} | Audio: ${hasAudio ? 'yes' : 'no'}`);

    const result = await processRequest(flowType, textContent, hasImage, hasAudio);

    console.log(`✅ [NexusAI] Completed in ${result.totalProcessingTimeMs}ms → ${result.triageDecision.priority} ${result.triageDecision.classification}`);

    res.json(result);
  } catch (err) {
    console.error('❌ [NexusAI] Processing error:', err);
    res.status(500).json({ error: 'Processing failed', details: String(err) });
  }
});

// ---- Analytics Mock Endpoint ----
app.get('/api/analytics', (_req, res) => {
  res.json({
    totalRequests: 1247,
    byFlow: { medical: 523, disaster: 312, civic: 412 },
    avgResponseTimeMs: 2340,
    p95ResponseTimeMs: 3800,
    triageDistribution: { P0: 89, P1: 234, P2: 456, P3: 312, P4: 156 },
    last24Hours: Array.from({ length: 24 }, (_, i) => ({
      hour: i,
      count: Math.floor(Math.random() * 80) + 10,
      avgTimeMs: Math.floor(Math.random() * 2000) + 1500,
    })),
    recentActivity: [
      { id: '1', flow: 'medical', priority: 'P0', summary: 'Cardiac emergency — dispatched to City General', time: '2 min ago' },
      { id: '2', flow: 'disaster', priority: 'P0', summary: 'Hurricane alert — 3 shelters activated', time: '8 min ago' },
      { id: '3', flow: 'civic', priority: 'P1', summary: 'Water main break — DPW dispatched', time: '15 min ago' },
      { id: '4', flow: 'medical', priority: 'P1', summary: 'Medication interaction alert — pharmacy notified', time: '22 min ago' },
      { id: '5', flow: 'civic', priority: 'P2', summary: 'Road pothole cluster — maintenance scheduled', time: '34 min ago' },
    ],
  });
});

// ---- Start Server ----
app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════════════╗
║                                                              ║
║   ⚡ NexusAI Backend — Running on http://localhost:${PORT}      ║
║                                                              ║
║   Mode: MOCK (local development)                             ║
║   Services: 7 microservices active                           ║
║                                                              ║
║   Endpoints:                                                 ║
║     GET  /api/health     — Service health check              ║
║     POST /api/process    — Main processing pipeline          ║
║     GET  /api/analytics  — Dashboard analytics               ║
║                                                              ║
╚══════════════════════════════════════════════════════════════╝
  `);
});
