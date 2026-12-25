import { type RunMetrics } from '@isostride/core/motion';

/** What each metric of the evaluation can be: from, to, and a step finer than the thresholds. */
export const RANGES: Partial<Record<keyof RunMetrics, [number, number, number]>> = {
  cadence_spm: [140, 210, 1], avg_ground_contact_ms: [60, 480, 5], avg_flight_time_ms: [1, 400, 5], duty_factor: [0.1, 0.6, 0.01],
  vertical_oscillation_cm: [1, 18, 0.5], stride_length_cm: [30, 200, 3], avg_trunk_lean: [1, 25, 0.5],
  avg_knee_angle_at_contact: [85, 180, 1], avg_ankle_angle_at_contact: [55, 135, 1], avg_landing_knee_angle: [115, 180, 1],
  avg_landing_ankle_angle: [75, 155, 1], avg_tibia_angle: [-12, 42, 1], avg_overstride_cm: [-20, 30, 1], knee_flexion_range: [3, 62, 1],
  symmetry_knee: [0, 17, 0.5], symmetry_ankle: [0, 14, 0.5], symmetry_hip: [0, 17, 0.5], symmetry_step_length: [0, 17, 0.5],
  avg_arm_swing: [0, 135, 2], avg_trunk_rotation_range: [2, 37, 1], avg_hip_rotation_range: [1, 30, 1],
  avg_thigh_separation: [12, 72, 1], thigh_separation_range: [8, 125, 1], avg_pelvic_drop: [0, 13, 0.5],
};
