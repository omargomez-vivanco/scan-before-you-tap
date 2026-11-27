(() => {
  const canvas = document.getElementById('galaxy');
  const context = canvas.getContext('2d');
  if (!context) return;

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(width > 700px)');
  const layout = document.querySelector('.layout');
  const designs = [
    { width: 0.49, height: 0.43, tilt: -0.32, opacity: 0.22, weight: 1.15, phase: 0.06 },
    { width: 0.46, height: 0.48, tilt: 0.24, opacity: 0.14, weight: 0.85, phase: 0.24 },
    { width: 0.52, height: 0.39, tilt: -0.06, opacity: 0.09, weight: 0.65, phase: 0.41 }
  ];
  const segments = 180;
  const speed = 30;
  let width;
  let height;
  let orbits;
  let marginArcs;
  let frame;
  let previousTime;
  let travel = 0;

  function createOrbit({ width: xScale, height: yScale, tilt, opacity, weight, phase }, edgeInset) {
    const ry = height * yScale;
    let rx = width * xScale;
    if (edgeInset !== undefined) {
      tilt = Math.max(tilt, -0.45 * height / width);
      const reach = width / 2 - edgeInset;
      rx = Math.sqrt(reach ** 2 - (ry * Math.sin(tilt)) ** 2) / Math.cos(tilt);
    }
    const path = new Path2D();
    path.ellipse(width / 2, height / 2, rx, ry, tilt, 0, 2 * Math.PI);

    // Sample the perimeter so the dots travel at a constant on-screen speed.
    const points = [];
    let length = 0;
    for (let i = 0; i <= segments; i += 1) {
      const angle = i * 2 * Math.PI / segments;
      const x = rx * Math.cos(angle);
      const y = ry * Math.sin(angle);
      const point = {
        x: width / 2 + x * Math.cos(tilt) - y * Math.sin(tilt),
        y: height / 2 + x * Math.sin(tilt) + y * Math.cos(tilt)
      };
      const previous = points.at(-1);
      if (previous) length += Math.hypot(point.x - previous.x, point.y - previous.y);
      points.push({ ...point, distance: length });
    }
    return { path, points, length, opacity, weight, phase };
  }

  function marginArc(orbit, limit, side) {
    const { points, length } = orbit;
    const edge = points.reduce((best, point, index) =>
      side * point.x > side * points[best].x ? index : best, 0);
    const sample = index => points[((index % segments) + segments) % segments];
    const insideMargin = point => side * (point.x - limit) >= 0 && point.y >= 7 && point.y <= height - 7;
    let start = edge;
    let end = edge;
    while (insideMargin(sample(start - 1))) start -= 1;
    while (insideMargin(sample(end + 1))) end += 1;
    const distanceAt = index => sample(index).distance + Math.floor(index / segments) * length;
    const startDistance = distanceAt(start);
    const span = distanceAt(end) - startDistance;

    // Reverse along the same arc at the margin boundary so the dot stays in view.
    return offset => {
      if (span === 0) return startDistance;
      const period = 2 * span;
      const progress = ((travel + span * 0.35 + offset) % period + period) % period;
      return startDistance + Math.min(progress, period - progress);
    };
  }

  function pointAt(orbit, distance) {
    distance = (distance % orbit.length + orbit.length) % orbit.length;
    const end = orbit.points.findIndex(point => point.distance > distance);
    const a = orbit.points[end - 1];
    const b = orbit.points[end];
    const fraction = (distance - a.distance) / (b.distance - a.distance);
    return {
      x: a.x + (b.x - a.x) * fraction,
      y: a.y + (b.y - a.y) * fraction
    };
  }

  function drawDot(orbit, distanceAt) {
    const distance = distanceAt(0);
    const head = pointAt(orbit, distance);
    const depth = (1 + Math.sin(distance / orbit.length * 2 * Math.PI)) / 2;
    const trailLength = Math.min(28, orbit.length * 0.08);
    const trailSegments = 8;
    let previous = pointAt(orbit, distanceAt(-trailLength));
    context.strokeStyle = '#91edff';
    context.lineWidth = 1.1 + depth * 0.55;
    context.lineCap = 'round';
    for (let step = 1; step <= trailSegments; step += 1) {
      const progress = step / trailSegments;
      const next = step === trailSegments ? head : pointAt(orbit, distanceAt(-trailLength * (1 - progress)));
      context.globalAlpha = progress ** 1.55 * (0.32 + depth * 0.48);
      context.beginPath();
      context.moveTo(previous.x, previous.y);
      context.lineTo(next.x, next.y);
      context.stroke();
      previous = next;
    }

    context.globalAlpha = 0.44 + depth * 0.56;
    context.shadowBlur = 3 + depth * 7;
    context.beginPath();
    context.arc(head.x, head.y, 1.55 + depth * 1.15, 0, 2 * Math.PI);
    context.fill();
    context.globalAlpha = 1;
    context.shadowBlur = 0;
  }

  function draw() {
    context.clearRect(0, 0, width, height);
    for (const orbit of orbits) {
      context.strokeStyle = `rgba(79, 209, 245, ${orbit.opacity})`;
      context.lineWidth = orbit.weight;
      context.stroke(orbit.path);
    }

    context.fillStyle = '#9df5ff';
    context.shadowColor = '#39e4ff';
    for (const [index, orbit] of orbits.entries()) {
      if (index === 0 && marginArcs.length) {
        for (const arc of marginArcs) drawDot(orbit, arc);
        continue;
      }
      drawDot(orbit, offset => travel + orbit.phase * orbit.length + offset);
      drawDot(orbit, offset => travel + (orbit.phase + 0.5) * orbit.length + offset);
    }
  }

  function animate(time) {
    if (previousTime !== undefined) {
      travel += speed * Math.min((time - previousTime) / 1000, 0.1);
    }
    previousTime = time;
    draw();
    frame = requestAnimationFrame(animate);
  }

  function syncAnimation() {
    if (!document.hidden && !reducedMotion.matches) {
      if (frame === undefined) frame = requestAnimationFrame(animate);
      return;
    }
    cancelAnimationFrame(frame);
    frame = previousTime = undefined;
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth);
    height = Math.max(1, canvas.clientHeight);
    const density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * density;
    canvas.height = height * density;
    context.setTransform(density, 0, 0, density, 0, 0);
    const bounds = layout.getBoundingClientRect();
    const useMargins = desktop.matches && height >= 60;
    const inset = useMargins ? Math.min(bounds.left, width - bounds.right) / 2 : undefined;
    orbits = designs.map((design, index) => createOrbit(design, index === 0 ? inset : undefined));
    marginArcs = useMargins
      ? [marginArc(orbits[0], bounds.left - 4, -1), marginArc(orbits[0], bounds.right + 4, 1)]
      : [];
    draw();
    syncAnimation();
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', syncAnimation);
  reducedMotion.addEventListener('change', syncAnimation);
  resize();
})();
