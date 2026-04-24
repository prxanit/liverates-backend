# Getting Started - Live Rates Service

## Quick Start Guide

### Starting the Live Rates Backend

1. Open a terminal in the `Live Rates` folder
2. Install dependencies (first time only):
   ```bash
   npm install
   ```
3. Start the service:
   ```bash
   npm run dev
   ```
4. Service will start on `http://localhost:3009`

### Starting the Frontend

1. Open a terminal in the `SchemeCustomerManager` folder
2. Start the Next.js development server:
   ```bash
   npm run dev
   ```
3. Frontend will start on `http://localhost:3000`
4. Navigate to `/live-rates` to see the live prices

## System Flow

### Data Collection Flow

```
┌─────────────────────────────────────────────────────────┐
│  External APIs                                          │
│  - Gold API (every 10 seconds)                         │
│  - Forex API (once daily)                              │
└──────────────────┬──────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────────────────────┐
│  Live Rates Service (localhost:3009)                    │
│  - Fetches XAU (Gold) and XAG (Silver) prices          │
│  - Fetches USD→INR exchange rate                        │
│  - Stores raw USD prices in Supabase                   │
└──────────────────┬──────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────────────────────┐
│  Supabase Database                                      │
│  - metals: XAU and XAG records                         │
│  - forex_rates: USD→INR conversion                      │
│  - metal_prices: Time-series price data                │
└─────────────────────────────────────────────────────────┘
```

### Frontend Display Flow

```
┌─────────────────────────────────────────────────────────┐
│  User visits /live-rates page                          │
└──────────────────┬──────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────────────────────┐
│  Next.js Server Component                               │
│  - Fetches: GET /api/prices/latest                     │
└──────────────────┬──────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────────────────────┐
│  Live Rates API (localhost:3009)                       │
│  - Reads latest metal prices from DB                   │
│  - Reads latest forex rate from DB                     │
│  - Computes INR conversions:                           │
│    • USD/oz → INR/oz (using forex)                     │
│    • INR/oz → INR/gram (÷ 31.1034768)                  │
│    • Gold purities: 24K, 22K (×0.916), 18K (×0.75)    │
│  - Returns JSON response                               │
└──────────────────┬──────────────────────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────────────────────┐
│  Frontend displays:                                     │
│  - Gold 24K: ₹X per 10 grams                           │
│  - Gold 22K: ₹Y per 10 grams                           │
│  - Silver: ₹Z per 10 grams                             │
│  - Per gram and per 100g conversions                   │
│  - Last updated timestamp                              │
│  - USD/INR forex rate                                  │
└─────────────────────────────────────────────────────────┘
```

## What Happens Behind the Scenes

### On Service Startup

1. **Supabase Connection**: Service connects to Supabase using service role key
2. **Initial Fetch**: Immediately fetches current prices and forex rate
3. **Worker Activation**: 
   - Metal price worker starts polling every 10 seconds
   - Forex worker schedules daily update at midnight

### During Operation

1. **Every 10 Seconds**:
   - Fetch Gold (XAU) price from API
   - Fetch Silver (XAG) price from API
   - Store both in `metal_prices` table with:
     - USD price per troy ounce
     - Timestamp from API
     - Full JSON response
     - Source identifier

2. **Once Daily (Midnight)**:
   - Fetch latest USD→INR rate
   - Store in `forex_rates` table

3. **When Frontend Requests Data**:
   - API reads latest record for each metal
   - API reads latest forex rate
   - Computes all INR conversions in real-time
   - Returns formatted JSON

### Price Computation Example

**Input:**
- Gold: $5,180.10 per troy ounce (from API)
- USD/INR: 92.2035 (from forex table)

**Computation:**
1. Convert to INR per ounce: 5,180.10 × 92.2035 = ₹477,610
2. Convert to INR per gram: 477,610 ÷ 31.1034768 = ₹15,359.80 (24K)
3. Calculate 22K: 15,359.80 × 0.916 = ₹14,069.58
4. Calculate 18K: 15,359.80 × 0.75 = ₹11,519.85

**Output to Frontend:**
```json
{
  "gold": {
    "usd_per_ounce": 5180.10,
    "inr_per_gram_24k": 15359.80,
    "inr_per_gram_22k": 14069.58,
    "inr_per_gram_18k": 11519.85
  }
}
```

## Verifying Everything Works

### Check Backend Health

```bash
curl http://localhost:3009/health
```

Expected response:
```json
{
  "status": "healthy",
  "timestamp": "2026-03-05T04:00:00Z",
  "service": "live-rates"
}
```

### Check Price Data

```bash
curl http://localhost:3009/api/prices/latest
```

Should return gold, silver, and forex data.

### Check Frontend

1. Visit `http://localhost:3000/live-rates`
2. You should see:
   - Live gold prices (24K, 22K) per 10 grams
   - Live silver prices per 10 grams
   - Last updated timestamp
   - USD/INR exchange rate
   - "Live data" indicator (not "Using fallback data")
   - Interactive candlestick chart with:
     - Metal selector (Gold/Silver buttons)
     - Interval selector (1m/5m/1h)
     - Real-time price visualization
     - Auto-updating every 10 seconds

## Troubleshooting

### Backend Issues

**Service won't start:**
- Check port 3009 is not in use
- Verify `.env` file exists with correct values

**"No data available" error:**
- Wait 10-15 seconds after startup for first fetch
- Check console logs for API errors
- Verify external APIs are accessible

### Frontend Issues

**Shows "Using fallback data":**
- Ensure backend is running on port 3009
- Check `NEXT_PUBLIC_LIVE_RATES_API_URL` in `.env`
- Restart Next.js dev server after changing `.env`

**Prices not updating:**
- Frontend caches are disabled (`cache: 'no-store'`)
- Refresh the page to get latest data
- Backend fetches new prices every 10 seconds

## Database Monitoring

### Check Recent Prices

Query metal_prices table:
```sql
SELECT m.name, m.symbol, mp.price_usd_per_ounce, mp.recorded_at 
FROM metal_prices mp 
JOIN metals m ON mp.metal_id = m.id 
ORDER BY mp.recorded_at DESC 
LIMIT 10;
```

### Check Forex Rate

Query forex_rates table:
```sql
SELECT * FROM forex_rates 
WHERE base_currency = 'USD' AND target_currency = 'INR' 
ORDER BY fetched_at DESC 
LIMIT 1;
```

## Key Configuration Files

- **Backend**: `Live Rates/.env` - Service and API configuration
- **Frontend**: `SchemeCustomerManager/.env` - API endpoint URL
- **Database**: Tables created via Supabase MCP (already done)
- **Chart Docs**: `Live Rates/CHART_SYSTEM.md` - Complete chart system documentation

## Stopping the Services

### Stop Backend

Press `Ctrl+C` in the Live Rates terminal

### Stop Frontend

Press `Ctrl+C` in the SchemeCustomerManager terminal

## Production Deployment Notes

When deploying to production:

1. **Backend**:
   - Build: `npm run build`
   - Start: `npm start`
   - Use process manager (PM2, systemd, etc.)
   - Set `NODE_ENV=production`

2. **Frontend**:
   - Update `NEXT_PUBLIC_LIVE_RATES_API_URL` to production URL
   - Redeploy to Vercel/hosting platform

3. **Database**:
   - Already configured in Supabase (no changes needed)
   - Consider setting up monitoring/alerts

---

**That's it!** The Live Rates system is now fully operational and feeding real-time precious metals prices to your frontend.
