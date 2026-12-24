// The wind solver of src/lbm.js on the processor, for training the Wind at a point estimate (generate.js):
// D3Q19 BGK with a Smagorinsky model and the same boundaries. Keep the two the same.
// usage: lbm case.bin out.bin   writes the speed ratio in each column
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
#include <string.h>
#include <omp.h>
#include <stdint.h>
static const int EX[19]={0,1,-1,0,0,0,0,1,-1,1,-1,0,0,1,-1,1,-1,0,0},EY[19]={0,0,0,1,-1,0,0,1,-1,0,0,1,-1,-1,1,0,0,1,-1},EZ[19]={0,0,0,0,0,1,-1,0,0,1,-1,1,-1,0,0,-1,1,-1,1};
static const int MZ[19]={0,1,2,3,4,6,5,7,8,15,16,17,18,13,14,9,10,11,12},MY[19]={0,1,2,4,3,5,6,13,14,9,10,18,17,7,8,15,16,12,11};
static float W[19]; static inline int opp(int i){return i==0?0:(i&1)?i+1:i-1;}
typedef struct{int nx,ny,nz,per;long n;uint8_t*s,*bulk;float*inlet,*f[2][19],*sum;int cur,count;}S;
static const float TAU0=0.5f+3*0.0005f; static float SMAG;
static inline float geq(int i,float r,float ux,float uy,float uz){float eu=EX[i]*ux+EY[i]*uy+EZ[i]*uz;return W[i]*(r*(1+3*eu+4.5f*eu*eu-1.5f*(ux*ux+uy*uy+uz*uz))-1);}
static void init(S*q){q->n=(long)q->nx*q->ny*q->nz;for(int b=0;b<2;b++)for(int i=0;i<19;i++)q->f[b][i]=aligned_alloc(64,(q->n*4+127)/64*64);q->sum=calloc(q->n,4);q->bulk=calloc(q->n,1);
 int nx=q->nx,ny=q->ny,nz=q->nz;
 #pragma omp parallel for
 for(int z=0;z<nz;z++)for(int y=0;y<ny;y++)for(int x=0;x<nx;x++){long c=x+(long)nx*(y+(long)ny*z);for(int i=0;i<19;i++)q->f[0][i][c]=q->s[c]?0:geq(i,1,q->inlet[z],0,0);for(int i=0;i<19;i++)q->f[1][i][c]=0;
  if(q->s[c]||x==0||x==nx-1||y==0||y==ny-1||z==0||z==nz-1)continue;int ok=1;for(int i=1;i<19;i++)if(q->s[c-EX[i]-(long)nx*(EY[i]+(long)ny*EZ[i])]){ok=0;break;}q->bulk[c]=ok;}
 q->cur=0;q->count=0;}
static void collide(S*q,float**d,long c,int x,float far,float*g,int acc){float r=1,mx=0,my=0,mz=0;for(int i=0;i<19;i++){r+=g[i];mx+=EX[i]*g[i];my+=EY[i]*g[i];mz+=EZ[i]*g[i];}float ux=mx/r,uy=my/r,uz=mz/r;
 if(!(r>0.6f&&r<1.6f)||!(ux*ux+uy*uy+uz*uz<0.09f)){r=1;ux=far;uy=uz=0;for(int i=0;i<19;i++)g[i]=geq(i,1,far,0,0);}
 float eq[19],a=0,b=0,e=0,f=0,h=0,k=0;for(int i=0;i<19;i++){eq[i]=geq(i,r,ux,uy,uz);float t=g[i]-eq[i];a+=EX[i]*EX[i]*t;b+=EY[i]*EY[i]*t;e+=EZ[i]*EZ[i]*t;f+=EX[i]*EY[i]*t;h+=EX[i]*EZ[i]*t;k+=EY[i]*EZ[i]*t;}
 float Q=sqrtf(a*a+b*b+e*e+2*(f*f+h*h+k*k)),tau=0.5f*(TAU0+sqrtf(TAU0*TAU0+SMAG*Q/r)),sp=fmaxf(8,q->nx/8.f),z=fminf(1,fmaxf(0,(x-(q->nx-sp))/sp));tau+=z*z;float w=1/tau;
 for(int i=0;i<19;i++)d[i][c]=g[i]-(g[i]-eq[i])*w;if(acc)q->sum[c]+=sqrtf(ux*ux+uy*uy+uz*uz);}
static void step(S*q,int acc){float**s=q->f[q->cur],**d=q->f[1-q->cur];int nx=q->nx,ny=q->ny,nz=q->nz;
 #pragma omp parallel for schedule(dynamic,1)
 for(int z=0;z<nz;z++)for(int y=0;y<ny;y++){float far=q->inlet[z];for(int x=0;x<nx;){long c=x+(long)nx*(y+(long)ny*z);
  if(q->s[c]){x++;continue;}
  if(q->bulk[c]){int x1=x;while(x1<nx&&q->bulk[c+x1-x])x1++;int L=x1-x;
   if(L>=8){float*restrict D[19];const float*P[19];for(int i=0;i<19;i++){P[i]=s[i]+c-EX[i]-(long)nx*(EY[i]+(long)ny*EZ[i]);D[i]=d[i]+c;}float*A=q->sum+c;float sp=fmaxf(8,nx/8.f);
    #pragma omp simd
    for(int k=0;k<L;k++){float g[19];
     #pragma GCC unroll 19
     for(int i=0;i<19;i++)g[i]=P[i][k];
     float r=1+g[0]+g[1]+g[2]+g[3]+g[4]+g[5]+g[6]+g[7]+g[8]+g[9]+g[10]+g[11]+g[12]+g[13]+g[14]+g[15]+g[16]+g[17]+g[18];
     float ux=(g[1]-g[2]+g[7]-g[8]+g[9]-g[10]+g[13]-g[14]+g[15]-g[16])/r,uy=(g[3]-g[4]+g[7]-g[8]+g[11]-g[12]-g[13]+g[14]+g[17]-g[18])/r,uz=(g[5]-g[6]+g[9]-g[10]+g[11]-g[12]-g[15]+g[16]-g[17]+g[18])/r;
     float bad=(r>0.6f&&r<1.6f&&ux*ux+uy*uy+uz*uz<0.09f)?0.f:1.f; r=bad>0?1.f:r;ux=bad>0?far:ux;uy=bad>0?0.f:uy;uz=bad>0?0.f:uz;
     float eq[19],a=0,b=0,e=0,f=0,h=0,kk=0,uu=1-1.5f*(ux*ux+uy*uy+uz*uz);
     #pragma GCC unroll 19
     for(int i=0;i<19;i++){float eu=EX[i]*ux+EY[i]*uy+EZ[i]*uz;eq[i]=W[i]*(r*(uu+3*eu+4.5f*eu*eu)-1);float t=bad>0?0.f:g[i]-eq[i];g[i]=t;a+=EX[i]*EX[i]*t;b+=EY[i]*EY[i]*t;e+=EZ[i]*EZ[i]*t;f+=EX[i]*EY[i]*t;h+=EX[i]*EZ[i]*t;kk+=EY[i]*EZ[i]*t;}
     float Q=sqrtf(a*a+b*b+e*e+2*(f*f+h*h+kk*kk)),tau=0.5f*(TAU0+sqrtf(TAU0*TAU0+SMAG*Q/r));float zz=((x+k)-(nx-sp))/sp;zz=zz<0?0:zz;tau+=zz*zz;float w=1-1/tau;
     #pragma GCC unroll 19
     for(int i=0;i<19;i++)D[i][k]=eq[i]+g[i]*w;
     if(acc)A[k]+=sqrtf(ux*ux+uy*uy+uz*uz);}
    x=x1;continue;}}
  float g[19],ox=far,oy=0,oz=0;if(x==nx-1){float r=1,mx=0,my=0,mz=0;for(int i=0;i<19;i++){float v=s[i][c];r+=v;mx+=EX[i]*v;my+=EY[i]*v;mz+=EZ[i]*v;}ox=fmaxf(mx/r,0.25f*far);oy=my/r;oz=mz/r;}
  for(int i=0;i<19;i++){int sx=x-EX[i],sy=y-EY[i],sz=z-EZ[i];if(q->per)sy=(sy+ny)%ny;
   #define C(a,b,e) ((a)+(long)nx*((b)+(long)ny*(e)))
   if(sx<0)g[i]=geq(i,1,q->inlet[z],0,0);else if(sx>=nx)g[i]=geq(i,1,ox,oy,oz);else if(sz>=nz)g[i]=geq(i,1,far,0,0);
   else if(sy<0||sy>=ny){if(sz<0)g[i]=s[opp(i)][c];else{long h=C(sx,y,sz);g[i]=q->s[h]?s[opp(i)][c]:s[MY[i]][h];}}
   else if(sz<0||q->s[C(sx,sy,sz)]){g[i]=s[opp(i)][c];if(EZ[i]==1){long h=C(sx,sy,z);if(!q->s[h])g[i]=s[MZ[i]][h];}}
   else g[i]=s[i][C(sx,sy,sz)];}
  collide(q,d,c,x,far,g,acc);x++;}}
 q->cur^=1;if(acc)q->count++;}
static void level(S*q,float*lv,float*o){for(int y=0;y<q->ny;y++)for(int x=0;x<q->nx;x++){long col=x+(long)q->nx*y,pl=(long)q->nx*q->ny;float h=fminf(fmaxf(lv[col]-0.5f,0),q->nz-1.001f);int k=h;float t=h-k;long a=col+pl*k,b=a+pl;float va=q->sum[a]/q->count,vb=q->sum[b]/q->count;o[col]=q->s[a]&&q->s[b]?0:q->s[a]?vb:q->s[b]?va:va*(1-t)+vb*t;}}
int main(int c,char**v){W[0]=1/3.f;for(int i=1;i<7;i++)W[i]=1/18.f;for(int i=7;i<19;i++)W[i]=1/36.f;SMAG=18*sqrtf(2)*0.17f*0.17f;
 FILE*f=fopen(v[1],"rb");int h[5];fread(h,4,5,f);S q={h[0],h[1],h[2],0};long n=(long)h[0]*h[1]*h[2];q.s=malloc(n);fread(q.s,1,n,f);q.inlet=malloc(h[2]*4);fread(q.inlet,4,h[2],f);float*lv=malloc(h[0]*h[1]*4);fread(lv,4,h[0]*h[1],f);float ped;fread(&ped,4,1,f);fclose(f);
 S r={h[0],4,h[2],1};r.s=calloc((long)h[0]*4*h[2],1);r.inlet=q.inlet;init(&q);init(&r);double t0=omp_get_wtime();int warm=h[3],tot=h[4];
 for(int k=1;k<=tot;k++){int a=k>warm&&k%5==0;step(&q,a);step(&r,a);}
 double t=omp_get_wtime()-t0;float*o=malloc(h[0]*h[1]*4),*rl=malloc(h[0]*16),*ro=malloc(h[0]*16);for(int i=0;i<h[0]*4;i++)rl[i]=ped;level(&q,lv,o);level(&r,rl,ro);
 for(int i=0;i<h[0]*h[1];i++)o[i]/=fmaxf(ro[h[0]+i%h[0]],1e-6f);
 f=fopen(v[2],"wb");fwrite(o,4,h[0]*h[1],f);fclose(f);printf("%s %dx%dx%d steps %d  %.1f s  %.0f MLUPS\n",v[1],h[0],h[1],h[2],tot,t,(double)n*tot/t/1e6);}
