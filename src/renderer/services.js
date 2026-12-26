// Chat services shown through their own web apps, each with its own saved sign-in.
export const SERVICES = [
  { id: 'slack', name: 'Slack', url: 'https://app.slack.com/client' },
  { id: 'teams', name: 'Teams', url: 'https://teams.microsoft.com/v2/' },
  { id: 'whatsapp', name: 'WhatsApp', url: 'https://web.whatsapp.com/' },
  { id: 'discord', name: 'Discord', url: 'https://discord.com/app' },
  { id: 'telegram', name: 'Telegram', url: 'https://web.telegram.org/' },
  { id: 'messenger', name: 'Messenger', url: 'https://www.messenger.com/' },
  { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com/messaging/' },
];

// These sites put their unread count in the page title: "(3) WhatsApp", "general (2 new items)".
export function unreadFromTitle(title) {
  const m = title.match(/^\s*[([](\d+)\+?[)\]]/) || title.match(/(\d+)\+? new (?:items?|messages?)/i);
  if (m) return Number(m[1]);
  return /^\s*[•*!●]/.test(title) ? 1 : 0;
}

export const ENGINES = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' },
  kagi: { name: 'Kagi', url: 'https://kagi.com/search?q=' },
  perplexity: { name: 'Perplexity', url: 'https://www.perplexity.ai/search?q=' },
};

export const ASSISTANTS = {
  claude: { name: 'Claude', url: 'https://claude.ai/new', ask: 'https://claude.ai/new?q=' },
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/', ask: 'https://chatgpt.com/?q=' },
  gemini: { name: 'Gemini', url: 'https://gemini.google.com/app' },
};

export function toUrl(text, engine) {
  const t = text.trim();
  if (/^https?:\/\/\S+$/i.test(t)) return t;
  if (/^(localhost|[\w-]+(\.[\w-]+)*\.[a-z]{2,})(:\d+)?([/?#]\S*)?$/i.test(t)) return `https://${t}`;
  return (ENGINES[engine] || ENGINES.google).url + encodeURIComponent(t);
}
