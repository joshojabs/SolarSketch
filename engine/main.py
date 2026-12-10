from fastapi import FastAPI, HTTPException
from layout import assess, optimise
app=FastAPI(title='SolarSketch calculation service')
@app.get('/health')
def health(): return {'ok':True}
@app.post('/validate')
def validate(design:dict):
    try: return assess(design)
    except (ValueError,KeyError,TypeError,OverflowError) as e: raise HTTPException(422,str(e))
@app.post('/optimise')
def layout(design:dict):
    try: return optimise(design)
    except (ValueError,KeyError,TypeError,OverflowError) as e: raise HTTPException(422,str(e))
