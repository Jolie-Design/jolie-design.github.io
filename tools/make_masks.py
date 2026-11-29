import sys,glob,os,time
from rembg import new_session, remove
from PIL import Image
model=sys.argv[1]; s=new_session(model)
os.makedirs(f'masks/{model}',exist_ok=True)
for f in sorted(glob.glob('input/*.jpg')):
    out=f'masks/{model}/'+os.path.basename(f).replace('.jpg','.png')
    if os.path.exists(out): continue
    t=time.time()
    remove(Image.open(f).convert('RGB'),session=s,only_mask=True).save(out)
    print(os.path.basename(f),round(time.time()-t,1),flush=True)
