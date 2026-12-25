import socket,struct,zlib,json,time
HOST,PORT="127.0.0.1",49007
def udp_socket():
    u=socket.socket(socket.AF_INET,socket.SOCK_DGRAM); u.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1); u.bind(("",PORT))
    try: u.setsockopt(socket.IPPROTO_IP,socket.IP_ADD_MEMBERSHIP,socket.inet_aton("239.255.42.42")+socket.inet_aton("0.0.0.0"))
    except OSError as e: print("mcast",e)
    u.settimeout(4); return u
def hello(u):
    while True:
        d,a=u.recvfrom(65535); m=json.loads(d)
        if m["message"]=="hello": return a,m
def rpc(msg,uuid,data=None,name="Measurement"):
    b=json.dumps({"api":"Open Sound Meter","name":"claude-osm","message":msg,"uuid":uuid,"objectName":name,"data":data or {}}).encode()
    s=socket.create_connection((HOST,PORT),5); s.settimeout(10); s.sendall(struct.pack("<i",len(b))+b)
    def rd(n):
        o=b""
        while len(o)<n:
            c=s.recv(n-len(o))
            if not c: raise EOFError(len(o))
            o+=c
        return o
    n=struct.unpack("<i",rd(4))[0]; raw=rd(n); s.close()
    return (json.loads(zlib.decompress(raw[4:])) if n>4 else None),n
