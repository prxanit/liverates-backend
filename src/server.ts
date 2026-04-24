import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import cron from 'node-cron';
import pricesRouter from './routes/prices';
import candlesRouter from './routes/candles';
import { fetchAndStoreAllMetalPrices } from './services/metalPriceService';
import { fetchAndStoreForexRate } from './services/forexService';

// Load environment variables
dotenv.config();

// Configuration
const PORT = process.env.PORT || 3009;
const METAL_PRICE_FETCH_INTERVAL_MS = Number(process.env.METAL_PRICE_FETCH_INTERVAL_MS) || 10000;
const FOREX_FETCH_CRON = process.env.FOREX_FETCH_CRON || '0 0 * * *'; // Daily at midnight

// Initialize Express app
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Request logging middleware
app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.path}`);
  next();
});

// Routes
app.use('/api/prices', pricesRouter);
app.use('/api/candles', candlesRouter);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    service: 'live-rates',
  });
});

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    service: 'Live Rates Price Tracking System',
    version: '1.0.0',
    endpoints: {
      health: '/health',
      latestPrices: '/api/prices/latest',
      candles: '/api/candles?metal=gold&interval=1m&limit=300',
    },
  });
});

// Worker: Fetch metal prices every N seconds
let metalPriceIntervalId: NodeJS.Timeout | null = null;

function startMetalPriceWorker() {
  console.log(`[Worker] Starting metal price worker (interval: ${METAL_PRICE_FETCH_INTERVAL_MS}ms)`);
  
  // Fetch immediately on startup
  fetchAndStoreAllMetalPrices()
    .then(() => console.log('[Worker] Initial metal price fetch completed'))
    .catch(err => console.error('[Worker] Initial metal price fetch failed:', err));
  
  // Then fetch at regular intervals
  metalPriceIntervalId = setInterval(async () => {
    try {
      await fetchAndStoreAllMetalPrices();
    } catch (error) {
      console.error('[Worker] Metal price worker error:', error);
    }
  }, METAL_PRICE_FETCH_INTERVAL_MS);
}

// Worker: Fetch forex rate daily using cron
function startForexWorker() {
  console.log(`[Worker] Starting forex worker (cron: ${FOREX_FETCH_CRON})`);
  
  // Fetch immediately on startup if no recent rate exists
  fetchAndStoreForexRate()
    .then(() => console.log('[Worker] Initial forex rate fetch completed'))
    .catch(err => console.error('[Worker] Initial forex rate fetch failed:', err));
  
  // Schedule daily updates
  cron.schedule(FOREX_FETCH_CRON, async () => {
    console.log('[Worker] Running scheduled forex rate fetch');
    try {
      await fetchAndStoreForexRate();
    } catch (error) {
      console.error('[Worker] Forex worker error:', error);
    }
  });
  
  console.log('[Worker] Forex worker scheduled successfully');
}

// Start server
function startServer() {
  app.listen(PORT, () => {
    console.log('========================================');
    console.log('Live Rates Service Started');
    console.log('========================================');
    console.log(`[Server] Listening on port ${PORT}`);
    console.log(`[Server] Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`[Server] API endpoint: http://localhost:${PORT}/api/prices/latest`);
    console.log('========================================');
    
    // Start workers
    startMetalPriceWorker();
    startForexWorker();
  });
}

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('[Server] SIGTERM received, shutting down gracefully...');
  
  if (metalPriceIntervalId) {
    clearInterval(metalPriceIntervalId);
  }
  
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('[Server] SIGINT received, shutting down gracefully...');
  
  if (metalPriceIntervalId) {
    clearInterval(metalPriceIntervalId);
  }
  
  process.exit(0);
});

// Start the server
startServer();
