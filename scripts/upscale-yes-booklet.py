"""FSRCNN neural super-resolution of original individual Yes booklet pages.
No generative rewriting of text. Preserve archived source scans separately."""
from pathlib import Path
import json
import cv2
import numpy as np
root=Path("public/albums/close-to-the-edge")
out=root/"booklet-hd"
out.mkdir(exist_ok=True)
preview=root/"booklet-preview"
preview.mkdir(exist_ok=True)
manifest=Path("public/albums/collection.json")
data=json.loads(manifest.read_text())
album=next(a for a in data["albums"] if a["id"]=="close-to-the-edge")
sources=[album["cover"],*album["bookletScans"],album["bookletBack"]]
pages=[]
for name in sources:
    src=cv2.imread(str(root/name),cv2.IMREAD_COLOR)
    assert src is not None, name
    h,w=src.shape[:2]
    n=4 if w/h>3.4 else 2 if w/h>1.45 else 1
    for i in range(n):
        pages.append((name,i,src[:,round(w*i/n):round(w*(i+1)/n)].copy()))
assert len(pages)==album["bookletPageCount"],(len(pages),album["bookletPageCount"])
models={}
for factor in (2,4):
    sr=cv2.dnn_superres.DnnSuperResImpl_create()
    sr.readModel(f"/tmp/FSRCNN_x{factor}.pb")
    sr.setModel("fsrcnn",factor)
    models[factor]=sr
def tiled(img,factor):
    h,w=img.shape[:2]
    result=np.empty((h*factor,w*factor,3),dtype=np.uint8)
    tile,pad=192,16
    for y in range(0,h,tile):
        for x in range(0,w,tile):
            y1,x1=min(h,y+tile),min(w,x+tile)
            a,b=max(0,y-pad),max(0,x-pad)
            c,d=min(h,y1+pad),min(w,x1+pad)
            pred=models[factor].upsample(img[a:c,b:d])
            result[y*factor:y1*factor,x*factor:x1*factor]=pred[(y-a)*factor:(y1-a)*factor,(x-b)*factor:(x1-b)*factor]
    return result
paths=[]
metadata=[]
for i,(source,panel,img) in enumerate(pages,1):
    h,w=img.shape[:2]
    target=4096
    factor=4 if max(h,w)<1400 else 2
    dims=(round(w*target/max(h,w)),round(h*target/max(h,w)))
    if max(h,w)<target:
        neural=tiled(img,factor)
        neural=cv2.resize(neural,dims,interpolation=cv2.INTER_AREA if max(neural.shape[:2])>target else cv2.INTER_LANCZOS4)
        baseline=cv2.resize(img,dims,interpolation=cv2.INTER_LANCZOS4)
        # Preserve source colors and constrain neural edge enhancements.
        final=cv2.addWeighted(neural,.85,baseline,.15,0)
        method=f"FSRCNN x{factor} blended with source"
    else:
        final=cv2.resize(img,dims,interpolation=cv2.INTER_AREA)
        method="native scan at 4096"
    # Mild luminance-only clarity: no synthetic letters or translated content.
    lab=cv2.cvtColor(final,cv2.COLOR_BGR2LAB)
    lum=lab[:,:,0]
    smooth=cv2.GaussianBlur(lum,(0,0),.85)
    lab[:,:,0]=cv2.addWeighted(lum,1.12,smooth,-.12,0)
    final=cv2.cvtColor(lab,cv2.COLOR_LAB2BGR)
    # Preserve the entire original panel, including centre-fold edges; square by extending
    # edge pixels, never by stretching or cropping text.
    fh,fw=final.shape[:2]
    top=(4096-fh)//2
    left=(4096-fw)//2
    final=cv2.copyMakeBorder(final,top,4096-fh-top,left,4096-fw-left,cv2.BORDER_REPLICATE)
    rel=f"booklet-hd/{i:02}.webp"
    assert cv2.imwrite(str(root/rel),final,[cv2.IMWRITE_WEBP_QUALITY,94])
    assert final.shape[:2]==(4096,4096)
    assert cv2.imwrite(str(preview/f"{i:02}.webp"),cv2.resize(final,(1536,1536),interpolation=cv2.INTER_AREA),[cv2.IMWRITE_WEBP_QUALITY,92])
    paths.append(rel)
    metadata.append({"page":i,"source":source,"panel":panel,"native":[w,h],"output":[4096,4096],"method":method})
    print("HD PAGE",i,source,w,h,"=>",dims,method,flush=True)
album["bookletHD"]=paths
album["sources"]["bookletHDMethod"]="Original individual scans, FSRCNN neural super-resolution when below 4096px; conservative sharpening; no transcription or invented pages."
(out/"metadata.json").write_text(json.dumps(metadata,indent=2)+"\n")
manifest.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n")
