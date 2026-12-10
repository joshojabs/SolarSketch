import pytest
from layout import assess, optimise, conflict, inside

def design(): return {'roof':{'width':6,'height':4,'setback':.2},'spec':{'width':1,'height':1.7,'watts':400},'gap':0,'panels':[]}
def test_default():
    result=optimise(design()); assert result['alternatives']==[10,9]; assert result['summary']['capacity']==4; assert not result['summary']['invalid']
def test_gap():
    d=design(); d['gap']=.05; result=optimise(d); assert not result['summary']['invalid']
def test_setback():
    d=design(); d['roof']['setback']=3; assert optimise(d)['panels']==[]
def test_overlap():
    d=design(); p=optimise(d)['panels'][0]; d['panels']=[p,{**p,'id':'other'}]; assert assess(d)['invalid']==['other',p['id']]; assert assess(d)['capacity'] is None
def test_boundary():
    d=design(); p=optimise(d)['panels'][0]; assert not inside({**p,'x':0},d['roof'])
def test_touching():
    p=optimise(design())['panels'][0]; q={**p,'x':p['x']+p['width']}; assert not conflict(p,q); assert conflict(p,q,.02)
def test_bad_settings():
    d=design(); d['spec']['width']=0; 
    with pytest.raises(ValueError): optimise(d)
def test_duplicate():
    d=design(); p=optimise(d)['panels'][0]; d['panels']=[p,p]
    with pytest.raises(ValueError): assess(d)
