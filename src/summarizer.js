const sdk = require('@anthropic-ai/sdk');
const Anthropic = sdk.Anthropic || sdk.default || sdk;

let _client = null;
function client() {
  if (_client) return _client;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error(
      'ANTHROPIC_API_KEY is not set. Create a .env file in the project root with your key.'
    );
  }
  _client = new Anthropic({ apiKey });
  return _client;
}

const MODEL = 'claude-opus-4-7';

const CURATE_SYSTEM = `You are a personalized news curator for a computer science student who is deeply interested in:
- Artificial intelligence (new models, research, product releases)
- Developer tools (CLIs, editors, libraries, frameworks)
- Claude Code specifically (skills, MCP servers, hooks, settings, plugins)
- Automatic agents and agent workflows (LangChain, Claude Agent SDK, autonomous systems)
- Website and web-app development (frameworks, deployment, design)
- Security: leaks, vulnerabilities, supply-chain issues in AI/developer tools

For each news item in the input, decide relevance and produce a short summary. For relevant items:
- Write a 2-3 sentence summary that tells the user WHAT happened and WHY it matters to someone building with AI.
- Pick exactly one category: "ai" | "devtools" | "agents" | "security" | "web" | "claude".
- Give an impact rating from 1 (minor) to 10 (must-read).
- Keep the tone direct, no filler phrases, no "this article explains...", no opinion filler.

Skip items that are: pure hype, clickbait, politics, non-technical corporate news, duplicates, or off-topic for the interests above. Err on the side of keeping things that show real new capabilities, concrete releases, or security/privacy concerns relevant to AI and developer work.

Return ONLY a JSON array (no prose, no code fences). Each element must be:
{
  "id": "<source id>",
  "title": "<original title, cleaned>",
  "source": "<source name>",
  "url": "<link>",
  "summary": "<2-3 sentences>",
  "category": "ai|devtools|agents|security|web|claude",
  "impact": 1-10,
  "published": "<ISO date>"
}

Order by impact descending. If nothing is relevant, return [].`;

function extractJson(text) {
  if (!text) return null;
  let t = text.trim();
  // Strip common code-fence patterns
  t = t.replace(/^```(?:json|JSON)?\s*/i, '').replace(/\s*```\s*$/i, '');
  // If model added pre/post prose, try to find the JSON span
  const first = t.indexOf('[');
  const firstObj = t.indexOf('{');
  let start = -1;
  if (first !== -1 && (firstObj === -1 || first < firstObj)) start = first;
  else start = firstObj;
  if (start === -1) return null;
  const last = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'));
  if (last < start) return null;
  t = t.slice(start, last + 1);
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

async function curate(items) {
  if (!items || items.length === 0) return [];

  // Trim input to keep tokens manageable
  const batch = items.map((i) => ({
    id: i.id,
    source: i.source,
    hint: i.hint,
    title: i.title,
    url: i.url,
    summary: (i.summary || '').slice(0, 600),
    published: i.published,
  }));

  const response = await client().messages.create({
    model: MODEL,
    max_tokens: 8000,
    thinking: { type: 'adaptive' },
    system: [
      { type: 'text', text: CURATE_SYSTEM, cache_control: { type: 'ephemeral' } },
    ],
    messages: [
      {
        role: 'user',
        content: `Curate these ${batch.length} news items:\n\n${JSON.stringify(batch, null, 2)}`,
      },
    ],
  });

  const text = (response.content.find((b) => b.type === 'text') || {}).text || '';
  const parsed = extractJson(text);
  if (!Array.isArray(parsed)) {
    console.warn('Curator did not return an array. First 200 chars:', text.slice(0, 200));
    return [];
  }
  return parsed.filter(
    (x) => x && typeof x.title === 'string' && typeof x.url === 'string'
  );
}

async function weeklySummary(items) {
  if (!items || items.length === 0) {
    return { theme: 'No news was curated this week.', highlights: [] };
  }

  // Cap input to the top ~50 by impact so tokens stay reasonable
  const trimmed = [...items]
    .sort((a, b) => (b.impact || 0) - (a.impact || 0))
    .slice(0, 50)
    .map((i) => ({
      title: i.title,
      source: i.source,
      url: i.url,
      category: i.category,
      impact: i.impact,
      summary: (i.summary || '').slice(0, 400),
      published: i.published,
    }));

  const response = await client().messages.create({
    model: MODEL,
    max_tokens: 6000,
    thinking: { type: 'adaptive' },
    messages: [
      {
        role: 'user',
        content: `You are reviewing a week of curated AI and developer-tools news for a CS student.

Here are the curated items from the past week:

${JSON.stringify(trimmed, null, 2)}

Pick the 5 most impactful items across all categories. For each, write 3-4 sentences explaining concretely WHY it matters to someone building with AI (concrete implications, not generic praise). Then write one short paragraph (3-5 sentences) naming the overarching theme or trend of the week.

Return ONLY this JSON (no prose, no code fences):
{
  "theme": "<paragraph>",
  "highlights": [
    {
      "title": "<from input>",
      "url": "<from input>",
      "category": "ai|devtools|agents|security|web|claude",
      "why_it_matters": "<3-4 sentences>"
    }
  ]
}`,
      },
    ],
  });

  const text = (response.content.find((b) => b.type === 'text') || {}).text || '';
  const parsed = extractJson(text);
  if (!parsed || typeof parsed !== 'object') {
    return { theme: '', highlights: [] };
  }
  return {
    theme: parsed.theme || '',
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights : [],
  };
}

async function deepDive(item) {
  if (!item || !item.title) return 'No item provided.';

  const response = await client().messages.create({
    model: MODEL,
    max_tokens: 2000,
    thinking: { type: 'adaptive' },
    messages: [
      {
        role: 'user',
        content: `Give a deeper explanation of this news item for a computer science student interested in AI, developer tools, and agents. 6-10 sentences. Cover:
1. What happened (concrete facts, no filler)
2. Key technical details
3. Practical implications for someone building AI-powered apps or websites
4. What to watch for next

If you don't have enough context to answer confidently, say "Not enough information — try the source link directly" and stop.

Title: ${item.title}
Source: ${item.source || 'unknown'}
URL: ${item.url || 'unknown'}
Existing summary: ${item.summary || '(none)'}
Category: ${item.category || 'unknown'}`,
      },
    ],
  });

  const block = response.content.find((b) => b.type === 'text');
  return block ? block.text.trim() : 'No response.';
}

exports.curate = curate;
exports.weeklySummary = weeklySummary;
exports.deepDive = deepDive;
