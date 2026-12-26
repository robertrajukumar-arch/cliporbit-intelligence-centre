(function () {
  "use strict";

  // Derive Competitor Lab from the current Public Discovery sample.
  // This is an in-memory analysis only: no new API requests, storage, or uploads.

  function list(value) { return Array.isArray(value) ? value : []; }
  function median(values) {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return null;
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }
  function number(value) {
    if (value === null || value === undefined || value === "") return null;
    return Number.isFinite(Number(value)) ? Number(value) : null;
  }
  function fmt(value) {
    return value === null || value === undefined || !Number.isFinite(Number(value))
      ? "—" : Number(value).toLocaleString();
  }
  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined && text !== null) element.textContent = String(text);
    return element;
  }
  function addLink(parent, label, url) {
    if (!url) return;
    const link = make("a", "", label);
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    parent.append(link);
  }
  function videoKey(item) {
    return item.video_id || item.id || item.video_url || item.title;
  }
  function normalizedFormat(item) {
    if (item.format) return item.format;
    if (Number.isFinite(Number(item.duration_seconds))) {
      return Number(item.duration_seconds) <= 180 ? "SHORT_FORM_≤180S" : "LONG_FORM";
    }
    return "Unknown format";
  }
  function sourceSignals(report) {
    if (Array.isArray(report.signals)) return report.signals;
    return list(report.queries).flatMap(group => list(group.signals).map(item => Object.assign({}, item, {
      topic: item.topic || group.topic || group.query || "Unclassified",
      language: item.language || group.language || report.language || "Unknown",
      region: item.region || group.region || report.region || "—"
    })));
  }
  function classifyTitle(title) {
    const text = String(title || "").toLowerCase();
    const patterns = [];
    if (/[?？]/.test(text) || /^(why|what|how|क्या|क्यों|कैसे|कौन|कब)\b/u.test(text)) patterns.push("Question-led titles");
    if (/\bwhat if\b|अगर|यदि/u.test(text)) patterns.push("What-if scenarios");
    if (/\b(secret|mystery|mysterious|hidden|unexplained)\b|रहस्य|राज़|रहस्य/u.test(text)) patterns.push("Mystery and secret framing");
    if (/\b(shocking|unbelievable|surprising|amazing|mind[- ]blowing)\b|हैरान|चौंक|अद्भुत/u.test(text)) patterns.push("Surprise and reaction framing");
    if (/\b\d+\b|[०-९]/u.test(text)) patterns.push("Number-led titles");
    return patterns;
  }

  function buildCompetitorReport(publicReport) {
    const seen = new Set();
    const signals = sourceSignals(publicReport).filter(item => {
      const key = videoKey(item);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map(item => Object.assign({}, item, {
      topic: item.topic || "Unclassified",
      language: item.language || "Unknown",
      region: item.region || publicReport.region || "—",
      format: normalizedFormat(item),
      views: number(item.views) ?? 0,
      views_per_hour_since_publish: number(item.views_per_hour_since_publish),
      subscribers: number(item.subscribers),
      video_url: item.video_url || (item.video_id ? "https://www.youtube.com/watch?v=" + encodeURIComponent(item.video_id) : "")
    }));

    const channels = new Map();
    signals.forEach(item => {
      const channelName = item.channel_title || item.channel_name || "Channel unavailable";
      const channelId = item.channel_id || "";
      const key = channelId || channelName.toLowerCase();
      if (!channels.has(key)) channels.set(key, {
        channel_id: channelId, channel_name: channelName, videos: [], topics: new Set(),
        languages: new Set(), formats: new Set()
      });
      const channel = channels.get(key);
      channel.videos.push(item);
      channel.topics.add(item.topic);
      channel.languages.add(item.language);
      channel.formats.add(item.format);
    });

    const channelSummaries = Array.from(channels.values()).map(channel => {
      const bestVideo = [...channel.videos].sort((a, b) =>
        (b.views_per_hour_since_publish ?? -1) - (a.views_per_hour_since_publish ?? -1) ||
        b.views - a.views)[0];
      return {
        channel_id: channel.channel_id,
        channel_name: channel.channel_name,
        channel_url: channel.channel_id ? "https://www.youtube.com/channel/" + encodeURIComponent(channel.channel_id) : "",
        sample_video_count: channel.videos.length,
        topics: Array.from(channel.topics),
        languages: Array.from(channel.languages),
        formats: Array.from(channel.formats),
        median_views: median(channel.videos.map(item => item.views)),
        median_views_per_hour: median(channel.videos.map(item => item.views_per_hour_since_publish)),
        subscribers: median(channel.videos.map(item => item.subscribers).filter(Number.isFinite)),
        best_video: bestVideo ? {
          title: bestVideo.title || "Untitled video",
          video_url: bestVideo.video_url,
          views: bestVideo.views,
          views_per_hour: bestVideo.views_per_hour_since_publish
        } : null
      };
    }).sort((a, b) =>
      (b.median_views_per_hour ?? -1) - (a.median_views_per_hour ?? -1) ||
      (b.median_views ?? -1) - (a.median_views ?? -1));

    // Peer comparisons are limited to the same discovered topic, language and format.
    const peerGroups = new Map();
    signals.forEach(item => {
      const key = [item.topic, item.language, item.format].join("|");
      if (!peerGroups.has(key)) peerGroups.set(key, []);
      peerGroups.get(key).push(item);
    });
    const outliers = [];
    peerGroups.forEach(items => {
      const baseline = median(items.map(item => item.views_per_hour_since_publish));
      items.forEach(item => {
        const multiple = baseline !== null && baseline > 0 && item.views_per_hour_since_publish !== null
          ? Number((item.views_per_hour_since_publish / baseline).toFixed(2)) : null;
        let status = "Insufficient peer baseline";
        if (items.length >= 3 && multiple !== null) {
          status = multiple >= 3 ? "Strong sample outlier" :
            multiple >= 1.5 ? "Above peer median" : "Within sample range";
        }
        outliers.push({
          video_id: item.video_id || "",
          title: item.title || "Untitled video",
          video_url: item.video_url,
          channel_name: item.channel_title || item.channel_name || "Channel unavailable",
          topic: item.topic, region: item.region, language: item.language,
          format: item.format, views: item.views,
          views_per_hour: item.views_per_hour_since_publish,
          peer_median_views_per_hour: items.length >= 3 ? baseline : null,
          outlier_multiple: items.length >= 3 ? multiple : null,
          status
        });
      });
    });
    outliers.sort((a, b) =>
      (b.outlier_multiple ?? -1) - (a.outlier_multiple ?? -1) ||
      (b.views_per_hour ?? -1) - (a.views_per_hour ?? -1));

    const patternMap = new Map();
    signals.forEach(item => classifyTitle(item.title).forEach(pattern => {
      if (!patternMap.has(pattern)) patternMap.set(pattern, { channels: new Set(), count: 0 });
      const record = patternMap.get(pattern);
      record.count++;
      record.channels.add(item.channel_id || item.channel_title || item.channel_name || "unknown");
    }));
    const creativePatterns = Array.from(patternMap.entries()).map(([pattern, data]) => ({
      dimension: "Title framing",
      pattern,
      sample_count: data.count,
      distinct_channels: data.channels.size,
      confidence: data.count >= 8 && data.channels.size >= 4 ? "Moderate sample" : "Early signal"
    })).sort((a, b) => b.sample_count - a.sample_count);

    const topicCounts = new Map();
    signals.forEach(item => {
      const key = [item.topic, item.language].join("|");
      if (!topicCounts.has(key)) topicCounts.set(key, { topic: item.topic, language: item.language, videos: 0, channels: new Set() });
      const record = topicCounts.get(key);
      record.videos++;
      record.channels.add(item.channel_id || item.channel_title || item.channel_name || "unknown");
    });
    const topicPatterns = Array.from(topicCounts.values()).map(item => ({
      dimension: "Topic coverage",
      pattern: item.topic + " · " + item.language,
      sample_count: item.videos,
      distinct_channels: item.channels.size,
      confidence: item.videos >= 8 && item.channels.size >= 4 ? "Moderate sample" : "Early signal"
    })).sort((a, b) => b.sample_count - a.sample_count);

    return {
      status: "COMPETITOR_RESEARCH_ONLY",
      source: "Derived locally from current Public Discovery report",
      source_type: "PUBLIC_DISCOVERY_DERIVED",
      generated_at: new Date().toISOString(),
      checked_at: publicReport.checked_at || null,
      region: publicReport.region || "—",
      freshness_window_days: number(publicReport.days),
      fresh_video_count: signals.length,
      channel_count: channelSummaries.length,
      channel_summaries: channelSummaries,
      cross_channel_outlier_comparisons: outliers,
      creative_pattern_signals: creativePatterns.concat(topicPatterns),
      audience_question_themes: [],
      limitations: [
        "This report is derived only from videos returned by the current query-based Public Discovery sample.",
        "A channel is a sampled competitor candidate, not a confirmed direct competitor.",
        "Channel comparisons use a single public-counter snapshot; they do not measure historical growth or channel-level trends.",
        "Peer outlier comparisons are descriptive and require at least three videos in the same topic, language and format group.",
        "Title patterns are classifications of titles, not proof of retention, audience demand or successful hooks.",
        "Public data does not include competitor retention, impressions, click-through rate, audience demographics or private analytics.",
        "No additional YouTube API calls were made. The report exists only in page memory."
      ]
    };
  }

  function renderAutoCompetitorReport(report) {
    const view = document.getElementById("view");
    if (!view) return;
    view.replaceChildren();

    const summary = make("section", "section card");
    summary.append(
      make("h2", "", "Competitor Lab · Public sample analysis"),
      make("p", "", report.fresh_video_count.toLocaleString() + " unique videos · " +
        report.channel_count.toLocaleString() + " sampled channels · " + (report.region || "—")),
      make("p", "small", "Derived from the current Public Discovery results · Checked: " +
        (report.checked_at || "—") + " · No additional API calls.")
    );
    const caution = make("p", "small warning",
      "These are channels appearing in the search sample, not verified direct competitors. Rankings are descriptive snapshots, not growth predictions.");
    summary.append(caution);
    view.append(summary);

    const channelSection = make("section", "section card");
    channelSection.append(make("h2", "", "Sampled channels"));
    if (!report.channel_summaries.length) channelSection.append(make("p", "small", "No channel records were available."));
    report.channel_summaries.slice(0, 40).forEach(channel => {
      const row = make("div", "item");
      const heading = make("div", "row");
      const name = make("div");
      if (channel.channel_url) addLink(name, channel.channel_name, channel.channel_url);
      else name.append(make("strong", "", channel.channel_name));
      name.append(make("div", "small", channel.sample_video_count + " sampled videos · " +
        channel.topics.slice(0, 3).join(", ")));
      heading.append(name, make("div", "score", fmt(channel.median_views_per_hour) + " median views/hour"));
      row.append(heading);
      row.append(make("p", "small", "Median views: " + fmt(channel.median_views) +
        " · Public subscribers: " + fmt(channel.subscribers) +
        " · Languages: " + channel.languages.join(", ")));
      if (channel.best_video) {
        const best = make("p", "small");
        best.append(document.createTextNode("Best sampled video: "));
        if (channel.best_video.video_url) addLink(best, channel.best_video.title, channel.best_video.video_url);
        else best.append(document.createTextNode(channel.best_video.title));
        best.append(document.createTextNode(" · " + fmt(channel.best_video.views) +
          " views · " + fmt(channel.best_video.views_per_hour) + " views/hour"));
        row.append(best);
      }
      channelSection.append(row);
    });
    view.append(channelSection);

    const outlierSection = make("section", "section card");
    outlierSection.append(make("h2", "", "Cross-channel video outliers"));
    outlierSection.append(make("p", "small", "Compared with the median views/hour of videos in the same discovered topic, language and estimated format. A minimum of three peer videos is required."));
    report.cross_channel_outlier_comparisons.slice(0, 25).forEach(item => {
      const row = make("div", "item");
      const title = make("div");
      if (item.video_url) addLink(title, item.title, item.video_url);
      else title.append(make("strong", "", item.title));
      row.append(title);
      row.append(make("div", "small", item.channel_name + " · " +
        [item.topic, item.language, item.format].join(" · ")));
      row.append(make("p", "small", item.status + " · " +
        (item.outlier_multiple === null ? "No reliable peer baseline" : item.outlier_multiple + "× peer median") +
        " · " + fmt(item.views) + " views · " + fmt(item.views_per_hour) + " views/hour"));
      outlierSection.append(row);
    });
    view.append(outlierSection);

    const patterns = make("section", "section card");
    patterns.append(make("h2", "", "Repeated title and topic patterns"));
    report.creative_pattern_signals.slice(0, 20).forEach(item => {
      patterns.append(make("div", "item",
        item.dimension + ": " + item.pattern + " · " + fmt(item.sample_count) +
        " videos · " + fmt(item.distinct_channels) + " channels · " + item.confidence));
    });
    view.append(patterns);

    const limitations = make("section", "section card");
    limitations.append(make("h2", "", "Evidence limitations"));
    report.limitations.forEach(item => limitations.append(make("p", "small warning", item)));
    view.append(limitations);
  }

  const previousRender = render;
  render = function () {
    if (activeTab === "competitors" && reports.public &&
        (!reports.competitors || reports.competitors.source_type === "PUBLIC_DISCOVERY_DERIVED")) {
      reports.competitors = buildCompetitorReport(reports.public);
      previousRender();
      renderAutoCompetitorReport(reports.competitors);
      return;
    }
    previousRender();
  };
})();
