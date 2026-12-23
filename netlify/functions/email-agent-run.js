// Manual trigger for testing: GET /api/email-agent/run?key=HM_AGENT_RUN_KEY[&dry=1]
// Same logic as the scheduled run. dry=1 decides but sends nothing.
const { connectLambda, getStore } = require('@netlify/blobs');
const { runEmailAgent } = require('./email-core');

exports.handler = async function (event) {
  const key = process.env.HM_AGENT_RUN_KEY;
  const given = (event.queryStringParameters || {}).key || '';
  if (!key || given !== key) return { statusCode: 404, body: 'Not found' };
  try { connectLambda(event); } catch (_) { /* ignore */ }
  const store = getStore('email-agent');
  const dryRun = (event.queryStringParameters || {}).dry === '1';
  try {
    const report = await runEmailAgent({ store, dryRun });
    return { statusCode: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(report, null, 2) };
  } catch (e) {
    return { statusCode: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ error: e.message, stage: e.stage || null, response: e.responseText || null, code: e.serverResponseCode || null, authFailed: !!e.authenticationFailed }) };
  }
};
