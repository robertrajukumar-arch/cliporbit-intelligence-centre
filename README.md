# ClipOrbit Intelligence Centre

Standalone, browser-based dashboard for local ClipOrbit research reports and thumbnail design.

## Open the dashboard

After GitHub Pages is enabled, open the published site URL shown in **Settings → Pages**.

## Privacy and limitations

- This public repository contains only the standalone dashboard and this README; it does not contain the private automation project source code.
- The dashboard runs in your browser. Imported JSON reports are processed locally and are not uploaded by this page.
- Imported report data is held in page memory and is cleared when the page is refreshed or closed.
- It does not connect to YouTube, upload or publish videos, or schedule posts.
- Thumbnail exports are generated locally in the browser.

## Competitor Lab regression tests

The Competitor Lab 1.2 analysis is local-only and derives from the current Public Discovery report. It makes no additional YouTube API calls.

Run the dependency-free regression suite with Node.js 22 or newer:

```sh
node --test tests/competitor-lab.test.js
```

The suite covers script/language heuristics, recurring-channel eligibility, leave-one-out peer medians, evidence caps on opportunity scores, and duplicate-video handling. Language labels and opportunity scores remain heuristics, not authoritative classifications or performance forecasts.
