const palette = require("./palette");
// Synthetic robotics project.
// Topic membership never describes conversation ancestry.
const sample = require("./sample");

const modules = [
    [
        "slam",
        "SLAM",
        palette.ice,
        "Build a map while tracking the robot’s position. Fuse lidar, camera and inertial measurements to limit drift.",
    ],
    [
        "vision",
        "Perception",
        palette.mist,
        "Turn raw images and depth scans into an understanding of the terrain, obstacles and moving objects.",
    ],
    [
        "electric",
        "Electronics",
        palette.gold,
        "Distribute power and move sensor data reliably between the compute module and each leg.",
    ],
    [
        "motion",
        "Locomotion",
        palette.pearl,
        "Coordinate contact timing, foot placement and balance across uneven ground.",
    ],
    [
        "control",
        "Control",
        palette.amber,
        "Translate planned motion into safe joint torques and recover stability after a disturbance.",
    ],
];

// Each topic has two illustrative conversations with a file or function reference.
const topics = [
    [
        "cal",
        "slam",
        "Sensor calibration",
        [
            "Align lidar and IMU",
            "Estimate the fixed transform from slow rotations. Compare the residuals with the bench calibration.",
            "imu/extrinsics.yaml",
        ],
        [
            "Correct clock drift",
            "Fit a rolling offset between the camera clock and the inertial samples before deskewing.",
            "sync_timestamps()",
        ],
    ],
    [
        "loop",
        "slam",
        "Loop closure",
        [
            "Reject false matches",
            "Check candidate scans against the pose graph before closing a loop in repeated corridors.",
            "verify_loop()",
        ],
        [
            "Replay the atrium run",
            "Compare the return path with the starting pose and inspect the remaining offset.",
            "atrium_04.bag",
        ],
    ],
    [
        "map",
        "slam",
        "Mapping",
        [
            "Tune voxel resolution",
            "Keep stair edges legible while reducing density on large planar surfaces.",
            "mapping/voxel.yaml",
        ],
        [
            "Export elevation map",
            "Publish a compact local height field for planning the next footstep.",
            "height_grid()",
        ],
    ],
    [
        "depth",
        "vision",
        "Depth sensing",
        [
            "Synchronize stereo frames",
            "Match left and right camera timestamps to the same inertial reference.",
            "sync_timestamps()",
        ],
        ["Filter depth holes", "Fill isolated gaps while preserving the boundary of a drop-off.", "depth_filter.cpp"],
    ],
    [
        "objects",
        "vision",
        "Object tracking",
        [
            "Track moving obstacles",
            "Project detections into a common odometry frame and gate matches by speed.",
            "track_objects()",
        ],
        ["Measure detector latency", "Trace each frame from capture to the motor safety check.", "timing.csv"],
    ],
    [
        "terrain",
        "vision",
        "Terrain model",
        [
            "Estimate surface normals",
            "Fit the local ground plane around candidate contacts and flag steps.",
            "height_grid()",
        ],
        [
            "Classify loose gravel",
            "Use torque and depth observations to recognize low traction patches.",
            "gravel_02.bag",
        ],
    ],
    [
        "power",
        "electric",
        "Power system",
        [
            "Measure current peaks",
            "Estimate peak draw from synchronized leg extensions and set a headroom target.",
            "power/limits.yaml",
        ],
        ["Monitor battery health", "Estimate the available charge under load from voltage recovery.", "battery.cpp"],
    ],
    [
        "bus",
        "electric",
        "CAN bus",
        [
            "Schedule joint frames",
            "Reserve a transmit slot for every joint and check arbitration delays.",
            "can/schedule.yaml",
        ],
        ["Recover bus faults", "Exercise the controller watchdog after a missed status frame.", "recover_can()"],
    ],
    [
        "motors",
        "electric",
        "Motor drivers",
        [
            "Clamp phase current",
            "Translate the driver limit into a safe torque command per joint.",
            "power/limits.yaml",
        ],
        ["Read driver temperature", "Derate the torque envelope as the motor housing warms up.", "driver_temp()"],
    ],
    [
        "walk",
        "motion",
        "Gait planning",
        [
            "Transition to a trot",
            "Blend support phases so the robot changes gait without losing a stable support polygon.",
            "gait/phases.yaml",
        ],
        ["Tune swing clearance", "Choose a swing arc above the highest cell along the path.", "swing_arc()"],
    ],
    [
        "adapt",
        "motion",
        "Terrain adaptation",
        [
            "Compensate for slope",
            "Rotate the terrain estimate into the body frame using the calibrated inertial transform.",
            "imu/extrinsics.yaml",
        ],
        ["Recover foot slip", "Shorten stride on low traction patches and reassess contact.", "gravel_02.bag"],
    ],
    [
        "balance",
        "control",
        "Balance",
        ["Recover from a push", "Track the center of pressure after a lateral disturbance.", "balance/recovery.yaml"],
        [
            "Blend support phases",
            "Validate the support polygon through the walk-to-trot transition.",
            "gait/phases.yaml",
        ],
    ],
    [
        "joint",
        "control",
        "Joint control",
        [
            "Tune the torque loop",
            "Test gain scheduling under a representative payload and current limit.",
            "power/limits.yaml",
        ],
        [
            "Trace encoder delay",
            "Compare arrival times with the bus schedule before changing control gains.",
            "can/schedule.yaml",
        ],
    ],
];

function project() {
    return sample.project(
        {
            name: "Robotics",
            summary:
                "A quadruped research platform. Explore the work from sensing and localization to power, motion and control.",
        },
        modules,
        topics
    );
}

// Deliberately curated evidence, never inferred from nearby map positions.
const links = [
    ["cal-0", "adapt-0", "The slope correction uses the same calibrated IMU transform as localization."],
    ["cal-1", "depth-0", "Both pipelines align sensor samples to the same clock."],
    ["map-1", "terrain-0", "The terrain estimator reads the height field exported by mapping."],
    ["terrain-1", "adapt-1", "Both trials use the same gravel recording."],
    ["motors-0", "joint-0", "The torque loop and motor drivers use the same current limits."],
    ["bus-0", "joint-1", "Frame timing is checked against the joint bus schedule."],
    ["walk-0", "balance-1", "The balance controller and gait planner share a support phase table."],
].map(([from, to, evidence]) => ({ from, to, evidence, source: "Robotics sample" }));

module.exports = { project, links };
