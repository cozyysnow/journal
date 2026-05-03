const express = require('express');
const authMiddleware = require('../middleware/auth');
const { transcribe } = require('../services/stt');
const { analyzeText } = require('../services/nlu');
const { synthesize } = require('../services/tts');

const router = express.Router();

/**
 * POST /api/stt
 * Transcribe audio to text using IBM Watson STT.
 * Expects raw audio/webm body.
 */
router.post('/stt', authMiddleware, async (req, res) => {
  try {
    if (!req.body || req.body.length === 0) {
      return res.status(400).json({ error: 'Audio data is required' });
    }

    const transcript = await transcribe(req.body);
    res.json({ transcript });
  } catch (err) {
    console.error('STT error:', err);

    if (err.status === 422) {
      return res.status(422).json({ error: err.message || 'No speech detected' });
    }
    res.status(502).json({ error: 'STT service unavailable' });
  }
});

/**
 * POST /api/nlu
 * Analyze text for sentiment and emotions using IBM Watson NLU.
 */
router.post('/nlu', authMiddleware, async (req, res) => {
  try {
    const { text } = req.body;

    if (!text || text.trim().length < 10) {
      return res.status(400).json({ error: 'Text must be at least 10 characters' });
    }

    const analysis = await analyzeText(text);
    res.json(analysis);
  } catch (err) {
    console.error('NLU error:', err);

    if (err.status === 400) {
      return res.status(400).json({ error: err.message });
    }
    res.status(502).json({ error: 'NLU service unavailable' });
  }
});

/**
 * POST /api/tts
 * Synthesize text to speech using IBM Watson TTS.
 */
router.post('/tts', authMiddleware, async (req, res) => {
  try {
    const { text, voice } = req.body;

    if (!text || text.trim().length === 0) {
      return res.status(400).json({ error: 'Text is required' });
    }

    const audioBuffer = await synthesize(text, voice);
    res.set('Content-Type', 'audio/mp3');
    res.send(audioBuffer);
  } catch (err) {
    console.error('TTS error:', err);
    res.status(502).json({ error: 'TTS service unavailable' });
  }
});

module.exports = router;
