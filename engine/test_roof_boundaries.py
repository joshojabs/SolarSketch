"""Run with pytest or Python's built-in unittest (no extra dependencies)."""
import json
import unittest
from pathlib import Path
from layout import assess, inside, optimise, conflict
from polygon import strictly_inside, panel_polygon, roof_polygon

CASES=json.loads((Path(__file__).resolve().parents[1]/'tests'/'roof-boundary-cases.json').read_text())

def design(roof=None, panels=None, gap=0):
    return {'roof': roof or {'width':6,'height':4,'setback':.2},
            'spec':{'width':1,'height':1.7,'watts':400},
            'gap':gap,'panels':panels or []}

class RoofBoundaryTests(unittest.TestCase):
    def test_shared_acceptance_cases(self):
        for c in CASES:
            with self.subTest(case=c['id'],description=c['description']):
                roof,panel=c['roof'],c['panel']
                self.assertEqual(inside(panel,roof),c['accepted'])
                summary=assess(design(roof,[panel]))
                self.assertEqual(not summary['invalid'],c['accepted'])
                self.assertEqual(summary['capacity'],.4 if c['accepted'] else None)
                self.assertEqual(summary['coverage'] is not None,c['accepted'])

    def test_notch_cases_really_have_all_corners_inside(self):
        for index in (4,6):
            c=CASES[index]
            self.assertTrue(all(strictly_inside(p,roof_polygon(c['roof'])) for p in panel_polygon(c['panel'])))
            self.assertFalse(inside(c['panel'],c['roof']))

    def test_rotation_fixture_start_is_valid(self):
        c=CASES[7]; a,b=c['beforeRotation'],c['panel']
        self.assertTrue(inside(a,c['roof']))
        self.assertAlmostEqual(a['x']+a['width']/2,b['x']+b['width']/2)
        self.assertAlmostEqual(a['y']+a['height']/2,b['y']+b['height']/2)
        self.assertFalse(inside(b,c['roof']))

    def test_invalid_polygons(self):
        for vertices in (
            [(0,0),(6,4),(0,4),(6,0)], # self-crossing
            [(0,0),(6,0),(6,0),(0,4)], # duplicate
            [(0,0),(4,0),(2,0),(0,4)], # adjacent backtracking
            [(0,0),(2,0),(4,0)], # zero area
            [(0,0),(7,0),(0,4)], # outside drawing dimensions
        ):
            with self.subTest(vertices=vertices),self.assertRaises(ValueError):
                assess(design({'width':6,'height':4,'setback':0,
                               'vertices':[{'x':x,'y':y} for x,y in vertices]}))

    def test_rectangular_regression(self):
        result=optimise(design())
        self.assertEqual(result['alternatives'],[10,9])
        self.assertEqual(result['summary']['capacity'],4)
        self.assertAlmostEqual(result['summary']['usable'],20.16)
        self.assertEqual(result['summary']['invalid'],[])

    def test_original_spacing_and_overlap(self):
        p=optimise(design())['panels'][0]
        q={**p,'id':'two','x':p['x']+p['width']}
        self.assertFalse(conflict(p,q))
        self.assertTrue(conflict(p,q,.02))
        self.assertIsNone(assess(design(panels=[p,q],gap=.02))['capacity'])

    def test_zero_setback_generated_grid_is_strict(self):
        result=optimise(design(CASES[0]['roof']))
        self.assertGreater(len(result['panels']),0)
        self.assertEqual(result['summary']['invalid'],[])
        self.assertTrue(all(inside(p,CASES[0]['roof']) for p in result['panels']))

    def test_concave_grid_filters_every_candidate(self):
        r=CASES[5]['roof']
        result=optimise(design(r))
        self.assertGreater(len(result['panels']),0)
        self.assertEqual(result['summary']['invalid'],[])
        self.assertTrue(all(inside(p,r) for p in result['panels']))
        self.assertEqual(result['summary']['area'],28)
        self.assertEqual(result['summary']['usable'],28)

    def test_custom_setback_area_not_invented(self):
        r={**CASES[5]['roof'],'setback':.2}
        result=optimise(design(r))
        self.assertGreater(len(result['panels']),0)
        self.assertIsNone(result['summary']['usable'])
        self.assertEqual(result['summary']['invalid'],[])

    def test_bad_panel_spec_and_non_finite_settings(self):
        d=design()
        d['spec']['width']=0
        with self.assertRaises(ValueError):
            optimise(d)
        d=design()
        d['roof']['width']=float('nan')
        with self.assertRaises(ValueError):
            assess(d)

    def test_setback_consumes_roof_and_duplicate_panel_ids(self):
        d=design({'width':6,'height':4,'setback':3})
        self.assertEqual(optimise(d)['panels'],[])
        p=CASES[0]['panel']
        with self.assertRaises(ValueError):
            assess(design(panels=[p,p]))

if __name__=='__main__':
    unittest.main()
