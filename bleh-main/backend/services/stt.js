const SpeechToTextV1 = require('ibm-watson/speech-to-text/v1');
const { IamAuthenticator } = require('ibm-watson/auth');

let sttClient = null;

function getSTTClient() {
  if (sttClient) return sttClient;

  if (!process.env.STT_API_KEY || !process.env.STT_URL) {
    console.warn('STT credentials not configured');
    return null;
  }

  sttClient = new SpeechToTextV1({
    authenticator: new IamAuthenticator({ apikey: process.env.STT_API_KEY }),
    serviceUrl: process.env.STT_URL,
  });

  return sttClient;
}

/**
 * Transcribe an audio buffer using IBM Watson STT.
 * @param {Buffer} audioBuffer - The audio data (webm format)
 * @returns {Promise<string>} - The transcribed text
 */
async function transcribe(audioBuffer) {
  const client = getSTTClient();
  if (!client) {
    throw { status: 502, message: 'STT service not configured' };
  }

  const params = {
    audio: audioBuffer,
    contentType: 'audio/webm',
    model: 'en-US_BroadbandModel',
  };

  const response = await client.recognize(params);
  const results = response.result.results;

  if (!results || results.length === 0) {
    throw { status: 422, message: 'No speech detected' };
  }

  const transcript = results
    .map(r => r.alternatives[0].transcript)
    .join(' ')
    .trim();

  if (!transcript) {
    throw { status: 422, message: 'No speech detected' };
  }

  return transcript;
}

module.exports = { transcribe };
