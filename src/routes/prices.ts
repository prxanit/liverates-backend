import { Router, Request, Response } from 'express';
import { supabase } from '../lib/supabase';
import { getLatestMetalPrice } from '../services/metalPriceService';
import { getLatestForexRate } from '../services/forexService';
import {
  TROY_OUNCE_TO_GRAMS,
  PURITY_22K_MULTIPLIER,
  PURITY_18K_MULTIPLIER,
  type PriceAPIResponse,
  type Metal,
} from '../types';

const router = Router();

/**
 * GET /api/prices/latest
 * 
 * Returns the latest metal prices with INR conversions
 * Computes real-time conversions from stored USD prices and forex rates
 */
router.get('/latest', async (req: Request, res: Response) => {
  try {
    console.log('[API] Request received for /api/prices/latest');
    
    // Step 1: Fetch all metals from database
    const { data: metals, error: metalsError } = await supabase
      .from('metals')
      .select('*')
      .order('id');
    
    if (metalsError) {
      throw metalsError;
    }
    
    if (!metals || metals.length === 0) {
      return res.status(500).json({ error: 'No metals configured in database' });
    }
    
    // Step 2: Get latest forex rate
    const forexRate = await getLatestForexRate();
    
    if (!forexRate) {
      return res.status(500).json({ error: 'No forex rate available' });
    }
    
    const usdToInr = Number(forexRate.rate);
    
    // Step 3: Find gold and silver metals
    const goldMetal = (metals as Metal[]).find(m => m.symbol === 'XAU');
    const silverMetal = (metals as Metal[]).find(m => m.symbol === 'XAG');
    
    if (!goldMetal || !silverMetal) {
      return res.status(500).json({ error: 'Gold or Silver metal not found in database' });
    }
    
    // Step 4: Get latest prices for both metals
    const goldPrice = await getLatestMetalPrice(goldMetal.id);
    const silverPrice = await getLatestMetalPrice(silverMetal.id);
    
    if (!goldPrice || !silverPrice) {
      return res.status(500).json({ error: 'Metal prices not available. Worker may not have fetched data yet.' });
    }
    
    // Step 5: Convert prices to INR per gram
    const goldUsdPerOunce = Number(goldPrice.price_usd_per_ounce);
    const silverUsdPerOunce = Number(silverPrice.price_usd_per_ounce);
    
    // Convert USD per ounce to INR per ounce
    const goldInrPerOunce = goldUsdPerOunce * usdToInr;
    const silverInrPerOunce = silverUsdPerOunce * usdToInr;
    
    // Convert INR per ounce to INR per gram
    const goldInrPerGram24k = goldInrPerOunce / TROY_OUNCE_TO_GRAMS;
    const silverInrPerGram = silverInrPerOunce / TROY_OUNCE_TO_GRAMS;
    
    // Calculate different purity prices for gold
    const goldInrPerGram22k = goldInrPerGram24k * PURITY_22K_MULTIPLIER;
    const goldInrPerGram18k = goldInrPerGram24k * PURITY_18K_MULTIPLIER;
    
    // Step 6: Determine the most recent timestamp
    const goldTimestamp = new Date(goldPrice.recorded_at);
    const silverTimestamp = new Date(silverPrice.recorded_at);
    const latestTimestamp = goldTimestamp > silverTimestamp ? goldTimestamp : silverTimestamp;
    
    // Step 7: Build response
    const response: PriceAPIResponse = {
      gold: {
        usd_per_ounce: Math.round(goldUsdPerOunce * 100) / 100,
        inr_per_gram_24k: Math.round(goldInrPerGram24k * 100) / 100,
        inr_per_gram_22k: Math.round(goldInrPerGram22k * 100) / 100,
        inr_per_gram_18k: Math.round(goldInrPerGram18k * 100) / 100,
      },
      silver: {
        usd_per_ounce: Math.round(silverUsdPerOunce * 100) / 100,
        inr_per_gram: Math.round(silverInrPerGram * 100) / 100,
      },
      forex: {
        usd_inr: Math.round(usdToInr * 10000) / 10000,
      },
      timestamp: latestTimestamp.toISOString(),
    };
    
    console.log('[API] Returning price data:', JSON.stringify(response, null, 2));
    
    res.json(response);
  } catch (error) {
    console.error('[API] Error in /api/prices/latest:', error);
    res.status(500).json({ error: 'Internal server error', details: String(error) });
  }
});

export default router;
