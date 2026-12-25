---
id: "2961adf3-b44d-40a4-94d0-b8656399f0ad"
type: "requirement"
label: "Follow uneven frame times"
action: "the system shall find the steps and measure contact and flight times by the times of the frames"
ears_type: "state-driven"
precondition: "the time between the frames of the video changes"
rationale: "Phones change the frame rate while recording, and a video declares only the average. In a video at 60 and then 30 frames per second (35 on average) a contact of 237 ms was reported as 406 ms."
---
