const NaturalLanguageUnderstandingV1 = require('ibm-watson/natural-language-understanding/v1');
const { IamAuthenticator } = require('ibm-watson/auth');

let nluClient = null;

function getNLUClient() {
  if (nluClient) return nluClient;

  if (!process.env.NLU_API_KEY || !process.env.NLU_URL) {
    console.warn('NLU credentials not configured');
    return null;
  }

  nluClient = new NaturalLanguageUnderstandingV1({
    version: process.env.NLU_VERSION || '2022-04-07',
    authenticator: new IamAuthenticator({ apikey: process.env.NLU_API_KEY }),
    serviceUrl: process.env.NLU_URL,
  });

  return nluClient;
}

/**
 * Analyze text for sentiment and emotions using IBM Watson NLU.
 * @param {string} text - The text to analyze (min 10 chars)
 * @returns {Promise<Object>} - { sentiment, emotions, dominantEmotion }
 */
async function analyzeText(text) {
  const client = getNLUClient();
  if (!client) {
    throw { status: 502, message: 'NLU service not configured' };
  }

  const params = {
    text,
    features: {
      sentiment: { document: true },
      emotion: { document: true },
    },
  };

  const response = await client.analyze(params);
  const result = response.result;

  const sentiment = {
    label: result.sentiment.document.label,
    score: result.sentiment.document.score,
  };

  const emotions = result.emotion.document.emotion;
  const emotionEntries = Object.entries(emotions);
  const dominant = emotionEntries.reduce((max, curr) =>
    curr[1] > max[1] ? curr : max
  );

  return {
    sentiment,
    emotions: {
      joy: emotions.joy,
      sadness: emotions.sadness,
      anger: emotions.anger,
      fear: emotions.fear,
      disgust: emotions.disgust,
    },
    dominantEmotion: dominant[0],
  };
}

module.exports = { analyzeText };
