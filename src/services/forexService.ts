import { supabase } from '../lib/supabase';
import type { ForexAPIResponse } from '../types';

// Configuration from environment
const FOREX_API_KEY = process.env.FOREX_API_KEY || '0e6c90308054dffe6d6b68ad';
const FOREX_API_BASE_URL = process.env.FOREX_API_BASE_URL || 'https://v6.exchangerate-api.com/v6';

/**
 * Fetches current USD to INR exchange rate from external API
 * @returns Exchange rate data
 */
export async function fetchForexRateFromAPI(): Promise<ForexAPIResponse> {
  const url = `${FOREX_API_BASE_URL}/${FOREX_API_KEY}/latest/USD`;
  
  console.log(`[Forex] Fetching USD to INR rate from ${url}`);
  
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`Failed to fetch forex rate: ${response.statusText}`);
  }
  
  const data: ForexAPIResponse = await response.json();
  
  if (data.result !== 'success') {
    throw new Error(`Forex API returned unsuccessful result: ${data.result}`);
  }
  
  console.log(`[Forex] Received USD to INR rate: ${data.conversion_rates.INR}`);
  
  return data;
}

/**
 * Stores forex rate in Supabase database
 * @param rate - Exchange rate value
 */
export async function storeForexRate(rate: number): Promise<void> {
  const { data, error } = await supabase
    .from('forex_rates')
    .insert({
      base_currency: 'USD',
      target_currency: 'INR',
      rate: rate,
      fetched_at: new Date().toISOString(),
    });
  
  if (error) {
    console.error('[Forex] Error storing forex rate:', error);
    throw error;
  }
  
  console.log(`[Forex] Stored USD to INR rate: ${rate}`);
}

/**
 * Fetches and stores the latest forex rate
 */
export async function fetchAndStoreForexRate(): Promise<void> {
  try {
    const forexData = await fetchForexRateFromAPI();
    await storeForexRate(forexData.conversion_rates.INR);
    console.log('[Forex] Successfully fetched and stored forex rate');
  } catch (error) {
    console.error('[Forex] Error in fetchAndStoreForexRate:', error);
    throw error;
  }
}

/**
 * Gets the latest forex rate from database
 * @returns Latest forex rate record or null
 */
export async function getLatestForexRate() {
  const { data, error } = await supabase
    .from('forex_rates')
    .select('*')
    .eq('base_currency', 'USD')
    .eq('target_currency', 'INR')
    .order('fetched_at', { ascending: false })
    .limit(1)
    .single();
  
  if (error) {
    console.error('[Forex] Error fetching latest forex rate:', error);
    return null;
  }
  
  return data;
}
