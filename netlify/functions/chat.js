// Hollow Mountain chat agent. Netlify function.
// POST /api/chat  { messages: [{role, content}], page?: string }
// Returns { reply: string, lead_captured?: boolean }

const nodemailer = require('nodemailer');
const { SYSTEM_PROMPT } = require('./knowledge');

const MODEL = process.env.HM_MODEL || 'claude-sonnet-5-6';
const MAX_TOKENS = 700;
const MAX_HISTORY = 24;          // messages kept per request (12 turns)
const MAX_MESSAGE_CHARS = 2000;  // per user message

const LEAD_TO = process.env.HM_LEAD_TO || 'sarahk@hollowmountain.co.uk';
const LEAD_CC = process.env.HM_LEAD_CC || '';
const FROM_NAME = process.env.HM_FROM_NAME || 'Sarah Keane, Hollow Mountain';
const SEND_VISITOR_CONFIRMATION = (process.env.HM_VISITOR_CONFIRMATION || 'true') !== 'false';

const ALLOWED_ORIGINS = (process.env.HM_ALLOWED_ORIGINS ||
  'https://hollowmountain.co.uk,https://www.hollowmountain.co.uk')
  .split(',').map(s => s.trim()).filter(Boolean);

const TOOLS = [
  {
    name: 'capture_lead',
    description: 'Send the visitor\'s details and a summary of what they need to the Hollow Mountain team by email. Call this once, only after the visitor has given a name and an email address and has shown they want the team to get in touch.',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Visitor\'s name as they gave it' },
        email: { type: 'string', description: 'Visitor\'s email address' },
        company: { type: 'string', description: 'Company or organisation, if given' },
        need: { type: 'string', description: 'Two or three sentences on what the visitor needs, in plain English, written for the team' },
        service: {
          type: 'string',
          description: 'Closest match from: websites, seo, paid media, content, social, brand, pr, crm, strategy, enquiry agent, lead qualification agent, booking agent, admin agent, custom agent, not sure'
        },
        urgency: { type: 'string', description: 'When they want to start, if they said' }
      },
      required: ['name', 'email', 'need']
    }
  }
];

// ---------- helpers ----------

function corsHeaders(origin) {
  const allowed = isAllowedOrigin(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  };
}

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  // Netlify site itself (demo page and deploy previews)
  try {
    const host = new URL(origin).hostname;
    const siteHost = process.env.URL ? new URL(process.env.URL).hostname : null;
    if (siteHost && (host === siteHost || host.endsWith('--' + siteHost))) return true;
    if (host === 'localhost' || host === '127.0.0.1') return true;
  } catch (_) { /* ignore */ }
  return false;
}

function json(statusCode, body, headers) {
  return { statusCode, headers, body: JSON.stringify(body) };
}

function cleanHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const m of raw) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    const text = typeof m.content === 'string' ? m.content.trim() : '';
    if (!text) continue;
    out.push({ role: m.role, content: text.slice(0, MAX_MESSAGE_CHARS) });
  }
  // must start with a user message and alternate
  const trimmed = out.slice(-MAX_HISTORY);
  while (trimmed.length && trimmed[0].role !== 'user') trimmed.shift();
  const alt = [];
  for (const m of trimmed) {
    if (alt.length && alt[alt.length - 1].role === m.role) {
      alt[alt.length - 1].content += '\n\n' + m.content;
    } else {
      alt.push(m);
    }
  }
  return alt;
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function transporter() {
  const host = process.env.HM_SMTP_HOST || 'smtp.titan.email';
  const port = Number(process.env.HM_SMTP_PORT || 465);
  const user = process.env.HM_SMTP_USER || LEAD_TO;
  const pass = process.env.HM_SMTP_PASS;
  if (!pass) return null;
  return nodemailer.createTransport({
    host, port, secure: port === 465,
    auth: { user, pass }
  });
}

function transcriptText(messages) {
  return messages.map(m => `${m.role === 'user' ? 'Visitor' : 'Assistant'}: ${m.content}`).join('\n\n');
}

async function sendLead(lead, history, page) {
  const tx = transporter();
  if (!tx) {
    console.warn('Lead received but HM_SMTP_PASS is not set. Lead:', JSON.stringify(lead));
    return { ok: false, reason: 'email_not_configured' };
  }
  const fromAddress = process.env.HM_SMTP_USER || LEAD_TO;
  const from = `"${FROM_NAME}" <${fromAddress}>`;
  const when = new Date().toLocaleString('en-GB', { timeZone: 'Europe/London' });

  const rows = [
    ['Name', lead.name], ['Email', lead.email], ['Company', lead.company || ''],
    ['Service', lead.service || ''], ['Urgency', lead.urgency || ''],
    ['Page', page || ''], ['Time', when]
  ].filter(r => r[1]);

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;color:#0D285D;max-width:640px">
      <h2 style="margin:0 0 12px;font-size:20px">New enquiry from the website chat</h2>
      <table style="border-collapse:collapse;font-size:14px">
        ${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#2559C1;font-weight:600">${escapeHtml(k)}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`).join('')}
      </table>
      <h3 style="margin:20px 0 6px;font-size:16px">What they need</h3>
      <p style="font-size:14px;line-height:1.5;margin:0">${escapeHtml(lead.need)}</p>
      <h3 style="margin:20px 0 6px;font-size:16px">Transcript</h3>
      <pre style="white-space:pre-wrap;font-family:inherit;font-size:13px;line-height:1.5;background:#F3F6FC;padding:12px;border-radius:8px">${escapeHtml(transcriptText(history))}</pre>
    </div>`;

  await tx.sendMail({
    from,
    to: LEAD_TO,
    cc: LEAD_CC || undefined,
    replyTo: `"${lead.name}" <${lead.email}>`,
    subject: `Website chat enquiry: ${lead.name}${lead.company ? ', ' + lead.company : ''}`,
    text: `New enquiry from the website chat\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nWhat they need:\n${lead.need}\n\nTranscript:\n${transcriptText(history)}`,
    html
  });

  if (SEND_VISITOR_CONFIRMATION && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) {
    const firstName = String(lead.name).trim().split(/\s+/)[0];
    const body = `Hi ${firstName},\n\nThanks for getting in touch through our website. We've got your message and one of us will reply within one working day, usually the same one.\n\nIn the meantime, if there's anything you'd like to add, just reply to this email.\n\nSarah\n\nHollow Mountain\nMarketing and AI agents for small and medium businesses\nhttps://hollowmountain.co.uk`;
    try {
      await tx.sendMail({
        from,
        to: `"${lead.name}" <${lead.email}>`,
        subject: 'Thanks, we\'ve got your message',
        text: body
      });
    } catch (e) {
      console.warn('Visitor confirmation failed:', e.message);
    }
  }
  return { ok: true };
}

async function callClaude(body) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify(body)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = new Error((data.error && data.error.message) || `HTTP ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return data;
}

// ---------- handler ----------

exports.handler = async function (event) {
  const origin = event.headers.origin || event.headers.Origin || '';
  const headers = corsHeaders(origin);

  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' }, headers);
  if (origin && !isAllowedOrigin(origin)) return json(403, { error: 'Origin not allowed' }, headers);

  if (!process.env.ANTHROPIC_API_KEY) {
    return json(500, { error: 'ANTHROPIC_API_KEY is not set on this site.' }, headers);
  }

  let body;
  try { body = JSON.parse(event.body || '{}'); } catch (_) { return json(400, { error: 'Bad JSON' }, headers); }

  const history = cleanHistory(body.messages);
  if (!history.length) return json(400, { error: 'No message' }, headers);
  const page = typeof body.page === 'string' ? body.page.slice(0, 300) : '';

  const system = SYSTEM_PROMPT + (page ? `\n\nThe visitor is currently on: ${page}` : '');

  let messages = history.slice();
  let leadCaptured = false;
  let reply = '';

  try {
    for (let hop = 0; hop < 3; hop++) {
      const res = await callClaude({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        temperature: 0.4,
        system,
        tools: TOOLS,
        messages
      });

      const textParts = res.content.filter(b => b.type === 'text').map(b => b.text);
      const toolUses = res.content.filter(b => b.type === 'tool_use');

      if (!toolUses.length) {
        reply = textParts.join('\n').trim();
        break;
      }

      messages.push({ role: 'assistant', content: res.content });
      const results = [];
      for (const tu of toolUses) {
        let result;
        if (tu.name === 'capture_lead') {
          try {
            const r = await sendLead(tu.input, history, page);
            leadCaptured = r.ok;
            result = r.ok
              ? 'Lead sent to the team. Tell the visitor one of the team will reply within one working day, usually the same one.'
              : 'Email is not configured on the server, so the lead was logged but not emailed. Apologise once and give the visitor sales@hollowmountain.co.uk to write to directly.';
          } catch (e) {
            console.error('sendLead failed:', e.message);
            result = 'Sending failed. Apologise once and give the visitor sales@hollowmountain.co.uk to write to directly.';
          }
        } else {
          result = 'Unknown tool.';
        }
        results.push({ type: 'tool_result', tool_use_id: tu.id, content: result });
      }
      messages.push({ role: 'user', content: results });
    }
  } catch (e) {
    console.error('Anthropic error:', e.status, e.message);
    return json(502, {
      error: 'The assistant is unavailable right now. Please email sales@hollowmountain.co.uk.',
      detail: `${e.status || ''} ${e.message || ''}`.trim().slice(0, 300)
    }, headers);
  }

  if (!reply) reply = 'Thanks. One of the team will be in touch within one working day.';
  return json(200, { reply, lead_captured: leadCaptured }, headers);
};
