const round = (v) => Math.round(v * 10) / 10
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const BLACKLIST = new Set(['eraser', 'tail', 'lasso', 'select', 'arrow', 'line', 'circle', 'box'])
const LEADS = new Set(['hard', 'pencil', 'graphite', 'soft', 'coal'])

function perpDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy)
  if (!len) return dist(p, a)
  return Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len
}

function rdp(pts, eps) {
  if (pts.length <= 2) return pts.slice()
  let best = -1, maxD = 0
  const a = pts[0], b = pts[pts.length - 1]
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpDist(pts[i], a, b)
    if (d > maxD) { maxD = d; best = i }
  }
  if (maxD <= eps || best < 0) return [a, b]
  return [...rdp(pts.slice(0, best + 1), eps).slice(0, -1), ...rdp(pts.slice(best), eps)]
}

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], len2 = dx * dx + dy * dy
  if (!len2) return dist(p, a)
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2))
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t))
}

function meanPolyDist(pts, corners) {
  let sum = 0
  for (const p of pts) {
    let best = Infinity
    for (let i = 0; i < corners.length; i++) {
      const d = segDist(p, corners[i], corners[(i + 1) % corners.length])
      if (d < best) best = d
    }
    sum += best
  }
  return sum / pts.length
}

function interiorDeg(prev, cur, next) {
  const ax = prev[0] - cur[0], ay = prev[1] - cur[1]
  const bx = next[0] - cur[0], by = next[1] - cur[1]
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by)
  if (!la || !lb) return 180
  const cos = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))
  return Math.acos(cos) * 180 / Math.PI
}

function snapHV(x0, y0, x1, y1) {
  const deg = Math.abs(Math.atan2(y1 - y0, x1 - x0)) * 180 / Math.PI
  if (deg <= 6 || deg >= 174) {
    const my = (y0 + y1) / 2
    return [x0, my, x1, my]
  }
  if (Math.abs(deg - 90) <= 6) {
    const mx = (x0 + x1) / 2
    return [mx, y0, mx, y1]
  }
  return [x0, y0, x1, y1]
}

function sampleSeg(x0, y0, x1, y1, ptFn, isLead) {
  const len = Math.hypot(x1 - x0, y1 - y0)
  const count = isLead ? Math.max(2, Math.min(24, Math.ceil(len / 18))) : 2
  const out = []
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1)
    out.push(ptFn(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f))
  }
  return out
}

function closedPoly(corners, ptFn, isLead) {
  if (!isLead) return [...corners.map(([x, y]) => ptFn(x, y)), ptFn(corners[0][0], corners[0][1])]
  const out = []
  for (let i = 0; i < corners.length; i++) {
    const a = corners[i], b = corners[(i + 1) % corners.length]
    const seg = sampleSeg(a[0], a[1], b[0], b[1], ptFn, true)
    if (i > 0) seg.shift()
    out.push(...seg)
  }
  return out
}

function detectClosed(pts, minX, maxX, minY, maxY, diag, pathLen, zoom, ptFn, isLead) {
  const w = maxX - minX, h = maxY - minY
  const loop = dist(pts[0], pts.at(-1)) < diag * 0.08 ? pts.slice(0, -1) : pts.slice()
  if (loop.length < 4) return null

  let area2 = 0, sx = 0, sy = 0
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length]
    area2 += a[0] * b[1] - b[0] * a[1]
    sx += a[0]; sy += a[1]
  }
  const absArea = Math.abs(area2) * 0.5
  const cx = sx / loop.length, cy = sy / loop.length

  // Rotate cyclic loop to start at a corner-like extreme point so polygon edges aren't split.
  let kMax = 0, dMax = -1
  for (let i = 0; i < loop.length; i++) {
    const d = Math.hypot(loop[i][0] - cx, loop[i][1] - cy)
    if (d > dMax) { dMax = d; kMax = i }
  }
  const rotated = [...loop.slice(kMax), ...loop.slice(0, kMax), loop[kMax]]
  const eps = Math.max(6 / zoom, diag * 0.065)
  let corners = rdp(rotated, eps).slice(0, -1)

  for (let changed = true; changed && corners.length > 3;) {
    changed = false
    for (let i = 0; i < corners.length; i++) {
      const next = (i + 1) % corners.length
      if (dist(corners[i], corners[next]) < diag * 0.14) {
        const mx = (corners[i][0] + corners[next][0]) / 2, my = (corners[i][1] + corners[next][1]) / 2
        corners[i] = [mx, my]
        corners.splice(next, 1)
        changed = true
        break
      }
    }
  }
  for (let changed = true; changed && corners.length > 3;) {
    changed = false
    for (let i = 0; i < corners.length; i++) {
      const prev = corners[(i - 1 + corners.length) % corners.length]
      const next = corners[(i + 1) % corners.length]
      if (interiorDeg(prev, corners[i], next) > 155) {
        corners.splice(i, 1)
        changed = true
        break
      }
    }
  }

  const tol = Math.max(6 / zoom, diag * 0.085)
  if (corners.length === 3 && absArea > 0.12 * w * h && meanPolyDist(pts, corners) <= tol) {
    return closedPoly(corners.map((c) => [c[0], c[1]]), ptFn, isLead)
  }

  if (corners.length === 4 && absArea > 0.25 * w * h && meanPolyDist(pts, corners) <= tol) {
    let rightAngles = true
    for (let i = 0; i < 4; i++) {
      const deg = interiorDeg(corners[(i + 3) % 4], corners[i], corners[(i + 1) % 4])
      if (Math.abs(deg - 90) > 26) { rightAngles = false; break }
    }
    if (rightAngles) {
      let bestEdge = 0, bestLen = -1
      for (let i = 0; i < 4; i++) {
        const d = dist(corners[i], corners[(i + 1) % 4])
        if (d > bestLen) { bestLen = d; bestEdge = i }
      }
      const a = corners[bestEdge], b = corners[(bestEdge + 1) % 4]
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0])
      const mod90 = Math.abs(((ang * 180 / Math.PI) % 90 + 90) % 90)
      if (mod90 <= 8 || mod90 >= 82) {
        return closedPoly([[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]], ptFn, isLead)
      }
      const ux = (b[0] - a[0]) / bestLen, uy = (b[1] - a[1]) / bestLen
      const vx = -uy, vy = ux
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity
      for (const p of pts) {
        const u = p[0] * ux + p[1] * uy, v = p[0] * vx + p[1] * vy
        if (u < uMin) uMin = u
        if (u > uMax) uMax = u
        if (v < vMin) vMin = v
        if (v > vMax) vMax = v
      }
      const rect = [
        [uMin * ux + vMin * vx, uMin * uy + vMin * vy],
        [uMax * ux + vMin * vx, uMax * uy + vMin * vy],
        [uMax * ux + vMax * vx, uMax * uy + vMax * vy],
        [uMin * ux + vMax * vx, uMin * uy + vMax * vy],
      ]
      return closedPoly(rect, ptFn, isLead)
    }
  }

  // Circle / Ellipse fit via covariance orientation & extent projection
  if (absArea > 0.25 * w * h && pathLen >= 1.55 * diag) {
    let cxx = 0, cxy = 0, cyy = 0
    for (const p of pts) {
      const dx = p[0] - cx, dy = p[1] - cy
      cxx += dx * dx; cxy += dx * dy; cyy += dy * dy
    }
    let theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy)
    const mod = Math.abs(((theta * 180 / Math.PI) % 90 + 90) % 90)
    let ecx, ecy, rx, ry
    if (mod <= 10 || mod >= 80) {
      theta = 0
      ecx = (minX + maxX) / 2; ecy = (minY + maxY) / 2
      rx = w / 2; ry = h / 2
    } else {
      const cs = Math.cos(theta), sn = Math.sin(theta)
      let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity
      for (const p of pts) {
        const u = p[0] * cs + p[1] * sn, v = -p[0] * sn + p[1] * cs
        if (u < uMin) uMin = u
        if (u > uMax) uMax = u
        if (v < vMin) vMin = v
        if (v > vMax) vMax = v
      }
      const uc = (uMin + uMax) / 2, vc = (vMin + vMax) / 2
      ecx = uc * cs - vc * sn; ecy = uc * sn + vc * cs
      rx = (uMax - uMin) / 2; ry = (vMax - vMin) / 2
    }
    if (rx > 4 && ry > 4 && Math.min(rx, ry) / Math.max(rx, ry) >= 0.35) {
      const cs = Math.cos(theta), sn = Math.sin(theta)
      let errSum = 0
      for (const p of pts) {
        const dx = p[0] - ecx, dy = p[1] - ecy
        const u = dx * cs + dy * sn, v = -dx * sn + dy * cs
        errSum += Math.abs(Math.hypot(u / rx, v / ry) - 1)
      }
      if (errSum / pts.length <= 0.16) {
        if (Math.min(rx, ry) / Math.max(rx, ry) >= 0.80) {
          const r = (rx + ry) / 2
          rx = r; ry = r; theta = 0
        }
        const cs2 = Math.cos(theta), sn2 = Math.sin(theta)
        const out = []
        for (let i = 0; i <= 48; i++) {
          const t = i === 48 ? 0 : (i * 2 * Math.PI) / 48
          const lx = rx * Math.cos(t), ly = ry * Math.sin(t)
          out.push(ptFn(ecx + lx * cs2 - ly * sn2, ecy + lx * sn2 + ly * cs2))
        }
        return out
      }
    }
  }
  return null
}

export function snapStroke(stroke, zoom = 1) {
  const pts = stroke?.points
  if (!pts || pts.length < 5 || BLACKLIST.has(stroke.kind)) return null
  const isLead = LEADS.has(stroke.kind) || pts[0].length >= 4
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, pathLen = 0
  const pressures = []
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0])
    minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1])
    pressures.push(p[2] ?? 0.5)
    if (i > 0) pathLen += dist(pts[i - 1], p)
  }
  const diag = Math.hypot(maxX - minX, maxY - minY)
  if (diag * zoom < 26 || pathLen * zoom < 28) return null

  pressures.sort((a, b) => a - b)
  const medP = pressures[Math.floor(pressures.length / 2)]
  const ptFn = pts[0].length >= 4
    ? (x, y) => [round(x), round(y), medP, 0]
    : (x, y) => [round(x), round(y), medP]

  const first = pts[0], last = pts.at(-1), endGap = dist(first, last)
  if (endGap <= Math.max(20 / zoom, diag * 0.28) && pathLen >= 1.55 * diag) {
    const polyPts = detectClosed(pts, minX, maxX, minY, maxY, diag, pathLen, zoom, ptFn, isLead)
    if (polyPts) return { ...stroke, points: polyPts, poly: true }
  }

  // Open straight line
  if (endGap * zoom >= 26 && endGap / pathLen >= 0.90) {
    let maxPerp = 0
    for (let i = 1; i < pts.length - 1; i++) maxPerp = Math.max(maxPerp, perpDist(pts[i], first, last))
    if (maxPerp <= Math.max(7 / zoom, endGap * 0.075)) {
      const [x0, y0, x1, y1] = snapHV(first[0], first[1], last[0], last[1])
      return { ...stroke, points: sampleSeg(x0, y0, x1, y1, ptFn, isLead), poly: true }
    }
  }

  // Single-stroke arrow (shaft -> reversal head)
  if (pathLen >= 1.12 * endGap) {
    const lo = Math.max(2, Math.floor(pts.length * 0.42)), hi = Math.min(pts.length - 2, Math.floor(pts.length * 0.92))
    let tipIdx = -1, tipDist = -1
    for (let i = lo; i <= hi; i++) {
      const d = dist(first, pts[i])
      if (d > tipDist) { tipDist = d; tipIdx = i }
    }
    if (tipIdx > 1) {
      let shaftLen = 0
      for (let i = 1; i <= tipIdx; i++) shaftLen += dist(pts[i - 1], pts[i])
      const tailLen = pathLen - shaftLen
      if (
        tipDist * zoom >= 28 &&
        tipDist / Math.max(1e-6, shaftLen) >= 0.88 &&
        tailLen >= Math.max(10 / zoom, tipDist * 0.10) &&
        tailLen <= tipDist * 0.95
      ) {
        let shaftPerp = 0
        for (let i = 1; i < tipIdx; i++) shaftPerp = Math.max(shaftPerp, perpDist(pts[i], first, pts[tipIdx]))
        if (shaftPerp <= Math.max(8 / zoom, tipDist * 0.09)) {
          let maxTailSpan = 0, wingIdx = pts.length - 1, wingDist = 0
          for (let i = tipIdx + 1; i < pts.length; i++) {
            const d = dist(pts[tipIdx], pts[i])
            if (d > maxTailSpan) { maxTailSpan = d; wingDist = d; wingIdx = i }
          }
          if (maxTailSpan <= Math.max(14 / zoom, tipDist * 0.48) && wingDist >= Math.max(8 / zoom, tipDist * 0.08)) {
            const ux = (pts[tipIdx][0] - first[0]) / tipDist, uy = (pts[tipIdx][1] - first[1]) / tipDist
            const wx = pts[wingIdx][0] - pts[tipIdx][0], wy = pts[wingIdx][1] - pts[tipIdx][1]
            const cosBack = -(wx * ux + wy * uy) / wingDist
            if (cosBack >= Math.cos((82 * Math.PI) / 180) && cosBack <= Math.cos((15 * Math.PI) / 180)) {
              const [x0, y0, x1, y1] = snapHV(first[0], first[1], pts[tipIdx][0], pts[tipIdx][1])
              return {
                ...stroke,
                kind: 'arrow',
                ...(stroke.kind === 'dashed' || stroke.dash ? { dash: true } : {}),
                points: [ptFn(x0, y0), ptFn(x1, y1)],
              }
            }
          }
        }
      }
    }
  }

  return null
}
