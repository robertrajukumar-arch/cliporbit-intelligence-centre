(function () {
  "use strict";

  // ClipOrbit hybrid research: public YouTube metadata + optional manually reviewed Studio evidence.
  // API credentials remain in this page's memory only. No localStorage, cookies, or server proxy.
  let apiKey = "";
  let scanBusy = false;
  const TOPICS = [
    { topic: "Space and universe mysteries", en: "space mystery unexplained universe facts", hi: "अंतरिक्ष के रहस्य ब्रह्मांड के रोचक तथ्य" },
    { topic: "Science and human body", en: "science mystery human body surprising facts", hi: "विज्ञान के रहस्य मानव शरीर के रोचक तथ्य" },
    { topic: "History and ancient civilizations", en: "ancient history mystery civilization facts", hi: "प्राचीन इतिहास के रहस्य सभ्यता के रोचक तथ्य" },
    { topic: "Animals and nature", en: "animal behavior unusual nature facts", hi: "जानवरों के रहस्य प्रकृति के रोचक तथ्य" }
  ];

  function el(tag, className, text) {
    const item = document.createElement(tag);
    if (className) item.className = className;
    if (text !== undefined) item.textContent = String(text);
    return item;
  }

  function addStyles() {
    if (document.getElementById("hybrid-research-style")) return;
    const style = el("style");
    style.id = "hybrid-research-style";
    style.textContent = [
      ".hybrid-panel{margin-top:14px;border:1px solid var(--line);border-radius:14px;background:var(--panel);padding:14px}",
      ".hybrid-panel h2{margin:0 0 8px}",
      ".hybrid-grid{display:grid;grid-template-columns:1fr;gap:10px;margin:12px 0}",
      ".hybrid-field{display:grid;gap:5px;color:var(--muted);font-size:.84rem}",
      ".hybrid-field input,.hybrid-field select{width:100%;min-width:0;background:var(--panel2);border:1px solid var(--line);border-radius:9px;padding:10px;color:var(--text);font:inherit}",
      ".hybrid-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}",
      ".hybrid-check{display:flex;gap:9px;align-items:flex-start;color:var(--muted);font-size:.82rem;margin:10px 0}",
      ".hybrid-check input{margin-top:4px}",
      ".hybrid-note{font-size:.78rem;color:var(--muted)}",
      ".hybrid-error{color:var(--bad)}",
      ".hybrid-results{margin-top:10px;padding:10px;border:1px solid var(--line);border-radius:10px}",
      ".hybrid-results a{color:var(--accent);overflow-wrap:anywhere}",
      "@media(min-width:720px){.hybrid-grid{grid-template-columns:2fr 1fr 1fr}}"
    ].join("");
    document.head.append(style);
  }

  function apiErrorMessage(payload, response) {
    const message = payload && payload.error && payload.error.message;
    if (response && response.status === 403) {
      return "YouTube rejected this request. Check that YouTube Data API v3 is enabled, the key is restricted to this website and API, and your daily search quota is available. Google response: " + (message || "403 Forbidden");
    }
    if (response && response.status === 400) return "The API request was rejected: " + (message || "Bad request.");
    return message || ("YouTube API request failed (" + (response ? response.status : "network") + ").");
  }

  async function getJson(url) {
    const response = await fetch(url, { method: "GET", mode: "cors", credentials: "omit", cache: "no-store" });
    let payload;
    try { payload = await response.json(); } catch (_) { payload = {}; }
    if (!response.ok || payload.error) throw new Error(apiErrorMessage(payload, response));
    return payload;
  }

  function isoDurationSeconds(value) {
    const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value || "");
    if (!match) return null;
    return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
  }

  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function tokenOverlap(a, b) {
    const stop = new Set(["and", "the", "of", "for", "facts", "mystery", "mysteries", "रोचक", "तथ्य", "के", "का", "की"]);
    const left = new Set(String(a || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 2 && !stop.has(x)));
    const right = new Set(String(b || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(x => x.length > 2 && !stop.has(x)));
    if (!left.size || !right.size) return 0;
    let shared = 0;
    left.forEach(word => { if (right.has(word)) shared++; });
    return shared / Math.max(left.size, right.size);
  }

  async function youtubeRequest(resource, params, key) {
    const query = new URLSearchParams(params);
    query.set("key", key);
    return getJson("https://youtube.googleapis.com/youtube/v3/" + resource + "?" + query.toString());
  }

  async function runPublicScan(region, days, onProgress) {
    const key = apiKey.trim();
    if (!key) throw new Error("Enter your YouTube Data API key first. The key is used only in this page session.");
    if (!/^[A-Z]{2}$/.test(region)) throw new Error("Region must be a two-letter country code, such as IN.");
    const checkedAt = new Date();
    const publishedAfter = new Date(checkedAt.getTime() - days * 86400000).toISOString();
    const querySpecs = [];
    TOPICS.forEach(item => {
      querySpecs.push({ topic: item.topic, language: "English", langCode: "en", query: item.en });
      querySpecs.push({ topic: item.topic, language: "Hindi", langCode: "hi", query: item.hi });
    });
    let completed = 0;
    const searchResults = await Promise.all(querySpecs.map(async spec => {
      const payload = await youtubeRequest("search", {
        part: "snippet", type: "video", order: "date", publishedAfter,
        maxResults: "50", regionCode: region, relevanceLanguage: spec.langCode, q: spec.query
      }, key);
      completed++;
      onProgress("Public search " + completed + "/8 completed · 8 search calls used for this scan.");
      return { spec, items: Array.isArray(payload.items) ? payload.items : [] };
    }));

    const byId = new Map();
    const queryReports = [];
    searchResults.forEach(group => {
      const ids = [];
      group.items.forEach(result => {
        const videoId = result.id && result.id.videoId;
        if (!videoId || !result.snippet) return;
        ids.push(videoId);
        if (!byId.has(videoId)) {
          byId.set(videoId, {
            video_id: videoId, video_url: "https://www.youtube.com/watch?v=" + encodeURIComponent(videoId),
            title: result.snippet.title || "", channel_title: result.snippet.channelTitle || "",
            channel_id: result.snippet.channelId || "", published_at: result.snippet.publishedAt || "",
            topic: group.spec.topic, language: group.spec.language, query: group.spec.query, region
          });
        }
      });
      queryReports.push({ query: group.spec.query, topic: group.spec.topic, language: group.spec.language, region,
        signals_received: ids.length, signals_stored: ids.length, video_ids: ids });
    });

    const ids = Array.from(byId.keys());
    const videoDetails = [];
    for (let i = 0; i < ids.length; i += 50) {
      const batch = ids.slice(i, i + 50);
      if (!batch.length) continue;
      const payload = await youtubeRequest("videos", {
        part: "snippet,statistics,contentDetails", id: batch.join(",")
      }, key);
      videoDetails.push.apply(videoDetails, Array.isArray(payload.items) ? payload.items : []);
    }
    const channelIds = Array.from(new Set(Array.from(byId.values()).map(item => item.channel_id).filter(Boolean)));
    const channelStats = new Map();
    for (let i = 0; i < channelIds.length; i += 50) {
      const batch = channelIds.slice(i, i + 50);
      const payload = await youtubeRequest("channels", { part: "statistics", id: batch.join(",") }, key);
      (payload.items || []).forEach(item => channelStats.set(item.id, item.statistics || {}));
    }

    const detailMap = new Map(videoDetails.map(item => [item.id, item]));
    const signals = [];
    byId.forEach((base, id) => {
      const detail = detailMap.get(id);
      if (!detail) return;
      const stats = detail.statistics || {};
      const durationSeconds = isoDurationSeconds(detail.contentDetails && detail.contentDetails.duration);
      const publishedMs = Date.parse(base.published_at);
      const ageHours = Number.isFinite(publishedMs) ? Math.max(0.1, (checkedAt.getTime() - publishedMs) / 3600000) : null;
      const views = Number(stats.viewCount || 0);
      const subscribersValue = channelStats.get(base.channel_id);
      const subscribers = subscribersValue && subscribersValue.hiddenSubscriberCount !== true &&
        subscribersValue.subscriberCount !== undefined ? Number(subscribersValue.subscriberCount) : null;
      signals.push(Object.assign({}, base, {
        views, likes: stats.likeCount === undefined ? null : Number(stats.likeCount),
        comments: stats.commentCount === undefined ? null : Number(stats.commentCount),
        subscribers, duration_seconds: durationSeconds,
        format: durationSeconds !== null && durationSeconds <= 180 ? "SHORT_FORM_≤180S" : "LONG_FORM",
        views_per_hour_since_publish: ageHours ? Math.round(views / ageHours) : null,
        views_per_subscriber: subscribers && subscribers > 0 ? Number((views / subscribers).toFixed(3)) : null,
        age_hours: ageHours
      }));
    });

    const byTopic = new Map();
    signals.forEach(item => {
      const keyName = item.topic + "|" + item.language;
      if (!byTopic.has(keyName)) byTopic.set(keyName, []);
      byTopic.get(keyName).push(item);
    });
    byTopic.forEach(items => {
      const baseline = median(items.map(item => item.views_per_hour_since_publish));
      items.forEach(item => {
        item.outlier_multiple = baseline > 0 && item.views_per_hour_since_publish !== null ?
          Number((item.views_per_hour_since_publish / baseline).toFixed(2)) : null;
      });
    });

    queryReports.forEach(group => {
      const groupSignals = signals.filter(item => item.query === group.query);
      group.signals = groupSignals;
      group.signals_received = groupSignals.length;
      group.signals_stored = groupSignals.length;
      group.unique_videos = groupSignals.length;
      group.unique_channels = new Set(groupSignals.map(item => item.channel_id)).size;
      delete group.video_ids;
    });

    return {
      status: "PUBLIC_DISCOVERY_COMPLETE", source: "YouTube Data API v3 · public metadata",
      region, language: "English + Hindi query coverage · detected scripts/languages in Competitor Lab", checked_at: checkedAt.toISOString(), days,
      quota_search_calls_used_this_scan: 8, results_per_query_requested: 50, default_search_calls_per_day: 100,
      queries: queryReports, signals,
      query_groups: queryReports.map(item => ({
        query: item.query, topic: item.topic, language: item.language, region: item.region,
        unique_videos: item.unique_videos, unique_channels: item.unique_channels
      })),
      limitations: [
        "Public search results are query-based samples (up to 50 results per query), not a complete or universal Trending feed.",
        "YouTube Data API search results and public counters can be incomplete or delayed.",
        "Short-form is estimated from duration at 180 seconds or less; this is not an official Shorts classification. Language hints from search queries are not authoritative; Competitor Lab applies a script-based title heuristic.",
        "Views per hour and views per subscriber are descriptive snapshots, not forecasts or proof of virality.",
        "No private channel analytics, retention, audience demographics, or private Studio data is accessed.",
        "Results are held in page memory only and are cleared when the page is refreshed or closed."
      ]
    };
  }

  function buildTrendReport(includeStudio) {
    const publicReport = reports.public;
    if (!publicReport) throw new Error("Run or import Public Discovery first. Trend Radar needs public video evidence.");
    const sourceSignals = Array.isArray(publicReport.signals) ? publicReport.signals :
      safeArray(publicReport.queries).flatMap(group => safeArray(group.signals).map(item => Object.assign({}, item, {
        topic: item.topic || group.topic || group.query || "Unclassified topic",
        language: item.language || group.language || publicReport.language || "Unknown",
        region: item.region || group.region || publicReport.region || "—"
      })));
    if (!sourceSignals.length) throw new Error("The loaded Public Discovery report contains no usable video observations.");
    const groups = new Map();
    sourceSignals.forEach(item => {
      const groupKey = item.topic + "|" + item.language;
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(item);
    });
    const ranked = [];
    groups.forEach(items => {
      const velocity = median(items.map(item => item.views_per_hour_since_publish));
      const ratios = median(items.map(item => item.views_per_subscriber).filter(Number.isFinite));
      const outlier = median(items.map(item => item.outlier_multiple).filter(Number.isFinite));
      const channels = new Set(items.map(item => item.channel_id).filter(Boolean)).size;
      const age = median(items.map(item => item.age_hours).filter(Number.isFinite));
      let studioCount = 0;
      if (includeStudio && reports.studio && Number(reports.studio.freshness_hours) <= 720) {
        safeArray(reports.studio.topic_summary).forEach(studioItem => {
          if (studioItem.language && studioItem.language.toLowerCase().startsWith(items[0].language.toLowerCase().slice(0, 2)) &&
              tokenOverlap(studioItem.topic, items[0].topic) >= 0.25) {
            studioCount += Number(studioItem.observation_count || 0);
          }
        });
      }
      const recencyScore = age === null ? 0 : Math.max(0, 1 - age / (Number(publicReport.days || 30) * 24));
      const velocityScore = velocity === null ? 0 : Math.min(1, Math.log1p(velocity) / Math.log1p(1500));
      const outlierScore = outlier === null ? 0 : Math.min(1, Math.log1p(outlier) / Math.log1p(8));
      const breadthScore = Math.min(1, channels / 5);
      const sampleScore = Math.min(1, items.length / 8);
      const score = Math.round(100 * (0.2 * recencyScore + 0.25 * velocityScore + 0.25 * outlierScore + 0.2 * breadthScore + 0.1 * sampleScore) + Math.min(8, studioCount * 2));
      ranked.push({
        topic: items[0].topic, region: publicReport.region, language: items[0].language,
        format: items.some(item => item.format === "SHORT_FORM_≤180S") && items.some(item => item.format === "LONG_FORM") ? "Short-form + Long-form" : items.some(item => item.format === "SHORT_FORM_≤180S") ? "Short-form (≤180s)" : "Long-form",
        score: Math.min(100, score), action: score >= 65 ? "Investigate now" : score >= 42 ? "Watch closely" : "Low evidence · gather more observations",
        independent_publishers: channels, observation_count: items.length,
        median_views_per_hour: velocity, median_views_per_subscriber: ratios,
        median_outlier_multiple: outlier, median_age_hours: age,
        manual_studio_observations: studioCount,
        minimum_evidence_note: channels < 3 || items.length < 4 ? "Early signal only: fewer than 3 independent channels or 4 video observations. Do not treat this as a confirmed trend." : "",
        evidence_links: items.slice(0, 5).map(item => ({ title: item.title, url: item.video_url, channel: item.channel_title }))
      });
    });
    ranked.sort((a, b) => b.score - a.score || b.independent_publishers - a.independent_publishers);
    return {
      status: "RESEARCH_ONLY", checked_at: publicReport.checked_at,
      freshness_window_hours: Number(publicReport.days || 30) * 24,
      ranked_topics: ranked,
      public_youtube_discovery_context: {
        status: "Public YouTube Data API query sample · no private account connection",
        query_groups: publicReport.query_groups
      },
      scoring_note: "Heuristic evidence score based on recency, public views/hour, channel-relative reach, outlier ratio, sample size and (when enabled) fresh manually reviewed Studio observations. Not a prediction of virality or views.",
      studio_evidence_included: Boolean(includeStudio),
      limitations: publicReport.limitations
    };
  }

  function appendResearchPanel() {
    if (activeTab !== "trends") return;
    const view = document.getElementById("view");
    if (!view || document.getElementById("hybrid-research-panel")) return;
    addStyles();
    const panel = el("section", "hybrid-panel");
    panel.id = "hybrid-research-panel";
    panel.append(el("h2", "", "Hybrid Research Engine"));
    panel.append(el("p", "hybrid-note", "Run fresh public YouTube research, then rank evidence in Trend Radar. No channel sign-in or OAuth is used."));
    const grid = el("div", "hybrid-grid");
    const keyLabel = el("label", "hybrid-field", "YouTube Data API key · session only");
    const keyInput = document.createElement("input");
    keyInput.type = "password"; keyInput.autocomplete = "off"; keyInput.placeholder = "Paste your restricted API key";
    keyInput.value = apiKey;
    keyInput.addEventListener("input", () => { apiKey = keyInput.value.trim(); });
    keyLabel.append(keyInput);
    const regionLabel = el("label", "hybrid-field", "Region");
    const region = document.createElement("select");
    [["IN", "India (IN)"], ["US", "United States (US)"], ["GB", "United Kingdom (GB)"], ["CA", "Canada (CA)"], ["AU", "Australia (AU)"]].forEach(pair => {
      const option = document.createElement("option"); option.value = pair[0]; option.textContent = pair[1]; region.append(option);
    });
    region.value = "IN"; regionLabel.append(region);
    const daysLabel = el("label", "hybrid-field", "Freshness window");
    const days = document.createElement("select");
    [["7", "Last 7 days"], ["30", "Last 30 days"], ["90", "Last 90 days"]].forEach(pair => {
      const option = document.createElement("option"); option.value = pair[0]; option.textContent = pair[1]; days.append(option);
    });
    days.value = "30"; daysLabel.append(days);
    grid.append(keyLabel, regionLabel, daysLabel);
    panel.append(grid);
    const includeLabel = el("label", "hybrid-check");
    const include = document.createElement("input"); include.type = "checkbox";
    const includeText = el("span", "", "Include loaded Studio Research as secondary evidence only if it contains genuine, manually reviewed observations. Do not include synthetic/sample test records.");
    includeLabel.append(include, includeText);
    panel.append(includeLabel);
    const actions = el("div", "hybrid-actions");
    const run = el("button", "primary", "Run public research · 8 searches × up to 50 results");
    const rebuild = el("button", "", "Rebuild Trend Radar from loaded reports");
    actions.append(run, rebuild);
    panel.append(actions);
    const note = el("p", "hybrid-note", "Quota note: the current default YouTube Data API allowance lists 100 search.list calls per day. This scan uses 8 search calls (up to 50 results each) plus public video/channel metadata lookups. Check your own Google Cloud quota before repeated scans.");
    panel.append(note);
    const resultBox = el("div", "hybrid-results");
    resultBox.id = "hybrid-research-status";
    resultBox.append(el("p", "hybrid-note", "No automatic public scan has been run in this page session."));
    panel.append(resultBox);
    const setup = el("p", "hybrid-note", "Setup: create a Google Cloud project → enable YouTube Data API v3 → create an API key → restrict Website referrers to https://robertrajukumar-arch.github.io/* and API access to YouTube Data API v3. No OAuth client or channel login is required.");
    panel.append(setup);
    const links = el("div", "hybrid-note");
    const cloud = el("a", "", "Google Cloud Console · create and restrict an API key");
    cloud.href = "https://console.cloud.google.com/apis/credentials"; cloud.target = "_blank"; cloud.rel = "noopener noreferrer";
    const docs = el("a", "", "YouTube Data API quota and setup documentation");
    docs.href = "https://developers.google.com/youtube/data/determine_quota_cost"; docs.target = "_blank"; docs.rel = "noopener noreferrer";
    links.append(cloud, document.createTextNode(" · "), docs);
    panel.append(links);
    const warning = el("p", "hybrid-note warning", "Security: this is a public browser app. Restrict your key to the ClipOrbit Pages website and YouTube Data API v3 only. Anyone who can use this public page may be able to inspect a key while it is entered. Never use an unrestricted key.");
    panel.append(warning);
    view.append(panel);

    run.addEventListener("click", async () => {
      if (scanBusy) return;
      scanBusy = true; run.disabled = true; rebuild.disabled = true;
      resultBox.replaceChildren(el("p", "hybrid-note", "Starting public YouTube search…"));
      try {
        const publicReport = await runPublicScan(region.value, Number(days.value), message => {
          resultBox.replaceChildren(el("p", "hybrid-note", message));
        });
        reports.public = publicReport;
        reports.trends = buildTrendReport(include.checked);
        statusLine.textContent = "Public research complete: " + publicReport.signals.length + " public videos from 8 search queries. Trend Radar updated in page memory.";
        resultBox.replaceChildren(
          el("p", "good", "Research complete · " + publicReport.signals.length + " videos · " + publicReport.query_groups.length + " query groups."),
          el("p", "hybrid-note", "Search calls used this scan: 8. Video and channel metadata were retrieved for the returned public results. Nothing was saved or uploaded.")
        );
        render();
      } catch (error) {
        resultBox.replaceChildren(el("p", "hybrid-error", error && error.message ? error.message : "Public research failed."));
      } finally {
        scanBusy = false; run.disabled = false; rebuild.disabled = false;
      }
    });
    rebuild.addEventListener("click", () => {
      try {
        reports.trends = buildTrendReport(include.checked);
        statusLine.textContent = "Trend Radar rebuilt from the loaded Public Discovery report" + (include.checked ? " and selected Studio Research observations." : ".");
        render();
      } catch (error) {
        resultBox.replaceChildren(el("p", "hybrid-error", error.message || "Could not rebuild Trend Radar."));
      }
    });
    if (reports.public && reports.trends) {
      const loadedSignals = Array.isArray(reports.public.signals) ? reports.public.signals.length :
        safeArray(reports.public.queries).reduce((total, group) => total + safeArray(group.signals).length, 0);
      resultBox.replaceChildren(
        el("p", "good", "Public Discovery data is loaded · " + loadedSignals + " video observations."),
        el("p", "hybrid-note", "Trend Radar currently contains " + reports.trends.ranked_topics.length + " ranked topic groups. You can rebuild it with optional Studio evidence.")
      );
    }
  }

  const originalRender = render;
  render = function () {
    originalRender();
    if (activeTab === "trends") appendResearchPanel();
  };
  document.getElementById("clear-reports").addEventListener("click", () => { apiKey = ""; });
  render();
})();