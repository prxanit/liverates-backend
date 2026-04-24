import { supabase } from '../lib/supabase';
import type { GoldAPIResponse, Metal } from '../types';

// Configuration from environment
const GOLD_API_BASE_URL = process.env.GOLD_API_BASE_URL || 'https://api.gold-api.com/price';

/**
 * Fetches current price for a specific metal from Gold API
 * @param symbol - Metal symbol (XAU for gold, XAG for silver)
 * @returns Price data from the external API
 */
export async function fetchMetalPriceFromAPI(symbol: string): Promise<GoldAPIResponse> {
  const url = `${GOLD_API_BASE_URL}/${symbol}`;
  
  console.log(`[Metal Price] Fetching ${symbol} from ${url}`);
  
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`Failed to fetch ${symbol} price: ${response.statusText}`);
  }
  
  const data: GoldAPIResponse = await response.json();
  console.log(`[Metal Price] Received ${symbol}: $${data.price}/oz at ${data.updatedAt}`);
  
  return data;
}

/**
 * Stores metal price in Supabase database
 * @param metalId - ID of the metal in the metals table
 * @param priceData - Price data from external API
 */
export async function storeMetalPrice(metalId: number, priceData: GoldAPIResponse): Promise<void> {
  const { data, error } = await supabase
    .from('metal_prices')
    .insert({
      metal_id: metalId,
      price_usd_per_ounce: priceData.price,
      recorded_at: priceData.updatedAt,
      source: 'gold-api',
      raw_payload: priceData,
    });
  
  if (error) {
    console.error(`[Metal Price] Error storing ${priceData.symbol}:`, error);
    throw error;
  }
  
  console.log(`[Metal Price] Stored ${priceData.symbol} price: $${priceData.price}/oz`);
}

/**
 * Fetches and stores prices for all metals
 */
export async function fetchAndStoreAllMetalPrices(): Promise<void> {
  try {
    // Get all metals from database
    const { data: metals, error: metalsError } = await supabase
      .from('metals')
      .select('*')
      .order('id');
    
    if (metalsError) {
      throw metalsError;
    }
    
    if (!metals || metals.length === 0) {
      console.warn('[Metal Price] No metals found in database');
      return;
    }
    
    // Fetch and store price for each metal
    for (const metal of metals as Metal[]) {
      try {
        const priceData = await fetchMetalPriceFromAPI(metal.symbol);
        await storeMetalPrice(metal.id, priceData);
      } catch (error) {
        console.error(`[Metal Price] Error processing ${metal.symbol}:`, error);
        // Continue with next metal even if one fails
      }
    }
    
    console.log('[Metal Price] Successfully fetched and stored all metal prices');
  } catch (error) {
    console.error('[Metal Price] Error in fetchAndStoreAllMetalPrices:', error);
    throw error;
  }
}

/**
 * Gets the latest metal price from database
 * @param metalId - ID of the metal
 * @returns Latest price record or null
 */
export async function getLatestMetalPrice(metalId: number) {
  const { data, error } = await supabase
    .from('metal_prices')
    .select('*')
    .eq('metal_id', metalId)
    .order('recorded_at', { ascending: false })
    .limit(1)
    .single();
  
  if (error) {
    console.error(`[Metal Price] Error fetching latest price for metal ${metalId}:`, error);
    return null;
  }
  
  return data;
}
