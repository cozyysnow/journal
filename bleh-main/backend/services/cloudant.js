const { CloudantV1 } = require('@ibm-cloud/cloudant');
const { IamAuthenticator } = require('ibm-cloud-sdk-core');

let client = null;
const DB_NAME = process.env.CLOUDANT_DB_NAME || 'smart_journal_entries';
const USERS_DB = 'smart_journal_users';

/**
 * Initialize the Cloudant client.
 * Called lazily on first use.
 */
function getClient() {
  if (client) return client;

  if (!process.env.CLOUDANT_URL || !process.env.CLOUDANT_APIKEY) {
    console.warn('Cloudant credentials not set — using in-memory fallback');
    return null;
  }

  const authenticator = new IamAuthenticator({
    apikey: process.env.CLOUDANT_APIKEY,
  });

  client = CloudantV1.newInstance({
    authenticator,
    serviceUrl: process.env.CLOUDANT_URL,
  });

  return client;
}

/**
 * Ensure the databases and indexes exist.
 */
async function initDatabases() {
  const c = getClient();
  if (!c) return;

  try {
    // Create entries database
    try {
      await c.putDatabase({ db: DB_NAME });
      console.log(`Created database: ${DB_NAME}`);
    } catch (e) {
      if (e.status !== 412) throw e; // 412 = already exists
    }

    // Create users database
    try {
      await c.putDatabase({ db: USERS_DB });
      console.log(`Created database: ${USERS_DB}`);
    } catch (e) {
      if (e.status !== 412) throw e;
    }

    // Create index on userId for entries
    await c.postIndex({
      db: DB_NAME,
      index: { fields: ['userId', 'date'] },
      name: 'userId-date-index',
      type: 'json',
    });

    // Create index on email for users
    await c.postIndex({
      db: USERS_DB,
      index: { fields: ['email'] },
      name: 'email-index',
      type: 'json',
    });

    console.log('Cloudant indexes created successfully');
  } catch (err) {
    console.error('Error initializing Cloudant databases:', err.message);
  }
}

// --- In-Memory Fallback for Development ---
const memoryStore = { entries: [], users: [] };

/**
 * Create a document in the specified database.
 */
async function createDoc(db, doc) {
  const c = getClient();
  if (!c) {
    // In-memory fallback
    const id = `mem_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const storedDoc = { ...doc, _id: id, _rev: '1-mem' };
    if (db === USERS_DB) memoryStore.users.push(storedDoc);
    else memoryStore.entries.push(storedDoc);
    return { id, rev: '1-mem' };
  }

  const response = await c.postDocument({ db, document: doc });
  return { id: response.result.id, rev: response.result.rev };
}

/**
 * Get a document by ID.
 */
async function getDoc(db, docId) {
  const c = getClient();
  if (!c) {
    const store = db === USERS_DB ? memoryStore.users : memoryStore.entries;
    const doc = store.find(d => d._id === docId);
    if (!doc) throw { status: 404, message: 'Document not found' };
    return doc;
  }

  const response = await c.getDocument({ db, docId });
  return response.result;
}

/**
 * Delete a document by ID and revision.
 */
async function deleteDoc(db, docId, rev) {
  const c = getClient();
  if (!c) {
    const store = db === USERS_DB ? memoryStore.users : memoryStore.entries;
    const idx = store.findIndex(d => d._id === docId);
    if (idx === -1) throw { status: 404, message: 'Document not found' };
    store.splice(idx, 1);
    return { deleted: true };
  }

  await c.deleteDocument({ db, docId, rev });
  return { deleted: true };
}

/**
 * Query entries by userId, sorted by date descending.
 */
async function queryByUserId(userId) {
  const c = getClient();
  if (!c) {
    return memoryStore.entries
      .filter(e => e.userId === userId)
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  }

  const response = await c.postFind({
    db: DB_NAME,
    selector: { userId },
    sort: [{ date: 'desc' }],
    limit: 50,
  });
  return response.result.docs;
}

/**
 * Find a user by email.
 */
async function findUserByEmail(email) {
  const c = getClient();
  if (!c) {
    return memoryStore.users.find(u => u.email === email) || null;
  }

  const response = await c.postFind({
    db: USERS_DB,
    selector: { email },
    limit: 1,
  });
  return response.result.docs.length > 0 ? response.result.docs[0] : null;
}

/**
 * Create a user document.
 */
async function createUser(userData) {
  return createDoc(USERS_DB, userData);
}

// Initialize databases on module load
initDatabases().catch(err => console.error('DB init error:', err.message));

module.exports = {
  DB_NAME,
  USERS_DB,
  createDoc,
  getDoc,
  deleteDoc,
  queryByUserId,
  findUserByEmail,
  createUser,
  getClient,
};
