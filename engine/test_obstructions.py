import json
from pathlib import Path
import unittest
from fastapi.testclient import TestClient
from main import app
from layout import assess, optimise

fixture = json.loads((Path(__file__).resolve().parents[1] / 'tests' / 'obstruction-cases.json').read_text())

def design(panels=None, obstructions=None):
    return dict(roof=fixture['roof'], spec=dict(width=1, height=1.7, watts=400),
                gap=.02, panels=panels or [], obstructions=obstructions if obstructions is not None else [fixture['obstruction']])

class ObstructionTests(unittest.TestCase):
    def test_shared_cases(self):
        for case in fixture['cases']:
            with self.subTest(case=case['description']):
                p = dict(id='p', watts=400, rotation=0) | case['panel']
                ob = fixture['obstruction'] | dict(clearance=case.get('clearance', 0))
                result = assess(design([p], [ob]))
                self.assertEqual(not result['invalid'], case['accepted'])
                self.assertEqual(result['capacity'], .4 if case['accepted'] else None)
                self.assertIsNone(result['usable'])

    def test_api_shared_cases(self):
        client=TestClient(app)
        for case in fixture['cases']:
            with self.subTest(case=case['description']):
                p=dict(id='p', watts=400, rotation=0)|case['panel']
                ob=fixture['obstruction']|dict(clearance=case.get('clearance',0))
                r=client.post('/validate',json=design([p],[ob]))
                self.assertEqual(r.status_code,200)
                self.assertEqual(not r.json()['invalid'],case['accepted'])

    def test_optimise_avoids_obstruction_and_clearance(self):
        ob=fixture['obstruction']|dict(clearance=.3)
        d=design(obstructions=[ob])
        generated=optimise(d)
        self.assertFalse(generated['summary']['invalid'])
        self.assertGreater(len(generated['panels']),0)
        self.assertLess(len(generated['panels']),len(optimise(design(obstructions=[]))['panels']))
        api=TestClient(app).post('/optimise',json=d)
        self.assertEqual(api.status_code,200)
        self.assertFalse(assess(d|dict(panels=api.json()['panels']))['invalid'])

    def test_roof_edge_obstruction(self):
        ob=fixture['obstruction']|dict(vertices=[dict(x=0,y=2),dict(x=2,y=2),dict(x=2,y=4),dict(x=0,y=4)])
        p=dict(id='p',x=1,y=2.5,width=1,height=1,watts=400,rotation=0)
        self.assertEqual(assess(design([p],[ob]))['invalid'],['p'])

    def test_invalid_obstructions(self):
        ob=fixture['obstruction']
        for bad in [[ob,ob],[ob|dict(clearance=-1)],[ob|dict(vertices=[dict(x=-1,y=0),dict(x=2,y=1),dict(x=1,y=2)])],[ob|dict(vertices=[dict(x=4,y=3),dict(x=6,y=5),dict(x=4,y=5),dict(x=6,y=3)])]]:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):assess(design(obstructions=bad))
                self.assertEqual(TestClient(app).post('/validate',json=design(obstructions=bad)).status_code,422)
