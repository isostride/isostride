---
id: "f470607c-b50b-4c9e-b53c-bec4c1ef464f"
type: "requirement"
label: "A lap's values from the watch"
action: "take its distance, moving time and average pace from the watch's lap (its distance over its timer time), as the list of laps shows them, in the selection's statistics and in the Laps view; its other metrics from the 10 s windows"
ears_type: "state-driven"
rationale: "The runner: \"czemu tempo na wykresach rozni sie z tym co mamy w lapach ?\", \"wartosc powinny byc takie same ...\", \"tzn te ktore wyswiealsz\". The windows' mean speed differed by up to 4 s/km: their 10 s edges off the lap's, the samples' speed against the watch's distance, stops told otherwise."
trigger: "the stretch whose statistics are shown is one whole lap, with no ranges of values"
---
