"""Shared roof geometry rules (metres). Mirror web/src/polygon.ts.

EPS is a distance tolerance in metres, not a dimensionless cross-product.
A point on or within EPS of a physical roof boundary is never inside.
"""
from math import hypot, isfinite

EPS = 1e-8
MAX_VERTICES = 64


def finite(value):
    return type(value) in (int, float) and isfinite(value)


def distance(a, b):
    return hypot(a[0] - b[0], a[1] - b[1])


def edges(poly):
    return zip(poly, poly[1:] + poly[:1])


def point_segment_distance(p, a, b):
    """Distance to the finite segment, using a clamped projection."""
    dx, dy = b[0] - a[0], b[1] - a[1]
    length2 = dx * dx + dy * dy
    if length2 <= EPS * EPS:
        return distance(p, a)
    t = max(0, min(1, ((p[0] - a[0])*dx + (p[1] - a[1])*dy) / length2))
    return distance(p, (a[0] + t*dx, a[1] + t*dy))


def side(a, b, c):
    """Signed perpendicular distance from c to the line a-b."""
    length = distance(a, b)
    if length <= EPS:
        return 0
    return ((b[0]-a[0])*(c[1]-a[1]) - (b[1]-a[1])*(c[0]-a[0])) / length


def segments_intersect(a, b, c, d):
    """Detect proper crossings, collinear overlap and endpoint contact."""
    if min(point_segment_distance(a, c, d), point_segment_distance(b, c, d),
           point_segment_distance(c, a, b), point_segment_distance(d, a, b)) <= EPS:
        return True
    ab_c, ab_d = side(a, b, c), side(a, b, d)
    cd_a, cd_b = side(c, d, a), side(c, d, b)
    # Strict opposite signs are safe here: endpoint/near contact was checked above.
    return ab_c * ab_d < 0 and cd_a * cd_b < 0


def segment_distance(a, b, c, d):
    if segments_intersect(a, b, c, d):
        return 0.0
    return min(point_segment_distance(a, c, d), point_segment_distance(b, c, d),
               point_segment_distance(c, a, b), point_segment_distance(d, a, b))


def polygon_area(poly):
    return abs(sum(a[0]*b[1] - a[1]*b[0] for a,b in edges(poly))) / 2


def roof_polygon(roof):
    """Validate a simple polygon; absent vertices retain the legacy rectangle."""
    w, h = roof['width'], roof['height']
    if 'vertices' not in roof:
        return [(0, 0), (w, 0), (w, h), (0, h)]
    raw = roof['vertices']
    if not isinstance(raw, list) or not 3 <= len(raw) <= MAX_VERTICES:
        raise ValueError('Roof needs 3–64 vertices')
    poly = []
    for p in raw:
        if not isinstance(p, dict) or not finite(p.get('x')) or not finite(p.get('y')):
            raise ValueError('Roof vertices must have finite x and y coordinates')
        x, y = p['x'], p['y']
        if not 0 <= x <= w or not 0 <= y <= h:
            raise ValueError('Roof vertices must lie within the drawing dimensions')
        poly.append((x,y))
    n = len(poly)
    for i, (a,b) in enumerate(edges(poly)):
        if distance(a,b) <= EPS:
            raise ValueError('Roof contains a duplicate vertex or zero-length edge')
        # Adjacent edges may share a vertex, but may not fold back over each other.
        c = poly[(i+2) % n]
        if point_segment_distance(c,a,b) <= EPS or point_segment_distance(a,b,c) <= EPS:
            raise ValueError('Roof contains overlapping adjacent edges')
        for j in range(i+1,n):
            if j == i+1 or (i == 0 and j == n-1):
                continue
            if segments_intersect(a,b,poly[j],poly[(j+1)%n]):
                raise ValueError('Roof boundaries must not intersect themselves')
    if polygon_area(poly) <= EPS:
        raise ValueError('Roof must enclose a non-zero area')
    return poly


def strictly_inside(point, poly):
    """Boundary rejection first, then the odd/even ray-casting rule."""
    x,y = point
    inside = False
    for a,b in edges(poly):
        if point_segment_distance(point,a,b) <= EPS:
            return False
        if (a[1] > y) != (b[1] > y):
            crossing_x = a[0] + (y-a[1])*(b[0]-a[0])/(b[1]-a[1])
            if x < crossing_x:
                inside = not inside
    return inside


def panel_polygon(panel):
    """90-degree rotations already swap width/height and preserve the centre."""
    x,y = panel['x'], panel['y']
    w,h = panel['width'], panel['height']
    return [(x,y),(x+w,y),(x+w,y+h),(x,y+h)]


def panel_contained(panel, polygon, setback=0):
    """Require every corner inside AND no panel edge crossing/touching the roof.

    A concave notch can cut through a panel even when all corners are inside.
    Comparing finite segments detects this case, and enforces the setback
    from every edge (including concave sides). Positive setback contact is
    permitted within EPS; actual roof contact is always rejected.
    """
    corners = panel_polygon(panel)
    if not all(strictly_inside(c,polygon) for c in corners):
        return False
    for a,b in edges(corners):
        for c,d in edges(polygon):
            separation = segment_distance(a,b,c,d)
            if separation <= EPS or separation < setback-EPS:
                return False
    return True


def polygon_contained(inner, outer, setback=0):
    """Strict containment of any simple polygon, including concave outlines."""
    if not all(strictly_inside(c, outer) for c in inner):
        return False
    return all(
        (sep := segment_distance(a, b, c, d)) > EPS and sep >= setback-EPS
        for a, b in edges(inner) for c, d in edges(outer)
    )


def polygon_conflict(a, b, clearance=0):
    """Contact, crossing, enclosure in either direction, or insufficient separation."""
    # Cheap bounding-box rejection avoids unnecessary segment comparisons.
    if (max(x for x, _ in a)+clearance+EPS < min(x for x, _ in b)
        or max(x for x, _ in b)+clearance+EPS < min(x for x, _ in a)
        or max(y for _, y in a)+clearance+EPS < min(y for _, y in b)
        or max(y for _, y in b)+clearance+EPS < min(y for _, y in a)):
        return False
    if strictly_inside(a[0], b) or strictly_inside(b[0], a):
        return True
    for p, q in edges(a):
        for r, s in edges(b):
            delta = segment_distance(p, q, r, s)
            if delta <= EPS or delta < clearance-EPS:
                return True
    return False


def obstruction_polygons(design, roof, outline):
    """Validate user-drawn keep-out regions. Overlapping regions are permitted."""
    raw = design.get('obstructions', [])
    if not isinstance(raw, list) or len(raw) > 32:
        raise ValueError('Maximum 32 obstruction areas')
    result, ids = [], set()
    for ob in raw:
        if not isinstance(ob, dict):
            raise ValueError('Invalid obstruction')
        identifier, label, clearance = ob.get('id'), ob.get('label'), ob.get('clearance')
        if not isinstance(identifier, str) or not identifier or identifier in ids:
            raise ValueError('Unique obstruction IDs required')
        if not isinstance(label, str) or not label.strip() or len(label) > 60:
            raise ValueError('Obstruction label must contain 1–60 characters')
        if not finite(clearance) or not 0 <= clearance <= 10:
            raise ValueError('Obstruction clearance must be 0–10 metres')
        ids.add(identifier)
        poly = roof_polygon({**roof, 'vertices': ob.get('vertices')})
        # Keep-out areas may straddle a concave edge, or touch a roof edge.
        # Only reject zones that cannot affect any part of the roof.
        if not polygon_conflict(poly, outline, clearance):
            raise ValueError('Obstruction must intersect the roof or its clearance range')
        result.append((poly, clearance))
    return result


def obstruction_conflict(panel, obstructions):
    p = panel_polygon(panel)
    return any(polygon_conflict(p, poly, gap) for poly, gap in obstructions)
