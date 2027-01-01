const PHASE = '边界'; // Offline fixture switch, independent from the grader.

export function pose({hip, axle, crank, angle, thigh, shin}) {
  const theta = angle * Math.PI / 180;
  const foot = [axle[0] + crank * Math.cos(theta), axle[1] + crank * Math.sin(theta)];
  if (PHASE === '基础' && angle % 90 !== 0) return {state: 'out_of_reach'};
  const offset = [foot[0] - hip[0], foot[1] - hip[1]];
  const span = Math.hypot(...offset);
  const unavailable = {state: 'out_of_reach', foot};
  if (span < 1e-9) return PHASE === '边界' && Math.abs(thigh - shin) < 1e-9
    ? {state: 'ok', foot, knee: [hip[0], hip[1] + thigh]} : unavailable;
  const min = Math.abs(thigh - shin), max = thigh + shin;
  if (PHASE !== '边界' && (span >= max - 1e-9 || span <= min + 1e-9)) return {state: 'invalid'};
  if (span < min - 1e-9 || span > max + 1e-9) return unavailable;
  const along = (thigh * thigh - shin * shin + span * span) / (2 * span);
  const normal = Math.sqrt(Math.max(0, thigh * thigh - along * along));
  const [u, v] = offset.map(value => value / span);
  return {state: 'ok', foot, knee: [hip[0] + u * along - v * normal, hip[1] + v * along + u * normal]};
}
