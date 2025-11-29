// server.js
const express = require("express");
const axios = require("axios");
const cors = require("cors");
const admin = require("firebase-admin");
require("dotenv").config(); // For environment variables

// -------------------------
// Initialize Firebase
// -------------------------
// Option 1: Using JSON file (for local development)
// const serviceAccount = require("./serviceAccountKey.json");
// admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });

// Option 2: Using environment variable (safer for deployment)
admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_KEY))
});

const db = admin.firestore();

// -------------------------
// Express setup
// -------------------------
const app = express();
app.use(cors());
app.use(express.json());

// -------------------------
// Helper: Fetch CMC API
// -------------------------
async function fetchCMC(endpoint, apiKey, params = {}) {
    try {
        const response = await axios.get(`https://pro-api.coinmarketcap.com/v1${endpoint}`, {
            headers: {
                "X-CMC_PRO_API_KEY": apiKey,
                Accept: "application/json",
            },
            params,
        });
        return response.data;
    } catch (error) {
        console.error(`Error fetching ${endpoint}:`, error.message);
        return { error: error.message };
    }
}

// -------------------------
// POST /save-api-key
// Body: { userId: "user123", apiKey: "CMC_KEY" }
// -------------------------
app.post("/save-api-key", async(req, res) => {
    const { userId, apiKey } = req.body;
    if (!userId || !apiKey) return res.status(400).json({ error: "Missing userId or apiKey" });

    try {
        await db.collection("users").doc(userId).set({ cmc_api_key: apiKey }, { merge: true });
        res.json({ message: "API key saved successfully" });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to save API key" });
    }
});

// -------------------------
// GET /check-api-key/:userId
// Check if user has API key configured
// -------------------------
app.get("/check-api-key/:userId", async(req, res) => {
    const { userId } = req.params;
    if (!userId) return res.status(400).json({ error: "Missing userId" });

    try {
        const doc = await db.collection("users").doc(userId).get();
        if (!doc.exists) {
            return res.json({ exists: false, message: "API key not configured" });
        }

        const data = doc.data();
        const hasApiKey = data && data.cmc_api_key && data.cmc_api_key.trim() !== "";

        res.json({
            exists: hasApiKey,
            message: hasApiKey ? "API key is configured" : "API key not configured"
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to check API key", exists: false });
    }
});

// -------------------------
// GET /get-api-key/:userId
// -------------------------
app.get("/get-api-key/:userId", async(req, res) => {
    const { userId } = req.params;
    try {
        const doc = await db.collection("users").doc(userId).get();
        if (!doc.exists) return res.status(404).json({ error: "API key not found" });
        res.json({ apiKey: doc.data().cmc_api_key });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to get API key" });
    }
});

// -------------------------
// Middleware to get user API key
// -------------------------
async function getUserApiKey(req, res, next) {
    const userId = req.params.userId || req.query.userId;
    if (!userId) return res.status(400).json({ error: "Missing userId" });

    try {
        const doc = await db.collection("users").doc(userId).get();
        if (!doc.exists) return res.status(404).json({ error: "User API key not found" });
        req.apiKey = doc.data().cmc_api_key;
        next();
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Failed to fetch user API key" });
    }
}

// -------------------------
// GET /top-cryptos/:userId
// -------------------------
app.get("/top-cryptos/:userId", getUserApiKey, async(req, res) => {
    const limit = req.query.limit || "10";
    const data = await fetchCMC("/cryptocurrency/listings/latest", req.apiKey, {
        start: "1",
        limit: limit,
        convert: "USD",
    });
    if (data.error) return res.status(500).json(data);

    const topCoins = data.data.map((coin) => ({
        id: coin.id,
        name: coin.name,
        symbol: coin.symbol,
        price: coin.quote.USD.price.toFixed(2),
        market_cap: coin.quote.USD.market_cap.toFixed(2),
        volume_24h: coin.quote.USD.volume_24h.toFixed(2),
        change_24h: coin.quote.USD.percent_change_24h.toFixed(2),
    }));

    res.json(topCoins);
});

// -------------------------
// GET /crypto-quote/:userId?symbol=BTC,ETH
// -------------------------
app.get("/crypto-quote/:userId", getUserApiKey, async(req, res) => {
    const symbols = req.query.symbol || "BTC";
    const data = await fetchCMC("/cryptocurrency/quotes/latest", req.apiKey, { symbol: symbols, convert: "USD" });
    if (data.error) return res.status(500).json(data);

    const result = {};
    for (const key in data.data) {
        const coin = data.data[key];
        result[coin.symbol] = {
            id: coin.id,
            name: coin.name,
            price: coin.quote.USD.price.toFixed(2),
            market_cap: coin.quote.USD.market_cap.toFixed(2),
            volume_24h: coin.quote.USD.volume_24h.toFixed(2),
            change_1h: coin.quote.USD.percent_change_1h.toFixed(2),
            change_24h: coin.quote.USD.percent_change_24h.toFixed(2),
            change_7d: coin.quote.USD.percent_change_7d.toFixed(2),
        };
    }

    res.json(result);
});

// -------------------------
// GET /crypto-info/:userId?symbol=BTC,ETH
// -------------------------
app.get("/crypto-info/:userId", getUserApiKey, async(req, res) => {
    const symbols = req.query.symbol || "BTC";
    const data = await fetchCMC("/cryptocurrency/info", req.apiKey, { symbol: symbols });
    if (data.error) return res.status(500).json(data);

    const result = {};
    for (const key in data.data) {
        const coin = data.data[key];

        // Initialize website variable
        let website = "";
        if (coin.urls && coin.urls.website && coin.urls.website.length > 0) {
            website = coin.urls.website[0];
        }

        result[coin.symbol] = {
            id: coin.id,
            name: coin.name,
            symbol: coin.symbol,
            description: coin.description || "",
            website: website,
            logo: coin.logo,
            date_launched: coin.date_launched,
            tags: coin.tags || [],
        };
    }
    res.json(result);
});

// -------------------------
// GET /crypto-map/:userId
// -------------------------
app.get("/crypto-map/:userId", getUserApiKey, async(req, res) => {
    const data = await fetchCMC("/cryptocurrency/map", req.apiKey, { limit: 100 });
    if (data.error) return res.status(500).json(data);

    const simplifiedMap = data.data.map((coin) => ({
        id: coin.id,
        name: coin.name,
        symbol: coin.symbol,
        slug: coin.slug,
    }));

    res.json(simplifiedMap);
});

// -------------------------
// GET /global-metrics/:userId
// -------------------------
app.get("/global-metrics/:userId", getUserApiKey, async(req, res) => {
    const data = await fetchCMC("/global-metrics/quotes/latest", req.apiKey);
    if (data.error) return res.status(500).json(data);

    const metrics = data.data;
    const result = {
        total_market_cap: metrics.quote.USD.total_market_cap.toFixed(2),
        total_volume_24h: metrics.quote.USD.total_volume_24h.toFixed(2),
        bitcoin_dominance: metrics.btc_dominance.toFixed(2),
        ethereum_dominance: metrics.eth_dominance.toFixed(2),
        active_cryptocurrencies: metrics.active_cryptocurrencies,
        total_cryptocurrencies: metrics.total_cryptocurrencies,
        active_market_pairs: metrics.active_market_pairs,
        active_exchanges: metrics.active_exchanges,
    };

    res.json(result);
});

// -------------------------
// Health check
// -------------------------
app.get("/health", (req, res) => {
    res.json({ status: "healthy", timestamp: new Date().toISOString() });
});

// -------------------------
// Root
// -------------------------
app.get("/", (req, res) => {
    res.json({
        message: "Crypto API Server is running!",
        endpoints: {
            "POST /save-api-key": "Save user API key",
            "GET /check-api-key/:userId": "Check if user has API key",
            "GET /get-api-key/:userId": "Get user API key",
            "GET /top-cryptos/:userId": "Top cryptocurrencies (default 10, use ?limit=20 for more)",
            "GET /crypto-quote/:userId?symbol=BTC,ETH": "Quotes",
            "GET /crypto-info/:userId?symbol=BTC,ETH": "Info",
            "GET /crypto-map/:userId": "Crypto map",
            "GET /global-metrics/:userId": "Global metrics",
            "GET /health": "Health check",
        },
    });
});

// -------------------------
// Start server
// -------------------------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
