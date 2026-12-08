/**
 * The planner's answers of COROS's tools as COROS wrote them on 8 Dec 2026, with made-up workouts, plans and
 * ids (the runner's own are not in the repository): its schedule, a workout's details with its course, its
 * library of workouts and of plans, and a plan's details.
 */

const quote = (s: string) => JSON.stringify(s);

export const THRESHOLD_COURSE = { courseName: 'Threshold 3×10 min', courseDescription: 'Warm up 2 km, 3×10 min at 4:00–4:06/km, 2 min jog, cool down 1.5 km.', sportType: 1, sections: [
  { sectionType: 1, targetType: 1, targetValue: 2000, intensityType: 2, intensityValueStart: 320, intensityValueEnd: 360 },
  { intervalGroup: true, repeats: 3, sets: [
    { sectionType: 2, targetType: 2, targetValue: 600, intensityType: 2, intensityValueStart: 240, intensityValueEnd: 246 },
    { sectionType: 3, targetType: 2, targetValue: 120, intensityType: 1, sectionIntensity: 1 },
  ] },
  { sectionType: 4, targetType: 1, targetValue: 1500, intensityType: 1, intensityPercentStart: 70, intensityPercentEnd: 80 },
] };

export const EASY_COURSE = { courseName: 'Easy 6 km', courseDescription: 'Easy, heart rate under 145.', sportType: 1, sections: [
  { sectionType: 2, targetType: 1, targetValue: 6000, intensityType: 2, intensityValueStart: 310, intensityValueEnd: 340 },
] };

export const SCHEDULE = quote(`Training Schedule
========================

2026-12-09
Easy 6 km
Plan ID: 900000000000000001
idInPlan: 51
Distance: 6.00 km
Estimated Time: 32:30
Load: 49 TL

2026-12-10
Threshold 3×10 min
Standalone workout (scheduled from the workout library)
idInPlan: 28
Distance: 11.76 km
Estimated Time: 55:50
Load: 137 TL
To view or modify this workout, use queryScheduledWorkoutDetails then updateScheduledWorkout with this date and idInPlan. To reschedule or remove it, use the COROS app.

Use Plan ID with queryTrainingPlanDetails before updateTrainingPlan. Do not show Plan ID or idInPlan to the user.`);

export const SCHEDULED_DETAILS = quote(`Scheduled Workout Detail
========================
Date: 2026-12-10
idInPlan: 28
Name: Threshold 3×10 min
Sport: Running
Source: Standalone workout (scheduled from the workout library)
Estimated Time: 55:50
Distance: 11.76 km
Load: 137 TL
Overview: Warm up 2 km, 3×10 min at 4:00–4:06/km, 2 min jog, cool down 1.5 km.
Editable via MCP: yes
Course JSON: ${JSON.stringify(THRESHOLD_COURSE)}

Update hint: to modify this scheduled workout, copy the course JSON, adjust it, and call updateScheduledWorkout with the same date and idInPlan and the whole course (full replacement).`);

export const PLAN_DETAILS = quote(`Training Plan Detail
========================
Plan ID: 900000000000000001
Name: Spring 10K
Overview: Eight weeks to a spring 10K.
Status: In progress
Type: mcp
Dates: 2026-12-02 to 2027-01-31
Weeks: 9
Editable via MCP: no

Periodization
------------------------
Phase 1: Base (2026-12-02 to 2027-01-03), 5 weeks
Phase 2: Build (2027-01-04 to 2027-01-31), 4 weeks

Days (dayNo 7-7)
------------------------
Day 7 - 2026-12-09
Course 1 [Not started, score 0.0]
Course: Easy 6 km
Course JSON: ${JSON.stringify({ dayNo: 7, ...EASY_COURSE })}

Modification unavailable: do not call updateTrainingPlan with this Plan ID.`);

export const WORKOUT_LIBRARY = quote(`Workout Library
========================
Total workouts: 2

1. Threshold 3×10 min [Running] [custom]
   Workout ID: 900000000000000010
   Estimated Time: 55:50
   Distance: 11.76 km
   Load: 137 TL
   Sets: 5
   Overview: Warm up 2 km, 3×10 min at threshold.
   Created: 2026-11-04 19:29:47 | Updated: 2026-11-04 19:29:47

2. Core [Strength] [custom]
   Workout ID: 900000000000000011
   Estimated Time: 30:00
   Load: 20 TL
   Sets: 8
   Overview: Planks and bridges.
   Created: 2026-02-08 15:50:15 | Updated: 2026-02-08 15:50:15

Use queryWorkoutDetails before modifying a workout. Do not show Workout ID to the user.`);

export const WORKOUT_DETAILS = quote(`Workout Detail
========================
Name: Threshold 3×10 min
Editable via MCP: yes
Course JSON: ${JSON.stringify(THRESHOLD_COURSE)}`);

export const PLAN_LIBRARY = quote(`Training Plan Library
========================
Status filter: not started, in progress, completed (all; statusList=[0,1,2])
Plans on this page: 2

1. Spring 10K [In progress] [mcp]
   Plan ID: 900000000000000001
   Record role: execution
   Editable via MCP: no
   Dates: 2026-12-02 to 2027-01-31
   Weeks: 9
   Overview: Eight weeks to a spring 10K.

2. Spring 10K [Not started] [mcp]
   Plan ID: 900000000000000002
   Record role: library
   Editable via MCP: no
   Weeks: 9
   Overview: Eight weeks to a spring 10K.

Only use a Plan ID with recordRole=execution and editable=true for updateTrainingPlan.`);

/** A plan of the library, not on dates: its days by number alone. */
export const LIBRARY_PLAN_DETAILS = quote(`Training Plan Detail
========================
Plan ID: 900000000000000002
Name: Spring 10K
Overview: Eight weeks to a spring 10K.
Status: Not started
Weeks: 9
Editable via MCP: no

Periodization
------------------------
Phase 1: Base (week 1 to week 5), 5 weeks
Phase 2: Build (week 6 to week 9), 4 weeks

Days (dayNo 0-1)
------------------------
Day 0 - 2026-12-07
Course 1 [Not started, score 0.0]
Course JSON: ${JSON.stringify({ dayNo: 0, ...THRESHOLD_COURSE })}
Day 1 - 2026-12-08
Course 1 [Not started, score 0.0]
Course JSON: ${JSON.stringify({ dayNo: 1, courseName: 'Rest', courseDescription: 'Recovery day', sportType: 4, sections: [] })}`);
