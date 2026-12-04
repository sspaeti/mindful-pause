export function isActive(now, cfg) {
  if (!cfg.days.includes(now.getDay())) return false;
  const [h, m] = cfg.cutoff.split(":").map(Number);
  return now.getHours() * 60 + now.getMinutes() < h * 60 + m;
}
