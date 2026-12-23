// Hollow Mountain email responder: core logic.
// Polls sarahk@'s inbox over IMAP, asks Claude whether and how to reply, sends over SMTP,
// keeps state in Netlify Blobs so nothing is answered twice. Used by email-agent.js (scheduled)
// and email-agent-run.js (manual trigger).

const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const nodemailer = require('nodemailer');
const MailComposer = require('nodemailer/lib/mail-composer');
const crypto = require('crypto');
const { EMAIL_SYSTEM_PROMPT } = require('./email-prompt');

const CFG = () => ({
  enabled: (process.env.HM_AGENT_ENABLED || 'true') !== 'false',
  user: process.env.HM_SMTP_USER || 'sarahk@hollowmountain.co.uk',
  pass: process.env.HM_SMTP_PASS,
  imapHost: process.env.HM_IMAP_HOST || process.env.HM_SMTP_HOST || 'hollowmountain.co.uk',
  imapPort: Number(process.env.HM_IMAP_PORT || 993),
  smtpHost: process.env.HM_SMTP_HOST || 'hollowmountain.co.uk',
  smtpPort: Number(process.env.HM_SMTP_PORT || 465),
  fromName: process.env.HM_FROM_NAME || 'Sarah Keane, Hollow Mountain',
  copyTo: process.env.HM_AGENT_COPY_TO || 'johnc@hollowmountain.co.uk',   // bcc on every reply
  notifyTo: process.env.HM_AGENT_NOTIFY_TO || process.env.HM_AGENT_COPY_TO || 'johnc@hollowmountain.co.uk',
  disclosure: (process.env.HM_AGENT_DISCLOSURE || 'true') !== 'false',
  maxPerRun: Number(process.env.HM_AGENT_MAX_PER_RUN || 2),
  maxRepliesPerThread: Number(process.env.HM_AGENT_MAX_REPLIES_PER_THREAD || 6),
  lookbackHours: Number(process.env.HM_AGENT_LOOKBACK_HOURS || 48),
  timeBudgetMs: Number(process.env.HM_AGENT_TIME_BUDGET_MS || 20000),
  model: process.env.HM_MODEL || 'claude-sonnet-5-6',
  ownDomains: (process.env.HM_OWN_DOMAINS || 'hollowmountain.co.uk').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
});

const SIGNATURE = '\n\nSarah Keane\nHollow Mountain\nMarketing and AI agents for small and medium businesses\nhollowmountain.co.uk';
const DISCLOSURE = '\n\nThis first reply came from Hollow Mountain\'s own AI assistant, the kind we build for clients. A person reads every thread and takes over for calls and proposals.';

// ---------- small helpers ----------

const sha = s => crypto.createHash('sha1').update(String(s)).digest('hex').slice(0, 24);
const lower = s => String(s || '').toLowerCase();
const addrOf = a => lower(a && a.address);
const domainOf = email => lower(email).split('@')[1] || '';

function normaliseSubject(s) {
  return lower(s).replace(/^(\s*(re|fw|fwd|aw|wg)\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim();
}

// Strip quoted history and signatures from a plain-text reply so the model sees what's new.
function newTextOnly(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\s*(On .{5,200} wrote:|-{2,}\s*Original Message\s*-{2,}|From:\s.+|Sent from my )/i.test(l)) break;
    if (/^>/.test(l)) continue;
    if (/^--\s*$/.test(l)) break;
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

function headerValue(h, name) {
  if (!h) return '';
  const v = h.get ? h.get(name) : h[name];
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (v.text) return v.text;
  if (Array.isArray(v)) return v.join(' ');
  return String(v);
}

// Things we never answer: automated mail, our own mail, obvious non-humans.
function skipReason(parsed, cfg) {
  const from = parsed.from && parsed.from.value && parsed.from.value[0];
  const fromAddr = addrOf(from);
  if (!fromAddr) return 'no sender';
  if (cfg.ownDomains.includes(domainOf(fromAddr))) return 'own domain';
  if (/^(no-?reply|noreply|do-?not-?reply|mailer-daemon|postmaster|bounce|bounces|notifications?|alerts?|newsletter|news|info@.*\.(substack|beehiiv)|support)@/i.test(fromAddr)) return 'automated sender';
  const h = parsed.headers;
  const auto = lower(headerValue(h, 'auto-submitted'));
  if (auto && auto !== 'no') return 'auto-submitted';
  const prec = lower(headerValue(h, 'precedence'));
  if (/bulk|list|junk|auto_reply/.test(prec)) return 'bulk/list precedence';
  if (headerValue(h, 'list-unsubscribe') || headerValue(h, 'list-id')) return 'mailing list';
  if (headerValue(h, 'x-autoreply') || headerValue(h, 'x-autorespond') || /all/i.test(headerValue(h, 'x-auto-response-suppress'))) return 'auto-reply header';
  const subj = lower(parsed.subject);
  if (/^(automatic reply|auto(matic)?[- ]?reply|out of office|autosvar|undeliver|delivery status|delivery failure|mail delivery|returned mail|failure notice)/i.test(subj)) return 'auto-reply subject';
  const ct = lower(headerValue(h, 'content-type'));
  if (/report-type=delivery-status/.test(ct)) return 'bounce';
  return null;
}

function referencedIds(parsed) {
  const refs = (parsed.references && (Array.isArray(parsed.references) ? parsed.references : String(parsed.references).split(/\s+/))) || [];
  return refs.concat(parsed.inReplyTo ? [parsed.inReplyTo] : []).map(s => String(s).trim()).filter(Boolean);
}

// A thread is found by any message id it references that we've seen before; otherwise by
// sender plus subject (with Re:/Fwd: stripped), which also catches replies to the chat
// agent's confirmation email.
async function resolveThreadKey(parsed, fromAddr, get) {
  for (const id of referencedIds(parsed)) {
    const t = await get('tid:' + sha(id));
    if (t && t.thread) return t.thread;
  }
  return 'thread:' + sha(fromAddr + '|' + normaliseSubject(parsed.subject));
}

function threadKey(parsed, fromAddr) {            // synchronous fallback, used in tests
  return 'thread:' + sha(fromAddr + '|' + normaliseSubject(parsed.subject));
}

// ---------- Claude ----------

async function askClaude(cfg, userText) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: 900,
      system: EMAIL_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: userText }]
    })
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Anthropic ${r.status}: ${(data.error && data.error.message) || 'error'}`);
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('Model returned no JSON');
  const out = JSON.parse(m[0]);
  if (!['reply', 'handover', 'skip'].includes(out.action)) throw new Error('Bad action: ' + out.action);
  return out;
}

function buildModelInput(parsed, fromName, fromAddr, body, thread, cfg) {
  const history = (thread.messages || []).slice(-8).map(m =>
    `${m.role === 'us' ? 'Sarah (us)' : fromName || 'Them'} on ${m.at}:\n${m.text}`
  ).join('\n\n----\n\n');
  return [
    `Incoming email`,
    `From: ${fromName ? fromName + ' ' : ''}<${fromAddr}>`,
    `Subject: ${parsed.subject || '(no subject)'}`,
    `Date: ${parsed.date ? parsed.date.toISOString() : 'unknown'}`,
    `Replies we have already sent in this thread: ${thread.replies || 0}`,
    history ? `\nEarlier messages in this thread (oldest first):\n\n${history}` : '\nThis is the first message in the thread.',
    `\nNew message (quoted history removed):\n\n${body || '(empty body)'}`
  ].join('\n');
}

// ---------- mail transport ----------

function smtp(cfg) {
  return nodemailer.createTransport({
    host: cfg.smtpHost, port: cfg.smtpPort, secure: cfg.smtpPort === 465,
    auth: { user: cfg.user, pass: cfg.pass }
  });
}

function quoteOriginal(parsed, fromName, fromAddr, body) {
  const when = parsed.date ? parsed.date.toLocaleString('en-GB', { timeZone: 'Europe/London' }) : '';
  const q = String(body || '').slice(0, 1500).split('\n').map(l => '> ' + l).join('\n');
  return `\n\nOn ${when}, ${fromName || fromAddr} <${fromAddr}> wrote:\n${q}`;
}

// ---------- main ----------

async function runEmailAgent({ store, log = console.log, dryRun = false } = {}) {
  const cfg = CFG();
  const started = Date.now();
  const report = { checked: 0, replied: 0, handovers: 0, skipped: 0, errors: 0, items: [] };

  if (!cfg.enabled) { report.note = 'HM_AGENT_ENABLED=false'; return report; }
  if (!cfg.pass) throw new Error('HM_SMTP_PASS is not set');
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set');

  const get = async k => { const v = await store.get(k, { type: 'json' }).catch(() => null); return v || null; };
  // A dry run reads state but never writes it, so it can't stop a later real run from replying.
  const set = async (k, v) => { if (!dryRun) await store.setJSON(k, v); };

  const client = new ImapFlow({
    host: cfg.imapHost, port: cfg.imapPort, secure: true,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false
  });

  try { await client.connect(); } catch (e) { e.stage = 'imap-connect'; throw e; }
  try {
    // Find the Sent folder so replies show up in webmail.
    let sentPath = null;
    try {
      const boxes = await client.list();
      const s = boxes.find(b => (b.specialUse || '') === '\\Sent') || boxes.find(b => /sent/i.test(b.path));
      sentPath = s ? s.path : null;
    } catch (_) { /* ignore */ }

    let lock;
    try { lock = await client.getMailboxLock('INBOX'); } catch (e) { e.stage = 'imap-open-inbox'; throw e; }
    try {
      const since = new Date(Date.now() - cfg.lookbackHours * 3600 * 1000);
      let uids;
      try { uids = await client.search({ since }, { uid: true }); } catch (e) { e.stage = 'imap-search'; throw e; }
      const candidates = (uids || []).sort((a, b) => a - b);
      report.checked = candidates.length;

      // Walk oldest first; fetch one at a time so we stay inside the time budget.
      let handled = 0;
      for (const uid of candidates) {
        if (handled >= cfg.maxPerRun || Date.now() - started > cfg.timeBudgetMs) break;

        const meta = await client.fetchOne(String(uid), { envelope: true, flags: true, uid: true }, { uid: true });
        if (!meta || !meta.envelope) { report.items.push({ uid, action: 'pass', reason: 'no envelope' }); continue; }
        const messageId = meta.envelope.messageId || `uid-${uid}`;
        const msgKey = 'msg:' + sha(messageId);
        const seen = await get(msgKey);
        if (seen) { report.items.push({ uid, from: addrOf(meta.envelope.from && meta.envelope.from[0]), subject: meta.envelope.subject, action: 'pass', reason: 'already decided: ' + (seen.status || '') }); continue; }
        if (meta.flags && meta.flags.has && meta.flags.has('\\Answered')) { report.items.push({ uid, from: addrOf(meta.envelope.from && meta.envelope.from[0]), subject: meta.envelope.subject, action: 'pass', reason: 'already answered by a person' }); await set(msgKey, { status: 'answered-elsewhere', at: new Date().toISOString() }); continue; }

        handled++;
        const item = { uid, messageId, from: addrOf(meta.envelope.from && meta.envelope.from[0]), subject: meta.envelope.subject };
        report.items.push(item);

        try {
          const full = await client.fetchOne(String(uid), { source: true }, { uid: true });
          const parsed = await simpleParser(full.source);
          const from = parsed.from && parsed.from.value && parsed.from.value[0];
          const fromAddr = addrOf(from);
          const fromName = (from && from.name) || '';

          const why = skipReason(parsed, cfg);
          if (why) {
            item.action = 'skip'; item.reason = why; report.skipped++;
            await set(msgKey, { status: 'skipped', reason: why, at: new Date().toISOString() });
            continue;
          }

          const tKey = await resolveThreadKey(parsed, fromAddr, get);
          if (parsed.messageId) await set('tid:' + sha(parsed.messageId), { thread: tKey });
          const thread = (await get(tKey)) || { messages: [], replies: 0, muted: false, counterpart: fromAddr, subject: parsed.subject };
          const body = newTextOnly(parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, ' ') : ''));
          thread.messages.push({ role: 'them', at: (parsed.date || new Date()).toISOString(), text: body.slice(0, 4000) });

          if (thread.muted) {
            item.action = 'skip'; item.reason = 'thread handed over'; report.skipped++;
            await set(tKey, thread); await set(msgKey, { status: 'skipped', reason: 'muted', at: new Date().toISOString() });
            continue;
          }
          if ((thread.replies || 0) >= cfg.maxRepliesPerThread) {
            item.action = 'skip'; item.reason = 'reply limit'; report.skipped++;
            await set(tKey, thread); await set(msgKey, { status: 'skipped', reason: 'limit', at: new Date().toISOString() });
            continue;
          }

          const decision = await askClaude(cfg, buildModelInput(parsed, fromName, fromAddr, body, thread, cfg));
          item.action = decision.action; item.reason = decision.reason;

          if (decision.action === 'skip' || !decision.body) {
            report.skipped++;
            await set(tKey, thread); await set(msgKey, { status: 'skipped', reason: decision.reason, at: new Date().toISOString() });
            continue;
          }

          const replyBody = String(decision.body).trim()
            + SIGNATURE
            + (cfg.disclosure && (thread.replies || 0) === 0 ? DISCLOSURE : '')
            + quoteOriginal(parsed, fromName, fromAddr, body);
          const subject = decision.subject || ('Re: ' + (parsed.subject || 'Your enquiry'));
          const refs = [].concat(parsed.references || []).concat(parsed.messageId ? [parsed.messageId] : []).join(' ');
          const ourMessageId = `<hm-${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}@${domainOf(cfg.user)}>`;
          await set('tid:' + sha(ourMessageId), { thread: tKey });
          const mail = {
            messageId: ourMessageId,
            from: `"${cfg.fromName}" <${cfg.user}>`,
            to: fromName ? `"${fromName.replace(/"/g, '')}" <${fromAddr}>` : fromAddr,
            bcc: cfg.copyTo || undefined,
            subject,
            text: replyBody,
            inReplyTo: parsed.messageId || undefined,
            references: refs || undefined,
            headers: { 'X-HM-Agent': 'email-responder' }
          };

          if (!dryRun) {
            // Build the raw message once so the copy in Sent is byte-for-byte what went out.
            const raw = await new MailComposer(mail).compile().build();
            await smtp(cfg).sendMail({
              envelope: { from: cfg.user, to: [fromAddr].concat(cfg.copyTo ? [cfg.copyTo] : []) },
              raw
            });
            if (sentPath) {
              try { await client.append(sentPath, raw, ['\\Seen']); } catch (_) { /* ignore */ }
            }
            try { await client.messageFlagsAdd(String(uid), ['\\Answered'], { uid: true }); } catch (_) { /* ignore */ }
          }

          thread.messages.push({ role: 'us', at: new Date().toISOString(), text: String(decision.body).trim() });
          thread.replies = (thread.replies || 0) + 1;

          if (decision.action === 'handover') {
            thread.muted = true;
            report.handovers++;
            if (!dryRun) {
              await smtp(cfg).sendMail({
                from: `"${cfg.fromName}" <${cfg.user}>`,
                to: cfg.notifyTo,
                replyTo: fromAddr,
                subject: `Handover: ${fromName || fromAddr} wants to talk`,
                text: [
                  `The email assistant has stopped replying in this thread and it's over to a person.`,
                  ``,
                  `Who: ${fromName ? fromName + ' ' : ''}<${fromAddr}>`,
                  `Subject: ${parsed.subject || ''}`,
                  `Why: ${decision.reason || ''}`,
                  ``,
                  `Summary: ${decision.summary || ''}`,
                  ``,
                  `What we sent them:`,
                  String(decision.body).trim(),
                  ``,
                  `Their latest message:`,
                  body
                ].join('\n')
              });
            }
          } else {
            report.replied++;
          }

          await set(tKey, thread);
          await set(msgKey, { status: decision.action, reason: decision.reason, at: new Date().toISOString(), thread: tKey });
          log(`[email-agent] ${decision.action}: ${fromAddr} / ${parsed.subject} (${decision.reason})`);
        } catch (e) {
          report.errors++; item.action = 'error'; item.reason = e.message;
          log('[email-agent] error on uid', uid, e.message);
          const prev = (await get(msgKey + ':attempts')) || { n: 0 };
          prev.n++; await set(msgKey + ':attempts', prev);
          if (prev.n >= 2) await set(msgKey, { status: 'error', reason: e.message, at: new Date().toISOString() });
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  report.ms = Date.now() - started;
  return report;
}

module.exports = { runEmailAgent, skipReason, newTextOnly, threadKey, resolveThreadKey, normaliseSubject, CFG };
