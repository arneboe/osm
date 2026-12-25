"""Full measurement over OSM's remote protocol. STARTS THE GENERATOR (pink, -12 dBFS).
Only for the simulated audio build (sim-audio.patch). Never run it with a real PA connected."""
import sys
if "--sim" not in sys.argv: sys.exit("Refusing to run: starts pink noise. Pass --sim only with the simulated audio build.")
from osmclient import *; import math,collections
u=udp_socket(); a,h=hello(u); print("HELLO from",a,json.dumps(h)[:600])
src=h["sources"][0]["uuid"]; gen=h["generator"]
st,n=rpc("requestChanged",src); print("MEAS props",n,"B\n",json.dumps(st)[:1500])
gs,_=rpc("requestChanged",gen,name="GeneratorRemote"); print("GEN",gs)
G=lambda d:rpc("update",gen,d,"GeneratorRemote")
G({"type":0,"gain":-12.0,"enabled":True}); time.sleep(1); print("GEN on?",rpc("requestChanged",gen,name="GeneratorRemote")[0].get("enabled"))
rpc("update",src,{"name":"FOH pos 1","mode":4,"averageType":2,"average":20}); time.sleep(5)
st,_=rpc("requestChanged",src); print({k:st.get(k) for k in("name","mode","averageType","average","sampleRate","delay","estimated","estimatedDelta","level","referenceLevel","measurementPeak","referencePeak","error","gain")})
rpc("update",src,{"delay":st["estimated"]}); time.sleep(.5); rpc("command",src,{"name":"resetAverage"}); time.sleep(6)
st,_=rpc("requestChanged",src); print("after delay set:",st["delay"],"est",st["estimated"],"delta",st["estimatedDelta"])
t=time.time(); d,n=rpc("requestData",src); print("DATA ft",len(d["ftdata"]),"td",len(d["timeData"]),"compressed",n,"B raw json",len(json.dumps(d)),"in %.2fs"%(time.time()-t))
def show(d):
    b=collections.defaultdict(list)
    for f,mod,mag,ph,co in d["ftdata"]:
        if f and mag and co is not None and f>20: b[round(3*math.log2(f/1000))].append((mag,ph,co))
    for k in sorted(b):
        v=b[k]; m=20*math.log10(sum(x[0] for x in v)/len(v)); print("%7.0f Hz %6.2f dB coh %.3f"%(1000*2**(k/3),m,sum(x[2] for x in v)/len(v)))
show(d)
pk=max(d["timeData"],key=lambda x:abs(x[1] or 0)); print("IR peak at ms",pk)
rpc("command",src,{"name":"store"}); time.sleep(1.5)
u.close(); u=udp_socket(); a,h2=hello(u); print("sources now",h2["sources"])
new=[s for s in h2["sources"] if s["uuid"]!=src][0]["uuid"]; rpc("update",new,{"name":"claude: FOH before EQ","notes":"set by API"},"Stored"); print("stored",{k:v for k,v in rpc("requestChanged",new,name="Stored")[0].items() if k in("name","notes","gain","delay","active")})
print("active write ignored?",end=" "); rpc("update",src,{"active":False}); print(rpc("requestChanged",src)[0]["active"])
G({"enabled":False}); time.sleep(.5); print("GEN off:",rpc("requestChanged",gen,name="GeneratorRemote")[0]["enabled"])
print("bad uuid:",rpc("requestChanged","{00000000-0000-0000-0000-000000000001}"))
c=collections.Counter(); t=time.time(); sz=0
while time.time()-t<3:
    x,_=u.recvfrom(65535); c[json.loads(x)["message"]]+=1; sz+=len(x)
print("UDP 3s",dict(c),sz,"B")
