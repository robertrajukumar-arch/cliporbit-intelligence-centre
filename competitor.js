(function () {
  "use strict";

  // Competitor Lab 1.2. Local analysis of the current Public Discovery report only.
  // No API calls, persistence, OAuth, uploads, or publishing.

  const list = value => Array.isArray(value) ? value : [];
  const num = value => value === null || value === undefined || value === "" ? null :
    (Number.isFinite(Number(value)) ? Number(value) : null);
  const median = values => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  };
  const fmt = value => value === null || value === undefined || !Number.isFinite(Number(value))
    ? "—" : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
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

  const SCRIPT_RANGES = [
    ["Tamil", /[\u0B80-\u0BFF]/u], ["Telugu", /[\u0C00-\u0C7F]/u],
    ["Kannada", /[\u0C80-\u0CFF]/u], ["Malayalam", /[\u0D00-\u0D7F]/u],
    ["Bengali", /[\u0980-\u09FF]/u], ["Gujarati", /[\u0A80-\u0AFF]/u],
    ["Gurmukhi", /[\u0A00-\u0A7F]/u], ["Devanagari", /[\u0900-\u097F]/u],
    ["Arabic", /[\u0600-\u06FF]/u], ["CJK", /[\u3040-\u30FF\u3400-\u9FFF]/u],
    ["Latin", /[A-Za-z]/u]
  ];
  const HINDI_ROMAN = new Set(("hai hain tha thi the kya kyu kyun kaise kab kahan ka ki ke mein mai me se par aur ya nahi nahin ek do teen " +
    "yeh yah woh wo iska uska unka aap tum hum mera meri tere tera duniya rahasya sach kahani kahaniyan ajeeb anokha " +
    "dekho janiye jaane jaaniye chhupa chhipe chhupa hua andar bahar zameen aasman samundar pani paani jaanwar janwar " +
    "insaan aadmi aurat sharir shareer dimag dimaag aankh aankhen dil maut zinda purana prachin mandir bhagwan").split(/\s+/));
  const ENGLISH_HINTS = new Set(("the and with from this that why how what when where your you they their was were are is " +
    "can could will would ever never most strange amazing shocking discovered hidden mystery secrets caught camera " +
    "animal animals science history ancient space universe facts unbelievable world human body").split(/\s+/));

  function detectLanguage(value) {
    const s = String(value || "");
    const chars = Array.from(s);
    const counts = SCRIPT_RANGES.map(([name, re]) => ({
      name, count: chars.filter(ch => re.test(ch)).length
    })).filter(x => x.count > 0).sort((a, b) => b.count - a.count);
    const total = counts.reduce((sum, x) => sum + x.count, 0);
    if (!total) return { language: "Unknown", confidence: "Low", scripts: [], reason: "No detectable letters" };
    const found = counts.map(x => x.name);
    const dominant = counts[0];
    const second = counts[1];
    if (second && second.count / total >= 0.18 && dominant.count / total < 0.82) {
      return { language: "Mixed scripts", confidence: "High script evidence", scripts: found, reason: "Multiple writing systems" };
    }
    if (dominant.name !== "Latin") {
      const nativeNames = { Devanagari: "Hindi / Devanagari (uncertain)", Tamil: "Tamil", Telugu: "Telugu",
        Kannada: "Kannada", Malayalam: "Malayalam", Bengali: "Bengali", Gujarati: "Gujarati",
        Gurmukhi: "Punjabi / Gurmukhi (uncertain)", Arabic: "Arabic-script (uncertain)", CJK: "CJK (uncertain)" };
      const language = dominant.name === "Devanagari" &&
        /(क्या|क्यों|कैसे|है|और|का|की|के|में|से|नहीं|एक|यह|वह|रहस्य|जानिए|देखें)/u.test(s)
        ? "Hindi" : (nativeNames[dominant.name] || dominant.name + " (uncertain)");
      return { language, confidence: language === "Hindi" ? "Moderate lexical + script evidence" : "High script / language-family evidence",
        scripts: found, reason: "Native-script evidence" };
    }
    const words = s.toLowerCase().match(/[a-z]+/g) || [];
    const tokens = words.filter(word => word.length > 1);
    const hindiHits = tokens.filter(word => HINDI_ROMAN.has(word)).length;
    const englishHits = tokens.filter(word => ENGLISH_HINTS.has(word)).length;
    const hindiRatio = tokens.length ? hindiHits / tokens.length : 0;
    const englishRatio = tokens.length ? englishHits / tokens.length : 0;
    if (hindiHits >= 2 && hindiRatio >= 0.12 && hindiHits >= englishHits) {
      return { language: "Hindi (Romanized)", confidence: hindiHits >= 4 ? "Moderate lexical evidence" : "Low lexical evidence",
        scripts: found, reason: "Romanized Hindi vocabulary signals" };
    }
    if (englishHits >= 2 && englishRatio >= 0.12) {
      return { language: "English (Latin-script; heuristic)", confidence: englishHits >= 4 ? "Moderate lexical evidence" : "Low lexical evidence",
        scripts: found, reason: "English vocabulary signals" };
    }
    return { language: "Latin-script (language uncertain)", confidence: "Low", scripts: found,
      reason: "Latin letters alone cannot establish language" };
  }

  function formatOf(item) {
    if (item.format) return item.format;
    const seconds = num(item.duration_seconds);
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
    if (item.channel_id) return item.channel_id;
    const name = String(item.channel_title || item.channel_name || "").trim().toLowerCase();
    if (name) return "name:" + name;
    return "unknown-video:" + String(item.video_id || item.id || item.video_url || Math.random());
  }
  function confidenceFor(count, channels, dates) {
    if (count >= 12 && channels >= 8 && dates >= 4) return "High";
    if (count >= 5 && channels >= 3 && dates >= 3) return "Moderate";
    if (count >= 3 && channels >= 2) return "Early signal";
    return "Insufficient evidence";
  }
  function percentile(values, value) {
    const valid = values.filter(Number.isFinite);
    if (!valid.length || !Number.isFinite(value)) return 0;
    return valid.filter(x => x <= value).length / valid.length;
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
        detected_language: detected.language,
        language_confidence: detected.confidence,
        language_reason: detected.reason,
        detected_scripts: detected.scripts,
        format: formatOf(item),
        views: num(item.views),
        views_per_hour_since_publish: num(item.views_per_hour_since_publish),
        views_per_subscriber: num(item.views_per_subscriber),
        subscribers: num(item.subscribers),
        published_date: item.published_at ? String(item.published_at).slice(0, 10) : null,
        video_url: item.video_url || (item.video_id ? "https://www.youtube.com/watch?v=" + encodeURIComponent(item.video_id) : ""),
        hooks: titleHooks(item.title)
      });
    });

    const channels = new Map();
    signals.forEach(item => {
      const key = channelKey(item);
      if (!channels.has(key)) channels.set(key, { channel_id: item.channel_id || "",
        channel_name: item.channel_title || item.channel_name || "Channel unavailable",
        videos: [], topics: new Set(), languages: new Set(), formats: new Set(), dates: new Set() });
      const c = channels.get(key);
      c.videos.push(item); c.topics.add(item.topic); c.languages.add(item.detected_language); c.formats.add(item.format);
      if (item.published_date) c.dates.add(item.published_date);
    });
    const channelRankings = Array.from(channels.values()).map(c => {
      const count = c.videos.length, dateCount = c.dates.size;
      const best = [...c.videos].sort((a, b) => (b.views_per_hour_since_publish ?? -1) -
        (a.views_per_hour_since_publish ?? -1))[0];
      const confidence = count >= 8 && dateCount >= 4 ? "High" :
        count >= 5 && dateCount >= 3 ? "Moderate" : "Early signal";
      const recurring = count >= 3 && dateCount >= 2;
      return {
        channel_id: c.channel_id, channel_name: c.channel_name,
        channel_url: c.channel_id ? "https://www.youtube.com/channel/" + encodeURIComponent(c.channel_id) : "",
        sample_video_count: count, distinct_publish_dates: dateCount,
        channel_type: recurring ? "Recurring sampled channel" : count >= 2 ? "Repeat appearance · early signal" : "Single-video discovery",
        rank_eligible: recurring, confidence: recurring ? confidence : "Insufficient channel history",
        topics: [...c.topics], languages: [...c.languages], formats: [...c.formats],
        median_views: median(c.videos.map(v => v.views)),
        median_views_per_hour: median(c.videos.map(v => v.views_per_hour_since_publish)),
        median_views_per_subscriber: median(c.videos.map(v => v.views_per_subscriber)),
        subscribers: median(c.videos.map(v => v.subscribers)),
        best_video: best ? { title: best.title || "Untitled video", video_url: best.video_url,
          views: best.views, views_per_hour: best.views_per_hour_since_publish } : null
      };
    }).sort((a, b) => Number(b.rank_eligible) - Number(a.rank_eligible) ||
      (b.median_views_per_hour ?? -1) - (a.median_views_per_hour ?? -1));

    const peers = new Map();
    signals.forEach(v => {
      const key = [v.topic, v.detected_language, v.format].join("|");
      if (!peers.has(key)) peers.set(key, []);
      peers.get(key).push(v);
    });
    const videoRankings = signals.map(v => {
      const group = peers.get([v.topic, v.detected_language, v.format].join("|")) || [];
      // Leave the subject video out of its own baseline to avoid self-contamination.
      const comparison = group.filter(x => (x.video_id || x.id || x.video_url) !== (v.video_id || v.id || v.video_url));
      const peerChannels = new Set(comparison.map(channelKey)).size;
      const baseline = median(comparison.map(x => x.views_per_hour_since_publish));
      const confidence = confidenceFor(comparison.length, peerChannels,
        new Set(comparison.map(x => x.published_date).filter(Boolean)).size);
      const eligible = comparison.length >= 5 && peerChannels >= 3 && baseline !== null && baseline > 0;
      const multiple = eligible && v.views_per_hour_since_publish !== null
        ? Number((v.views_per_hour_since_publish / baseline).toFixed(2)) : null;
      return {
        video_id: v.video_id || "", title: v.title || "Untitled video", video_url: v.video_url,
        channel_name: v.channel_title || v.channel_name || "Channel unavailable",
        topic: v.topic, language: v.detected_language, language_confidence: v.language_confidence,
        format: v.format, views: v.views, views_per_hour: v.views_per_hour_since_publish,
        views_per_subscriber: v.views_per_subscriber, peer_video_count: comparison.length,
        peer_channel_count: peerChannels, peer_median_views_per_hour: eligible ? baseline : null,
        outlier_multiple: multiple, peer_comparison_status: eligible ? "Eligible comparison" : "Insufficient peer group",
        confidence: eligible ? confidence : "Insufficient peer group", hooks: v.hooks
      };
    }).sort((a, b) => (b.views_per_hour ?? -1) - (a.views_per_hour ?? -1));

    const hookMap = new Map();
    signals.forEach(v => v.hooks.forEach(hook => {
      if (!hookMap.has(hook)) hookMap.set(hook, { videos: 0, channels: new Set(), dates: new Set(), velocity: [] });
      const x = hookMap.get(hook); x.videos++; x.channels.add(channelKey(v));
      if (v.published_date) x.dates.add(v.published_date);
      if (v.views_per_hour_since_publish !== null) x.velocity.push(v.views_per_hour_since_publish);
    }));
    const hookPatterns = [...hookMap.entries()].map(([hook, x]) => ({
      dimension: "Title hook", pattern: hook, sample_count: x.videos, distinct_channels: x.channels.size,
      distinct_publish_dates: x.dates.size, median_views_per_hour: median(x.velocity),
      confidence: confidenceFor(x.videos, x.channels.size, x.dates.size)
    })).sort((a, b) => (b.median_views_per_hour ?? -1) - (a.median_views_per_hour ?? -1));

    const opportunityMap = new Map();
    signals.forEach(v => {
      const key = [v.topic, v.detected_language, v.format].join("|");
      if (!opportunityMap.has(key)) opportunityMap.set(key, { topic: v.topic, language: v.detected_language,
        format: v.format, videos: [], channels: new Set(), dates: new Set(), hooks: new Map(), languageConfidence: [] });
      const x = opportunityMap.get(key); x.videos.push(v); x.channels.add(channelKey(v));
      if (v.published_date) x.dates.add(v.published_date);
      x.languageConfidence.push(v.language_confidence.startsWith("High") ? 1 :
        v.language_confidence.startsWith("Moderate") ? 0.65 : 0.25);
      v.hooks.forEach(h => x.hooks.set(h, (x.hooks.get(h) || 0) + 1));
    });
    const rawOpportunities = [...opportunityMap.values()].map(x => {
      const velocity = median(x.videos.map(v => v.views_per_hour_since_publish));
      const count = x.videos.length, channelCount = x.channels.size, dateCount = x.dates.size;
      const leadingHook = [...x.hooks.entries()].sort((a, b) => b[1] - a[1])[0];
      return { topic: x.topic, language: x.language, format: x.format, video_count: count,
        channel_count: channelCount, date_count: dateCount, median_views_per_hour: velocity,
        language_confidence_score: median(x.languageConfidence),
        common_hook: leadingHook ? leadingHook[0] : "Explore a distinctive factual question",
        suggested_angle: "Create an original, fact-checked " + x.topic.toLowerCase() + " story in " +
          x.language + " with a " + (leadingHook ? leadingHook[0].toLowerCase() : "curiosity-led") +
          " opening; verify claims and do not copy sampled titles or footage." };
    });
    const velocityValues = rawOpportunities.map(x => Math.log1p(Math.max(0, x.median_views_per_hour || 0)));
    const maxVelocity = Math.max(1, ...velocityValues);
    const opportunities = rawOpportunities.map((x, i) => {
      const velocityScore = 100 * percentile(velocityValues, velocityValues[i]);
      const breadthScore = 100 * clamp(x.channel_count / 10, 0, 1);
      const sampleScore = 100 * clamp(x.video_count / 20, 0, 1);
      const dateScore = 100 * clamp(x.date_count / 6, 0, 1);
      const languageScore = 100 * (x.language_confidence_score || 0.25);
      const rawScore = 0.35 * velocityScore + 0.25 * breadthScore + 0.20 * sampleScore +
        0.10 * dateScore + 0.10 * languageScore;
      const evidence = confidenceFor(x.video_count, x.channel_count, x.date_count);
      // Low evidence caps the score so tiny samples cannot masquerade as high-confidence opportunities.
      const score = Math.round(evidence === "Insufficient evidence" ? Math.min(34, rawScore) :
        evidence === "Early signal" ? Math.min(54, rawScore) : rawScore);
      return Object.assign({}, x, { opportunity_score: score, score_components: {
        velocity: Math.round(velocityScore), channel_breadth: Math.round(breadthScore),
        sample_depth: Math.round(sampleScore), publish_date_spread: Math.round(dateScore),
        language_confidence: Math.round(languageScore)
      }, confidence: evidence, priority: score >= 70 && evidence === "High" ? "Priority candidate" :
        score >= 45 ? "Promising · validate further" : "Exploratory signal" });
    }).sort((a, b) => b.opportunity_score - a.opportunity_score);

    const languageCounts = new Map();
    signals.forEach(v => languageCounts.set(v.detected_language, (languageCounts.get(v.detected_language) || 0) + 1));
    return {
      status: "COMPETITOR_RESEARCH_ONLY", source: "Derived locally from current Public Discovery report",
      source_type: "PUBLIC_DISCOVERY_DERIVED", version: "1.2",
      generated_at: new Date().toISOString(), checked_at: report.checked_at || null,
      region: report.region || "—", freshness_window_days: num(report.days),
      fresh_video_count: signals.length, channel_count: channelRankings.length,
      recurring_channel_count: channelRankings.filter(x => x.rank_eligible).length,
      discovery_channel_count: channelRankings.filter(x => !x.rank_eligible).length,
      channel_rankings: channelRankings, channel_summaries: channelRankings,
      video_rankings: videoRankings, cross_channel_outlier_comparisons: videoRankings,
      hook_patterns: hookPatterns, content_opportunities: opportunities,
      language_audit: { counts: [...languageCounts.entries()].map(([language, count]) => ({ language, count })),
        note: "Language labels are heuristic. Native scripts provide stronger evidence; Romanized Hindi and English are lexical estimates. Latin script alone is never treated as proof of English." },
      limitations: [
        "Public search is query-based sampling, not a complete Trending feed or verified competitor list.",
        "Recurring channel status requires at least three sampled videos across at least two distinct publish dates; it is still a candidate, not a confirmed competitor.",
        "Channel rankings exclude one-video and repeat-but-insufficient-history discoveries from the recurring ranking group.",
        "Language classification is heuristic and cannot reliably distinguish every language, dialect, transliteration, or mixed-language title.",
        "Outlier baselines exclude the subject video and require at least five peer videos across three other channels; ratios are descriptive snapshots.",
        "Opportunity scores are evidence-prioritization heuristics, not predicted views, audience demand, or guaranteed performance.",
        "Views/hour and views/subscriber are snapshots, not forecasts. Public metadata has no retention, impressions, CTR, or demographics.",
        "Short-form is estimated from duration at 180 seconds or less; this is not official Shorts classification.",
        "Competitor Lab makes no additional API calls. Data and API key remain in page memory only."
      ]
    };
  }

  function renderAuto(report) {
    const view = document.getElementById("view");
    if (!view) return;
    view.replaceChildren();
    const summary = make("section", "section card");
    summary.append(make("h2", "", "Competitor Lab 1.2 · Evidence-weighted intelligence"));
    summary.append(make("p", "", report.fresh_video_count + " unique videos · " + report.channel_count +
      " sampled channels · " + report.region));
    summary.append(make("p", "small", report.recurring_channel_count + " recurring-channel candidates · " +
      report.discovery_channel_count + " single/repeat discovery channels · " +
      "Checked: " + (report.checked_at || "—") + " · No additional API calls."));
    summary.append(make("p", "small warning", "Recurring means repeated appearances in this search sample, not independently verified channel relevance. Scores are prioritization signals, not forecasts."));
    view.append(summary);

    const channels = make("section", "section card");
    channels.append(make("h2", "", "Recurring competitor candidates"));
    channels.append(make("p", "small", "Only channels with at least 3 sampled videos across 2 or more publish dates are ranked here. Other channels are listed separately as discoveries."));
    const recurring = report.channel_rankings.filter(c => c.rank_eligible);
    if (!recurring.length) channels.append(make("p", "small warning", "No recurring channel candidates in this sample. A one-video channel is not ranked as a proven competitor."));
    recurring.slice(0, 30).forEach((c, i) => {
      const row = make("div", "item"), head = make("div", "row"), name = make("div");
      link(name, (i + 1) + ". " + c.channel_name, c.channel_url);
      name.append(make("div", "small", c.sample_video_count + " videos · " + c.distinct_publish_dates +
        " dates · " + c.confidence));
      head.append(name, make("div", "score", fmt(c.median_views_per_hour) + " median views/hour"));
      row.append(head, make("p", "small", "Median views " + fmt(c.median_views) + " · Subscribers " +
        fmt(c.subscribers) + " · " + c.languages.join(", ")));
      if (c.best_video) { const p = make("p", "small"); link(p, "Best sampled video: " + c.best_video.title, c.best_video.video_url); row.append(p); }
      channels.append(row);
    });
    view.append(channels);

    const discoveries = make("section", "section card");
    discoveries.append(make("h2", "", "Single-video and early channel discoveries"));
    report.channel_rankings.filter(c => !c.rank_eligible).slice(0, 20).forEach(c =>
      discoveries.append(make("div", "item", c.channel_name + " · " + c.sample_video_count +
        " sampled video(s) · " + c.distinct_publish_dates + " publish dates · " + c.channel_type)));
    view.append(discoveries);

    const videos = make("section", "section card");
    videos.append(make("h2", "", "Video rankings · auditable peer comparisons"));
    videos.append(make("p", "small", "Each peer baseline excludes the video being evaluated. The comparison count refers only to other videos and channels."));
    report.video_rankings.slice(0, 30).forEach((v, i) => {
      const row = make("div", "item"), title = make("div");
      link(title, (i + 1) + ". " + v.title, v.video_url);
      row.append(title, make("div", "small", v.channel_name + " · " + v.topic + " · " + v.language + " · " + v.format));
      row.append(make("p", "small", fmt(v.views) + " views · " + fmt(v.views_per_hour) + " views/hour · " +
        fmt(v.views_per_subscriber) + " views/subscriber"));
      row.append(make("p", "small", v.peer_comparison_status + " · " + v.peer_video_count + " peer videos · " +
        v.peer_channel_count + " peer channels · Peer median " + fmt(v.peer_median_views_per_hour) +
        " views/hour · " + (v.outlier_multiple === null ? "No ratio" : v.outlier_multiple + "× peer median")));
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
      x.pattern + " · " + x.sample_count + " videos · " + x.distinct_channels + " channels · " +
      x.distinct_publish_dates + " dates · Median " + fmt(x.median_views_per_hour) +
      " views/hour · " + x.confidence)));
    view.append(hooks);

    const ideas = make("section", "section card");
    ideas.append(make("h2", "", "ClipOrbit content opportunities · evidence score"));
    ideas.append(make("p", "small", "Score combines velocity (35%), channel breadth (25%), sample depth (20%), date spread (10%) and language confidence (10%). Low-evidence groups have score caps."));
    report.content_opportunities.slice(0, 20).forEach(x => {
      const row = make("div", "item");
      row.append(make("strong", "", x.opportunity_score + "/100 · " + x.priority));
      row.append(make("p", "small", x.topic + " · " + x.language + " · " + x.format));
      row.append(make("p", "small", x.video_count + " videos · " + x.channel_count + " channels · " +
        x.date_count + " publish dates · " + fmt(x.median_views_per_hour) + " median views/hour · " + x.confidence));
      row.append(make("p", "small", "Score components: " + Object.entries(x.score_components).map(([k, v]) =>
        k.replaceAll("_", " ") + " " + v).join(" · ")));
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

  // Exposed for deterministic regression tests; this does not add network or storage behavior.
  globalThis.ClipOrbitCompetitorLab = { build, detectLanguage, median, confidenceFor };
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