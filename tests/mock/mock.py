#!/usr/bin/env python3
"""Small stand-ins for OpenWrt commands, selected by the name they are run as."""
import json, os, re, sys
name = os.path.basename(sys.argv[0]); a = sys.argv[1:]
S = os.environ["MOCK"]; U = S + "/uci.json"
def log(): open(S + "/log", "a").write(name + " " + " ".join(a) + "\n")
if name == "uci":
    db = json.load(open(U))            # {config: [[section, type, {opts}], ...]}
    a = [x for x in a if x != "-q"]; cmd = a[0]
    def find(cfg, sec):
        m = re.fullmatch(r"@(\w+)\[(\d+)\]", sec); L = db.setdefault(cfg, [])
        if m:
            T = [x for x in L if x[1] == m[1]]
            return T[int(m[2])] if int(m[2]) < len(T) else None
        return next((x for x in L if x[0] == sec), None)
    if cmd == "commit": sys.exit(0)
    if cmd == "show":
        for s, t, o in db.get(a[1], []): print(f"{a[1]}.{s}={t}")
        sys.exit(0)
    path, eq, val = a[1].partition("=")
    p = path.split("."); cfg, sec, opt = p[0], p[1], p[2] if len(p) > 2 else None
    if len(p) > 3: sys.exit("bad uci path " + path)
    s = find(cfg, sec)
    if cmd == "get":
        if not s or (opt and opt not in s[2]): sys.exit(1)
        v = s[2][opt] if opt else s[1]; print(" ".join(v) if isinstance(v, list) else v)
    elif cmd == "set":
        if not opt:
            if s: s[1] = val
            else: db[cfg].append([sec, val, {}])
        elif not s: sys.exit("no section " + path)
        elif val == "": s[2].pop(opt, None)
        else: s[2][opt] = val
    elif cmd == "add_list":
        v = s[2].get(opt, []); s[2][opt] = (v if isinstance(v, list) else [v]) + [val]
    elif cmd == "delete":
        if not s or (opt and opt not in s[2]): sys.exit(1)
        if opt: del s[2][opt]
        else: db[cfg].remove(s)
    json.dump(db, open(U, "w"))
elif name == "ubus":
    i = a[1].split(".")[-1]; print(json.dumps({"up": i in os.environ.get("UP", "").split()}))
elif name == "jsonfilter":
    print("true" if json.load(sys.stdin).get("up") else "false")
elif name == "passwd": open(S + "/passwd", "w").write(sys.stdin.read())
elif name == "hexdump": print(":aa:bb:cc:dd:ee", end="")
elif name == "uclient-fetch":
    r = os.environ.get("NET", ""); print(r) if r else sys.exit(1)
elif name == "wg": print("key\t" + os.environ.get("HS", "0"))
elif name == "sleep": pass
elif name == "json-vars":   # used by jshn.sh stand-in
    import shlex
    for k, v in json.loads(a[0]).items(): print(f"J_{k}={shlex.quote(str(int(v)) if isinstance(v, bool) else str(v))}")
else: log()
