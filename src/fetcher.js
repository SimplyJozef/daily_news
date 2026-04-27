const Parser = require('rss-parser');

const parser = new Parser({
  timeout: 15000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (DailyNewsWidget/0.1) Electron/33',
  },
});

// Curated RSS sources covering AI, dev tools, Claude Code, agents, web dev, security.
const SOURCES = [
  { name: 'Hacker News',       url: 'https://hnrss.org/frontpage?points=80',            hint: 'dev' },
  { name: 'HN Show',           url: 'https://hnrss.org/show?points=40',                  hint: 'dev' },
  { name: 'Anthropic News',    url: 'https://www.anthropic.com/news/rss.xml',            hint: 'ai' },
  { name: 'OpenAI Blog',       url: 'https://openai.com/blog/rss.xml',                   hint: 'ai' },
  { name: 'Simon Willison',    url: 'https://simonwillison.net/atom/everything/',        hint: 'ai' },
  { name: 'The Verge AI',      url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml', hint: 'ai' },
  { name: 'VentureBeat AI',    url: 'https://venturebeat.com/category/ai/feed/',         hint: 'ai' },
  { name: 'MIT Tech Review AI', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed/', hint: 'ai' },
  { name: 'Bleeping Computer', url: 'https://www.bleepingcomputer.com/feed/',            hint: 'security' },
  { name: 'The Hacker News',   url: 'https://feeds.feedburner.com/TheHackersNews',       hint: 'security' },
  { name: 'Krebs on Security', url: 'https://krebsonsecurity.com/feed/',                 hint: 'security' },
  { name: 'r/MachineLearning', url: 'https://www.reddit.com/r/MachineLearning/top/.rss?t=day', hint: 'ai' },
  { name: 'r/LocalLLaMA',      url: 'https://www.reddit.com/r/LocalLLaMA/top/.rss?t=day', hint: 'ai' },
  { name: 'r/ClaudeAI',        url: 'https://www.reddit.com/r/ClaudeAI/top/.rss?t=week',  hint: 'claude' },
  { name: 'r/ChatGPTCoding',   url: 'https://www.reddit.com/r/ChatGPTCoding/top/.rss?t=day', hint: 'dev' },
  { name: 'r/webdev',          url: 'https://www.reddit.com/r/webdev/top/.rss?t=day',     hint: 'web' },
  { name: 'DEV AI',            url: 'https://dev.to/feed/tag/ai',                         hint: 'dev' },
  { name: 'DEV WebDev',        url: 'https://dev.to/feed/tag/webdev',                     hint: 'web' },
  { name: 'GitHub Trending',   url: 'https://mshibanami.github.io/GitHubTrendingRSS/daily/all.xml', hint: 'dev' },
];

function stripTags(s) {
  return String(s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchFeed(source) {
  try {
    const feed = await parser.parseURL(source.url);
    return (feed.items || [])
      .map((item) => ({
        id: item.guid || item.link || item.title,
        source: source.name,
        hint: source.hint,
        title: stripTags(item.title),
        url: item.link,
        summary: stripTags(item.contentSnippet || item.summary || item.content || '').slice(0, 1000),
        published: item.isoDate || item.pubDate || new Date().toISOString(),
      }))
      .filter((x) => x.title && x.url);
  } catch (err) {
    console.warn(`Feed error [${source.name}]: ${err.message}`);
    return [];
  }
}

async function fetchAll(sinceTimestamp = 0) {
  const results = await Promise.allSettled(SOURCES.map(fetchFeed));
  const all = [];
  for (const r of results) {
    if (r.status === 'fulfilled') all.push(...r.value);
  }

  // Dedup by URL (canonical) then by id
  const seen = new Set();
  const unique = [];
  for (const item of all) {
    const key = (item.url || item.id || '').split('?')[0];
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }

  // Filter to items newer than threshold
  return unique.filter((item) => {
    const t = new Date(item.published).getTime();
    return Number.isFinite(t) && t >= sinceTimestamp;
  });
}

exports.fetchAll = fetchAll;
exports.SOURCES = SOURCES;
