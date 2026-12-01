---
id: "fc096078-5721-4cd6-8985-9ecb06d18b9d"
type: "requirement"
label: "HR drift of every segment"
action: "compute the HR drift of every run, selection, segment and lap with pace and heart rate — the efficiency (speed per heartbeat) of its first half against its second over its moving 10 s windows, in % — and offer it as a metric the Compare screen compares (Trends, Efforts, A/B), lower being better, without a series on the chart, zones or a rule's condition"
ears_type: "ubiquitous"
rationale: "The runner: \"brakujaca metryka to hr drift\" and \"te statystyki tez powinny byc gotowe do porownania w modelu analizy\". The model's choices: Pa:HR decoupling (as the selection's chip had it, now named HR drift), over the moving 10 s windows (the model's choice, as the selection's statistics take them), from a segment's heart rate start where it has one; one value of a stretch, so no profile, zones or condition; a change of it shown without a share of itself; the algorithm's version raised so the segments get it."
---
