// Ordered event programme (all 16 Olympic winter sports).
import { Alpine, SnowboardCross, CrossCountry, Biathlon, SkiMountaineering, Luge, Skeleton, Bobsleigh, ShortTrack, SpeedSkating } from './races.js';
import { SkiJump } from './skijump.js';
import { Halfpipe } from './halfpipe.js';
import { FigureSkating, IceHockey, Curling } from './arena.js';
import { NordicCombined } from './nordic.js';

export const SPORTS = [
  Alpine,
  SpeedSkating,
  SkiJump,
  Curling,
  SnowboardCross,
  Luge,
  FigureSkating,
  CrossCountry,
  Skeleton,
  Halfpipe,
  Bobsleigh,
  Biathlon,
  ShortTrack,
  NordicCombined,
  SkiMountaineering,
  IceHockey,
];

// Rotating 2v2 pairings for team events so everyone teams up with everyone.
export const TEAM_PAIRINGS = [
  [[0, 1], [2, 3]],
  [[0, 2], [1, 3]],
  [[0, 3], [1, 2]],
];
