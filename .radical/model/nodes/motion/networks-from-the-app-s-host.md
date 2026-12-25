---
id: "fb8e9ca1-06d5-55f7-be83-d1297b29efc6"
type: "requirement"
label: "Networks from the app's host"
action: "fetch the networks from its own host only, check each against its known checksum, and keep them in the browser for the next analysis"
ears_type: "event-driven"
rationale: "The app's content security policy lets a page connect to its own host and to COROS alone, and a request to another host would tell it that the runner analyses a video. The model's choice, from the requirement \"Data stays local\"."
trigger: "an analysis needs networks the browser does not have"
---
