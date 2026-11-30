---
id: "3ae8a707-d591-480d-8fbe-52e7f089abe5"
type: "scenario"
label: "Site's visits counted from logs"
given: "the site's log delivery of infra/analytics.tf and CloudFront log records of pages, files, a 404, a bot and a visitor coming from another site"
then: "the logs keep no IP, cookie or query; page views count only HTML pages answered 200 or 304 to people, by day, page, referrer, country and device; an entry is a page view from outside the site"
when: "the report infra/analytics.mjs sums the records up"
---
