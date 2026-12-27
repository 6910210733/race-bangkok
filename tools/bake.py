import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))   # reads data/, writes ../map.js
"""Bakes real OSM coordinates into map.js. x=east, y=north, metres, origin 13.728N 100.532E."""
import sys, json, math, base64, numpy as np, cv2
from scipy.ndimage import gaussian_filter1d as gf
from scipy.spatial import cKDTree
import scipy.sparse as sp
from scipy.sparse.linalg import spsolve
rng=np.random.default_rng(7)
LANE=3.5
TARGET={-1:0.6,0:1.6,1:8.0,2:13.5,3:15.5,4:17.0}

# ---------- polylines: pts, lanes, layer per vertex
def parse_route(line):
    P,A=[],[];cur=None
    for t in line.split():
        if t[0]=='#': n,l=t[1:].split('|')[-2:];cur=(int(n),int(l));continue
        P.append([int(v)/10 for v in t.split(',')]);A.append(cur)
    return np.array(P),np.array(A)
def dens(P,A,ds,closed,sig):
    if closed: P=np.vstack([P,P[:1]]);A=np.vstack([A,A[:1]])
    s=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]
    n=max(3,int(round(s[-1]/1.0)));t=np.linspace(0,s[-1],n+1)
    X=np.c_[np.interp(t,s,P[:,0]),np.interp(t,s,P[:,1])]
    k=np.clip(np.searchsorted(s,t,side='left'),0,len(P)-1);a=A[k]
    if closed:
        X=gf(X[:-1],sig,axis=0,mode='wrap');a=a[:-1]
        m=int(round(n/ds));idx=np.round(np.arange(m)*n/m).astype(int)%n
    else:
        e0,e1=X[0].copy(),X[-1].copy();sg=min(sig,n/8)
        Y=gf(np.vstack([2*e0-X[1:41][::-1],X,2*e1-X[-41:-1][::-1]]) if n>45 else X,sg,axis=0,mode='nearest')
        X=Y[40:-40] if n>45 else Y
        X[0],X[-1]=e0,e1
        m=max(2,int(round(n/ds)));idx=np.round(np.linspace(0,n,m+1)).astype(int)
    return X[idx],a[idx]
lines=[]
for l in open('data/route.txt'):
    P,A=parse_route(l);X,a=dens(P,A,4,True,8);lines.append(dict(X=X,a=a,closed=True,main=True,ds=4))
for l in open('data/north.txt'):                       # Phaya Thai - Bang Sue - Prachachuen - Muang Thong, out and back
    P,A=parse_route(l)
    X,a=dens(P,A,4,False,8);a=a.copy()
    for b in((434.2,12163.5),(455,12211)):               # dead straight between the booths, easing back to the surveyed line within 100 m
        c=int(np.hypot(*(X-b).T).argmin())
        if np.hypot(*(X[c]-b))>9:continue
        T=X[c+5]-X[c-5];T/=np.hypot(*T);e=np.arange(len(X))-c;w=np.clip((110-np.abs(e)*4)/80,0,1);w=(w*w*(3-2*w))[:,None];X=X*(1-w)+(X[c]+T*(e*4)[:,None])*w
    lines.append(dict(X=X,a=a,closed=False,main=True,ds=4))
NM=4
RT=cKDTree(np.vstack([L['X'] for L in lines]))

R=[]
for w in (open('data/ramps.txt').read().strip()+'|'+open('data/ramps_n.txt').read().strip()).split('|'):
    h,p=w.split(':');n,l=map(int,h.split(','));P=[tuple(map(int,q.split(','))) for q in p.split()]
    q=RT.query(np.vstack([np.linspace(a,b,9) for a,b in zip(P[:-1],P[1:])]))[0]
    if q.max()<6 and q.mean()<3: continue   # already part of the loop
    R.append([P,[(n,l)]*len(P)])
# chain ramps head-to-tail where exactly one in and one out
from collections import Counter
while True:
    st=Counter(r[0][0] for r in R);en=Counter(r[0][-1] for r in R);done=True
    byst={r[0][0]:i for i,r in enumerate(R)}
    for i,r in enumerate(R):
        e=r[0][-1]
        if en[e]==1 and st.get(e,0)==1 and byst[e]!=i and RT.query(e)[0]>5:
            j=byst[e];R[i]=[r[0]+R[j][0][1:],r[1]+R[j][1][1:]];R.pop(j);done=False;break
    if done:break
ends=Counter();
for r in R: ends[r[0][0]]+=1;ends[r[0][-1]]+=1
for P,A in R:
    for side in (0,-1):       # cut-off network edges run on into the haze; ground ramps touch down
        e=P[side];q=P[1 if side==0 else -2]
        lone=ends[e]==1 and RT.query(e)[0]>5 and not(300<e[1]-12000<1100 and e[0]<360)
        if lone and A[side][0]>=2 and A[side][1]>=1:
            d=np.array(e)-np.array(q);d=d/np.hypot(*d)
            f=tuple(np.array(e)+d*700)
            if side==0:P.insert(0,f);A.insert(0,A[0])
            else:P.append(f);A.append(A[-1])
    tight=min(np.hypot(P[0][0]-q[0],P[0][1]-q[1]) for q in((233,12450),(1444,20897),(324,12349)))<3;ds_=2.5 if tight else 5   # hairpins need more points
    X,a=dens(np.array(P,float),np.array(A),ds_,False,2.5 if tight else 5)
    lines.append(dict(X=X,a=a,closed=False,main=False,ds=ds_))
print('chains',len(lines)-NM,'ramp km',sum(np.hypot(*np.diff(l['X'],axis=0).T).sum() for l in lines[NM:])/1000)

# ---------- widths, tangents
# Prachachuen toll plaza: 4.8 m per lane (3.5 m clear + 1.3 m island); 2 + 7 + 10 + 2 lanes fill the surveyed 135 m canopy.
# The canopy lies about 33 degrees off square, so the left and right edges reach full width at different places.
PLAZA=np.array([440.,12185]);PIT=4.8;BOOTH=[((434.2,12163.5),7,170),((455,12211),10,190),((420.8,12136.6),2,45),((470.7,12243.6),2,45)]
def flare(L,s):
    X=L['X'];tl=np.zeros(len(X));tr=tl.copy();W=tl.copy();m=0
    for (bx,by),nl,T in BOOTH:
        if L['main']!=(nl>2):continue
        d=np.hypot(*(X-[bx,by]).T);c=int(d.argmin())
        if d[c]>9:continue
        W[:]=nl*PIT+.6;m=nl
        for t,o in((tl,-1),(tr,1)):
            e=np.clip((15+T-np.abs(s-s[c]-o*W[0]/2*.65))/T,0,1);t[:]=e*e*(3-2*e)
    return tl,tr,W,m
for L in lines:
    X=L['X'];n=L['a'][:,0].astype(float)
    T=(np.roll(X,-1,0)-np.roll(X,1,0)) if L['closed'] else np.gradient(X,axis=0)
    L['T']=T/np.maximum(np.hypot(*T.T),1e-9)[:,None];L['N']=np.c_[-L['T'][:,1],L['T'][:,0]]   # N = left
    md='wrap' if L['closed'] else 'nearest'
    n=gf(n,6,mode=md);L['n']=n
    W=LANE*n+(3.0 if L['main'] else 2.4)
    ds=np.hypot(*np.diff(X,axis=0).T);L['s']=np.r_[0,np.cumsum(ds)]
    tl,tr,Wp,L['booths']=flare(L,L['s']);L['t']=np.maximum(tl,tr);L['tr']=tr;L['tl']=tl;ax=np.zeros(len(X))
    if L['main'] and X[-1,1]>12000 and X[0,1]<X[-1,1]:y_=X[:,1];ax=np.where((y_>12000),np.clip((y_-12275)/35,0,1)*np.clip((12392-y_)/12,0,1),0)      # northbound: 4th lane, exit only
    L['n']=np.where(ax>.9,4.,np.where((L['t']>.03)|(ax>.05),1.,n));L['l']=(W+(Wp-W)*tl)/2+ax*3.5;L['r']=(W+(Wp-W)*tr)/2;L['W']=Wp
off=np.cumsum([0]+[len(L['X']) for L in lines]);N=off[-1]
XA=np.vstack([L['X'] for L in lines]);TA=np.vstack([L['T'] for L in lines]);NA=np.vstack([L['N'] for L in lines])
LA=np.concatenate([L['a'][:,1] for L in lines]);LN=np.concatenate([np.full(len(L['X']),i) for i,L in enumerate(lines)])
lh=np.concatenate([L['l'] for L in lines]);rh=np.concatenate([L['r'] for L in lines])
tree=cKDTree(XA)
NEARP=np.flatnonzero(np.hypot(*(XA-PLAZA).T)<330);PP=NEARP[cKDTree(XA[NEARP]).query_pairs(52,output_type='ndarray')]   # the plaza is wider than the search radius used elsewhere
isP=np.zeros(N,bool);isP[NEARP]=True
# opposing carriageways: never overlap; move the lost width to the outer side
rh2=rh.copy()
for i,j in np.unique(np.sort(np.vstack([tree.query_pairs(26,output_type='ndarray'),PP]),1),axis=0):
    if LN[i]==LN[j] or TA[i]@TA[j]>-0.8: continue
    d=XA[j]-XA[i];lat=d@NA[i]
    if abs(d@TA[i])>4 or lat>-2: continue
    if abs(LA[i]-LA[j])>=1: continue
    for a in (i,j): rh2[a]=min(rh2[a],max(2.5,abs(lat)*(rh[a]/(rh[i]+rh[j]))-0.25))
for k,L in enumerate(lines):
    s=slice(off[k],off[k+1]);c=rh[s]-rh2[s];md='wrap' if L['closed'] else 'nearest'
    from scipy.ndimage import maximum_filter1d
    c=gf(maximum_filter1d(c,9,mode=md),4,mode=md);rh[s]-=c;lh[s]+=c
    if L['booths']:                                    # parallel walls between the booths, so the outer lanes keep their full width
        tr,tl=L['tr'],L['tl'];r0=rh[s][tr>.999].min();rh[s]=np.minimum(rh[s],rh[s]*(1-tr)+r0*tr);l0=L['W']-r0;L['r0']=(r0,);lh[s]=np.maximum(L['l']*(1-tl)+l0*tl,L['l']);print('booth edges',k,'right',r0.round(2),'left',l0.round(2))

# ---------- heights
rows,cols,vals,rhs=[],[],[],[];nr=0
def eq(ix,co,b,w):
    global nr
    for i,c in zip(ix,co): rows.append(nr);cols.append(i);vals.append(c*w)
    rhs.append(b*w);nr+=1
joint=[]
for k,L in enumerate(lines):
    n=len(L['X']);o=off[k];ds=L['ds']
    lam=(72/ds)**2
    for i in (range(n) if L['closed'] else range(1,n-1)):
        eq([o+(i-1)%n,o+i,o+(i+1)%n],[1,-2,1],0,lam*(1 if L['main'] else .5))
    for i in range(n):
        la=LA[o+i];w=1.0 if L['main'] else (.25 if la>=1 else .05)
        eq([o+i],[1],TARGET[la],w)
        if L['t'][i]>.5:eq([o+i],[1],.4,25)                     # one level slab under the canopies
        if L['main'] and 12200<L['X'][i,1]<12500 and abs(L['X'][i,0]-340)<170:eq([o+i],[1],.35,25)      # at grade past the rest area; the viaduct starts beyond it
        if not L['main'] and any(np.hypot(*(L['X'][i]-q))<9 for q in ((227,12451),(233,12450))):eq([o+i],[1],.12,80)   # rest area is at ground level
    if not L['closed']:
        for e in (0,n-1):
            d,j=tree.query(L['X'][e],k=40)
            j=[(q,p) for q,p in zip(d,j) if LN[p]!=k and q<5]
            if j: eq([o+e,j[0][1]],[1,-1],0,60);joint.append((o+e,j[0][1]))
            elif LA[o+e]<=1 and L['a'][e][0]<=2: eq([o+e],[1],0.15,1.5)
JP=np.array([XA[a] for a,b in joint]);JL=[(LN[a],LN[b]) for a,b in joint]
from collections import defaultdict
JD=defaultdict(list)
for q,(x,y) in enumerate(JL):JD[(min(x,y),max(x,y))].append(JP[q])
def joined(a,b,p,rad):return any(np.hypot(*(z-p))<rad for z in JD.get((min(a,b),max(a,b)),()))
# true crossings: the two centre lines actually intersect, away from any joint they share
near={};pairs=np.unique(np.sort(np.vstack([tree.query_pairs(20,output_type='ndarray'),PP]),1),axis=0)
nxt=lambda i:off[LN[i]]+(i-off[LN[i]]+1)%(off[LN[i]+1]-off[LN[i]]) if lines[LN[i]]['closed'] else min(i+1,off[LN[i]+1]-1)
cross={}
for i,j in pairs[np.hypot(*(XA[pairs[:,0]]-XA[pairs[:,1]]).T)<7]:
    if LN[i]==LN[j] or LA[i]==LA[j] and (min(LN[i],LN[j])>=NM or abs(TA[i]@TA[j])>.8):continue
    p,r=XA[i],XA[nxt(i)]-XA[i];q,u=XA[j],XA[nxt(j)]-XA[j];d=r[0]*u[1]-r[1]*u[0]
    if abs(d)<.1*np.hypot(*r)*np.hypot(*u)+1e-9:continue
    w=q-p;t=(w[0]*u[1]-w[1]*u[0])/d;v=(w[0]*r[1]-w[1]*r[0])/d
    if 0<=t<=1 and 0<=v<=1 and not joined(LN[i],LN[j],p,70):cross.setdefault((LN[i],LN[j]),[]).append(p)
seps={}
for i,j in pairs:
    if LN[i]==LN[j]:continue
    c=TA[i]@TA[j];d=XA[j]-XA[i];dist=np.hypot(*d)
    if dist>(lh[i]+rh[i]+lh[j]+rh[j])/2+1:continue
    if {LN[i],LN[j]} in ({3,109},{3,112}) and 20770<XA[i][1]<20935:                # the Muang Thong turnaround stays under the viaduct all the way round; it does not merge with it here
        seps[(i,j) if LN[i]==3 else (j,i)]=1;continue
    cr=cross.get((LN[i],LN[j]),[])+cross.get((LN[j],LN[i]),[])
    if any(np.hypot(*(q-XA[i]))<26 for q in cr) and abs(c)<.985:
        if LA[i]!=LA[j] or abs(c)<.8:
            u,v=(i,j) if (LA[i],LN[i])>(LA[j],LN[j]) else (j,i);seps[(u,v)]=1
    elif abs(c)>.85 and abs(d@TA[i])<3.2 and not any(np.hypot(*(q-XA[i]))<60 for q in cr) and (LA[i]==LA[j] or c>0 and (joined(LN[i],LN[j],XA[i],220) or min(LN[i],LN[j])<NM and dist<(lh[i]+rh[i]+lh[j]+rh[j])/2-.8)):eq([i,j],[1,-1],0,(90 if min(LN[i],LN[j])<NM else 8) if c>0 else 3)
print('true crossings',sum(map(len,cross.values())))
S=np.array(list(seps));print('eqs',nr,'sep pairs',len(S))
A0=sp.csr_matrix((vals,(rows,cols)),shape=(nr,N));b0=np.array(rhs);AtA=(A0.T@A0).tocsc();Atb=A0.T@b0
SW=float(sys.argv[1]) if len(sys.argv)>1 and sys.argv[1][0].isdigit() else 5.;act=np.zeros(len(S),bool);h=spsolve(AtA,Atb)
for it in range(14):
    act|=(h[S[:,0]]-h[S[:,1]]<6.4)
    k=np.flatnonzero(act);B=sp.csr_matrix((np.r_[np.ones(len(k)),-np.ones(len(k))]*SW,(np.r_[np.arange(len(k))]*1 if 0 else np.r_[np.arange(len(k)),np.arange(len(k))],np.r_[S[k,0],S[k,1]])),shape=(len(k),N))
    h2=spsolve((AtA+B.T@B).tocsc(),Atb+B.T@np.full(len(k),6.5*SW));ch=np.abs(h2-h).max();h=h2
    if ch<.02:break
h=np.maximum(h,.12)
print('min clearance at crossings',(h[S[:,0]]-h[S[:,1]]).min().round(2),'p2',np.percentile(h[S[:,0]]-h[S[:,1]],2).round(2))
for k in range(NM):
    q=h[off[k]:off[k+1]];g=np.abs(np.diff(q))/4*100;print('route',k,'h',q.min().round(1),q.max().round(1),'max grade %',g.max().round(2))
gr=[np.abs(np.diff(h[off[k]:off[k+1]])/5).max()*100 for k in range(NM,len(lines))];print('ramp grade p50/p90/max',np.percentile(gr,[50,90,100]).round(1))

# ---------- side by side decks at different levels, or running opposite ways, may not overlap: slide them apart (width kept)
from scipy.ndimage import maximum_filter1d
TT=np.concatenate([L['t'] for L in lines]);sh=np.zeros(N);pr=tree.query_pairs(24,output_type='ndarray');pr=pr[LN[pr[:,0]]!=LN[pr[:,1]]]
I,J=pr.T;D_=XA[J]-XA[I];c_=(TA[I]*TA[J]).sum(1);dh_=np.abs(h[I]-h[J]);la_=(D_*NA[I]).sum(1);lb_=(-D_*NA[J]).sum(1)
ok_=(np.abs((D_*TA[I]).sum(1))<2.7)&(np.abs(c_)>.8)&(dh_<4.6)&~((c_>0)&(dh_<.35));I,J,la_,lb_=I[ok_],J[ok_],la_[ok_],lb_[ok_]
for it in range(12):
    l2,r2=lh+sh,rh-sh;up=np.zeros(N);dn=np.zeros(N);worst=0           # up: wants to move left, dn: right
    ov=np.where(la_>0,l2[I],r2[I])+np.where(lb_>0,l2[J],r2[J])-np.abs(la_)+.9
    for q in np.flatnonzero(ov>.02):
        i,j=I[q],J[q];wi,wj=(1.,1.) if (LN[i]<NM)==(LN[j]<NM) else (0.,2.) if LN[i]<NM else (2.,0.)
        if TT[i]>.02:wi,wj=0.,2.
        if TT[j]>.02:wi,wj=2. if TT[i]<=.02 else 0.,0.
        for a_,w_,lt in((i,wi,la_[q]),(j,wj,lb_[q])):
            m=ov[q]*w_/2
            if lt>0:dn[a_]=max(dn[a_],m)
            else:up[a_]=max(up[a_],m)
    for k,L in enumerate(lines):
        q=slice(off[k],off[k+1]);md='wrap' if L['closed'] else 'nearest';u=up[q]-dn[q]
        if np.abs(u).max()<.01:continue
        p_=gf(maximum_filter1d(np.maximum(u,0),9,mode=md),3,mode=md)-gf(maximum_filter1d(np.maximum(-u,0),9,mode=md),3,mode=md);sh[q]=np.clip(sh[q]+p_,-7,7)
print('slid apart: decks',len({LN[i] for i in np.flatnonzero(np.abs(sh)>.05)}),'most',np.abs(sh).max().round(1),'mains',np.abs(sh[:off[NM]]).max().round(1),'still overlapping',int((ov>.9).sum()))
for a_,b_ in joint:                                    # ramps joined end to end must meet edge to edge
    ka,kb=LN[a_],LN[b_]
    if min(ka,kb)<NM or b_ not in(off[kb],off[kb+1]-1) or TA[a_]@TA[b_]<.7:continue
    m_=(sh[a_]+sh[b_])/2
    for k,e_ in((ka,a_),(kb,b_)):
        q=np.arange(off[k],off[k+1]);w=np.clip(1-np.abs(q-e_)*lines[k]['ds']/45,0,1);w=w*w*(3-2*w);sh[q]+=(m_-sh[e_])*w
lh=lh+sh;rh=rh-sh

# ---------- edge barriers off where another deck at the same level continues
def inside(p,hh,own,own_i,margin=.1):
    for j in tree.query_ball_point(p,32 if isP[own_i] else 16):
        if LN[j]==own or abs(h[j]-hh)>2.2 or TA[j]@TA[own_i]<-.5 and not LN[j]<NM<=own:continue
        d=p-XA[j]
        if abs(d@TA[j])>3.2:continue
        la=d@NA[j]
        if -rh[j]+margin<la<lh[j]-margin:return True
    return False
flag=np.zeros(N,int)
for i in range(N):
    if inside(XA[i]+NA[i]*(lh[i]+.23),h[i],LN[i],i):flag[i]|=1
    if inside(XA[i]-NA[i]*(rh[i]+.23),h[i],LN[i],i):flag[i]|=2
for k,L in enumerate(lines):   # drop slivers of wall shorter than 4 stations
    s=slice(off[k],off[k+1])
    for bit in (1,2):
        f=(flag[s]&bit>0).astype(np.uint8);f=cv2.morphologyEx(np.r_[f[-5:],f,f[:5]] if L['closed'] else np.pad(f,5,mode='edge'),cv2.MORPH_CLOSE,np.ones((5,1),np.uint8)).ravel()[5:-5]
        flag[s]=(flag[s]&~bit)|(f*bit)

# at-grade edges with no wall by the rest area: 4 = left bare, 8 = right bare
P_=lambda x0,x1,y0,y1:(XA[:,0]>x0)&(XA[:,0]<x1)&(XA[:,1]>y0)&(XA[:,1]<y1)
for k in range(len(lines)):
    e0,e1=XA[off[k]],XA[off[k+1]-1];q=slice(off[k],off[k+1])
    if k==2:flag[q]|=4*(P_(220,330,12380,12506)[q]&(h[q]<1.1));flag[q]|=32*(P_(295,392,12225,12380)[q])      # 32: steel guard rail on the left instead of a wall
    if np.hypot(*(e0-[324,12349]))<6 and np.hypot(*(e1-[227,12451]))<6:flag[q]|=8|4*(XA[q][:,0]<272)
    if np.hypot(*(e0-[233,12450]))<6 and np.hypot(*(e1-[234,12545]))<6:flag[q]|=12*(h[q]<1.1)
# ---------- lamps: median posts where the carriageways run together, else on the left edge
lamps=[];lampd=np.full(N,99.);stat=Counter()
def clear(p,h0,skip=(),rad=.16,lo=-.6,hi=10.4):      # is a post at p, standing from h0+lo to h0+hi, outside every deck and wall?
    for j in tree.query_ball_point(p,34 if np.hypot(*(p-PLAZA))<330 else 18):
        if LN[j] in skip or h[j]-2.1>h0+hi or h[j]+1.4<h0+lo:continue
        d=p-XA[j]
        if abs(d@TA[j])<3.9 and -rh[j]-.44-rad<d@NA[j]<lh[j]+.44+rad:return False
    return True
def heads(p,i,h0,es):return all(clear(p+NA[i]*e*q,h0,(),.3,9.7,10.6) for e in es for q in(1.2,2.6))
canopy=lambda p:abs((p-PLAZA)@np.array([.905,-.425]))<17 and abs((p-PLAZA)@np.array([.425,.905]))<85
def side(i,s):                                         # on a corbel outside the wall: s=1 left, -1 right
    if flag[i]&(5 if s>0 else 10):return None
    p=XA[i]+NA[i]*s*((lh if s>0 else rh)[i]+.70)
    return p if not canopy(p) and clear(p,h[i]) and clear(p,h[i],(LN[i],),.6,-.6,1.) and heads(p,i,h[i],(-s,)) else None
def put(i,step=4):
    lo,hi_=off[LN[i]],off[LN[i]+1]
    for s_ in(1,-1):
        for q in sorted(range(-step,step+1),key=abs):
            if lo<=i+q<hi_:
                p=side(i+q,s_)
                if p is not None:lamps.append([*p,h[i+q],math.atan2(*TA[i+q][::-1]),1 if s_>0 else 4,0,0]);stat['left' if s_>0 else 'right']+=1;stat['moved']+=q!=0 or s_<0;return
    stat['dropped']+=1
for ka,kb in((0,1),(2,3)):
    T1=cKDTree(lines[kb]['X'])
    for i in range(off[ka],off[ka+1],10):
        d,j=T1.query(XA[i]);j+=off[kb];lat=(XA[j]-XA[i])@NA[i];g=-lat-rh[i]-rh[j]
        if lat<0 and d<rh[i]+rh[j]+4 and abs(h[i]-h[j])<2:
            hh=max(h[i],h[j]);a_=math.atan2(*TA[i][::-1])
            if g<1.4:                                  # the two walls stand back to back: a pedestal takes both and the post stands on it
                p=XA[i]-NA[i]*(rh[i]+g/2)
                w_=max(.3,g-.08);snug=all(((p-XA[m])@NA[m])+w_/2<-rh[m]+.05 for m in tree.query_ball_point(p,20) if LN[m] in(ka,kb) and abs((p-XA[m])@TA[m])<4.3)
                if snug and not canopy(p) and clear(p,hh,(ka,kb)) and clear(p,hh,(ka,kb),.5,-1.9,1.3) and heads(p,i,hh,(1,-1)):lamps.append([*p,hh,a_,2,w_,hh-min(h[i],h[j])]);stat['median']+=1;continue
            else:
                p=XA[i]-NA[i]*(rh[i]+.70)
                if not flag[i]&2 and not canopy(p) and clear(p,h[i]) and heads(p,i,h[i],(1,-1)):lamps.append([*p,h[i],a_,3,0,0]);stat['twin']+=1;continue
        put(i)
LT=cKDTree(np.array(lamps)[:,:2])
for i in range(off[1],N):
    if (i-off[LN[i]])%(10 if LN[i]<NM else 8)==4 and LT.query(XA[i])[0]>30+(lh[i]+rh[i]>20)*14 and h[i]>1:put(i,3)
LP=np.array(lamps)
keep=~np.any([np.hypot(*(LP[:,:2]-q).T)<5 for q in((-1072,2481),(2476.5,-1214.7),(-908.4,3385.7))],0)   # three posts audit.py still found on a ramp                              # two posts that ended up within 12 m on one level: keep one
for a_,b_ in cKDTree(LP[:,:2]).query_pairs(12):
    if abs(LP[a_,2]-LP[b_,2])<4 and keep[a_]:keep[b_]=False
stat['doubles removed']=int((~keep).sum());LP=LP[keep];LT=cKDTree(LP[:,:2]);print('lamps',dict(stat))
for i in range(N):
    for j in LT.query_ball_point(XA[i],40):
        if abs(LP[j,2]-h[i])<5: lampd[i]=min(lampd[i],abs((LP[j,:2]-XA[i])@TA[i]))

for k in(2,3):                                          # the canopy lights its own slab
    for i in range(off[k],off[k+1]):
        if abs((XA[i]-[446,12190])@np.array([.905,-.425]))<16:lampd[i]=min(lampd[i],3)

# ---------- piers
piers=[]
for k,L in enumerate(lines):
    st=9 if k<NM else 7
    for i in range(off[k]+st//2,off[k+1],st):
        if h[i]<3.5:continue
        if any(h[j]<h[i]-2 and abs((XA[i]-XA[j])@NA[j])<max(lh[j],rh[j])+1.6 and abs((XA[i]-XA[j])@TA[j])<4 for j in tree.query_ball_point(XA[i],14)):continue
        if k>=NM and any(LN[j]!=k and abs(h[j]-h[i])<1.5 and LN[j]<k for j in tree.query_ball_point(XA[i],5)):continue
        c=(lh[i]-rh[i])/2;p=XA[i]+NA[i]*c
        piers.append([*p,h[i],math.atan2(*TA[i][::-1]),(lh[i]+rh[i])])

# ---------- city raster
C=json.load(open('data/city.json'));CN=json.load(open('data/city_n.json'));
for k in('canal','parks','water','srt'):C[k]=C[k]+CN[k]
for k in 'ps':C[k]=C[k]+'|'+CN[k]
pl=lambda s:np.array([list(map(int,q.split(','))) for q in s.split()],float)
x0,y0,res=-4600,-6400,3;Wd,Hd=int(9800/res),int(29600/res)
px=lambda P:np.round((np.asarray(P)-[x0,y0])/res*16).astype(np.int32).reshape(-1,1,2)
def line(img,P,w,c,v=255):cv2.polylines(img,[px(P)],c,v,max(1,int(round(w/res))),shift=4)
block=np.zeros((Hd,Wd),np.uint8);green=block.copy();water=block.copy()
for s in C['river']:line(water,pl(s),240,False)
for s in C['canal']:line(water,pl(s),16,False)
for s in C['water']:cv2.fillPoly(water,[px(pl(s))],255,shift=4)
for s in C['parks']:cv2.fillPoly(green,[px(pl(s))],255,shift=4)
roads=[(pl(s),w) for k,w in (('p',24),('s',14)) for s in C[k].split('|')]
for P,w in roads:line(block,P,w+8,False)
for s in C['srt']:line(block,pl(s),26,False)
for s in C['bts']+C['arl']+[r[1] for r in CN['rail']]:line(block,pl(s),16,False)
decks=block*0
for k,L in enumerate(lines):
    w_=lh[off[k]:off[k+1]]+rh[off[k]:off[k+1]];line(decks,L['X'],float(w_[L['t']<.03].max() if (L['t']<.03).any() else 6)+14,L['closed'])
    if L['booths']:
        for i in range(len(w_)-1):
            if L['t'][i]>.02:line(decks,L['X'][i:i+2],float(w_[i])+14,False)
B=[list(map(int,t.split(','))) for t in (open('data/bld.txt').read()+' '+open('data/bld_n.txt').read()).split()]
B=[b for b in B if (b[0],b[1]) not in {(-1817,-1182)}]      # Sathorn Unique gets its own model
def corners(x,y,w,l,a,g=0):
    c,s=math.cos(a),math.sin(a);return [(x+u*c-v*s,y+u*s+v*c) for u,v in ((-w/2-g,-l/2-g),(w/2+g,-l/2-g),(w/2+g,l/2+g),(-w/2-g,l/2+g))]
bmask=block*0;BO=[];shr=0;tight=block*0
for k,L in enumerate(lines):
    for i in range(off[k],off[k+1]-1):cv2.fillPoly(tight,[px([XA[i]+NA[i]*lh[i],XA[i+1]+NA[i+1]*lh[i+1],XA[i+1]-NA[i+1]*rh[i+1],XA[i]-NA[i]*rh[i]])],255,shift=4)
at=lambda im,x,y:im[min(Hd-1,max(0,int((y-y0)/res))),min(Wd-1,max(0,int((x-x0)/res)))]
for x,y,w,l,a,H in B:
    if at(decks,x,y): continue
    while w>8 and l>8:           # OSM outline boxes that graze a deck shrink until they clear it
        t=np.zeros_like(tight);cv2.fillPoly(t,[px(corners(x,y,w,l,math.radians(a),1))],255,shift=4)
        if not (t&tight).any():break
        w*=.85;l*=.85;shr+=1
    else: continue
    cv2.fillPoly(bmask,[px(corners(x,y,w,l,math.radians(a),6))],255,shift=4);BO.append([x,y,w,l,a,H])
# x, y, w, l, angle: sites that carry hand-made models (footprints from OpenStreetMap)
marks=[(900,2900,90,60,0),(-380,-520,60,60,0),(680,4080,130,130,0),(1063,8392,560,215,68),(3933,10773,198,40,2),(-1619,-713,128,87,71),(-1286,-576,79,40,100),(-1817,-1182,66,40,160),(685,1989,63,45,172),(761,2051,210,334,171),
 (2722,10069,76,62,152),(2790,10190,76,62,152),(3518,10934,250,150,152),(3126,9784,334,133,40),(1578,20455,460,238,69),(1773,20304,134,123,69),(1822,20489,247,173,70),(1917,20708,229,192,69),(1652,20794,222,118,160),(1775,21028,95,80,80),(2055,20022,124,47,159),(2114,20195,124,47,159),(-411,19438,178,163,2),(1701,7860,73,126,3),(604,-3358,235,133,48),(174,12506,330,112,135)]
for x,y,w,l,a in marks:cv2.fillPoly(bmask,[px(corners(x,y,w,l,math.radians(a),8))],255,shift=4)
BO=[b for b in BO if not any(math.hypot(b[0]-m[0],b[1]-m[1])<min(m[2],m[3])*.62+8 for m in marks)]
free=((block|green|water|decks|bmask)==0)
route=np.ones((Hd,Wd),np.uint8);
for k in range(NM):line(route,lines[k]['X'],3,k<2,0)
dist=cv2.distanceTransform(route,cv2.DIST_L2,5)*res
# low-rise blocks: districts share one street grid angle
seg=[];
for P,w in roads:
    for a,b in zip(P[:-1],P[1:]):seg.append([*(a+b)/2,math.atan2(*(b-a)[::-1])])
for L in lines[:NM]:
    for i in range(0,len(L['X']),60):seg.append([*L['X'][i],math.atan2(*L['T'][i][::-1])])
seg=np.array(seg);ST=cKDTree(seg[:,:2])
low=[];sd=rng.uniform([x0+300,y0+300],[x0+9500,y0+29300],(2100,2));DT=cKDTree(sd);ang=[seg[ST.query(p)[1],2]%(math.pi/2) for p in sd]
def ok(x,y,w,l,a):
    if not(x0+50<x<x0+9700 and y0+50<y<y0+29400):return False
    return at(free,x,y) and all(at(free,*q) for q in corners(x,y,w,l,a))
for d,(sx,sy) in enumerate(sd):
    a=ang[d];c,s=math.cos(a),math.sin(a);kind=rng.choice(4,p=[.60,.28,.05,.07]);row=0;v=-260
    while v<260:
        dep=[12,11,16,28][kind];u=-260+rng.uniform(0,9)
        while u<260:
            k=kind if rng.random()<.82 else rng.choice(3,p=[.55,.3,.15])
            w=[rng.integers(5,14)*4.2,rng.uniform(8,13),rng.uniform(22,48),rng.uniform(30,60)][k]
            x,y=sx+(u+w/2)*c-v*s,sy+(u+w/2)*s+v*c
            D=at(dist,x,y);far=D>420
            if D<(1500 if y<5500 else 2700 if x>1700 and 7000<y<13500 else 1150) and not(far and rng.random()<min(.8,(D-420)/700)) and DT.query((x,y))[1]==d and ok(x,y,w,dep,a):
                H=[rng.integers(3,6)*3.4,rng.integers(1,4)*3.1,rng.integers(6,14)*3.1,rng.uniform(6,10)][k]
                low.append([x,y,w,dep-.5,math.degrees(a),H,k*8+rng.integers(0,8)])
            u+=w+[3,2.5,8,10][k]+(9 if rng.random()<.15 else 0)
        row+=1;v+=dep+(1.5 if row%2 else 10)
low=np.array(low);
trees=[]
G=(green>0)&(decks==0)&(water==0)
ys,xs=np.nonzero(G);k=rng.choice(len(xs),min(9000,len(xs)),False);trees+=[[xs[i]*res+x0+rng.uniform(0,3),ys[i]*res+y0+rng.uniform(0,3),rng.uniform(7,14)] for i in k]
lowm=bmask.copy()
for r in low:cv2.fillPoly(lowm,[px(corners(r[0],r[1],r[2],r[3],math.radians(r[4]),1))],255,shift=4)
F=(((block|water|decks|lowm)==0)&(green==0)&(dist<210));ys,xs=np.nonzero(F);k=rng.choice(len(xs),min(27000,len(xs)),False)
trees+=[[xs[i]*res+x0,ys[i]*res+y0,rng.uniform(4,9)] for i in k]
bill=[]
for i in rng.permutation(off[NM]):
    if len(bill)>=78:break
    o=XA[i]+NA[i]*(lh[i]+rng.uniform(13,24))
    if at(block|water|decks|bmask,*o) or any(math.hypot(o[0]-b[0],o[1]-b[1])<230 for b in bill):continue
    bill.append([*o,h[i],math.atan2(*TA[i][::-1]),len(bill)])
# BTS / ARL decks clear the expressway
rail=[]
for s,base,clr in [(s,13,9.5) for s in C['bts']]+[(s,15,10.5) for s in C['arl']]+[(r[1],r[0],9.5) for r in CN['rail']]:
    X,_=dens(pl(s),np.zeros((len(pl(s)),2),int),8,False,12);z=np.full(len(X),float(base))
    for i,p in enumerate(X):
        for j in tree.query_ball_point(p,14):z[i]=max(z[i],h[j]+clr)
    from scipy.ndimage import maximum_filter1d
    z=np.maximum(gf(maximum_filter1d(z,13),7,mode='nearest'),base);rail.append(np.c_[X,z])

def b64(a,sc):return base64.b64encode(np.round(np.asarray(a,float)*sc).clip(-32768,32767).astype('<i2').tobytes()).decode()
O=np.array([0,8000.])
P3=lambda a,sc:(lambda p,q:np.c_[q,np.asarray(a,float)[:,2:]*sc,np.round((p-O)*100-q*50)])(np.asarray(a,float)[:,:2],np.round((np.asarray(a,float)[:,:2]-O)*2))   # half-metres plus a cm remainder
P2=lambda a:np.c_[(np.asarray(a,float)[:,:2]-O)*2,np.asarray(a,float)[:,2:]]
# ---------- closed driving circuits over the network: loop only, and the long run to Muang Thong and back
import heapq
adj=defaultdict(list)
for k,L in enumerate(lines):
    for i in range(off[k],off[k+1]-1):adj[i].append((i+1,L['ds']*(1. if k<NM else 1.4)))      # stay on the main line where a ramp runs beside it
    if L['closed']:adj[off[k+1]-1].append((off[k],4.))
for a_,b_ in joint:
    if a_==off[LN[a_]]:adj[b_].append((a_,8.))         # leaves the parent road
    else:adj[a_].append((b_,8.))
def leg(src,dst):
    D={src:0};pv={};H=[(0,src)]
    while H:
        d,u=heapq.heappop(H)
        if u==dst:break
        if d>D[u]:continue
        for v,w in adj[u]:
            if d+w<D.get(v,1e18):D[v]=d+w;pv[v]=u;heapq.heappush(H,(d+w,v))
    p=[dst]
    while p[-1]!=src:p.append(pv[p[-1]])
    return p[::-1]
def on(k,x,y):q=np.hypot(*(lines[k]['X']-[x,y]).T);return off[k]+int(q.argmin())
AXU=np.array([.425,.905]);AXU/=np.hypot(*AXU);AXN=np.array([AXU[1],-AXU[0]]);AXO=np.array([417.7,12130.])
booth=[];line_o=np.zeros(N)                            # line_o: where a car drives, metres left of each centre line
def skew(k,lat):                                       # the point of deck k, lat metres left of centre, that lies under the canopy axis
    s_=slice(off[k],off[k+1]);P=XA[s_]+NA[s_]*lat;q=(P-AXO)@AXN;w=(P-AXO)@AXU;c=[i for i in range(len(q)-1) if q[i]*q[i+1]<=0 and -25<w[i]<160]
    i=c[0];f=q[i]/(q[i]-q[i+1]);i+=off[k];return P[i-off[k]]*(1-f)+P[i-off[k]+1]*f,h[i],math.atan2(*TA[i][::-1])
for k,L in enumerate(lines):
    s_=slice(off[k],off[k+1]);base=np.where(L['n']>1.6,-rh[s_]+6.25,-rh[s_]+2.75)
    if L['booths']:
        c=int(L['t'].argmax());r=L['r0'][0];nl=L['booths'];base=np.where(L['t']>0,-.5 if L['main'] else -.25,base)
        cen=[-r+.3+PIT/2+PIT*q for q in range(nl)];go=min(cen,key=lambda v:abs(v+.5));base=base*(1-L['t'])+go*L['t']
        for q in range(nl+1):p,z,a_=skew(k,-r+.3+PIT*q);_=booth.append([*p,z,a_,0 if 0<q<nl else 1 if q==0 else 2]) if not(q==0 and k>=NM) else None     # islands: inner, right edge, left edge
        for v in cen:p,z,a_=skew(k,v);booth.append([*p,z,a_,3])                                                      # lane centres
    line_o[s_]=base
tours=[]
for W_ in ([on(0,-1580,100),on(0,-740,3570),on(2,400,6430),on(2,1190,19130),on(3,1190,18900),on(3,300,6080),on(0,1300,3870),on(0,2100,1000),on(0,1500,-2500),on(0,-1470,-2600),on(0,-1580,100)],
           [on(1,-1570,0),on(1,-1470,-2500),on(1,1500,-2470),on(1,2130,500),on(1,1200,3950),on(2,400,6430),on(2,1190,19130),on(3,1190,18900),on(3,300,6080),on(1,-740,3480),on(1,-1570,0)]):
    ids=[]
    for a_,b_ in zip(W_,W_[1:]):ids+=leg(a_,b_)[:-1]
    ids=np.array(ids);X=np.c_[XA[ids]+NA[ids]*gf(line_o[ids],1.5,mode='wrap')[:,None],h[ids]];d=np.hypot(*(np.roll(X[:,:2],-1,0)-X[:,:2]).T);s_=np.r_[0,np.cumsum(d)]
    m=int(s_[-1]/4);t=np.arange(m)*s_[-1]/m;ex=np.vstack([X,X[:1]]);Y=np.stack([np.interp(t,s_,ex[:,c]) for c in range(3)],1);src=ids[np.minimum(np.searchsorted(s_,t,side='right')-1,len(ids)-1)];rm=gf((LN[src]>=NM).astype(float),2,mode='wrap')[:,None];Y=gf(Y,3.5,axis=0,mode='wrap')*(1-rm)+gf(Y,1.3,axis=0,mode='wrap')*rm   # tight ramps: smooth less, or the line cuts the corner
    tours.append(np.c_[Y[:,:2],Y[:,2],gf(lh[src],5,mode='wrap'),gf(rh[src],5,mode='wrap'),src]);print('tour km',round(s_[-1]/1000,2),'biggest jump',d.max().round(1))
# rest area lap, on the surveyed one-way roads (OSM 622548837-843, 709510015, 1500149711), spliced into either tour
def roundc(P,rad,ds=.5):                               # straight runs joined by arcs
    P=[np.array(p,float) for p in P];out=[P[0]]
    for a_,b_,c_ in zip(P,P[1:],P[2:]):
        u,v=a_-b_,c_-b_;lu,lv=np.hypot(*u),np.hypot(*v);u/=lu;v/=lv;an=math.acos(np.clip(u@v,-1,1));t_=min(rad/math.tan(an/2),lu*.48,lv*.48) if an<3.1 else 0
        for q in np.linspace(0,1,9):out.append((1-q)**2*(b_+u*t_)+2*q*(1-q)*b_+q*q*(b_+v*t_))
    out.append(P[-1]);out=np.array(out);s_=np.r_[0,np.cumsum(np.hypot(*np.diff(out,axis=0).T))];g_,ix=np.unique(s_,return_index=True);t=np.arange(0,s_[-1],ds);return np.c_[np.interp(t,g_,out[ix,0]),np.interp(t,g_,out[ix,1])]
kin=[k for k in range(NM,len(lines)) if np.hypot(*(lines[k]['X'][0]-[324,12349]))<6 and np.hypot(*(lines[k]['X'][-1]-[227,12451]))<6][0]
kout=[k for k in range(NM,len(lines)) if np.hypot(*(lines[k]['X'][0]-[233,12450]))<6 and np.hypot(*(lines[k]['X'][-1]-[234,12545]))<6][0]
FR=lambda t,n:(167+t*-.7151+n*.6990,12540.4+t*.6990+n*.7151)     # rest area frame, see restarea.js
LOT=[FR(*p) for p in((-95,-23.6),(-72,-24.1),(111.4,-24.1),(111.4,25),(-8,25),(-22,24.4),(-41,23.2),(-58,14.5),(-78,5.4),(-96,-2),(-104,-9))]
lot=roundc([lines[kin]['X'][-3],lines[kin]['X'][-1]]+LOT+[lines[kout]['X'][0],lines[kout]['X'][2]],8.5)
cuts=[];seg=None
for T in tours:
    P=T[:,:2];nb=T[:,5]//1;on2=(LN[T[:,5].astype(int)]==2)
    i0=int(np.where(on2,np.hypot(*(P-[352,12307]).T),1e9).argmin());i1=int(np.where(on2,np.hypot(*(P-[196,12650]).T),1e9).argmin())
    iG=int(np.where(on2,np.hypot(*(P-lines[kin]['X'][0]).T),1e9).argmin());iJ=int(np.where(on2,np.hypot(*(P-lines[kout]['X'][-1]).T),1e9).argmin())
    a3=np.c_[P[i0:iG-3],T[i0:iG-3,2]];q=slice(off[kin]+3,off[kin+1]-3);b3=np.c_[XA[q]+NA[q]*line_o[q,None],h[q]];q=slice(off[kout]+3,off[kout+1]-3);d3=np.c_[XA[q]+NA[q]*line_o[q,None],h[q]];e3=np.c_[P[iJ+4:i1],T[iJ+4:i1,2]]
    w=np.vstack([a3,b3,np.c_[lot,np.full(len(lot),.08)],d3,e3]);s_=np.r_[0,np.cumsum(np.hypot(*np.diff(w[:,:2],axis=0).T))];g_,ix=np.unique(s_,return_index=True)
    t=np.arange(0,s_[-1],1.);Y=np.stack([np.interp(t,g_,w[ix,c]) for c in range(3)],1);inlot=(t>s_[len(a3)+len(b3)-2])&(t<s_[len(a3)+len(b3)+len(lot)+2])
    slow=(t>s_[len(a3)-4])&(t<s_[len(a3)+len(b3)+len(lot)+len(d3)-2]);sm=gf(Y,9,axis=0,mode='nearest');fi=gf(Y,1.6,axis=0,mode='nearest');m_=gf(inlot.astype(float),5)[:,None];sm2=gf(Y,2.5,axis=0,mode='nearest');z_=gf(slow.astype(float),5)[:,None]
    Y=fi*m_+(1-m_)*(sm2*z_+sm*(1-z_));Y=Y[::2];lab=np.where(inlot,8,np.where(slow,16,0))[::2]
    seg=np.c_[Y,np.full(len(Y),3.),np.full(len(Y),3.),lab];cuts.append((i0,i1,seg));print('rest area lap',len(Y),'pts',round(s_[-1]),'m, cut',i0,i1,'ends off by',np.hypot(*(Y[0,:2]-P[i0])).round(1),np.hypot(*(Y[-1,:2]-P[i1])).round(1))
def pack(x,hh,l,r,f,lp,n):
    q=np.round((x-O)*2);return np.c_[q,hh*100,l*100,r*100,f,np.minimum(lp,99)*10,n*100,np.round((x-O)*100-q*50)]
nn=np.concatenate([L['n'] for L in lines])
st=pack(XA,h,lh,rh,flag,lampd,nn)
def b64(a,sc=1):
    a=np.round(np.asarray(a,float)*sc);assert np.abs(a).max()<32768,np.abs(a).max(0);return base64.b64encode(a.astype('<i2').tobytes()).decode()
ro=lambda P,w:[w,b64(P2(dens(P,np.zeros((len(P),2),int),12,False,4)[0]))]
out=dict(booth=b64(P3(booth,[100,1000,1])),laps=[[a_,b_,b64(pack(q[:,:2],q[:,2],q[:,3],q[:,4],q[:,5],q[:,5]*0+20,q[:,5]*0+1))] for a_,b_,q in cuts],nm=NM,off=off.tolist(),st=b64(st),sw=10,tours=[b64(pack(t[:,:2],t[:,2],t[:,3],t[:,4],t[:,0]*0,lampd[t[:,5].astype(int)],nn[t[:,5].astype(int)])) for t in tours],
 lamps=b64(P3(LP,[100,1000,1,100,100])),piers=b64(P2(np.array(piers)*[1,1,100,1000,100])),tall=b64(P2(BO)),low=b64(P2(low*[1,1,20,20,10,20,1])),trees=b64(P2(np.array(trees)*[1,1,100])),bill=b64(P2(np.array(bill)*[1,1,100,1000,1])),
 rail=[b64(P2(r*[1,1,100])) for r in rail],srt=[b64(P2(dens(pl(s),np.zeros((len(pl(s)),2),int),12,False,12)[0])) for s in C['srt']],roads=[ro(P,w) for P,w in roads],river=[b64(P2(dens(pl(s),np.zeros((len(pl(s)),2),int),40,False,60)[0])) for s in C['river']],
 canal=[b64(P2(pl(s))) for s in C['canal']],parks=[b64(P2(pl(s))) for s in C['parks']],water=[b64(P2(pl(s))) for s in C['water']])
open('../map.js','w').write('window.MAP='+json.dumps(out)+';\n')
print('stations',N,'low',len(low),'tall',len(BO),'trees',len(trees),'piers',len(piers),'lamps',len(LP),'bill',len(bill),'KB',len(open('../map.js').read())//1024)

# ---------- self-check: nothing stands in, or hangs low over, either carriageway of the loop
bad=[]
PT=cKDTree(np.array(piers)[:,:2]);BT=[(np.array(corners(x,y,w,l,math.radians(a)))) for x,y,w,l,a,H in BO]
for i in range(off[NM]):
    for j in PT.query_ball_point(XA[i],14):
        p=np.array(piers[j]);d=p[:2]-XA[i]
        if abs(d@TA[i])<3 and -rh[i]-1.2<d@NA[i]<lh[i]+1.2 and p[2]>h[i]+1:bad.append(('pier',XA[i].round()))
    for j in tree.query_ball_point(XA[i],14):
        if LN[j]==LN[i] or not .6<h[j]-h[i]<5.2:continue
        d=XA[j]-XA[i]
        if abs(d@TA[i])<4 and -rh[i]+.3-rh[j]*0<d@NA[i]<lh[i]-.3:bad.append(('deck %.1f cos %.2f L%d/%d'%(h[j]-h[i],TA[i]@TA[j],LA[i],LA[j]),XA[i].round(),int(LN[j])))
    for r in rail:
        d=np.hypot(*(r[:,:2]-XA[i]).T);q=d.argmin()
        if d[q]<9 and r[q,2]-2-h[i]<5:bad.append(('rail',XA[i].round()))
print('obstructions on the loop:',len(bad),*bad[::6],sep='\n')
print('shrunk',shr);from itertools import groupby
print([(k,len(list(g))) for k,g in groupby(bad,lambda b:(b[0].split()[0],int(b[1][0]//40*40),int(b[1][1]//40*40),b[2:]))])
for k in range(NM):
    q=h[off[k]:off[k+1]];g=np.abs(np.diff(q))/4*100;print('steep',k,[(int(XA[off[k]+i][0]),int(XA[off[k]+i][1]),round(g[i],1)) for i in np.flatnonzero(g>6.5)[::12]])
print('main crossings clearance min',(h[S[:,0]]-h[S[:,1]])[(LN[S[:,0]]<NM)|(LN[S[:,1]]<NM)].min().round(2))
if __import__('sys').argv[1:]==['clr']:
    c_=h[S[:,0]]-h[S[:,1]];m=(LN[S[:,0]]<NM)|(LN[S[:,1]]<NM);sn=set()
    for q in np.argsort(c_):
        if c_[q]>4.6:break
        i,j=S[q];key=(int(LN[i]),int(LN[j]),int(XA[i][0]//60),int(XA[i][1]//60))
        if m[q] and key not in sn:sn.add(key);print(round(c_[q],1),key[:2],XA[i].round(),'L',LA[i],LA[j],'cos',round(float(TA[i]@TA[j]),2),'d',round(float(np.hypot(*(XA[i]-XA[j]))),1),'h',h[i].round(1))
if 'sep' in sys.argv:
    k=np.flatnonzero(h[S[:,0]]-h[S[:,1]]<5.5)
    from itertools import groupby
    for q in k[::3]:i,j=S[q];print('SEP',LN[i],LN[j],XA[i].round(),h[i].round(1),h[j].round(1),'LA',LA[i],LA[j])
