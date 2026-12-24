// Daily Reads: one pick a day from each topic, a full list per topic, and a Saved shelf.
const M = Modifier, P = ColorProvider, { Normal, SemiBold, Bold } = FontWeight, mid = Alignment.CenterVertically;
const K = { ground: P("#2046B4", "#132D77"), ink: P("#FFFFFF", "#FFFFFF"), soft: P("#CED6EF", "#BDC5D9"), box: P("#173796", "#0B1F5B"), accent: P("#F6DA6F", "#F6DA6F"), onAccent: P("#132D77", "#132D77"), track: P("#4665C1", "#495D96"), paper: P("#FFFFFF", "#EDEDED"), mate: P("#FFBFDC", "#FFBFDC"), mate2: P("#99EBAA", "#99EBAA") };

// SOURCES. Each topic has its feeds: [name, address, how many items to take, what its links contain]. Change them here, and the
// site in "hosts" of widget.json: a widget can reach 8 sites at most.
const PER_TOPIC = 7;
const YOUTUBE = "https://www.youtube.com/feeds/videos.xml?channel_id=";
const TOPICS = {
  ai: { name: "AI news", short: "AI", icon: "laptop", tone: K.accent, feeds: [
    ["Google AI", "https://blog.google/innovation-and-ai/technology/ai/rss/", 3],
    ["OpenAI", YOUTUBE + "UCXZCJLdBC09xxGZ6gcdrc6A", 2, "/watch"],
    ["Anthropic", YOUTUBE + "UCrDwWp7EBBv4NwvScIpBDOA", 2, "/watch"]] },
  world: { name: "World", short: "World", icon: "globe", tone: K.accent, feeds: [
    ["BBC", "https://feeds.bbci.co.uk/news/world/rss.xml", PER_TOPIC]] },
  ideas: { name: "Philosophy", short: "Ideas", icon: "lightbulb", tone: K.mate, rotate: true, feeds: [
    ["Aeon", "https://aeon.co/feed.rss", PER_TOPIC, "/essays/"]] },
  films: { name: "Documentaries", short: "Films", icon: "camera", tone: K.mate2, rotate: true, feeds: [
    ["DW", YOUTUBE + "UCW39zufHfsuGgpLviKh297Q", 4, "/watch"],
    ["Aeon", "https://aeon.co/feed.rss", 3, "/videos/"]] },
  past: { name: "Past events", short: "Past", icon: "history", tone: K.mate2, rotate: true, feeds: [] },
  stack: { name: "Substack", short: "Substack", icon: "email", tone: K.mate, rotate: true, feeds: [
    ["Astral Codex Ten", "https://www.astralcodexten.com/feed", 4],
    ["One Useful Thing", "https://www.oneusefulthing.org/api/v1/archive?sort=new&limit=8", 3]] },
};
const PAST_API = "https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/selected/";
const VIEWS = { today: { name: "Today", short: "Today", icon: "sun", tone: K.paper }, ...TOPICS, saved: { name: "Saved", short: "Saved", icon: "bookmark", tone: K.paper } };
const ORDER = Object.keys(VIEWS), KINDS = Object.keys(TOPICS), MAX_SAVED = 60, MAX_TITLE = 90;

const say = (text, size, weight, color, m = M, more) => Text(String(text), m, { fontSize: size, fontWeight: weight, color, letterSpacing: 0, maxLines: 1, overflow: TextOverflow.Ellipsis, ...(more?.maxLines > 1 && size < 20 ? { lineHeight: size * 1.3 } : {}), ...more });

// DATES (a day is a whole number: days since Jan 1 1970)
const DAY = 86400000;
const dayAt = (year, month, day) => Date.UTC(year, month - 1, day) / DAY;
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };
const dayOf = (when, zone) => {
  if (typeof when === "string" && /^\d{4}-\d{2}-\d{2}([T ][\d:.]+)?$/.test(when)) return dayAt(+when.slice(0, 4), +when.slice(5, 7), +when.slice(8, 10));
  if (typeof when === "number" && Math.abs(when) < 1e7) return when;
  const date = new Date(typeof when === "number" && when >= 1e9 && when < 4e9 ? when * 1000 : when ?? NaN), p = {};
  if (isNaN(date)) return NaN;
  for (const { type, value } of formatOf("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(date)) p[type] = +value;
  return dayAt(p.year, p.month, p.day);
};
const partsOf = day => { const d = new Date(day * DAY); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, n: d.getUTCDate(), weekday: d.getUTCDay() }; };
const sayDay = (day, locale, options = { weekday: "short", month: "short", day: "numeric" }) => formatOf(locale, { ...options, timeZone: "UTC" }).format(new Date(day * DAY));
const midnights = (now, n = 3) => Array.from({ length: n }, (_, i) => { const d = new Date(now); return { at: new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime() + 1000, state: {} }; });

// FEEDS: RSS (<item>) and Atom (<entry>) become { title, url, from, at }
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e) => {
  if (e[0] !== "#") return NAMED[e] ?? all;
  const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
});
const clean = s => decode(decode(s.replace(/<!\[CDATA\[|\]\]>/g, ""))).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const tagOf = (xml, name) => new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">").exec(xml)?.[1] ?? "";
const parseFeed = (xml, from) => (xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g) ?? []).slice(0, 40).map(x => {
  const at = Date.parse(clean(tagOf(x, "pubDate") || tagOf(x, "published") || tagOf(x, "updated")));
  const link = clean(tagOf(x, "link")) || decode(/<link[^>]*href="([^"]+)"/.exec(x)?.[1] ?? "");
  return { title: clean(tagOf(x, "title")).replace(/ \| DW Documentary$/, "").slice(0, 160), url: link.replace(/^http:/, "https:"), from, at: at || 0 };
});
// Substack also answers with a short JSON list, where its full feed is too large for a phone
const parseArchive = (data, from) => (data.posts ?? data).map(p => ({ title: clean(String(p.title)).slice(0, 160), url: String(p.canonical_url), from, at: Date.parse(p.post_date) || 0 }));

const getFeed = async ([from, url, most, part = ""]) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(from + " " + r.status);
  const all = url.includes("/api/") ? parseArchive(await r.json(), from) : parseFeed(await r.text(), from);
  return all.filter(a => a.title && /^https:\/\//.test(a.url) && a.url.length < 400 && a.url.includes(part) && a.title.length <= MAX_TITLE).slice(0, most);
};
// the page on the event itself, not on a country or a person in it
const EVENT = /massacre|disaster|bombing|battle|treaty|truce|flight_\d|siege|riot|crash|attack|revolt|war$|earthquake|eruption|assassination|election|^\d{4}_/i;
const pageOf = e => e.pages?.find(p => EVENT.test(p.title)) ?? e.pages?.[0];
// A long event is told by its page: "1968: Apollo 8, first crewed space mission to orbit the Moon"
const tellPast = (e, page) => {
  const noYear = v => clean(String(v ?? "")).replace(/^\d{4}(\s?[–-]\s?\d{2,4})?\s+/, "");   // the year leads the line already
  const name = noYear(page?.titles?.normalized ?? page?.title), about = page?.description ? name + ", " + noYear(page.description) : name;
  return [clean(String(e.text)).replace(/ \([^)]*(pictured|featured|shown)[^)]*\)/g, ""), about, name].map(t => e.year + ": " + t).find(t => t.length <= MAX_TITLE) ?? "";
};
const once = all => all.filter((a, i) => all.findIndex(b => b.url === a.url) === i);
const getPast = async ctx => {
  const day = dayOf(ctx.now, ctx.timeZone), { month, n } = partsOf(day), two = v => String(v).padStart(2, "0");
  const r = await fetch(PAST_API + two(month) + "/" + two(n));
  if (!r.ok) throw new Error("Past events " + r.status);
  const all = once(((await r.json()).selected ?? []).map(e => { const page = pageOf(e); return { title: tellPast(e, page), url: page?.content_urls?.desktop?.page ?? "", from: "On this day", at: 0, day }; }).filter(a => a.title && /^https:\/\//.test(a.url)));
  return all.length <= PER_TOPIC ? all : Array.from({ length: PER_TOPIC }, (_, i) => all[Math.round(i * (all.length - 1) / (PER_TOPIC - 1))]);   // spread over the centuries
};
const getTopic = async (kind, ctx) => {
  if (kind === "past") return getPast(ctx);
  const feeds = TOPICS[kind].feeds, got = await Promise.allSettled(feeds.map(getFeed));
  if (!got.some(r => r.value?.length)) return [];
  const old = ctx.state.lists[kind] ?? [];   // a feed that failed keeps its last items
  return once(got.flatMap((r, i) => r.value ?? old.filter(a => a.from === feeds[i][0]))).sort((a, b) => b.at - a.at);
};

const listOf = (ctx, kind) => (ctx.state.lists[kind] ?? []).filter(a => a.day === undefined || a.day === dayOf(ctx.now, ctx.timeZone));   // past events count on their own day only
// PICKS: news gives its newest article (a video if there is none), the slower topics give another one each day
const picksOf = ctx => KINDS.map((kind, i) => {
  const all = listOf(ctx, kind), n = all.length || 1, day = dayOf(ctx.now, ctx.timeZone);
  const pick = TOPICS[kind].rotate ? all[(((i - day) % n) + n) % n] : all.find(a => !a.url.includes("youtube.com")) ?? all[0];
  return pick ? { ...pick, kind } : { title: TOPICS[kind].name, from: TOPICS[kind].feeds.map(f => f[0]).join(", ") || "Wikipedia", kind, key: "wait-" + kind };
});
const isSaved = (s, url) => s.saved.some(a => a.url === url && !a.off);
const show = (ctx, view) => { ctx.state.view = view; ctx.state.saved = ctx.state.saved.filter(a => !a.off); };

// The rows of the open view. A thin list goes on with today's picks under a heading.
const rowsOf = ctx => {
  const { view, saved } = ctx.state, picks = picksOf(ctx);
  if (view === "today") {   // the picks, then all the rest, one topic after the other
    const rest = Array.from({ length: PER_TOPIC }, (_, i) => KINDS.map(kind => { const a = listOf(ctx, kind)[i]; return a && { ...a, kind }; })).flat().filter(a => a && !picks.some(p => p.url === a.url));
    return [...picks, ...rest].slice(0, 42);
  }
  const own = view === "saved" ? saved : listOf(ctx, view).map(a => ({ ...a, kind: view }));
  if (own.length > 6) return own;
  const more = picks.filter(a => a.url && !own.some(b => b.url === a.url)).map(a => ({ ...a, linkOnly: true, key: "more-" + a.kind }));
  const heading = own.length ? "Also today" : view === "saved" ? "Nothing saved yet" : "Nothing new yet";
  return [...own, ...(more.length || !own.length ? [{ heading, key: "heading" }] : []), ...more];
};

// How many lines a title takes in w dp, word by word. 99: a word is too long for the line
const linesOf = (title, size, w) => title.split(" ").reduce(([n, x], word) => { const c = word.length * size * 0.53, gap = size * 0.28; return c * 1.15 > w ? [99, 0] : x + c > w ? [n + 1, c + gap] : [n, x + c + gap]; }, [1, 0])[0];
// The type size and the count of whole rows (k) with which every title shows whole
const planOf = (titles, room, extra, w, want, scale) => {
  const need = Object.fromEntries([15, 13].map(size => [size, Math.max(...titles.map(t => linesOf(t, size * scale, w))) * size * 1.2 * scale + extra]));
  const k = size => Math.min(titles.length, Math.floor(room / need[size]));
  const size = k(15) >= Math.min(want, k(13)) ? 15 : 13;
  return { size, k: Math.max(1, k(size)) };
};
const savedCount = s => s.saved.filter(a => !a.off).length;
const freshOf = (ctx, id) => id === "today" ? KINDS.reduce((n, kind) => n + freshOf(ctx, kind), 0) : listOf(ctx, id).filter(a => a.day || dayOf(a.at, ctx.timeZone) >= dayOf(ctx.now, ctx.timeZone)).length;

widget = {
  initialState: { view: "today", lists: {}, saved: [] },
  refreshMinutes: 60,
  leftOut: { small: ["refresh", "open"], tall: ["open", "refresh"], large: ["next"] },
  async load(ctx) {
    const got = await Promise.allSettled(KINDS.map(kind => getTopic(kind, ctx)));
    const fresh = KINDS.filter((kind, i) => got[i].value?.length);
    if (!fresh.length) throw new Error("No feed answered");
    fresh.forEach(kind => { ctx.state.lists[kind] = got[KINDS.indexOf(kind)].value; });   // a topic that failed keeps its last list
  },
  timeline(ctx) { return midnights(ctx.now, 2); },
  actions: {
    async refresh(ctx) { await widget.load(ctx); },
    open(ctx, a) { show(ctx, a.view); },
    next(ctx) { show(ctx, ORDER[(ORDER.indexOf(ctx.state.view) + 1) % ORDER.length]); },
    save(ctx, a) {
      const s = ctx.state, old = s.saved.find(b => b.url === a.url);
      if (old) { if (!old.off || savedCount(s) < MAX_SAVED) old.off = !old.off; return; }   // an item taken off stays in its place until the view changes
      const item = KINDS.flatMap(kind => (s.lists[kind] ?? []).map(b => ({ ...b, kind }))).find(b => b.url === a.url);
      if (item && savedCount(s) < MAX_SAVED) s.saved = [item, ...s.saved];
    },
  },
  render(ctx) {
    const W = ctx.width, H = ctx.height, s = ctx.state, scale = ctx.fontScale, E = W < 150 || H < 130 ? 16 : 20;
    const small = ctx.size === "small", large = ctx.size === "large", flat = H < 160 && !small, narrow = W < 250, tiny = small && (W < 150 || H < 190);
    const view = VIEWS[s.view], mixed = s.view === "today" || s.view === "saved", today = dayOf(ctx.now, ctx.timeZone), keys = large && H >= 360, full = savedCount(s) >= MAX_SAVED;
    const when = a => { const d = a.at ? dayOf(a.at, ctx.timeZone) : NaN; return isNaN(d) ? "" : d >= today ? "today" : d === today - 1 ? "yesterday" : sayDay(d, ctx.locale, { month: "short", day: "numeric" }); };

    // the head: the open view, whose name goes to the next one, and Refresh
    const title = say(narrow ? view.short : view.name, W < 150 ? 15 : 17, Bold, K.ink);
    const fresh = s.view === "saved" ? 0 : freshOf(ctx, s.view), news = W < 330 ? "" : s.view === "today" ? sayDay(today, ctx.locale) + (fresh ? " · " + fresh + " new" : "") : fresh ? fresh + " new today" : "";
    const date = keys && news ? say(news, 15, Normal, K.soft, M.padding({ start: 8 })) : null;
    const next = Icon("caretRight", M.size(20), { tint: K.ink, contentDescription: "Next topic" });
    const head = Row(M.fillMaxWidth().height(36).padding({ start: E, end: E }), { verticalAlignment: mid },
      keys ? Row(M.weight(1), { verticalAlignment: mid }, title, date)
        : Row(M.weight(1).fillMaxHeight().clickable(action("next")), { verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(4) }, title, next),
      small || W < 170 ? null : IconButton(M.size(20).requiredSize(32), { onClick: action("refresh") }, Icon("arrowClockwise", M.size(20), { tint: K.soft, contentDescription: "Refresh" })));

    // large: one key for each topic, in its color. Over the keys a bar shows how much of the topic is new today
    const perLine = W >= 356 ? 8 : 4, chartHigh = perLine === 8 ? 40 : 0;
    const chart = chartHigh ? Chart(M.fillMaxWidth().height(chartHigh).padding({ horizontal: 16, bottom: 4 }), { type: "bar", xAxis: false, yAxis: false, domain: [0, PER_TOPIC], barWidth: 0.5, barRadius: 4,
      data: ORDER.map(id => { const n = TOPICS[id] ? freshOf(ctx, id) : 0; return { x: VIEWS[id].short, y: TOPICS[id] ? Math.max(n, 0.6) : 0, color: n ? VIEWS[id].tone : K.track }; }) }) : null;
    const key = id => { const v = VIEWS[id], on = id === s.view; return Box(M.weight(1).height(36).background(on ? v.tone : K.box, RoundedCornerShape(12)).selectable(on, action("open", { view: id })), { contentAlignment: Alignment.Center }, Icon(v.icon, M.size(20), { tint: on ? K.onAccent : v.tone, contentDescription: v.name })); };
    const keyLines = keys ? [chart, ...Array.from({ length: 8 / perLine }, (_, i) => Row(M.fillMaxWidth().padding({ horizontal: 16, bottom: 6 }), { horizontalArrangement: Arrangement.spacedBy(4) }, ORDER.slice(i * perLine, (i + 1) * perLine).map(key)))] : null;

    // the rows: as many as show whole
    const top = flat ? 8 : E - 8, foot = flat ? 8 : 12, room = H - top - foot - (flat ? 0 : 36) - (keys ? chartHigh + 42 * 8 / perLine : 0);
    const w = narrow ? W - 2 * E : W - 2 * E - (flat ? 54 : 86), meta = 17 * scale + 4, extra = flat ? 4 : tiny ? 18 : narrow ? 40 : 14;
    const everything = rowsOf(ctx), fitting = everything.filter(a => a.heading || linesOf(a.title, 13 * scale, w) * 15.6 * scale + extra <= room), rows = fitting.length ? fitting : everything.slice(0, 1);
    const plans = [extra + meta, extra].map(e => planOf(rows.map(a => a.title ?? a.heading), room, e, w, large ? 4 : narrow && !small ? 3 : 2, scale));
    const sourced = large && plans[0].k >= Math.min(4, plans[1].k), plan = plans[sourced ? 0 : 1], k = small || flat ? 1 : plan.k;

    const mark = a => { const on = isSaved(s, a.url); return a.url && !a.linkOnly
      ? Box(M.size(32).clickable(action("save", { url: a.url }), { enabled: on || !full }), { contentAlignment: Alignment.Center }, Icon(on ? "bookmarkFilled" : "bookmark", M.size(20), { tint: on ? K.accent : K.soft, contentDescription: on ? "Saved, " + a.title : "Save, " + a.title })) : null; };
    const words = a => say(a.title, plan.size, SemiBold, K.ink, M, { maxLines: 9, lineHeight: plan.size * 1.2 });
    const topicWord = a => say(TOPICS[a.kind].short, 13, SemiBold, TOPICS[a.kind].tone);
    const source = (a, room) => { const text = [[a.from, when(a)].filter(x => x).join(" · "), a.from].find(t => linesOf(t, 13 * scale, room) === 1); return text ? say(text, 13, Normal, K.soft) : topicWord(a); };
    const tile = a => Box(M.size(36).background(TOPICS[a.kind].tone, RoundedCornerShape(12)).clickable(action("open", { view: a.kind })), { contentAlignment: Alignment.Center }, Icon(TOPICS[a.kind].icon, M.size(20), { tint: K.onAccent, contentDescription: "Open " + TOPICS[a.kind].name }));
    const bar = a => Box(M.width(36), { contentAlignment: Alignment.CenterStart }, Box(M.size(8, 36).background(TOPICS[a.kind].tone, CircleShape)));

    const tinyRow = a => Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(8) }, Box(M.size(32, 6).background(TOPICS[a.kind].tone, CircleShape)), words(a));
    const narrowRow = a => Column(M.weight(1), { verticalArrangement: Arrangement.Center }, words(a),
      Row(M.fillMaxWidth().height(32), { verticalAlignment: mid }, Box(M.weight(1), mixed || a.linkOnly ? topicWord(a) : source(a, w - 32)), mark(a)));
    const wideRow = a => Row(M.weight(1).fillMaxWidth(), { verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(12) }, mixed || a.linkOnly ? tile(a) : bar(a),
      Column(M.weight(1), { verticalArrangement: Arrangement.spacedBy(4) }, words(a), sourced ? source(a, w) : null), mark(a));
    const flatRow = a => Row(M.weight(1).fillMaxWidth(), { verticalAlignment: mid, horizontalArrangement: Arrangement.spacedBy(12) }, Box(M.size(8, 36).background(TOPICS[a.kind].tone, CircleShape)), Box(M.weight(1), words(a)));
    const row = (i, a) => a.heading ? Box(M.fillMaxWidth().fillParentMaxHeight(1 / k).padding({ horizontal: E, vertical: 8 }), { contentAlignment: Alignment.CenterStart }, say(a.heading, 15, Normal, K.soft, M, { maxLines: 2 }))
      : Column(M.fillMaxWidth().fillParentMaxHeight(1 / k).clickable(openUrl(a.url ?? null)).padding({ start: E, end: narrow ? E : flat ? 14 : E - 6 }), i && k > 1 ? HorizontalDivider(M, { color: K.track }) : null, flat ? flatRow(a) : tiny ? tinyRow(a) : narrow ? narrowRow(a) : wideRow(a));
    const list = LazyColumn(M.weight(1), itemsIndexed(rows, { key: (i, a) => a.key ?? a.url }, row));

    return MaterialTheme({ colorScheme: { primary: K.accent, onPrimary: K.onAccent } }, Surface({ color: K.ground, contentColor: K.ink },
      flat ? Row(M.fillMaxSize().padding({ vertical: 8, end: E }), { verticalAlignment: mid }, list, Box(M.size(40).background(K.box, CircleShape).clickable(action("next")), { contentAlignment: Alignment.Center }, next))
        : Column(M.fillMaxSize().padding({ top, bottom: foot }), head, keyLines, list)));
  },
};
