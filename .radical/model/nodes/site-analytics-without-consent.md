---
id: "926b6151-74aa-4ef8-a743-8930a57ae529"
type: "requirement"
label: "Site analytics without consent"
action: "count the site's visits from CloudFront's access logs alone, with no script, cookie or other storage on the visitor's device and no third party, so the site needs no consent screen; the logs keep no IP address; a report gives the page views by day, the pages, the referrers, the countries and the devices"
ears_type: "ubiquitous"
rationale: "The runner asked: \"dodaj mi prosta analityke na stronie, ale nie taka ktora wymaga consent screena\" and chose \"Tylko CloudFront, bez skryptu\". Model's choices: CloudFront standard logging (v2) of the site's distribution only (the app's left out), JSON, into a private bucket isostride-logs-<account> in us-east-1, where the distribution's delivery source lives; the fields timestamp, cs-method, cs(Host), cs-uri-stem, sc-status, sc-content-type, cs(Referer), cs(User-Agent) and c-country, without c-ip, x-forwarded-for, cs(Cookie) and cs-uri-query, so the logs hold no personal data; logs deleted after 400 days (a year compared with the year before); the report `npm run analytics` (infra/analytics.mjs), which syncs the bucket to a local cache and counts as a page view an HTML answer of 200 or 304 to GET, bots by their user agent left out, and as an entry a page view whose referrer is not the site; the last 30 days unless --days says otherwise. CloudFront's console reports (popular objects, referrers, viewers) stay as they are."
---

Simple analytics of isostride.com from CloudFront's access logs, no consent screen needed.
