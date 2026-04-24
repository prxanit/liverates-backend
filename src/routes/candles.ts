import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';

const router = Router();

const DEFAULT_CANDLE_LIMIT = 1200;
const MAX_CANDLES = 2000;
const FETCH_MULTIPLIER = 4;


/**
 * Candlestick interval type
 */
type Interval = '1m' | '5m' | '1h';

/**
 * Candlestick data structure
 */
interface Candle {
  time: number; // UNIX timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/**
 * Get interval in minutes
 */
function getIntervalMinutes(interval: Interval): number {
  switch (interval) {
    case '1m': return 1;
    case '5m': return 5;
    case '1h': return 60;
    default: return 1;
  }
}

/**
 * GET /api/candles
 * 
 * Returns candlestick data for TradingView-style charts
 * 
 * Query Parameters:
 * - metal: 'gold' or 'silver' (required)
 * - interval: '1m', '5m', or '1h' (required)
 * - limit: number of candles to return (default: 1200, max: 2000)
 * - from: optional ISO timestamp to bootstrap the window
 * - to: optional ISO timestamp to cap the window
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    console.log('[Candles API] Request received:', req.query);
    
    // Validate parameters
    const metal = (req.query.metal as string)?.toLowerCase();
    const interval = req.query.interval as Interval;
    const requestedLimit = parseInt(req.query.limit as string) || DEFAULT_CANDLE_LIMIT;
    const limit = Math.min(Math.max(requestedLimit, 1), MAX_CANDLES);
    
    // Validate metal
    if (!metal || !['gold', 'silver'].includes(metal)) {
      return res.status(400).json({ 
        error: 'Invalid metal parameter. Must be "gold" or "silver"' 
      });
    }
    
    // Validate interval
    if (!interval || !['1m', '5m', '1h'].includes(interval)) {
      return res.status(400).json({ 
        error: 'Invalid interval parameter. Must be "1m", "5m", or "1h"' 
      });
    }
    
    // Map metal name to symbol
    const metalSymbol = metal === 'gold' ? 'XAU' : 'XAG';
    
    // Get metal ID from metals table
    const { data: metalData, error: metalError } = await supabase
      .from('metals')
      .select('id')
      .eq('symbol', metalSymbol)
      .single();
    
    if (metalError || !metalData) {
      console.error('[Candles API] Metal not found:', metalSymbol);
      return res.status(404).json({ error: `Metal ${metal} not found` });
    }
    
    const metalId = metalData.id;
    
    // Calculate time range based on interval and limit
    const intervalMinutes = getIntervalMinutes(interval);
    const now = new Date();
    const toTimestamp = (() => {
      if (req.query.to) {
        const parsed = new Date(req.query.to as string);
        if (!Number.isNaN(parsed.getTime())) {
          return parsed;
        }
      }
      return now;
    })();

    const estimatedWindowMs = limit * intervalMinutes * 60 * 1000;
    const fallbackWindowMs = Math.max(estimatedWindowMs, intervalMinutes * 60 * 1000 * 120);

    const fromTimestamp = (() => {
      if (req.query.from) {
        const parsed = new Date(req.query.from as string);
        if (!Number.isNaN(parsed.getTime())) {
          return parsed;
        }
      }
      return new Date(toTimestamp.getTime() - fallbackWindowMs);
    })();

    if (fromTimestamp > toTimestamp) {
      console.warn('[Candles API] `from` is after `to`, adjusting window');
      fromTimestamp.setTime(toTimestamp.getTime() - fallbackWindowMs);
    }

    console.log(
      `[Candles API] Fetching ${metal} prices between ${fromTimestamp.toISOString()} and ${toTimestamp.toISOString()}`
    );
    
    // Fetch raw price data from metal_prices
    const fetchLimit = Math.min(limit * FETCH_MULTIPLIER, 10000);

    const { data: priceData, error: priceError } = await supabase
      .from('metal_prices')
      .select('price_usd_per_ounce, recorded_at')
      .eq('metal_id', metalId)
      .gte('recorded_at', fromTimestamp.toISOString())
      .lte('recorded_at', toTimestamp.toISOString())
      .order('recorded_at', { ascending: true })
      .range(0, fetchLimit - 1);
    
    console.log(`[Candles API] Retrieved ${priceData?.length ?? 0} records (query limit ${fetchLimit})`);
    
    if (priceError) {
      console.error('[Candles API] Error fetching prices:', priceError);
      return res.status(500).json({ error: 'Failed to fetch price data' });
    }
    
    if (!priceData || priceData.length === 0) {
      console.log('[Candles API] No price data found');
      return res.json({ candles: [] });
    }
    
    console.log(`[Candles API] Found ${priceData.length} raw price records`);
    
    // Aggregate into candlesticks
    const candles = aggregateCandles(priceData, interval, limit);
    
    console.log(`[Candles API] Returning ${candles.length} candles`);
    
    res.json({ candles });
  } catch (error) {
    console.error('[Candles API] Error:', error);
    res.status(500).json({ error: 'Internal server error', details: String(error) });
  }
});

/**
 * Aggregate raw price data into candlesticks
 */
function aggregateCandles(
  priceData: Array<{ price_usd_per_ounce: number; recorded_at: string }>,
  interval: Interval,
  limit: number
): Candle[] {
  const intervalMs = getIntervalMinutes(interval) * 60 * 1000;
  const candleMap = new Map<number, { prices: number[]; timestamps: Date[] }>();
  
  // Group prices into time buckets
  for (const record of priceData) {
    const timestamp = new Date(record.recorded_at);
    const bucketTime = Math.floor(timestamp.getTime() / intervalMs) * intervalMs;
    
    if (!candleMap.has(bucketTime)) {
      candleMap.set(bucketTime, { prices: [], timestamps: [] });
    }
    
    const bucket = candleMap.get(bucketTime)!;
    bucket.prices.push(Number(record.price_usd_per_ounce));
    bucket.timestamps.push(timestamp);
  }
  
  // Convert buckets to candles
  const candles: Candle[] = [];
  
  for (const [bucketTime, bucket] of candleMap.entries()) {
    if (bucket.prices.length === 0) continue;
    
    // Sort prices by timestamp to get proper open/close
    const sortedData = bucket.prices.map((price, i) => ({
      price,
      timestamp: bucket.timestamps[i]
    })).sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    
    const prices = sortedData.map(d => d.price);
    
    candles.push({
      time: Math.floor(bucketTime / 1000), // Convert to UNIX seconds
      open: prices[0],
      high: Math.max(...prices),
      low: Math.min(...prices),
      close: prices[prices.length - 1],
      volume: 0 // Spot prices have no volume
    });
  }
  
  // Sort by time and limit
  candles.sort((a, b) => a.time - b.time);
  
  // Return last N candles
  return candles.slice(-limit);
}

export default router;
