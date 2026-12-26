(function () {
  "use strict";

  // Competitor Lab 1.1: derived only from the current public metadata report.
  // No extra API calls, persistence, OAuth, uploads, or publishing.

  const list = value => Array.isArray(value) ? value : [];
  const numeric = value => value === null || value === undefined || value === "" ? null :
    (Number.isFinite(Number(value)) ? Number(value) : null);
  const median = values => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const fmt = value => value === null || value === undefined || !Number.isFinite(Number(value))
    ? "—" : Number(value).toLocaleString();
  const make = (tag, cls, value) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined && value !== null) el.textContent = String(value);
    return el;
  };
  function link(parent, label, url) {
    if (!url || !/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(url)) return;
    const a = make("a", "", label);
    a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
    parent.append(a);
  }
  function sourceSignals(report) {
    if (Array.isArray(report.signals)) return report.signals;
    return list(report.queries).flatMap(group => list(group.signals).map(item => Object.assign({}, item, {
      topic: item.topic || group.topic || "Unclassified",
      query_language: item.query_language || group.language || "Unknown",
      region: item.region || group.region || report.region || "—"
    })));
  }
  function detectLanguage(text) {
    const s = String(text || "");
    const scripts = [
      ["Tamil", /[\u0B80-\u0BFF]/u], ["Telugu", /[\u0C00-\u0C7F]/u],
      ["Kannada", /[\u0C80-\u0CFF]/u], ["Malayalam", /[\u0D00-\u0D7F]/u],
      ["Bengali", /[\u0980-\u09FF]/u], ["Gujarati", /[\u0A80-\u0AFF]/u],
      ["Gurmukhi", /[\u0A00-\u0A7F]/u], ["Devanagari", /[\u0900-\u097F]/u],
      ["Arabic", /[\u0600-\u06FF]/u], ["CJK", /[\u3040-\u30FF\u3400-\u9FFF]/u],
      ["Latin", /[A-Za-z]/u]
    ];
    const counts = scripts.map(([name, re]) => ({
      name, count: Array.from(s).filter(ch => re.test(ch)).length
    })).filter(item => item.count > 0).sort((a, b) => b.count - a.count);
    const found = counts.map(item => item.name);
    const total = counts.reduce((sum, item) => sum + item.count, 0);
    if (!counts.length || !total) return { language: "Unknown", confidence: "Insufficient text", scripts: [] };
    const dominant = counts[0];
    const second = counts[1];
    if (second && second.count / total >= 0.2 && dominant.count / total < 0.8) {
      return { language: "Mixed scripts", confidence: "High script evidence", scripts: found };
    }
    const script = dominant.name;
    if (script === "Devanagari") {
      const hindi = /[\u0900-\u097F]/u.test(s) &&
        /(क्या|क्यों|कैसे|है|और|का|की|के|में|से|नहीं|एक|यह|वह|रहस्य|जानिए|देखें)/u.test(s);
      return { language: hindi ? "Hindi" : "Devanagari (language uncertain)", confidence: hindi ? "Moderate lexical + script evidence" : "Script only", scripts: found };
    }
    if (script === "Latin") return { language: "English / Latin-script", confidence: "Script only; language not verified", scripts: found };
    return { language: script + " script", confidence: "Script only; language not verified", scripts: found };
  }
  function formatOf(item) {
    if (item.format) return item.format;
    const seconds = numeric(item.duration_seconds);
    return seconds === null ? "Unknown format" : seconds <= 180 ? "SHORT_FORM_≤180S" : "LONG_FORM";
  }
  function titleHooks(title) {
    const s = String(title || "").toLowerCase();
    const out = [];
    if (/[?？]/u.test(s) || /^(why|what|how|क्या|क्यों|कैसे|कौन|कब)\b/u.test(s)) out.push("Question");
    if (/\bwhat if\b|अगर|यदि/u.test(s)) out.push("What-if");
    if (/\b(secret|mystery|mysterious|hidden|unexplained)\b|रहस्य|राज़/u.test(s)) out.push("Mystery / secret");
    if (/\b(shocking|unbelievable|surprising|amazing|mind[- ]blowing)\b|हैरान|चौंक|अद्भुत/u.test(s)) out.push("Surprise / reaction");
    if (/\b\d+\b|[०-९]/u.test(s)) out.push("Number-led");
    if (/\b(never|nobody|impossible|only|first|last|lost|forgotten|banned)\b|कभी नहीं|पहली बार/u.test(s)) out.push("Curiosity / contradiction");
    if (/\b(you|your)\b|आप|तुम/u.test(s)) out.push("Viewer-directed");
    return out.length ? out : ["Unclassified title structure"];
  }
  function channelKey(item) {
    return item.channel_id || String(item.channel_title || item.channel_name || "unknown").trim().toLowerCase();
  }
  function build(report) {
    const seen = new Set();
    const signals = sourceSignals(report).filter(item => {
      const key = item.video_id || item.id || item.video_url;
      if (!key || seen.has(key)) return false;
      seen.add(key); return true;
    }).map(item => {
      const detected = detectLanguage(item.title || "");
      return Object.assign({}, item, {
        topic: item.topic || "Unclassified",
        query_language: item.query_language || item.language || "Unknown",
        detected_language: detected.language,
        language_confidence: detected.confidence,
        detected_scripts: detected.scripts,
        format: formatOf(item),
        views: numeric(item.views),
        views_per_hour_since_publish: numeric(item.views_per_hour_since_publish),
        views_per_subscriber: numeric(item.views_per_subscriber),
        subscribers: numeric(item.subscribers),
        video_url: item.video_url || (item.video_id ? "https://www.youtube.com/watch?v=" + encodeURIComponent(item.video_id) : ""),
        hooks: titleHooks(item.title)
      });
    });

    const channels = new Map();
    signals.forEach(item => {
      const key = channelKey(item);
      if (!channels.has(key)) channels.set(key, {
        channel_id: item.channel_id || "", channel_name: item.channel_title || item.channel_name || "Channel unavailable",
        videos: [], topics: new Set(), languages: new Set(), formats: new Set(), dates: new Set()
      });
      const c = channels.get(key);
      c.videos.push(item); c.topics.add(item.topic); c.languages.add(item.detected_language);
      c.formats.add(item.format);
      if (item.published_at) c.dates.add(String(item.published_at).slice(0, 10));
    });
    const channelRankings = Array.from(channels.values()).map(c => {
      const best = [...c.videos].sort((a, b) =>
        (b.views_per_hour_since_publish ?? -1) - (a.views_per_hour_since_publish ?? -1))[0];
      const count = c.videos.length;
      const confidence = count >= 5 && c.dates.size >= 3 ? "Stronger sample" :
        count >= 3 && c.dates.size >= 2 ? "Moderate sample" : "Low sample";
      return {
        channel_id: c.channel_id, channel_name: c.channel_name,
        channel_url: c.channel_id ? "https://www.youtube.com/channel/" + encodeURIComponent(c.channel_id) : "",
        sample_video_count: count, distinct_publish_dates: c.dates.size,
        topics: [...c.topics], languages: [...c.languages], formats: [...c.formats],
        median_views: median(c.videos.map(v => v.views)),
        median_views_per_hour: median(c.videos.map(v => v.views_per_hour_since_publish)),
        median_views_per_subscriber: median(c.videos.map(v => v.views_per_subscriber)),
        subscribers: median(c.videos.map(v => v.subscribers)),
        confidence, best_video: best ? {
          title: best.title || "Untitled video", video_url: best.video_url,
          views: best.views, views_per_hour: best.views_per_hour_since_publish
        } : null
      };
    }).sort((a, b) => (b.median_views_per_hour ?? -1) - (a.median_views_per_hour ?? -1));

    const peers = new Map();
    signals.forEach(v => {
      const key = [v.topic, v.detected_language, v.format].join("|");
      if (!peers.has(key)) peers.set(key, []);
      peers.get(key).push(v);
    });
    const videoRankings = signals.map(v => {
      const group = peers.get([v.topic, v.detected_language, v.format].join("|")) || [];
      const independent = new Set(group.map(channelKey)).size;
      const baseline = median(group.map(x => x.views_per_hour_since_publish));
      const multiple = baseline > 0 && v.views_per_hour_since_publish !== null
        ? Number((v.views_per_hour_since_publish / baseline).toFixed(2)) : null;
      const confidence = group.length >= 8 && independent >= 5 ? "Stronger peer group" :
        group.length >= 5 && independent >= 3 ? "Moderate peer group" : "Insufficient peer group";
      return {
        video_id: v.video_id || "", title: v.title || "Untitled video", video_url: v.video_url,
        channel_name: v.channel_title || v.channel_name || "Channel unavailable",
        topic: v.topic, language: v.detected_language, query_language: v.query_language,
        language_confidence: v.language_confidence, format: v.format, views: v.views,
        views_per_hour: v.views_per_hour_since_publish, views_per_subscriber: v.views_per_subscriber,
        peer_video_count: group.length, peer_channel_count: independent,
        peer_median_views_per_hour: confidence === "Insufficient peer group" ? null : baseline,
        outlier_multiple: confidence === "Insufficient peer group" ? null : multiple,
        confidence, hooks: v.hooks
      };
    }).sort((a, b) => (b.views_per_hour ?? -1) - (a.views_per_hour ?? -1));

    const hookMap = new Map();
    signals.forEach(v => v.hooks.forEach(hook => {
      if (!hookMap.has(hook)) hookMap.set(hook, { videos: 0, channels: new Set(), velocity: [] });
      const x = hookMap.get(hook); x.videos++; x.channels.add(channelKey(v));
      if (v.views_per_hour_since_publish !== null) x.velocity.push(v.views_per_hour_since_publish);
    }));
    const hookPatterns = [...hookMap.entries()].map(([hook, x]) => ({
      dimension: "Title hook", pattern: hook, sample_count: x.videos,
      distinct_channels: x.channels.size, median_views_per_hour: median(x.velocity),
      confidence: x.videos >= 8 && x.channels.size >= 5 ? "Stronger sample" :
        x.videos >= 5 && x.channels.size >= 3 ? "Moderate sample" : "Early signal"
    })).sort((a, b) => (b.median_views_per_hour ?? -1) - (a.median_views_per_hour ?? -1));

    const opportunityMap = new Map();
    signals.forEach(v => {
      const key = [v.topic, v.detected_language, v.format].join("|");
      if (!opportunityMap.has(key)) opportunityMap.set(key, { topic: v.topic, language: v.detected_language,
        format: v.format, videos: [], channels: new Set(), hooks: new Map() });
      const x = opportunityMap.get(key); x.videos.push(v); x.channels.add(channelKey(v));
      v.hooks.forEach(h => x.hooks.set(h, (x.hooks.get(h) || 0) + 1));
    });
    const opportunities = [...opportunityMap.values()].map(x => {
      const velocity = median(x.videos.map(v => v.views_per_hour_since_publish));
      const count = x.videos.length, channelCount = x.channels.size;
      const confidence = count >= 8 && channelCount >= 5 ? "Stronger sample" :
        count >= 5 && channelCount >= 3 ? "Moderate sample" : "Early signal";
      const leadingHook = [...x.hooks.entries()].sort((a, b) => b[1] - a[1])[0];
      return {
        topic: x.topic, language: x.language, format: x.format, video_count: count,
        channel_count: channelCount, median_views_per_hour: velocity, confidence,
        common_hook: leadingHook ? leadingHook[0] : "Explore a distinctive factual question",
        suggested_angle: "Create an original, fact-checked " + x.topic.toLowerCase() +
          " story in " + x.language + " with a " + (leadingHook ? leadingHook[0].toLowerCase() : "curiosity-led") +
          " opening; do not copy sampled titles or footage."
      };
    }).sort((a, b) => (b.median_views_per_hour ?? -1) - (a.median_views_per_hour ?? -1));

    return {
      status: "COMPETITOR_RESEARCH_ONLY", source: "Derived locally from current Public Discovery report",
      source_type: "PUBLIC_DISCOVERY_DERIVED", version: "1.1",
      generated_at: new Date().toISOString(), checked_at: report.checked_at || null,
      region: report.region || "—", freshness_window_days: numeric(report.days),
      fresh_video_count: signals.length, channel_count: channelRankings.length,
      channel_rankings: channelRankings, channel_summaries: channelRankings,
      video_rankings: videoRankings, cross_channel_outlier_comparisons: videoRankings,
      hook_patterns: hookPatterns, creative_pattern_signals: hookPatterns.concat(opportunities.map(x => ({
        dimension: "Topic / format opportunity", pattern: x.topic + " · " + x.language + " · " + x.format,
        sample_count: x.video_count, distinct_channels: x.channel_count, confidence: x.confidence
      }))),
      content_opportunities: opportunities,
      language_audit: {
        counts: [...signals.reduce((m, v) => m.set(v.detected_language, (m.get(v.detected_language) || 0) + 1), new Map())]
          .map(([language, count]) => ({ language, count })),
        note: "Language is estimated from the title's writing system and limited Hindi vocabulary. It is not a reliable full language detector; Latin script does not prove English."
      },
      limitations: [
        "The sample is query-based public search, not a complete Trending feed or verified competitor list.",
        "A sampled channel is only a competitor candidate. Channel rankings are low confidence unless multiple videos and publish dates are represented.",
        "Channel-level medians are snapshots of the sampled videos, not historical channel growth.",
        "Language labels are title-script heuristics; Latin script is not proof of English and Devanagari can represent several languages.",
        "Video outlier comparisons require at least five peer videos across three channels for moderate confidence; stronger labels require eight videos across five channels.",
        "Views/hour and views/subscriber are descriptive snapshots, not forecasts or proof of virality.",
        "Title-hook patterns are text classifications, not evidence of retention, click-through rate, or audience demand.",
        "Short-form is estimated by duration at 180 seconds or less; this is not official Shorts classification.",
        "Public metadata does not provide competitor retention, impressions, CTR, demographics, or private Studio analytics.",
        "No additional API calls are made by Competitor Lab. Data and API key remain in page memory only."
      ]
    };
  }

  function renderAuto(report) {
    const view = document.getElementById("view");
    if (!view) return;
    view.replaceChildren();
    const summary = make("section", "section card");
    summary.append(make("h2", "", "Competitor Lab 1.1 · Deeper public-sample intelligence"));
    summary.append(make("p", "", report.fresh_video_count + " unique videos · " +
      report.channel_count + " sampled channels · " + report.region));
    summary.append(make("p", "small", "Up to 50 results per each of 8 search queries. Checked: " +
      (report.checked_at || "—") + " · Competitor Lab itself makes no extra API calls."));
    summary.append(make("p", "small warning", "These are sampled channels, not confirmed direct competitors. Rankings describe this sample, not future growth."));
    view.append(summary);

    const channels = make("section", "section card");
    channels.append(make("h2", "", "Channel rankings · confidence-aware"));
    channels.append(make("p", "small", "Ranked by median views/hour among sampled videos. Low-sample channels are shown but should not be treated as reliable rankings."));
    report.channel_rankings.slice(0, 30).forEach((c, i) => {
      const row = make("div", "item");
      const head = make("div", "row");
      const name = make("div");
      if (c.channel_url) link(name, (i + 1) + ". " + c.channel_name, c.channel_url);
      else name.append(make("strong", "", (i + 1) + ". " + c.channel_name));
      name.append(make("div", "small", c.sample_video_count + " videos · " + c.distinct_publish_dates +
        " publish dates · " + c.confidence));
      head.append(name, make("div", "score", fmt(c.median_views_per_hour) + " views/hour"));
      row.append(head);
      row.append(make("p", "small", "Median views " + fmt(c.median_views) +
        " · Median views/subscriber " + fmt(c.median_views_per_subscriber) +
        " · Subscribers " + fmt(c.subscribers) + " · " + c.languages.join(", ")));
      if (c.best_video) {
        const p = make("p", "small"); p.append(document.createTextNode("Best sampled video: "));
        link(p, c.best_video.title, c.best_video.video_url);
        p.append(document.createTextNode(" · " + fmt(c.best_video.views) + " views"));
        row.append(p);
      }
      channels.append(row);
    });
    view.append(channels);

    const videos = make("section", "section card");
    videos.append(make("h2", "", "Video rankings · velocity and peer confidence"));
    videos.append(make("p", "small", "Velocity is a snapshot. Peer comparisons are suppressed when the comparison group is too small."));
    report.video_rankings.slice(0, 30).forEach((v, i) => {
      const row = make("div", "item");
      const title = make("div"); link(title, (i + 1) + ". " + v.title, v.video_url);
      row.append(title);
      row.append(make("div", "small", v.channel_name + " · " + v.topic + " · " + v.language + " · " + v.format));
      row.append(make("p", "small", fmt(v.views) + " views · " + fmt(v.views_per_hour) +
        " views/hour · " + fmt(v.views_per_subscriber) + " views/subscriber"));
      row.append(make("p", "small", v.confidence + (v.outlier_multiple === null ? "" :
        " · " + v.outlier_multiple + "× peer median") + " · Hooks: " + v.hooks.join(", ")));
      videos.append(row);
    });
    view.append(videos);

    const languages = make("section", "section card");
    languages.append(make("h2", "", "Language detection audit"));
    languages.append(make("p", "small", report.language_audit.note));
    report.language_audit.counts.forEach(x => languages.append(make("div", "item", x.language + " · " + x.count + " videos")));
    view.append(languages);

    const hooks = make("section", "section card");
    hooks.append(make("h2", "", "Title hooks and framing patterns"));
    report.hook_patterns.slice(0, 15).forEach(x => hooks.append(make("div", "item",
      x.pattern + " · " + x.sample_count + " videos · " + x.distinct_channels +
      " channels · Median " + fmt(x.median_views_per_hour) + " views/hour · " + x.confidence)));
    view.append(hooks);

    const ideas = make("section", "section card");
    ideas.append(make("h2", "", "ClipOrbit content opportunities"));
    ideas.append(make("p", "small", "Evidence-led starting points for original Hindi/English content. Verify every factual claim and do not copy competitors."));
    report.content_opportunities.slice(0, 20).forEach(x => {
      const row = make("div", "item");
      row.append(make("strong", "", x.topic + " · " + x.language + " · " + x.format));
      row.append(make("p", "small", x.video_count + " sampled videos · " + x.channel_count +
        " channels · " + fmt(x.median_views_per_hour) + " median views/hour · " + x.confidence));
      row.append(make("p", "small", "Common title hook: " + x.common_hook));
      row.append(make("p", "", x.suggested_angle));
      ideas.append(row);
    });
    view.append(ideas);

    const limitations = make("section", "section card");
    limitations.append(make("h2", "", "Evidence limitations"));
    report.limitations.forEach(x => limitations.append(make("p", "small warning", x)));
    view.append(limitations);
  }

  const previousRender = render;
  render = function () {
    if (activeTab === "competitors" && reports.public &&
        (!reports.competitors || reports.competitors.source_type === "PUBLIC_DISCOVERY_DERIVED")) {
      reports.competitors = build(reports.public);
      previousRender();
      renderAuto(reports.competitors);
      return;
    }
    previousRender();
  };
})();