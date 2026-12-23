// Scheduled entry point. Netlify runs this on the cron in netlify.toml (every 5 minutes).
const { connectLambda, getStore } = require('@netlify/blobs');
const { runEmailAgent } = require('./email-core');

exports.handler = async function (event) {
  try { connectLambda(event); } catch (_) { /* already connected or not needed */ }
  const store = getStore('email-agent');
  try {
    const report = await runEmailAgent({ store });
    console.log('[email-agent] run complete', JSON.stringify({ ...report, items: report.items.map(i => `${i.action || '?'}:${i.from}`) }));
    return { statusCode: 200, body: JSON.stringify(report) };
  } catch (e) {
    console.error('[email-agent] run failed:', e.message);
    return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
  }
};
