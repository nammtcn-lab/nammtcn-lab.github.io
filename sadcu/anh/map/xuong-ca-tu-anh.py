# Dựng ô lặp xương cá từ ảnh: mỗi ván trong ô lấy trọn từ một ván nằm gọn trong ảnh (không có vết cắt giữa ván)
import sys, math, numpy as np
from PIL import Image
s2=math.sqrt(2)
def build(f, Px, Py, ox, oy, n, out, maxd=1024, m=1):
    im=np.asarray(Image.open(f).convert('RGB'),float); H,Wd,_=im.shape
    L=Px/s2; W=Py/s2
    tw, th = m*Px, n*Py; k=min(1, maxd/max(tw,th)); iw, ih = round(tw*k), round(th*k)
    jj, ii = np.mgrid[0:ih, 0:iw]
    X=(ii+.5)/k; Y=th-(jj+.5)/k
    Q0=(X+Y)/s2; Q1=(Y-X)/s2
    a0=np.floor((Q0+Q1)/(2*W)).astype(int); b0=np.floor((Q0-Q1)/(2*L)).astype(int)
    A=np.zeros(X.shape,int); B=np.zeros(X.shape,int); T=-np.ones(X.shape,int); U=np.zeros(X.shape); V=np.zeros(X.shape)
    K=int(math.ceil(L/W))+3
    for da in range(-K,K+1):
        for db in range(-3,4):
            a=a0+da; b=b0+db; px=a*W+b*L; py=a*W-b*L
            mm=(T<0)&(Q0>=px)&(Q0<px+L)&(Q1>=py)&(Q1<py+W)
            A=np.where(mm,a,A); B=np.where(mm,b,B); U=np.where(mm,Q0-px,U); V=np.where(mm,Q1-py,V); T=np.where(mm,0,T)
            mm=(T<0)&(Q0>=px+L)&(Q0<px+L+W)&(Q1>=py+W-L)&(Q1<py+W)
            A=np.where(mm,a,A); B=np.where(mm,b,B); U=np.where(mm,Q0-px-L,U); V=np.where(mm,Q1-(py+W-L),V); T=np.where(mm,1,T)
    assert (T>=0).all()
    def corners(a,b,t):
        px=a*W+b*L; py=a*W-b*L
        Q=[(px,py),(px+L,py),(px+L,py+W),(px,py+W)] if t==0 else [(px+L,py+W-L),(px+L+W,py+W-L),(px+L+W,py+W),(px+L,py+W)]
        return [(ox+(q0-q1)/s2, oy-(q0+q1)/s2) for q0,q1 in Q]  # X=(Q0-Q1)/√2, Y=(Q0+Q1)/√2 → ảnh
    rep={}; rng=np.random.default_rng(4)
    for cls in set(zip((A%n).ravel().tolist(), (B%m).ravel().tolist(), T.ravel().tolist())):
        a_m,b_m,t=cls; cands=[]
        for kk in range(-40,41):
            a=a_m+kk*n
            for b in range(b_m-40*m,40*m,m):
                c=corners(a,b,t)
                if all(3<=x<=Wd-4 and 3<=y<=H-4 for x,y in c): cands.append((a,b))
        if not cands: # không ván nào nằm gọn: lấy ván thò ra ít nhất (mép kéo dài)
            best=None
            for kk in range(-40,41):
                a=a_m+kk*n
                for b in range(b_m-40*m,40*m,m):
                    c=corners(a,b,t); mg=min(min(x,Wd-1-x,y,H-1-y) for x,y in c)
                    if best is None or mg>best[0]: best=(mg,a,b)
            print('  ván thò', cls, round(best[0],1)); cands=[best[1:]]
        rep[cls]=cands[rng.integers(len(cands))]
    ra=np.zeros(X.shape,int); rb=np.zeros(X.shape,int)
    for (a_m,b_m,t),(a,b) in rep.items():
        mk=((A%n)==a_m)&((B%m)==b_m)&(T==t); ra[mk]=a; rb[mk]=b
    px=ra*W+rb*L; py=ra*W-rb*L
    q0=np.where(T==0, px+U, px+L+U); q1=np.where(T==0, py+V, py+W-L+V)
    sx=ox+(q0-q1)/s2-.5; sy=oy-(q0+q1)/s2-.5
    x0=np.clip(np.floor(sx).astype(int),0,Wd-2); y0=np.clip(np.floor(sy).astype(int),0,H-2); fx=(sx-x0)[...,None]; fy=(sy-y0)[...,None]
    c=im[y0,x0]*(1-fx)*(1-fy)+im[y0,x0+1]*fx*(1-fy)+im[y0+1,x0]*(1-fx)*fy+im[y0+1,x0+1]*fx*fy
    Image.fromarray(np.clip(c,0,255).astype(np.uint8)).save(out, quality=84, optimize=True, progressive=True)
    print(out, iw, ih, len(rep))
D=sys.argv[1]
build('/home/claude/w/a.jpg',476.5,119.2,298,80,int(sys.argv[2]),m=int(sys.argv[3]),out=D+'/xc-600x150-soi.jpg')
build('/home/claude/w/b.jpg',300,104,12.5,81,int(sys.argv[4]),m=int(sys.argv[5]),out=D+'/xc-doi-600x104-soi-trang.jpg')
