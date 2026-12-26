"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function loadLab() {
  const sandbox = {
    document: {},
    activeTab: "overview",
    reports: {},
    render: function () {},
    console,
    Date,
    Set,
    Map,
    Math,
    Number,
    String,
    Array,
    Object,
    RegExp
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(fs.readFileSync("competitor.js", "utf8"), sandbox, { filename: "competitor.js" });
  return sandbox.ClipOrbitCompetitorLab;
}
function video(id, channel, viewsPerHour, date, title) {
  return {
    video_id: id, channel_id: channel, channel_title: channel,
    title: title || "The hidden mystery of the ancient world",
    topic: "History", duration_seconds: 45, views: viewsPerHour * 100,
    views_per_hour_since_publish: viewsPerHour, views_per_subscriber: 1,
    subscribers: 1000, published_at: date + "T10:00:00Z"
  };
}

test("detects native language scripts and avoids equating Latin script with English", () => {
  const lab = loadLab();
  assert.equal(lab.detectLanguage("இந்த மர்மமான கோவில்").language, "Tamil");
  assert.equal(lab.detectLanguage("ఈ రహస్యం చాలా విచిత్రం").language, "Telugu");
  assert.equal(lab.detectLanguage("Kya sach hai aur duniya ka rahasya").language, "Hindi (Romanized)");
  assert.equal(lab.detectLanguage("qzxv plmokn").language, "Latin-script (language uncertain)");
  assert.equal(lab.detectLanguage("Why the ancient mystery was hidden").language, "English (Latin-script; heuristic)");
});

test("separates recurring channel candidates from single-video discoveries", () => {
  const lab = loadLab();
  const signals = [
    video("a1", "recurring", 10, "2026-12-01"),
    video("a2", "recurring", 20, "2026-12-05"),
    video("a3", "recurring", 30, "2026-12-10"),
    video("b1", "single", 15, "2026-12-03")
  ];
  const report = lab.build({ region: "IN", signals });
  const recurring = report.channel_rankings.find(x => x.channel_id === "recurring");
  const single = report.channel_rankings.find(x => x.channel_id === "single");
  assert.equal(recurring.rank_eligible, true);
  assert.equal(recurring.channel_type, "Recurring sampled channel");
  assert.equal(single.rank_eligible, false);
  assert.equal(single.channel_type, "Single-video discovery");
  assert.equal(report.recurring_channel_count, 1);
  assert.equal(report.discovery_channel_count, 1);
});

test("outlier median excludes the subject video and exposes peer counts", () => {
  const lab = loadLab();
  const signals = [
    video("target", "target-channel", 700, "2026-12-11"),
    video("p1", "peer-a", 10, "2026-12-01"),
    video("p2", "peer-a", 20, "2026-12-02"),
    video("p3", "peer-b", 30, "2026-12-03"),
    video("p4", "peer-b", 40, "2026-12-04"),
    video("p5", "peer-c", 50, "2026-12-05"),
    video("p6", "peer-c", 60, "2026-12-06")
  ];
  const report = lab.build({ region: "IN", signals });
  const target = report.video_rankings.find(x => x.video_id === "target");
  assert.equal(target.peer_video_count, 6);
  assert.equal(target.peer_channel_count, 3);
  assert.equal(target.peer_median_views_per_hour, 35);
  assert.equal(target.outlier_multiple, 20);
  assert.equal(target.confidence, "Moderate");
});

test("low-evidence opportunity scores are capped and components are inspectable", () => {
  const lab = loadLab();
  const report = lab.build({ region: "IN", signals: [
    video("one", "only-channel", 9000, "2026-12-10")
  ] });
  const opportunity = report.content_opportunities[0];
  assert.ok(opportunity.opportunity_score <= 34);
  assert.equal(opportunity.confidence, "Insufficient evidence");
  assert.deepEqual(Object.keys(opportunity.score_components).sort(),
    ["channel_breadth", "language_confidence", "publish_date_spread", "sample_depth", "velocity"].sort());
});

test("deduplicates video IDs and reports version 1.2", () => {
  const lab = loadLab();
  const first = video("same", "channel", 20, "2026-12-01");
  const duplicate = video("same", "channel", 99, "2026-12-02");
  const report = lab.build({ region: "IN", signals: [first, duplicate] });
  assert.equal(report.version, "1.2");
  assert.equal(report.fresh_video_count, 1);
});
