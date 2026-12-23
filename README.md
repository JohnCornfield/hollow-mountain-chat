# Hollow Mountain chat agent

A chat widget for [hollowmountain.co.uk](https://hollowmountain.co.uk). A visitor asks a question, Claude answers from a knowledge file built from the site, and when someone wants to talk the agent takes their name and email and emails the team with a transcript.

- `public/widget.js`: the embeddable widget (one script tag, no dependencies)
- `public/index.html`: a test page
- `netlify/functions/chat.js`: the serverless function that calls Claude and sends the lead email
- `netlify/functions/knowledge.js`: the system prompt and everything the agent knows. Edit this when the site changes.

## Deploy

1. Connect this repo to Netlify. Build settings come from `netlify.toml` (no build command, publish `public`).
2. Add these environment variables in Netlify (Site configuration, Environment variables):

| Variable | Required | Notes |
|---|---|---|
| `ANTHROPIC_API_KEY` | yes | From console.anthropic.com |
| `HM_SMTP_PASS` | yes, for lead emails | Password for the sarahk@hollowmountain.co.uk Titan mailbox |
| `HM_SMTP_USER` | no | Defaults to `sarahk@hollowmountain.co.uk` |
| `HM_SMTP_HOST` | no | Defaults to `smtp.titan.email` |
| `HM_SMTP_PORT` | no | Defaults to `465` |
| `HM_LEAD_TO` | no | Where leads go. Defaults to `sarahk@hollowmountain.co.uk` |
| `HM_LEAD_CC` | no | Copy leads to another address, e.g. `sales@hollowmountain.co.uk` |
| `HM_FROM_NAME` | no | Display name on outgoing mail. Defaults to `Sarah Keane, Hollow Mountain` |
| `HM_VISITOR_CONFIRMATION` | no | `false` to stop the short thank-you email to the visitor |
| `HM_MODEL` | no | Defaults to `claude-sonnet-5-6` |
| `HM_ALLOWED_ORIGINS` | no | Comma-separated. Defaults to hollowmountain.co.uk and www. The Netlify site itself is always allowed |

3. Redeploy after adding variables.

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
