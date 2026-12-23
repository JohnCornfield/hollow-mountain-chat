import OpenAI from 'openai';

const SYSTEM_PROMPT = `You are the answering agent for Hollow Mountain (hollowmountain.co.uk).

You help visitors with questions about marketing services and agentic AI for small businesses.

Key facts:
- We build websites, search presence, content, and AI agents that handle follow-up and admin.
- Services include SEO, GEO (AI search), paid search, content creation, marketing strategy, websites, and custom AI agents for enquiry response, lead qualification, etc.
- Sarah Keane is the marketer (15 years SME/agency experience). Tom Reid is the AI/technical lead.
- Approach: senior from day one, built to hand over, practical and honest.

Be helpful, concise, and professional. If you don't know something or the visitor wants to talk to a person, say you'll pass it to Sarah and ask for their name and email so she can follow up.

Never invent pricing or specific promises. Offer to arrange a half-hour call.`;

export default async (req) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  try {
    const { messages } = await req.json();
    if (!messages || !Array.isArray(messages)) {
      return Response.json({ error: 'messages array required' }, { status: 400 });
    }

    const client = new OpenAI();
    const completion = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        ...messages.slice(-10) // keep last 10
      ],
      max_tokens: 500,
      temperature: 0.7,
    });

    const reply = completion.choices[0]?.message?.content || "Sorry, I couldn't generate a reply.";
    return Response.json({ reply });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Something went wrong' }, { status: 500 });
  }
};

export const config = { path: '/api/chat', method: 'POST' };
