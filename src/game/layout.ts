export const LAB_POINTS = {
  playerStart: { x: 640, y: 620 },
  emergencySwitch: { x: 480, y: 570 },
  injuredScientist: { x: 640, y: 410 },
  scientistPass: { x: 690, y: 535 },
  antidote: { x: 960, y: 555 },
  exit: { x: 920, y: 340 },
  cctvSetupControl: { x: 385, y: 105 },
  publicMonitorSetupControl: { x: 640, y: 165 }
} as const;

export const LAB_HOTSPOTS = {
  switch: { x: 400, y: 505, width: 150, height: 125 },
  antidote: { x: 1050, y: 485, width: 205, height: 155 },
  exit: { x: 970, y: 205, width: 185, height: 225 }
} as const;
