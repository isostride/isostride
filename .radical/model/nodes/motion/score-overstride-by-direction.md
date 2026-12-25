---
id: "72b101d0-3fe1-4167-987c-d7d2b0b47f78"
type: "requirement"
label: "Score overstride by direction"
action: "the system shall not lower the landing score for overstriding"
ears_type: "unwanted-behaviour"
rationale: "The score used the absolute distance while the note judged its sign. The sign itself was wrong too: it followed the image, not the run, so a foot 18 cm ahead of the hip of a runner going left was reported as -18 cm. The 3D engines, removed since, measured it at mid-stance, when the foot has already passed under the hip, and at low frame rates they flatten the leg swing (18 cm in the image, -42 cm in 3D at every 3rd frame); so the side view image decides, and no overstride is given from the front or rear."
unwanted_condition: "the foot lands under or behind the hip"
---
