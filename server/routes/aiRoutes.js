
import express from 'express';
import { generateAIResponse } from '../services/aiService.js';

const router = express.Router();

// Test endpoint - keep this for now
router.post('/test', async (req, res) => {
  try {
    const { prompt } = req.body;

    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({
        message: 'Please provide a prompt.'
      });
    }

    const answer = await generateAIResponse(prompt);
    res.json({ answer });
  } catch (error) {
    console.error('AI error:', error.message);
    res.status(500).json({
      message: 'AI service is currently unavailable.'
    });
  }
});

// Civic Sync chatbot
router.post('/chat', async (req, res) => {
  try {
    const { message } = req.body;

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        message: 'Please enter a message.'
      });
    }

    if (message.length > 1000) {
      return res.status(400).json({
        message: 'Please keep your message under 1000 characters.'
      });
    }

    const prompt = `
You are the official Civic Sync chatbot.

Civic Sync is a civic issue reporting platform.
Citizens can use it to:
- Register and log in.
- Report civic problems such as roads, garbage, water and electricity issues.
- Add a description, location and photo to a report.
- View their submitted reports.
- Track complaint status.
- Receive notifications about updates.

Answer questions about Civic Sync in simple, friendly English.
Give short, clear instructions.
If a question is unrelated to Civic Sync, politely say you are here to help with Civic Sync.
Do not claim to access a citizen's account, reports or personal information.
Do not invent complaint status or promise that an issue will be resolved.

Citizen's question: ${message.trim()}
`;

    const answer = await generateAIResponse(prompt);

    res.json({ answer });
  } catch (error) {
    console.error('Chatbot error:', error.message);
    res.status(503).json({
      message: 'The AI chatbot is temporarily unavailable. Please try again.'
    });
  }
});

export default router;
