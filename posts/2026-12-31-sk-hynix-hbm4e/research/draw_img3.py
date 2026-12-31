# 같은 칩 24장: 12단 2개 vs 8단 3개 (층수가 정확한 도식). 사용: python draw_img3.py 출력.png
import sys
from PIL import Image, ImageDraw
S=2; W,H=1600*S,900*S
im=Image.new("RGB",(W,H),"#f4f6f8"); d=ImageDraw.Draw(im)
d.rectangle([W//2-2*S,110*S,W//2+2*S,790*S],fill="#cfd8df")
def poly(p,c): d.polygon([(x*S,y*S) for x,y in p],fill=c)
def tower(cx,base,n,top,left,right,a=105,b=52,t=20,gap=40):
    def slab(y,cs):
        poly([(cx-a,y),(cx,y+b),(cx,y+b+t),(cx-a,y+t)],cs[1])
        poly([(cx,y+b),(cx+a,y),(cx+a,y+t),(cx,y+b+t)],cs[2])
        poly([(cx,y-b),(cx+a,y),(cx,y+b),(cx-a,y)],cs[0])
    slab(base,("#d9a066","#a8703a","#8d5a2b"))
    for i in range(1,n+1): slab(base-i*gap,(top,left,right))
for cx in (260,540): tower(cx,720,12,"#8fb8de","#4a7fb5","#35618f")
for cx in (935,1190,1445): tower(cx,720,8,"#7fd1c0","#2f9e8a","#227767")
im.resize((1600,900),Image.LANCZOS).save(sys.argv[1])
