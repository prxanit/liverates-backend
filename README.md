# Live Rates Service

A precious metals price tracking system that fetches live gold and silver prices, converts them to INR, and exposes an API endpoint for the SchemeCustomerManager frontend.

## System Architecture

### Components

1. **Price Ingestion Worker** - Background service that periodically fetches metal prices
2. **Supabase PostgreSQL** - Time-series database storing prices and forex rates
3. **REST API** - Single endpoint exposing computed INR prices to the frontend

### Data Flow

```
External APIs → Worker Service → Supabase → API Endpoint → Frontend
```

## Database Schema

### Tables

#### metals
Stores information about precious metals being tracked.

| Column | Type | Description |
|--------|------|-------------|
| id | BIGINT | Primary key |
| symbol | TEXT | Metal symbol (XAU, XAG) |
| name | TEXT | Metal name (Gold, Silver) |
| created_at | TIMESTAMPTZ | Creation timestamp |

#### forex_rates
Stores USD to INR exchange rates fetched daily.

| Column | Type | Description |
|--------|------|-------------|
| id | BIGINT | Primary key |
| base_currency | TEXT | Base currency (USD) |
| target_currency | TEXT | Target currency (INR) |
| rate | NUMERIC | Exchange rate |
| fetched_at | TIMESTAMPTZ | Fetch timestamp |

#### metal_prices
Time-series table storing raw USD prices per troy ounce.

| Column | Type | Description |
|--------|------|-------------|
| id | BIGINT | Primary key |
| metal_id | BIGINT | Foreign key to metals |
| price_usd_per_ounce | NUMERIC | USD price per troy ounce |
| recorded_at | TIMESTAMPTZ | Price timestamp from API |
| source | TEXT | Data source (gold-api) |
| raw_payload | JSONB | Full API response |
| created_at | TIMESTAMPTZ | Database insert timestamp |

**Index:** `idx_metal_prices_metal_recorded` on `(metal_id, recorded_at DESC)`

## External Data Sources

### Gold & Silver Prices
- **API:** https://api.gold-api.com/price/{SYMBOL}
- **Symbols:** XAU (Gold), XAG (Silver)
- **Unit:** USD per troy ounce (1 troy ounce = 31.1034768 grams)
- **Fetch Interval:** Every 10 seconds

### Forex Rates
- **API:** https://v6.exchangerate-api.com/v6/{API_KEY}/latest/USD
- **Rate:** USD to INR conversion
- **Fetch Interval:** Once daily (midnight)

## Price Conversion Formulas

### USD to INR
```
price_inr_ounce = price_usd_ounce × usd_inr_rate
```

### Troy Ounce to Grams
```
price_inr_gram = price_inr_ounce ÷ 31.1034768
```

### Gold Purity Conversions
```
24K = base price
22K = 24K × 0.916
18K = 24K × 0.75
```

## API Endpoints

### GET /api/prices/latest

Returns the latest metal prices with computed INR values.

### GET /api/candles

Returns candlestick data for TradingView-style charts.

**Parameters:**
- `metal`: `gold` or `silver` (required)
- `interval`: `1m`, `5m`, or `1h` (required)
- `limit`: Number of candles (default: 300, max: 500)

**Example:**
```
GET /api/candles?metal=gold&interval=1m&limit=300
```

See [CHART_SYSTEM.md](./CHART_SYSTEM.md) for complete chart documentation.

**Response Format:**
```json
{
  "gold": {
    "usd_per_ounce": 5193.00,
    "inr_per_gram_24k": 15392.00,
    "inr_per_gram_22k": 14099.00,
    "inr_per_gram_18k": 11544.00
  },
  "silver": {
    "usd_per_ounce": 26.84,
    "inr_per_gram": 79.60
  },
  "forex": {
    "usd_inr": 92.2035
  },
  "timestamp": "2026-03-05T03:04:46Z"
}
```

### GET /health

Health check endpoint.

**Response:**
```json
{
  "status": "healthy",
  "timestamp": "2026-03-05T03:04:46Z",
  "service": "live-rates"
}
```

## Installation & Setup

### Prerequisites
- Node.js >= 18.x
- npm or yarn
- Supabase account with configured database

### Environment Variables

Create a `.env` file with the following variables:

```env
# Server Configuration
PORT=3009
NODE_ENV=development

# Supabase Configuration
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key

# External API Configuration
GOLD_API_BASE_URL=https://api.gold-api.com/price
FOREX_API_KEY=your_forex_api_key
FOREX_API_BASE_URL=https://v6.exchangerate-api.com/v6

# Worker Configuration
METAL_PRICE_FETCH_INTERVAL_MS=10000
FOREX_FETCH_CRON=0 0 * * *
```

### Install Dependencies

```bash
npm install
```

### Start Development Server

```bash
npm run dev
```

The service will start on `http://localhost:3009`

### Build for Production

```bash
npm run build
npm start
```

## Service Flow

### Startup Sequence

1. Server initializes on port 3009
2. Supabase client connects using service role key
3. Metal price worker starts:
   - Fetches XAU and XAG prices immediately
   - Schedules recurring fetch every 10 seconds
4. Forex worker starts:
   - Fetches USD→INR rate immediately
   - Schedules daily fetch at midnight
5. API endpoints become available

### Worker Operations

#### Metal Price Worker
- Queries `metals` table for all tracked metals
- For each metal (XAU, XAG):
  - Fetches current price from Gold API
  - Stores raw USD price in `metal_prices` table
  - Logs success/failure
- Runs every 10 seconds

#### Forex Worker
- Fetches USD to INR rate from Exchange Rate API
- Stores rate in `forex_rates` table
- Runs once daily at midnight (configurable via cron)

### API Request Flow

When `/api/prices/latest` is called:

1. Fetch all metals from `metals` table
2. Get latest forex rate from `forex_rates`
3. Find gold (XAU) and silver (XAG) metals
4. Get latest price for each metal from `metal_prices`
5. Convert USD per ounce → INR per ounce (using forex rate)
6. Convert INR per ounce → INR per gram (÷ 31.1034768)
7. Calculate gold purity prices (22K, 18K)
8. Return formatted JSON response

## Testing

### Test API Endpoint

```bash
curl http://localhost:3009/api/prices/latest
```

### Test Health Check

```bash
curl http://localhost:3009/health
```

### Monitor Logs

The service logs all operations:
- `[Server]` - Server startup and shutdown
- `[HTTP]` - HTTP requests
- `[Worker]` - Worker operations
- `[Metal Price]` - Price fetching and storage
- `[Forex]` - Forex rate operations
- `[API]` - API endpoint processing
- `[Supabase]` - Database operations

## Frontend Integration

### Environment Variable

Add to `SchemeCustomerManager/.env`:

```env
NEXT_PUBLIC_LIVE_RATES_API_URL=http://localhost:3009/api/prices/latest
```

### Features

The frontend includes:

1. **Live Price Cards**
   - Current gold (24K, 22K) and silver prices
   - Price per gram and per 10 grams
   - Change indicators with percentages

2. **Interactive Charts**
   - TradingView-style candlestick charts
   - Metal selector (Gold/Silver)
   - Interval selector (1m/5m/1h)
   - Auto-refresh every 10 seconds
   - Mobile-first responsive design

See the `/live-rates` page at `http://localhost:3000/live-rates`

## Optimization Notes

1. **No Derived Values in Database**
   - Only raw USD prices are stored
   - INR conversions computed on-demand
   - Reduces storage and keeps data source of truth

2. **Indexed Queries**
   - `metal_prices` has compound index on `(metal_id, recorded_at DESC)`
   - Enables fast latest price lookups

3. **Efficient Forex Updates**
   - Forex rates update once daily (data source updates daily)
   - Avoids unnecessary API calls

4. **Error Handling**
   - Workers continue on individual metal failures
   - API returns detailed error messages
   - Graceful shutdown on SIGTERM/SIGINT

## Troubleshooting

### Worker Not Fetching Data
- Check external API connectivity
- Verify API keys in `.env`
- Check console logs for errors

### API Returns "No data available"
- Ensure workers have run at least once
- Check Supabase connection
- Verify database tables exist and have seed data

### Database Connection Errors
- Verify `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
- Check Supabase project is active
- Verify Row Level Security policies allow service role access

## License

ISC
