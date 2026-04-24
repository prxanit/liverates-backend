// Database Types
export interface Metal {
  id: number;
  symbol: string;
  name: string;
  created_at: string;
}

export interface ForexRate {
  id: number;
  base_currency: string;
  target_currency: string;
  rate: number;
  fetched_at: string;
}

export interface MetalPrice {
  id: number;
  metal_id: number;
  price_usd_per_ounce: number;
  recorded_at: string;
  source: string;
  raw_payload: Record<string, any>;
  created_at: string;
}

// External API Response Types
export interface GoldAPIResponse {
  name: string;
  price: number;
  symbol: string;
  updatedAt: string;
  updatedAtReadable: string;
}

export interface ForexAPIResponse {
  result: string;
  base_code: string;
  conversion_rates: {
    USD: number;
    INR: number;
    [key: string]: number;
  };
}

// API Response Types
export interface PriceAPIResponse {
  gold: {
    usd_per_ounce: number;
    inr_per_gram_24k: number;
    inr_per_gram_22k: number;
    inr_per_gram_18k: number;
  };
  silver: {
    usd_per_ounce: number;
    inr_per_gram: number;
  };
  forex: {
    usd_inr: number;
  };
  timestamp: string;
}

// Constants
export const TROY_OUNCE_TO_GRAMS = 31.1034768;
export const PURITY_22K_MULTIPLIER = 0.916;
export const PURITY_18K_MULTIPLIER = 0.75;
