"""Exercise the real FastAPI routes including old/new payload compatibility."""
import unittest
from fastapi.testclient import TestClient
from main import app
from test_roof_boundaries import CASES, design

class BoundaryApiTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app)

    def test_shared_cases_through_validate_endpoint(self):
        for c in CASES:
            with self.subTest(case=c['id']):
                response=self.client.post('/validate',json=design(c['roof'],[c['panel']]))
                self.assertEqual(response.status_code,200,response.text)
                s=response.json()
                self.assertEqual(s['invalid']==[],c['accepted'])
                self.assertEqual(s['capacity'],.4 if c['accepted'] else None)

    def test_invalid_roof_structure_returns_422(self):
        roof={'width':6,'height':4,'setback':0,'vertices':[
            {'x':0,'y':0},{'x':6,'y':4},{'x':0,'y':4},{'x':6,'y':0}]}
        for endpoint in ('/validate','/optimise'):
            with self.subTest(endpoint=endpoint):
                response=self.client.post(endpoint,json=design(roof))
                self.assertEqual(response.status_code,422,response.text)

    def test_optimise_then_validate(self):
        for roof in (design()['roof'],CASES[5]['roof'],{**CASES[5]['roof'],'setback':.2}):
            with self.subTest(roof=roof):
                d=design(roof)
                response=self.client.post('/optimise',json=d)
                self.assertEqual(response.status_code,200,response.text)
                result=response.json()
                self.assertGreater(len(result['panels']),0)
                validated=self.client.post('/validate',json={**d,'panels':result['panels']})
                self.assertEqual(validated.status_code,200,validated.text)
                self.assertEqual(validated.json(),result['summary'])
                self.assertEqual(validated.json()['invalid'],[])

if __name__=='__main__':unittest.main()
