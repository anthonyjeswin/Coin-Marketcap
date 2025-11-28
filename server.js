// server.js
const express = require("express");
const axios = require("axios");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

// Replace with your CoinMarketCap API key
const CMC_API_KEY = process.env.CMC_API_KEY;
const CMC_BASE_URL = "https://pro-api.coinmarketcap.com/v1";

// Helper function to call CoinMarketCap API
async function fetchCMC(endpoint, params = {}) {
    try {
        const response = await axios.get(`${CMC_BASE_URL}${endpoint}`, {
            headers: {
                "X-CMC_PRO_API_KEY": CMC_API_KEY,
                "Accept": "application/json"
            },
            params: params
        });
        return response.data;
    } catch (error) {
        console.error(`Error fetching ${endpoint}:`, error.message);
        return { error: error.message };
    }
}

// 1️⃣ Top 10 Cryptocurrencies
app.get("/top-cryptos", async(req, res) => {
    const data = await fetchCMC("/cryptocurrency/listings/latest", {
        start: "1",
        limit: "10",
        convert: "USD"
    });

    if (data.error) return res.status(500).json(data);

    const topCoins = data.data.map(coin => ({
        id: coin.id,
        name: coin.name,
        symbol: coin.symbol,
        price: coin.quote.USD.price.toFixed(2),
        market_cap: coin.quote.USD.market_cap.toFixed(2),
        volume_24h: coin.quote.USD.volume_24h.toFixed(2)
    }));

    res.json(topCoins);
});

// 2️⃣ Quotes for specific cryptos
app.get("/crypto-quote", async(req, res) => {
    // Example: /crypto-quote?symbol=BTC,ETH
    const symbols = req.query.symbol || "BTC";
    const data = await fetchCMC("/cryptocurrency/quotes/latest", { symbol: symbols });

    if (data.error) return res.status(500).json(data);

    const result = {};
    for (const key in data.data) {
        const coin = data.data[key];
        result[coin.symbol] = {
            id: coin.id,
            name: coin.name,
            price: coin.quote.USD.price.toFixed(2),
            market_cap: coin.quote.USD.market_cap.toFixed(2),
            volume_24h: coin.quote.USD.volume_24h.toFixed(2)
        };
    }
    res.json(result);
});

// 3️⃣ Crypto metadata (info)
app.get("/crypto-info", async(req, res) => {
    // Example: /crypto-info?symbol=BTC,ETH
    const symbols = req.query.symbol || "BTC";
    const data = await fetchCMC("/cryptocurrency/info", { symbol: symbols });

    if (data.error) return res.status(500).json(data);

    const result = {};
    for (const key in data.data) {
        const coin = data.data[key];
        result[coin.symbol] = {
            id: coin.id,
            name: coin.name,
            description: coin.description,
            website: coin.urls.website[0] || "",
            logo: coin.logo
        };
    }
    res.json(result);
});

// 4️⃣ Crypto map (ID list)
app.get("/crypto-map", async(req, res) => {
    const data = await fetchCMC("/cryptocurrency/map");

    if (data.error) return res.status(500).json(data);

    res.json(data.data); // full list of coins with id, symbol, name
});

// 5️⃣ Global market metrics
app.get("/global-metrics", async(req, res) => {
    const data = await fetchCMC("/global-metrics/quotes/latest");

    if (data.error) return res.status(500).json(data);

    res.json(data.data);
});

// Start server
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});