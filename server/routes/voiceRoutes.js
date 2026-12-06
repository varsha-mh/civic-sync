import express from 'express';
import multer from 'multer';
import { GoogleGenAI } from '@google/genai';
import { protect } from '../middleware/auth.js';

const router = express.Router();

// Voice recordings are kept in memory only (never saved to disk) and sent straight to Gemini.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) =>
    file.mimetype.startsWith('audio/') ? cb(null, true) : cb(new Error('Only audio recordings are allowed.'))
});

const CHAT_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
const TTS_VOICE = process.env.GEMINI_TTS_VOICE || 'Kore';

const INTENTS = ['report_issue', 'track_status', 'how_to_use', 'greeting', 'service_complaint', 'other'];
const CATEGORIES = ['Pothole', 'Garbage', 'Streetlight', 'Water', 'Drainage', 'Footpath', 'Other', 'None'];
const URGENCIES = ['Low', 'Medium', 'High', 'None'];
const SENTIMENTS = ['positive', 'neutral', 'negative'];

// Languages the citizen can choose in the voice panel
const LANGUAGES = {
  'en-IN': { name: 'English', script: 'Latin script' },
  'hi-IN': { name: 'Hindi', script: 'Devanagari script (हिन्दी)' },
  'kn-IN': { name: 'Kannada', script: 'Kannada script (ಕನ್ನಡ)' }
};

// Turn whatever the model returns ("kn", "Kannada", "kn-IN") into a standard tag
function normalizeLanguage(value) {
  const v = String(value || '').toLowerCase();
  if (v.startsWith('kn') || v.includes('kannada')) return 'kn-IN';
  if (v.startsWith('hi') || v.includes('hindi')) return 'hi-IN';
  return 'en-IN';
}

function getClient() {
  if (!process.env.GEMINI_API_KEY) throw new Error('Gemini API key is missing');
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

// Gemini TTS returns raw 16-bit PCM; browsers need a WAV header to play it.
function pcmToWav(pcm, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);              // PCM
  header.writeUInt16LE(1, 22);              // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // byte rate
  header.writeUInt16LE(2, 32);              // block align
  header.writeUInt16LE(16, 34);             // bits per sample
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// Step 2: turn the reply text into spoken audio. Returns null if TTS is unavailable,
// in which case the browser reads the reply aloud instead.
// Gemini TTS follows natural-language style directions, so we ask for an Indian accent.
function speakingStyle(language = 'en-IN') {
  const code = language.toLowerCase();
  if (code.startsWith('hi')) return 'Say in a warm, clear and natural Hindi voice, like a friendly Indian helpline assistant';
  if (code.startsWith('kn')) return 'Say in a warm, clear and natural Kannada voice, like a friendly Karnataka helpline assistant';
  return 'Say in a warm, clear Indian English accent, like a friendly Indian helpline assistant';
}

async function textToSpeech(ai, text, language) {
  try {
    const response = await ai.models.generateContent({
      model: TTS_MODEL,
      contents: [{ role: 'user', parts: [{ text: `${speakingStyle(language)}: ${text}` }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: TTS_VOICE } } }
      }
    });
    const part = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data);
    if (!part) return null;
    const rate = Number((part.inlineData.mimeType || '').match(/rate=(\d+)/)?.[1]) || 24000;
    const wav = pcmToWav(Buffer.from(part.inlineData.data, 'base64'), rate);
    return { audio: wav.toString('base64'), mimeType: 'audio/wav' };
  } catch (error) {
    console.error('TTS error (falling back to browser voice):', error.message);
    return null;
  }
}

const buildPrompt = (chosen) => `
You are the voice assistant of Civic Sync, a civic issue reporting platform.
Citizens can register, report problems (roads, garbage, water, electricity, drainage, footpaths) with a description,
location and photo, view their reports, track status, and receive notifications.

A citizen has sent you a voice recording. Listen to it and do the following.

1. Decide which language the citizen spoke (English, Hindi or Kannada).
2. Transcribe exactly what they said, in that ORIGINAL language and its NATIVE script
   (Devanagari for Hindi, Kannada script for Kannada). Do NOT translate the transcript to English
   and do NOT write Hindi or Kannada in Roman letters.
3. Analyse it:
   - intent: one of ${INTENTS.join(', ')}
   - category: one of ${CATEGORIES.join(', ')} (None if no civic problem was described)
   - urgency: one of ${URGENCIES.join(', ')} (High only for danger to people, accidents, children, hospitals, schools, live wires, open manholes)
   - sentiment: one of ${SENTIMENTS.join(', ')}
4. Write a short, friendly spoken reply (maximum 3 sentences).
   LANGUAGE RULE (very important): ${chosen
     ? `The citizen chose ${LANGUAGES[chosen].name}. Write the reply in ${LANGUAGES[chosen].name} using ${LANGUAGES[chosen].script}.`
     : 'Write the reply in the SAME language the citizen spoke, in that language\'s native script.'}
   Never reply in English unless the language is English. Only the JSON keys stay in English.
   - If they describe a problem, acknowledge it with empathy and tell them to open "Report issue" in Civic Sync to submit it with a photo and location.
   - Never claim to access their account or reports. Never invent a complaint status or promise a fix.
   - If the question is unrelated to Civic Sync, politely say you can only help with Civic Sync.
   - If the recording is silent or unclear, set transcript to an empty string and politely ask them to try again.
   - Write plain spoken text: no markdown, no bullet points, no emojis.

Return ONLY a valid JSON object, with no markdown, in this exact shape:
{"language": "", "transcript": "", "intent": "", "category": "", "urgency": "", "sentiment": "", "reply": ""}
(language must be one of en-IN, hi-IN, kn-IN, and it must be decided first)
`;

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

router.post('/ask', protect, upload.single('audio'), async (req, res) => {
  if (!req.file || !req.file.buffer.length) {
    return res.status(400).json({ message: 'No voice recording received.' });
  }

  const chosen = LANGUAGES[req.body?.language] ? req.body.language : null;

  try {
    const ai = getClient();

    // Step 1: Gemini listens to the audio and returns transcript + NLP analysis + reply text.
    const response = await ai.models.generateContent({
      model: CHAT_MODEL,
      contents: [{
        role: 'user',
        parts: [
          { inlineData: { mimeType: req.file.mimetype.split(';')[0], data: req.file.buffer.toString('base64') } },
          { text: buildPrompt(chosen) }
        ]
      }],
      config: { responseMimeType: 'application/json', temperature: 0.4 }
    });

    const match = String(response.text || '').match(/\{[\s\S]*\}/);
    if (!match) throw new Error('AI did not return JSON');
    const data = JSON.parse(match[0]);

    const reply = String(data.reply || '').trim() ||
      'Sorry, I could not understand that. Please try recording again.';

    // Step 2: spoken audio reply
    const speech = await textToSpeech(ai, reply, chosen || normalizeLanguage(data.language));

    res.json({
      transcript: String(data.transcript || '').trim(),
      language: chosen || normalizeLanguage(data.language),
      nlp: {
        intent: pick(data.intent, INTENTS, 'other'),
        category: pick(data.category, CATEGORIES, 'None'),
        urgency: pick(data.urgency, URGENCIES, 'None'),
        sentiment: pick(data.sentiment, SENTIMENTS, 'neutral')
      },
      reply,
      audio: speech?.audio || null,
      audioMimeType: speech?.mimeType || null
    });
  } catch (error) {
    console.error('Voice assistant error:', error.message);
    res.status(503).json({ message: 'The voice assistant is temporarily unavailable. Please try again.' });
  }
});

export default router;
