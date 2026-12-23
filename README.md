# Hollow Mountain chat agent

A chat widget for [hollowmountain.co.uk](https://hollowmountain.co.uk). A visitor asks a question, Claude answers from a knowledge file built from the site, and when someone wants to talk the agent takes their name and email and emails the team with a transcript.

- `public/widget.js`: the embeddable widget (one script tag, no dependencies)
- `public/index.html`: a test page
- `netlify/functions/chat.js`: the serverless function that calls Claude and sends the lead email
- `netlify/functions/knowledge.js`: the system prompt and everything the agent knows. Edit this when the site changes.
- `netlify/functions/email-agent.js`: the email responder for sarahk@, run every 5 minutes (schedule in `netlify.toml`)
- `netlify/functions/email-core.js`: the responder's logic (IMAP poll, decide, reply over SMTP, state in Netlify Blobs)
- `netlify/functions/email-prompt.js`: the responder's system prompt (paste into the Claude Console workbench to iterate)
- `netlify/functions/email-agent-run.js`: manual trigger for testing, `/api/email-agent/run?key=HM_AGENT_RUN_KEY` (add `&dry=1` to decide without sending)

## Deploy

1. Connect this repo to Netlify. Build settings come from `netlify.toml` (no build command, publish `public`).
2. Add these environment variables in Netlify (Site configuration, Environment variables):

| Variable | Required | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | From console.anthropic.com |
| `HM_SMTP_PASS` | yes, for lead emails | Password for the sarahk@hollowmountain.co.uk cPanel mailbox |
| `HM_SMTP_USER` | no | Defaults to `sarahk@hollowmountain.co.uk` |
| `HM_SMTP_HOST` | no | Defaults to `hollowmountain.co.uk` (the cPanel mail server; sarahk@ is a cPanel mailbox) |
| `HM_SMTP_PORT` | no | Defaults to `465` |
| `HM_LEAD_TO` | no | Where leads go. Defaults to `sarahk@hollowmountain.co.uk` |
| `HM_LEAD_CC` | no | Copy leads to another address, e.g. `sales@hollowmountain.co.uk` |
| `HM_FROM_NAME` | no | Display name on outgoing mail. Defaults to `Sarah Keane, Hollow Mountain` |
| `HM_VISITOR_CONFIRMATION` | no | `false` to stop the short thank-you email to the visitor |
| `HM_MODEL` | no | Defaults to `claude-sonnet-5-6` |
| `HM_ALLOWED_ORIGINS` | no | Comma-separated. Defaults to hollowmountain.co.uk and www. The Netlify site itself is always allowed |

3. Redeploy after adding variables. Environment variables are read at deploy time, so any change needs a redeploy (a push to main does it).

Mail routing: hollowmountain.co.uk's MX points at Titan (123-reg Professional Email), so every mailbox lives on Titan, sarahk@ included. 123-reg is part of GoDaddy, whose Titan uses its own servers: in production `HM_SMTP_HOST` is `smtpout.secureserver.net` and `HM_IMAP_HOST` is `imap.secureserver.net` (the generic `*.titan.email` hosts reply AccountNotFound). A cPanel-only mailbox can send but never receives.

### Email responder

Every 5 minutes it reads sarahk@'s inbox over IMAP (`hollowmountain.co.uk:993`, same login as SMTP), looks at mail from the last 48 hours it hasn't decided on yet, and for each one asks Claude to reply, hand over or skip. It never answers mail from our own domain, newsletters, bounces, auto-replies or no-reply senders. Replies go out as Sarah, are copied to `HM_AGENT_COPY_TO`, land in the Sent folder, and mark the original as answered. When someone wants a call it sends one holding reply, emails `HM_AGENT_NOTIFY_TO` a handover note, and stops replying in that thread. State lives in the `email-agent` Netlify Blobs store, so nothing is answered twice.

| Variable | Default | Notes |
|---|---|---|
| `HM_AGENT_ENABLED` | `true` | `false` pauses the responder without redeploying |
| `HM_AGENT_COPY_TO` | `johnc@hollowmountain.co.uk` | Bcc on every reply |
| `HM_AGENT_NOTIFY_TO` | same as copy | Where handover notes go |
| `HM_AGENT_DISCLOSURE` | `true` | Adds a line to the first reply saying it came from our AI assistant |
| `HM_AGENT_MAX_PER_RUN` | `2` | Emails handled per 5-minute run (keeps inside the function time limit) |
| `HM_AGENT_MAX_REPLIES_PER_THREAD` | `6` | Hard stop per conversation |
| `HM_AGENT_LOOKBACK_HOURS` | `48` | Older mail is ignored |
| `HM_AGENT_RUN_KEY` | unset | Any long random string. Set it to enable the manual trigger URL |
| `HM_IMAP_HOST` / `HM_IMAP_PORT` | SMTP host / `993` | |

## Embed on the WordPress site

Add before `</body>` in `footer.php`, or in `functions.php`:

```php
add_action( 'wp_enqueue_scripts', function () {
    wp_enqueue_script( 'hm-chat', 'https://YOUR-SITE.netlify.app/widget.js', array(), null, true );
} );
```

Any link with `href="#chat"` opens the widget. `window.HollowMountainChat.open()` does the same from script.

## Local run

```
npm install
netlify dev
```

Set the environment variables in a `.env` file (not committed).

## Changing what the agent says

Everything is in `netlify/functions/knowledge.js`: the facts in `KNOWLEDGE` and the behaviour in `SYSTEM_PROMPT`. Push to `main` and Netlify redeploys.
