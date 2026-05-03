const TextToSpeechV1 = require('ibm-watson/text-to-speech/v1');
const { IamAuthenticator } = require('ibm-watson/auth');

let ttsClient = null;

function getTTSClient() {
  if (ttsClient) return ttsClient;

  if (!process.env.TTS_API_KEY || !process.env.TTS_URL) {
    console.warn('TTS credentials not configured');
    return null;
  }

  ttsClient = new TextToSpeechV1({
    authenticator: new IamAuthenticator({ apikey: process.env.TTS_API_KEY }),
    serviceUrl: process.env.TTS_URL,
  });

  return ttsClient;
}

/**
 * Synthesize text to speech audio using IBM Watson TTS.
 * @param {string} text - The text to synthesize
 * @param {string} voice - The voice to use (defaults to env config)
 * @returns {Promise<Buffer>} - Audio buffer (MP3)
 */
async function synthesize(text, voice) {
  const client = getTTSClient();
  if (!client) {
    throw { status: 502, message: 'TTS service not configured' };
  }

  const params = {
    text,
    voice: voice || process.env.TTS_VOICE || 'en-US_AllisonV3Voice',
    accept: 'audio/mp3',
  };

  const response = await client.synthesize(params);
  // The response.result is a readable stream; collect it into a buffer
  const chunks = [];
  for await (const chunk of response.result) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

module.exports = { synthesize };
