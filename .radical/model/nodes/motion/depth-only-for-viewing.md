---
id: "c0caaf5f-084a-48e3-b984-b53d3b955014"
type: "adr"
label: "Depth only for viewing"
alternatives: "Cross-validating Z with the depth maps: the benchmark showed worse results, because monocular relative depth has an ambiguous scale."
consequences: "No metric takes the depth. The depth video is optional and does not change the metrics."
context: "Monocular depth maps were tried to improve the 3D Z estimate, cross-validated with the IK reconstruction, a 3D model that has been removed since (ADR \"Measured without a 3D model\")."
decision: "Use depth purely as a visualization overlay."
status: "accepted"
---
