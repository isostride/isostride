---
id: "274a2730-13c0-4904-9c24-d4db3a7f1c6b"
type: "step"
label: "Reconstruct in 3D"
children: "sequence"
condition: "if a height is given or a learned engine is chosen"
order: 3
repeat: "0..1"
---

Fits a kinematic tree with fixed bone lengths to the landmarks. Needs the runner's height.
