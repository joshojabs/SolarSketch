"""Roof layout engine. All lengths are metres."""
from math import floor
from polygon import (EPS, finite, roof_polygon, polygon_area, panel_contained,
                     obstruction_polygons, obstruction_conflict)

LIMIT = 500
MAX_GRID_CANDIDATES = 100_000


def dimensions(d):
    r, s, g = d['roof'], d['spec'], d['gap']
    vals = [r['width'],r['height'],r['setback'],s['width'],s['height'],s['watts'],g]
    if any(not finite(v) for v in vals):
        raise ValueError('Finite numbers required')
    if not (1<=r['width']<=100 and 1<=r['height']<=100 and 0<=r['setback']<=10 and .1<=s['width']<=5 and .1<=s['height']<=5 and 1<=s['watts']<=2000 and 0<=g<=1):
        raise ValueError('Settings out of range')
    return r,s,g


def conflict(a,b,g=0):
    # Existing axis-aligned spacing: panel-to-panel contact is allowed at gap 0.
    return a['x'] < b['x']+b['width']+g-EPS and b['x'] < a['x']+a['width']+g-EPS and a['y'] < b['y']+b['height']+g-EPS and b['y'] < a['y']+a['height']+g-EPS


def inside(p,r):
    return panel_contained(p,roof_polygon(r),r['setback'])


def assess(d):
    r,s,g=dimensions(d)
    polygon=roof_polygon(r)
    obstacles=obstruction_polygons(d,r,polygon)
    ps=d['panels']
    invalid=set()
    if not isinstance(ps,list) or len(ps)>LIMIT:
        raise ValueError('Maximum 500 panels')
    ids=set()
    for p in ps:
        if not isinstance(p['id'],str) or not p['id'] or p['id'] in ids:
            raise ValueError('Unique panel IDs required')
        ids.add(p['id'])
        if any(not finite(p[k]) for k in ('x','y','width','height','watts','rotation')):
            raise ValueError('Invalid panel values')
        if not (.1<=p['width']<=5 and .1<=p['height']<=5 and 1<=p['watts']<=2000 and p['rotation'] in (0,90)):
            raise ValueError('Invalid panel specification')
        if not panel_contained(p,polygon,r['setback']) or obstruction_conflict(p,obstacles):
            invalid.add(p['id'])
    for i,a in enumerate(ps):
        for b in ps[i+1:]:
            if conflict(a,b,g):
                invalid.update((a['id'],b['id']))
    area=polygon_area(polygon)
    # An exact inward offset for arbitrary concave polygons is not yet computed.
    # Never present the rectangular approximation as a measured usable area.
    usable=(max(0,r['width']-2*r['setback'])*max(0,r['height']-2*r['setback'])
            if 'vertices' not in r else area if r['setback']==0 else None)
    return dict(invalid=sorted(invalid),count=len(ps),area=area,usable=None if obstacles else usable,
                capacity=None if invalid else sum(p['watts'] for p in ps)/1000,
                coverage=None if invalid else 100*sum(p['width']*p['height'] for p in ps)/area)


def optimise(d):
    r,s,g=dimensions(d)
    polygon=roof_polygon(r)
    obstacles=obstruction_polygons(d,r,polygon)
    # Search uniform grids over the polygon bounding box, then filter EACH
    # candidate with the same strict containment rule used by validation.
    clearance=max(r['setback'],4*EPS)
    minx=min(p[0] for p in polygon)+clearance
    maxx=max(p[0] for p in polygon)-clearance
    miny=min(p[1] for p in polygon)+clearance
    maxy=max(p[1] for p in polygon)-clearance
    candidates=[]
    for angle,w,h in [(0,s['width'],s['height']),(90,s['height'],s['width'])]:
        cols=max(0,floor((maxx-minx+g+EPS)/(w+g)))
        rows=max(0,floor((maxy-miny+g+EPS)/(h+g)))
        if rows*cols>MAX_GRID_CANDIDATES or ('vertices' not in r and rows*cols>LIMIT):
            raise ValueError('Layout exceeds search or 500-panel limit')
        ps=[]
        for y in range(rows):
            for x in range(cols):
                p=dict(id=f'p-{angle}-{y}-{x}',x=minx+x*(w+g),y=miny+y*(h+g),
                       width=w,height=h,watts=s['watts'],rotation=angle)
                if panel_contained(p,polygon,r['setback']) and not obstruction_conflict(p,obstacles):
                    ps.append(p)
                    if len(ps)>LIMIT:
                        raise ValueError('Layout exceeds 500 panels')
        candidates.append(ps)
    panels=max(candidates,key=len)
    return dict(panels=panels,summary=assess({**d,'panels':panels}),
                alternatives=[len(p) for p in candidates])
