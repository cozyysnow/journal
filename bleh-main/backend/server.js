require('dotenv').config();
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth');
const entryRoutes = require('./routes/entries');
const watsonRoutes = require('./routes/watson');

const app = express();
const PORT = process.env.PORT || 5000;

// --- CORS ---
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:5500',
  'http://127.0.0.1:5500',
  'http://localhost:3000',
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, curl)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(null, true); // Allow all in case of misconfigured origins
    }
  },
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.raw({ type: 'audio/webm', limit: '10mb' }));

// --- API Routes ---
app.use('/api', authRoutes);
app.use('/api', entryRoutes);
app.use('/api', watsonRoutes);

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'Smart AI Journal API', timestamp: new Date().toISOString() });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// --- Global Error Handler ---
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
  console.log(`Smart AI Journal API running on port ${PORT}`);
});

module.exports = app;
