// GET /api/feed : your latest Instagram posts as JSON, cached at Vercel's edge.
import { getToken } from './_store.js';

const VERSION = process.env.IG_API_VERSION || 'v26.0';
// Shows every post by default. Set IG_MAX_POSTS to cap it.
const MAX = Number(process.env.IG_MAX_POSTS) || Infinity;
const FIELDS = 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url,thumbnail_url}';

async function ig(url) {
  const res = await fetch(url);
  const data = await res.json();
  if (data.error) throw new Error(data.error.message || 'Instagram API error');
  return data;
}

export default async function handler(req, res) {
  // Public data: anavikaul.com/photography reads it cross-origin.
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const rec = await getToken();
    if (!rec) return res.status(503).json({ error: 'IG_ACCESS_TOKEN is not set yet.' });
    const t = encodeURIComponent(rec.token);

    // Two kinds of token work:
    //  - "EAA..." system-user token from Meta's Unified login (new apps, never expires): graph.facebook.com
    //  - "IG..." Instagram Login token (older apps, 60 days, refreshed by the cron): graph.instagram.com
    const unified = !rec.token.startsWith('IG');
    const BASE = unified ? `https://graph.facebook.com/${VERSION}` : `https://graph.instagram.com/${VERSION}`;
    let me = 'me';
    if (unified) {
      me = process.env.IG_USER_ID;
      if (!me) {
        const a = await ig(`${BASE}/me/assigned_instagram_accounts?access_token=${t}`);
        const first = a.data?.[0];
        me = first?.id || first?.instagram_business_account?.id;
        if (!me) throw new Error('No Instagram account is assigned to this token. Set IG_USER_ID.');
      }
    }

    const profile = await ig(`${BASE}/${me}?fields=username,name,profile_picture_url,media_count,followers_count&access_token=${t}`)
      .catch(() => ({}));

    const posts = [];
    let next = `${BASE}/${me}/media?fields=${encodeURIComponent(FIELDS)}&limit=100&access_token=${t}`;
    while (next && posts.length < MAX) {
      const page = await ig(next);
      posts.push(...(page.data || []));
      next = page.paging?.next;
    }

    const items = posts.slice(0, MAX).map((p) => ({
      id: p.id,
      type: p.media_type, // IMAGE, VIDEO or CAROUSEL_ALBUM
      src: p.media_type === 'VIDEO' ? p.thumbnail_url : p.media_url,
      video: p.media_type === 'VIDEO' ? p.media_url : null,
      caption: p.caption || '',
      link: p.permalink,
      // Instagram sends '+0000'; Safari only parses '+00:00', so normalise to ISO.
      time: p.timestamp ? new Date(p.timestamp.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')).toISOString() : null,
      children: (p.children?.data || []).map((c) => ({
        type: c.media_type,
        src: c.media_type === 'VIDEO' ? c.thumbnail_url : c.media_url,
        video: c.media_type === 'VIDEO' ? c.media_url : null,
      })),
    })).filter((p) => p.src);

    // Fresh for 15 minutes; serve the old copy for up to a day while refetching.
    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=86400');
    res.status(200).json({
      profile: { username: profile.username, name: profile.name, avatar: profile.profile_picture_url, count: profile.media_count, followers: profile.followers_count },
      items,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: err.message });
  }
}
