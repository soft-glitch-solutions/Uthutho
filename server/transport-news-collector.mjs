import { ReplitConnectors } from "@replit/connectors-sdk";
import Parser from "rss-parser";
import { parse as parseHtml } from "node-html-parser";

const COLLECTION_INTERVAL_MS = readInterval();
const GOOGLE_NEWS_QUERY =
  '(PRASA OR "Golden Arrow" OR MyCiTi OR Metrorail) (transport OR bus OR train OR rail) (Cape Town OR "Western Cape")';
const GOOGLE_NEWS_URL = `https://news.google.com/rss/search?q=${encodeURIComponent(
  GOOGLE_NEWS_QUERY,
)}&hl=en-ZA&gl=ZA&ceid=ZA:en`;
const GOLDEN_ARROW_PRESS_URL = "https://www.gabs.co.za/PressOffice.aspx";
const X_ACCOUNTS = [
  { username: "PRASA_Group", defaultArea: "South Africa", operatorName: "PRASA" },
  { username: "MyCiTiBus", defaultArea: "Cape Town", operatorName: "MyCiTi" },
];
const TRANSPORT_TERMS =
  /\b(transport|commuter|train|rail|bus|route|station|service|trip|schedule|timetable|delay|disruption|cancel|operate|fare|ticket|taxi|metro|line|travel|roadworks|strike)\b/i;
const AREA_NAMES = [
  "Mitchell's Plain",
  "Khayelitsha",
  "Somerset West",
  "Eerste River",
  "Cape Flats",
  "Cape Town",
  "Western Cape",
  "Kraaifontein",
  "Gugulethu",
  "Bellville",
  "Wellington",
  "Athlone",
  "Nyanga",
  "Gordons Bay",
  "Strand",
  "Wynberg",
  "Retreat",
  "Delft",
  "Langa",
  "Paarl",
];

const rssParser = new Parser({
  customFields: {
    item: [["source", "source", { keepArray: false }]],
  },
  timeout: 20_000,
});

function readInterval() {
  const minutes = Number.parseInt(process.env.TRANSPORT_NEWS_INTERVAL_MINUTES ?? "60", 10);
  const safeMinutes = Number.isFinite(minutes) ? Math.min(Math.max(minutes, 15), 1440) : 60;
  return safeMinutes * 60 * 1000;
}

function normalizeText(value = "") {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function detectArea(text, fallback = "Western Cape") {
  const normalized = normalizeText(text);
  const match = AREA_NAMES.find((area) => normalized.includes(normalizeText(area)));
  return match ?? fallback;
}

function detectOperator(text, sourceName = "") {
  const value = `${sourceName} ${text}`.toLowerCase();
  if (value.includes("golden arrow") || value.includes("gabs")) return "Golden Arrow";
  if (value.includes("myciti")) return "MyCiTi";
  if (value.includes("prasa") || value.includes("metrorail")) return "PRASA";
  return null;
}

function assertDatabaseConfig() {
  const baseUrl = process.env.SUPABASE_URL || process.env.EXPO_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!baseUrl) throw new Error("SUPABASE_URL or EXPO_PUBLIC_SUPABASE_URL is required.");
  if (!serviceRoleKey) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY is missing. Add it as a Replit Secret; the public app key is not used for writes.",
    );
  }
  return { baseUrl: baseUrl.replace(/\/+$/, ""), serviceRoleKey };
}

function supabaseUrl(path) {
  const { baseUrl } = assertDatabaseConfig();
  return new URL(`/rest/v1/${path}`, baseUrl);
}

async function supabaseRequest(path, options = {}) {
  const { baseUrl, serviceRoleKey } = assertDatabaseConfig();
  const response = await fetch(`${baseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const details = await response.text().catch(() => "");
    throw new Error(`Supabase request failed (${response.status}): ${details.slice(0, 500)}`);
  }
  return response;
}

async function getLatestExternalId(sourceHandle) {
  const url = supabaseUrl("transport_news");
  url.searchParams.set("select", "external_id");
  url.searchParams.set("source_kind", "eq.x");
  url.searchParams.set("source_handle", `eq.${sourceHandle}`);
  url.searchParams.set("order", "published_at.desc.nullslast");
  url.searchParams.set("limit", "1");
  const response = await supabaseRequest(url.pathname.slice("/rest/v1/".length) + url.search, {
    method: "GET",
  });
  const rows = await response.json();
  return rows?.[0]?.external_id ?? null;
}

async function fetchXJson(path) {
  const connectors = new ReplitConnectors();
  const response = await connectors.proxy("x", path, { method: "GET" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = body?.detail || body?.title || body?.errors?.[0]?.message || "Unknown X API error";
    throw new Error(`X API request failed (${response.status}): ${detail}`);
  }
  return body;
}

async function collectXAccount(account, dryRun) {
  const userResult = await fetchXJson(
    `/2/users/by/username/${encodeURIComponent(account.username)}?user.fields=name,username`,
  );
  const user = userResult?.data;
  if (!user?.id) {
    throw new Error(`Could not resolve the official X account @${account.username}.`);
  }

  const sinceId = dryRun ? null : await getLatestExternalId(account.username);
  const params = new URLSearchParams({
    max_results: "100",
    exclude: "retweets,replies",
    "tweet.fields": "created_at,lang",
  });
  if (sinceId) params.set("since_id", sinceId);
  else {
    params.set("start_time", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString());
  }

  const timeline = await fetchXJson(`/2/users/${encodeURIComponent(user.id)}/tweets?${params}`);
  const posts = (timeline?.data ?? [])
    .filter((post) => typeof post.text === "string" && TRANSPORT_TERMS.test(post.text))
    .map((post) => {
      const areaName = detectArea(post.text, account.defaultArea);
      return {
        source_kind: "x",
        external_id: String(post.id),
        source_name: user.name || account.username,
        source_handle: user.username || account.username,
        source_url: `https://x.com/${encodeURIComponent(user.username || account.username)}`,
        item_url: `https://x.com/${encodeURIComponent(user.username || account.username)}/status/${encodeURIComponent(post.id)}`,
        operator_name: account.operatorName,
        area_name: areaName,
        headline: null,
        content: post.text,
        published_at: post.created_at ?? null,
      };
    });

  if (!dryRun && posts.length > 0) await upsertNews(posts);
  return posts.length;
}

function getRssSource(item) {
  const source = item.source;
  if (typeof source === "string") return { name: source, url: item.link };
  if (source && typeof source === "object") {
    return {
      name: source.title || source.name || null,
      url: source.url || item.link,
    };
  }

  const title = item.title || "";
  const suffix = title.match(/\s[-–|]\s([^|–-]+)$/)?.[1]?.trim();
  return { name: suffix || "Transport news", url: item.link };
}

async function collectGoogleNews(dryRun) {
  const response = await fetch(GOOGLE_NEWS_URL, {
    headers: { "User-Agent": "UthuthoTransportNews/1.0 (+https://uthutho.co.za)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Google News RSS failed (${response.status}).`);

  const feed = await rssParser.parseString(await response.text());
  const rows = (feed.items ?? [])
    .map((item) => {
      const source = getRssSource(item);
      const headline = String(item.title ?? "").replace(/\s[-–|]\s[^|–-]+$/, "").trim();
      const content = String(item.contentSnippet || item.content || headline)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 1200);
      const searchText = `${headline} ${content} ${source.name ?? ""}`;
      return {
        source_kind: "news",
        external_id: String(item.guid || item.link || "").slice(0, 1500),
        source_name: String(source.name || "Transport news").slice(0, 255),
        source_handle: null,
        source_url: String(source.url || item.link || "https://news.google.com/"),
        item_url: String(item.link || source.url || "https://news.google.com/"),
        operator_name: detectOperator(searchText, source.name ?? ""),
        area_name: detectArea(searchText, "Cape Town"),
        headline: headline.slice(0, 1000),
        content,
        published_at: item.isoDate || (item.pubDate ? new Date(item.pubDate).toISOString() : null),
      };
    })
    .filter((row) => row.external_id && row.headline && row.item_url);

  const recentRows = rows.filter((row) => {
    if (!row.published_at || Number.isNaN(Date.parse(row.published_at))) return true;
    return Date.parse(row.published_at) >= Date.now() - 30 * 24 * 60 * 60 * 1000;
  });

  if (!dryRun && recentRows.length > 0) await upsertNews(recentRows);
  return recentRows.length;
}

async function collectGoldenArrowPressOffice(dryRun) {
  const response = await fetch(GOLDEN_ARROW_PRESS_URL, {
    headers: { "User-Agent": "UthuthoTransportNews/1.0 (+https://uthutho.co.za)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Golden Arrow Press Office failed (${response.status}).`);

  const html = await response.text();
  const root = parseHtml(html);
  const rows = [];

  for (const anchor of root.querySelectorAll('a[href*="/Assets/press/pressreleases/"]')) {
    const href = anchor.getAttribute("href");
    if (!href || !/\.pdf(?:$|[?#])/i.test(href)) continue;

    const itemUrl = new URL(href, GOLDEN_ARROW_PRESS_URL).toString();
    const cardText = [anchor.parentNode?.text, anchor.parentNode?.parentNode?.text]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    const fileName = decodeURIComponent(new URL(itemUrl).pathname.split("/").pop() || "")
      .replace(/\.pdf$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\bmedia release\b/gi, "")
      .replace(/\b\d{4,6}\b/g, "")
      .trim();
    const headline = (cardText || fileName || "Golden Arrow update")
      .replace(/\bDOWNLOAD\b/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 1000);
    if (!headline) continue;

    const dateMatch = cardText.match(/\b(?:\d{1,2}\s+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{4}\b/i);
    const parsedDate = dateMatch ? new Date(dateMatch[0]) : null;
    rows.push({
      source_kind: "operator",
      external_id: itemUrl,
      source_name: "Golden Arrow Bus Services",
      source_handle: null,
      source_url: GOLDEN_ARROW_PRESS_URL,
      item_url: itemUrl,
      operator_name: "Golden Arrow",
      area_name: detectArea(`${headline} ${cardText}`, "Cape Town"),
      headline,
      content: headline,
      published_at: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null,
    });
  }

  const uniqueRows = [...new Map(rows.map((row) => [row.external_id, row])).values()].slice(0, 30);
  if (!dryRun && uniqueRows.length > 0) await upsertNews(uniqueRows);
  return uniqueRows.length;
}

async function upsertNews(rows) {
  const url = supabaseUrl("transport_news");
  url.searchParams.set("on_conflict", "source_kind,external_id");
  const response = await supabaseRequest(url.pathname.slice("/rest/v1/".length) + url.search, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
  await response.text().catch(() => "");
}

async function syncStoredXPosts() {
  const url = supabaseUrl("transport_news");
  url.searchParams.set("select", "id,external_id");
  url.searchParams.set("source_kind", "eq.x");
  url.searchParams.set("published_at", `gte.${new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()}`);
  url.searchParams.set("order", "published_at.desc");
  url.searchParams.set("limit", "500");
  const rows = await (await supabaseRequest(url.pathname.slice("/rest/v1/".length) + url.search)).json();

  for (let start = 0; start < rows.length; start += 100) {
    const batch = rows.slice(start, start + 100);
    const ids = batch.map((row) => String(row.external_id)).filter(Boolean);
    if (ids.length === 0) continue;
    const params = new URLSearchParams({
      ids: ids.join(","),
      "tweet.fields": "created_at,lang",
      expansions: "author_id",
      "user.fields": "name,username",
    });
    const result = await fetchXJson(`/2/tweets?${params}`);
    const currentPosts = result?.data ?? [];
    const returnedIds = new Set(currentPosts.map((post) => String(post.id)));
    const currentById = new Map(currentPosts.map((post) => [String(post.id), post]));
    const usersById = new Map((result?.includes?.users ?? []).map((user) => [String(user.id), user]));

    for (const row of batch) {
      const post = currentById.get(String(row.external_id));
      if (!post) {
        await deleteNewsById(row.id);
        continue;
      }
      const user = usersById.get(String(post.author_id));
      if (typeof post.text === "string") {
        await patchNewsById(row.id, {
          content: post.text,
          source_name: user?.name,
          source_handle: user?.username,
          published_at: post.created_at ?? undefined,
        });
      }
      returnedIds.add(String(post.id));
    }
  }
}

async function patchNewsById(id, changes) {
  const body = Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined));
  const url = supabaseUrl("transport_news");
  url.searchParams.set("id", `eq.${id}`);
  await supabaseRequest(url.pathname.slice("/rest/v1/".length) + url.search, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(body),
  });
}

async function deleteNewsById(id) {
  const url = supabaseUrl("transport_news");
  url.searchParams.set("id", `eq.${id}`);
  await supabaseRequest(url.pathname.slice("/rest/v1/".length) + url.search, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
}

export async function runTransportNewsCollection({ dryRun = false } = {}) {
  if (!dryRun) assertDatabaseConfig();

  const results = await Promise.allSettled([
    ...X_ACCOUNTS.map((account) => collectXAccount(account, dryRun)),
    collectGoogleNews(dryRun),
    collectGoldenArrowPressOffice(dryRun),
  ]);

  const summary = results.map((result, index) => {
    const label = index < X_ACCOUNTS.length
      ? `X @${X_ACCOUNTS[index].username}`
      : index === X_ACCOUNTS.length
        ? "transport news RSS"
        : "Golden Arrow Press Office";
    if (result.status === "fulfilled") {
      return { source: label, storedOrFound: result.value, error: null };
    }
    return { source: label, storedOrFound: 0, error: result.reason?.message || String(result.reason) };
  });

  if (!dryRun) {
    const xRefreshResults = await Promise.allSettled([syncStoredXPosts()]);
    const refresh = xRefreshResults[0];
    summary.push({
      source: "X content refresh/removal check",
      storedOrFound: 0,
      error: refresh.status === "rejected" ? refresh.reason?.message || String(refresh.reason) : null,
    });
  }

  for (const result of summary) {
    const detail = result.error ? `error: ${result.error}` : `${result.storedOrFound} items`;
    console.log(`[transport-news] ${result.source}: ${detail}`);
  }
  return summary;
}

export function startTransportNewsScheduler() {
  let stopped = false;
  let inFlight = false;
  let lastXIntegritySyncAt = 0;
  let timeout;

  const run = async () => {
    if (stopped) return;
    if (inFlight) {
      timeout = setTimeout(run, COLLECTION_INTERVAL_MS);
      timeout.unref?.();
      return;
    }
    inFlight = true;
    try {
      await runTransportNewsCollection();
      if (Date.now() - lastXIntegritySyncAt >= 6 * 60 * 60 * 1000) {
        lastXIntegritySyncAt = Date.now();
      }
    } catch (error) {
      console.error("[transport-news] collection failed:", error?.message || error);
    } finally {
      inFlight = false;
      if (!stopped) {
        timeout = setTimeout(run, COLLECTION_INTERVAL_MS);
        timeout.unref?.();
      }
    }
  };

  void run();
  return () => {
    stopped = true;
    if (timeout) clearTimeout(timeout);
  };
}

if (process.argv.includes("--once")) {
  runTransportNewsCollection({ dryRun: process.argv.includes("--dry-run") })
    .then((summary) => {
      if (summary.some((item) => item.error)) process.exitCode = 1;
    })
    .catch((error) => {
      console.error("[transport-news] one-off run failed:", error?.message || error);
      process.exitCode = 1;
    });
}
