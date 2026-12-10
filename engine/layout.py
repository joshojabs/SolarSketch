"""Rectangular roof layout engine. All lengths are metres."""
from math import floor, isfinite
EPS = 1e-8
LIMIT = 500

def dimensions(d):
    r, s, g = d['roof'], d['spec'], d['gap']
    vals = [r['width'],r['height'],r['setback'],s['width'],s['height'],s['watts'],g]
    if any(type(v) not in (int,float) or not isfinite(v) for v in vals): raise ValueError('Finite numbers required')
    if not (1<=r['width']<=100 and 1<=r['height']<=100 and 0<=r['setback']<=10 and .1<=s['width']<=5 and .1<=s['height']<=5 and 1<=s['watts']<=2000 and 0<=g<=1): raise ValueError('Settings out of range')
    return r,s,g

def conflict(a,b,g=0):
    return a['x'] < b['x']+b['width']+g-EPS and b['x'] < a['x']+a['width']+g-EPS and a['y'] < b['y']+b['height']+g-EPS and b['y'] < a['y']+a['height']+g-EPS

def inside(p,r):
    return p['x']>=r['setback']-EPS and p['y']>=r['setback']-EPS and p['x']+p['width']<=r['width']-r['setback']+EPS and p['y']+p['height']<=r['height']-r['setback']+EPS

def assess(d):
    r,s,g=dimensions(d); ps=d['panels']; invalid=set()
    if not isinstance(ps,list) or len(ps)>LIMIT: raise ValueError('Maximum 500 panels')
    ids=set()
    for p in ps:
        if not isinstance(p['id'],str) or not p['id'] or p['id'] in ids: raise ValueError('Unique panel IDs required')
        ids.add(p['id'])
        if any(type(p[k]) not in (int,float) or not isfinite(p[k]) for k in ('x','y','width','height','watts')): raise ValueError('Invalid panel values')
        if not (.1<=p['width']<=5 and .1<=p['height']<=5 and 1<=p['watts']<=2000 and p['rotation'] in (0,90)): raise ValueError('Invalid panel specification')
        if not inside(p,r): invalid.add(p['id'])
    for i,a in enumerate(ps):
        for b in ps[i+1:]:
            if conflict(a,b,g): invalid.update((a['id'],b['id']))
    area=r['width']*r['height']; usable=max(0,r['width']-2*r['setback'])*max(0,r['height']-2*r['setback'])
    return dict(invalid=sorted(invalid),count=len(ps),area=area,usable=usable,capacity=None if invalid else sum(p['watts'] for p in ps)/1000,coverage=None if invalid else 100*sum(p['width']*p['height'] for p in ps)/area)

def optimise(d):
    r,s,g=dimensions(d); candidates=[]
    for angle,w,h in [(0,s['width'],s['height']),(90,s['height'],s['width'])]:
        cols=max(0,floor((r['width']-2*r['setback']+g+EPS)/(w+g))); rows=max(0,floor((r['height']-2*r['setback']+g+EPS)/(h+g)))
        if rows*cols>LIMIT: raise ValueError('Layout exceeds 500 panels')
        ps=[dict(id=f'p-{angle}-{y}-{x}',x=r['setback']+x*(w+g),y=r['setback']+y*(h+g),width=w,height=h,watts=s['watts'],rotation=angle) for y in range(rows) for x in range(cols)]
        candidates.append(ps)
    panels=max(candidates,key=len)
    return dict(panels=panels,summary=assess({**d,'panels':panels}),alternatives=[len(p) for p in candidates])
