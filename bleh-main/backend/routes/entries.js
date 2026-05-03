const express = require('express');
const authMiddleware = require('../middleware/auth');
const { createDoc, getDoc, deleteDoc, queryByUserId, DB_NAME } = require('../services/cloudant');

const router = express.Router();

/**
 * GET /api/entries
 * Fetch all entries for the authenticated user, sorted by date desc.
 */
router.get('/entries', authMiddleware, async (req, res) => {
  try {
    const entries = await queryByUserId(req.user.userId);
    res.json({ entries });
  } catch (err) {
    console.error('Fetch entries error:', err);
    res.status(500).json({ error: 'Failed to fetch entries' });
  }
});

/**
 * POST /api/entries
 * Create a new journal entry.
 */
router.post('/entries', authMiddleware, async (req, res) => {
  try {
    const { textContent, sentiment, emotions, dominantEmotion, date } = req.body;

    if (!textContent || textContent.trim().length < 10) {
      return res.status(400).json({ error: 'Text content must be at least 10 characters' });
    }

    if (textContent.length > 5000) {
      return res.status(400).json({ error: 'Text content must not exceed 5000 characters' });
    }

    const entry = {
      userId: req.user.userId,
      textContent: textContent.trim(),
      date: date || new Date().toISOString(),
      sentiment: sentiment || null,
      emotions: emotions || null,
      dominantEmotion: dominantEmotion || null,
      analysisAvailable: !!(sentiment && emotions),
    };

    const result = await createDoc(DB_NAME, entry);

    res.status(201).json({
      id: result.id,
      rev: result.rev,
      entry: { ...entry, _id: result.id, _rev: result.rev },
    });
  } catch (err) {
    console.error('Create entry error:', err);
    res.status(500).json({ error: 'Failed to save entry' });
  }
});

/**
 * DELETE /api/entries/:id
 * Delete a journal entry by ID (requires rev query param).
 */
router.delete('/entries/:id', authMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const rev = req.query.rev;

    if (!rev) {
      return res.status(400).json({ error: 'Revision (_rev) is required' });
    }

    // Verify ownership
    try {
      const doc = await getDoc(DB_NAME, id);
      if (doc.userId !== req.user.userId) {
        return res.status(403).json({ error: 'Not authorized to delete this entry' });
      }
    } catch (err) {
      if (err.status === 404) {
        return res.status(404).json({ error: 'Entry not found' });
      }
      throw err;
    }

    await deleteDoc(DB_NAME, id, rev);
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete entry error:', err);
    res.status(500).json({ error: 'Failed to delete entry' });
  }
});

module.exports = router;
